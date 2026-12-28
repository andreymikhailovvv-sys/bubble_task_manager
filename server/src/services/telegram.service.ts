import { telegramIntegrationsEnabled } from '../lib/telegram-integrations-enabled.js';
import { computeNextRecurringDueDate } from './task.service.js';
import { grantTaskCompletionRewards } from './ai-request-rating.service.js';
import { taskAttachmentService } from './task-attachment.service.js';
import { habitScheduledOnLocalDay } from '../lib/habit-notification-schedule.js';
import { authService } from '../auth/auth.service.js';
import crypto from 'node:crypto';
import { isTelegramWebhookSecretConfigured, isTelegramWebhookSecretValid } from '../lib/telegram-webhook-security.js';
import { Blob } from 'node:buffer';
import type { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { findExistingSystemNotificationKeys, createSystemNotificationUnlessExists, taskNotificationTiming, taskSystemNotificationEventKey } from '../lib/task-notification-persistence.js';
import { cancelMonitoringSource, refreshMonitoringAfterExternalWrite, rescheduleMonitoringTree } from './task-monitoring-schedule.service.js';
import { signalTaskMonitoringWakeup } from './task-monitoring-wakeup.service.js';
import { aiAssistantService } from './ai-assistant.service.js';
import { recordAppliedTelegramBotTask, undoTaskProposal, getTaskProposal, applyTaskProposal, rejectTaskProposal } from './ai-task-proposal.service.js';
import type { ChatMessage } from './ai-assistant.service.js';
import { telegramFetch } from '../lib/telegram-fetch.js';
import { FormData } from 'undici';

import { formatCreditsSpent } from './ai-billing-notification.service.js';
import { formatMonitoringAlert } from '../lib/monitoring-notification.js';
import { formatTelegramTaskChanges } from '../lib/telegram-task-change-receipt.js';

const TELEGRAM_API = 'https://api.telegram.org';
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN?.trim();
const WEBHOOK_SECRET = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() || null;
const APP_URL = process.env.APP_URL?.trim()
  || process.env.PUBLIC_APP_URL?.trim()
  || process.env.CLIENT_URL?.trim()
  || process.env.CORS_ORIGIN?.split(',')[0]?.trim()
  || '';
const MINI_APP_URL = process.env.TELEGRAM_MINI_APP_URL?.trim()
  || process.env.MINI_APP_URL?.trim()
  || process.env.APP_BASE_URL?.trim()
  || (APP_URL ? `${APP_URL.replace(/\/$/, '')}/miniapp` : '/miniapp');
const TELEGRAM_AUTH_URL = APP_URL.startsWith('https://') ? `${APP_URL.replace(/\/$/, '')}/telegram-auth` : '';
const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;
const MOSCOW_TIMEZONE = 'Europe/Moscow';
const MAX_SHINE_WINDOW_MINUTES = 180;
const MAX_NOTIFICATION_SUBTASKS = 5;
const TELEGRAM_BOT_USERNAME = process.env.TELEGRAM_BOT_USERNAME?.trim() || null;
const TELEGRAM_LINK_SECRET = process.env.TELEGRAM_LINK_SECRET?.trim() || BOT_TOKEN || null;
const TELEGRAM_LINK_TTL_SECONDS = 5 * 60;
const TELEGRAM_DEEP_LINK_PREFIX = 'link_';
const INSUFFICIENT_AI_CREDITS_ERROR = 'Недостаточно AI кредитов';
const INSUFFICIENT_AI_CREDITS_SYSTEM_MESSAGE = 'Системное сообщение: у пользователя недостаточно кредитов для использования ИИ-функции.';
const normalizeAiErrorMessage = (message: string) => message === INSUFFICIENT_AI_CREDITS_ERROR ? INSUFFICIENT_AI_CREDITS_SYSTEM_MESSAGE : message;

type TelegramLinkTokenRecord = {
  userId: string;
  expiresAt: number;
  createdAt: number;
};

const telegramLinkTokens = new Map<string, TelegramLinkTokenRecord>();

const maskToken = (value: string) => value.length <= 8 ? `${value.length} chars` : `${value.slice(0, 4)}…${value.slice(-4)} (${value.length} chars)`;

const cleanupExpiredTelegramLinkTokens = () => {
  const now = Math.floor(Date.now() / 1000);
  let removed = 0;
  for (const [token, record] of telegramLinkTokens.entries()) {
    if (record.expiresAt <= now) {
      telegramLinkTokens.delete(token);
      removed += 1;
    }
  }
  if (removed > 0) {
    console.info(`[TelegramLink] cleaned up expired link tokens count=${removed} remaining=${telegramLinkTokens.size}`);
  }
};

type TelegramFile = {
  file_id: string;
  file_size?: number;
  file_path?: string;
  mime_type?: string;
  file_name?: string;
  width?: number;
  height?: number;
};

type TelegramUpdate = {
  message?: {
    chat: { id: number };
    text?: string;
    message_id?: number;
    caption?: string;
    document?: TelegramFile;
    photo?: TelegramFile[];
    voice?: TelegramFile;
    audio?: TelegramFile;
  };
  callback_query?: {
    id: string;
    data?: string;
    message?: {
      message_id: number;
      chat: { id: number };
      text?: string;
    };
  };
};

type ChatAttachment = {
  name: string;
  mimeType: string;
  contentBase64: string;
  size: number;
};

const listTaskIdsByChatId = new Map<string, string[]>();
const pendingAiAttachmentByChatId = new Map<string, ChatAttachment>();
const quickAiHistoryByChatId = new Map<string, ChatMessage[]>();

const isEnabled = () => telegramIntegrationsEnabled() && Boolean(BOT_TOKEN);

const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;');

const formatAiTextWithBold = (value: string) => {
  const escaped = escapeHtml(value);
  return escaped.replace(/\*\*(.+?)\*\*/gs, '<b>$1</b>');
};

const buildMiniAppTaskUrl = (taskId: string) => {
  const normalizedBase = MINI_APP_URL.endsWith('/') ? MINI_APP_URL.slice(0, -1) : MINI_APP_URL;
  const url = new URL(normalizedBase);
  url.searchParams.set('taskId', taskId);
  return url.toString();
};

const buildMiniAppTaskAiUrl = (taskId: string) => {
  const url = new URL(buildMiniAppTaskUrl(taskId));
  url.searchParams.set('openAi', '1');
  return url.toString();
};

// Inline Web App button launches the existing Mini App directly into
// Personal project -> Quick AI requests. No bot-specific web route needed.
const buildMiniAppQuickAiUrl = (proposalId?: string | null) => {
  const url = new URL(MINI_APP_URL, APP_URL || undefined);
  url.searchParams.set('openQuickAi', '1');
  if (proposalId) url.searchParams.set('openCheckupProposal', proposalId);
  return url.toString();
};


const buildMiniAppTelegramAssistantChatUrl = (policyId: string) => {
  const url = new URL(MINI_APP_URL, APP_URL || undefined);
  url.searchParams.set('openTelegramAiChat', policyId);
  return url.toString();
};

/**
 * The Telegram bot displays only a safe excerpt. The complete report and
 * its interactive AiTaskProposalCard live in the user's existing general AI chat.
 */
export function formatTelegramDailyCheckupPreview(text: string): string {
  const limit = 3500; // After HTML escaping; safely below Bot API's 4096.
  let escaped = '';
  let consumed = 0;
  const points = Array.from(text);
  for (const character of points) {
    const piece = escapeHtml(character);
    if (escaped.length + piece.length > limit) break;
    escaped += piece;
    consumed++;
  }
  return escaped + (consumed < points.length
    ? '\n\n…\n📱 Полный чекап и рекомендации доступны в общем чате с ИИ.'
    : '');
}

export const telegramDailyCheckupKeyboard = (proposalId?: string | null) => ({
  inline_keyboard: [
    [{ text: '📱 Посмотреть изменения', web_app: { url: buildMiniAppQuickAiUrl(proposalId) } }]
  ]
});

export const telegramAssistantProposalKeyboard = (proposalId: string, policyId: string, pending: boolean) => ({
  inline_keyboard: [
    ...(pending ? [[
      { text: '✅ Принять', callback_data: 'tgpa:' + proposalId },
      { text: '❌ Отклонить', callback_data: 'tgpr:' + proposalId }
    ]] : []),
    [{ text: '📱 Посмотреть в приложении',
      web_app: { url: buildMiniAppTelegramAssistantChatUrl(policyId) } }]
  ]
});

const formatDeadlineLeft = (dueDate: Date | null) => {
  if (!dueDate) return '⏳ Дедлайн не указан';
  const diffMs = dueDate.getTime() - Date.now();
  if (diffMs <= 0) return '🚨 <b>Просрочена</b>';

  const totalMinutes = Math.ceil(diffMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  const chunks: string[] = [];
  if (days) chunks.push(`${days} д`);
  if (hours) chunks.push(`${hours} ч`);
  if (minutes) chunks.push(`${minutes} мин`);
  if (chunks.length === 0) chunks.push('меньше минуты');

  return `⏰ Дедлайн через <b>${chunks.join(' ')}</b>`;
};

const formatDate = (value: Date | null) => {
  if (!value) return 'не указан';
  return value.toLocaleString('ru-RU', { timeZone: MOSCOW_TIMEZONE });
};

const sortSubtasksByStatusAndDeadline = <T extends { status: string; dueDate: Date | null }>(subtasks: T[]) => subtasks
  .slice()
  .sort((a, b) => {
    const statusDiff = Number(a.status === 'DONE') - Number(b.status === 'DONE');
    if (statusDiff !== 0) return statusDiff;
    const aTs = a.dueDate ? a.dueDate.getTime() : Number.POSITIVE_INFINITY;
    const bTs = b.dueDate ? b.dueDate.getTime() : Number.POSITIVE_INFINITY;
    if (aTs !== bTs) return aTs - bTs;
    return 0;
  });


const createTelegramLinkToken = (userId: string) => {
  cleanupExpiredTelegramLinkTokens();

  if (!TELEGRAM_BOT_USERNAME) {
    console.warn(`[TelegramLink] cannot create link token: TELEGRAM_BOT_USERNAME is missing userId=${userId}`);
    return null;
  }

  if (!TELEGRAM_LINK_SECRET) {
    console.warn(`[TelegramLink] cannot create link token: TELEGRAM_LINK_SECRET/TELEGRAM_BOT_TOKEN is missing userId=${userId}`);
    return null;
  }

  const expiresAt = Math.floor(Date.now() / 1000) + TELEGRAM_LINK_TTL_SECONDS;
  const token = crypto.randomBytes(16).toString('base64url');
  telegramLinkTokens.set(token, { userId, expiresAt, createdAt: Math.floor(Date.now() / 1000) });

  const startPayload = `${TELEGRAM_DEEP_LINK_PREFIX}${token}`;
  const deepLinkUrl = `https://t.me/${TELEGRAM_BOT_USERNAME}?start=${encodeURIComponent(startPayload)}`;
  console.info(
    `[TelegramLink] created link token userId=${userId} bot=${TELEGRAM_BOT_USERNAME} token=${maskToken(token)} startPayloadLength=${startPayload.length} expiresAt=${new Date(expiresAt * 1000).toISOString()} activeTokens=${telegramLinkTokens.size}`
  );

  return {
    deepLinkUrl,
    expiresInSeconds: TELEGRAM_LINK_TTL_SECONDS
  };
};

const consumeTelegramLinkToken = async (token: string, chatId: string) => {
  cleanupExpiredTelegramLinkTokens();
  console.info(`[TelegramLink] consume attempt chatId=${chatId} token=${maskToken(token)} activeTokens=${telegramLinkTokens.size}`);

  if (!TELEGRAM_LINK_SECRET) {
    console.warn(`[TelegramLink] consume failed: link secret is not configured chatId=${chatId}`);
    return { ok: false as const, reason: 'disabled' as const };
  }

  const record = telegramLinkTokens.get(token);
  if (!record) {
    console.warn(`[TelegramLink] consume failed: token not found or already used chatId=${chatId} token=${maskToken(token)} activeTokens=${telegramLinkTokens.size}`);
    return { ok: false as const, reason: 'invalid' as const };
  }

  telegramLinkTokens.delete(token);

  if (Math.floor(Date.now() / 1000) > record.expiresAt) {
    console.warn(`[TelegramLink] consume failed: token expired chatId=${chatId} userId=${record.userId} expiresAt=${new Date(record.expiresAt * 1000).toISOString()}`);
    return { ok: false as const, reason: 'expired' as const };
  }

  try {
    const user = await prisma.user.findUnique({ where: { id: record.userId } });
    if (!user) {
      console.warn(`[TelegramLink] consume failed: user not found chatId=${chatId} userId=${record.userId}`);
      return { ok: false as const, reason: 'invalid' as const };
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { telegramChatId: chatId, telegramLinkedAt: new Date() }
    });
    await resetBotMenuState(chatId);
    await setSession(chatId, { userId: user.id });
    console.info(`[TelegramLink] consume success chatId=${chatId} userId=${user.id} username=${user.username ?? ''}`);
    return { ok: true as const, user };
  } catch (error) {
    console.error(`[TelegramLink] consume failed with unexpected error chatId=${chatId} userId=${record.userId}`, error);
    return { ok: false as const, reason: 'invalid' as const };
  }
};

// Telegram callback_data limit: 64 bytes. Persisted proposal ID acts only
// as a lookup key; callback must also pass authenticated chat ownership checks.
export const telegramAiActionKeyboard = (
  proposalId: string | null | undefined,
  openUrl: string,
  taskId?: string
) => ({
  inline_keyboard: [
    ...(proposalId ? [[{ text: '↩️ Отменить', callback_data: `aiundo:${proposalId}` }]] : []),
    [{ text: '📱 Открыть в приложении', web_app: { url: openUrl } }],
    ...(taskId ? [[{ text: '⬅️ Назад', callback_data: `backtask:${taskId}` }]] : [])
  ]
});

const keyboardForAppliedAiProposal = (
  proposal: { id: string; status: string } | null | undefined,
  taskId?: string
): Record<string, unknown> =>
  proposal?.status === 'APPLIED'
    ? telegramAiActionKeyboard(proposal.id, buildMiniAppQuickAiUrl(), taskId)
    : (taskId ? keyboardBackTask(taskId) : keyboardReplyMain);

const keyboardForGeneralAiReply = (result: { taskProposal?: { id: string; status: string } | null; economicProposals?: unknown[] }) =>
  result.economicProposals?.length ? {
    inline_keyboard: [
      ...(result.taskProposal?.status === 'APPLIED' ? [[{ text: '↩️ Отменить изменения задач', callback_data: 'aiundo:' + result.taskProposal.id }]] : []),
      [{ text: '📱 Посмотреть в приложении', web_app: { url: buildMiniAppQuickAiUrl() } }]
    ]
  } : keyboardForAppliedAiProposal(result.taskProposal);

const keyboardMain = (taskId: string) => ({
  inline_keyboard: [
    [
      { text: '⏳ Отложить', callback_data: `snooze:${taskId}` },
      { text: '✅ Выполнить', callback_data: `done:${taskId}` }
    ],
    [{ text: '📱 Посмотреть задачу', web_app: { url: buildMiniAppTaskUrl(taskId) } }],
    [{ text: '🤖 Написать ИИ', web_app: { url: buildMiniAppTaskAiUrl(taskId) } }]
  ]
});

const keyboardTaskDetails = (taskId: string, page = 1, totalPages = 1) => {
  const pagingRow: Array<{ text: string; callback_data: string }> = [];

  if (totalPages > 1) {
    if (page > 1) {
      pagingRow.push({ text: '⬅️ Пред.', callback_data: `subtasks_page:${taskId}:${page - 1}` });
    }
    pagingRow.push({ text: `📄 ${page}/${totalPages}`, callback_data: 'noop' });
    if (page < totalPages) {
      pagingRow.push({ text: 'След. ➡️', callback_data: `subtasks_page:${taskId}:${page + 1}` });
    }
  }

  return {
    inline_keyboard: [
      ...(pagingRow.length > 0 ? [pagingRow] : []),
      [
        { text: '✅ Выполнить', callback_data: `done:${taskId}` },
        { text: '🗑 Удалить', callback_data: `delete:${taskId}` }
      ],
      [{ text: '🤖 Написать ИИ', web_app: { url: buildMiniAppTaskAiUrl(taskId) } }],
      [{ text: '⬅️ Назад к списку', callback_data: 'backlist' }]
    ]
  };
};

const keyboardBackTask = (taskId: string) => ({
  inline_keyboard: [[{ text: '⬅️ Назад', callback_data: `backtask:${taskId}` }]]
});

const keyboardSubtaskDetails = (subtaskId: string, parentTaskId: string) => ({
  inline_keyboard: [
    [
      { text: '✅ Закрыть', callback_data: `done_subtask:${subtaskId}` },
      { text: '🗑 Удалить', callback_data: `delete_subtask:${subtaskId}` }
    ],
    [{ text: '⏳ Перенести', callback_data: `snooze_subtask:${subtaskId}` }],
    [{ text: '⬅️ Назад к задаче', callback_data: `backtask:${parentTaskId}` }]
  ]
});

const keyboardSubtaskSnooze = (subtaskId: string, parentTaskId: string) => ({
  inline_keyboard: [
    [
      { text: '🕒 +15 мин', callback_data: `snooze_set_subtask:${subtaskId}:15` },
      { text: '🕞 +30 мин', callback_data: `snooze_set_subtask:${subtaskId}:30` }
    ],
    [
      { text: '🕐 +1 час', callback_data: `snooze_set_subtask:${subtaskId}:60` },
      { text: '🕒 +3 часа', callback_data: `snooze_set_subtask:${subtaskId}:180` }
    ],
    [{ text: '⬅️ Назад', callback_data: `opensubtask:${subtaskId}` }]
  ]
});

const keyboardSnooze = (taskId: string) => ({
  inline_keyboard: [
    [
      { text: '🕒 +15 мин', callback_data: `snooze_set:${taskId}:15` },
      { text: '🕞 +30 мин', callback_data: `snooze_set:${taskId}:30` }
    ],
    [
      { text: '🕐 +1 час', callback_data: `snooze_set:${taskId}:60` },
      { text: '🕒 +3 часа', callback_data: `snooze_set:${taskId}:180` }
    ],
    [{ text: '⬅️ Назад', callback_data: `backtask:${taskId}` }]
  ]
});

const keyboardHabitReminder = (habitId: string) => ({
  inline_keyboard: [[
    { text: '⏳ Перенести', callback_data: `snooze_habit:${habitId}` },
    { text: '✅ Выполнить', callback_data: `done_habit:${habitId}` }
  ]]
});

const keyboardHabitSnooze = (habitId: string) => ({
  inline_keyboard: [
    [
      { text: '🕒 +15 мин', callback_data: `snooze_set_habit:${habitId}:15` },
      { text: '🕞 +30 мин', callback_data: `snooze_set_habit:${habitId}:30` }
    ],
    [
      { text: '🕐 +1 час', callback_data: `snooze_set_habit:${habitId}:60` },
      { text: '🕒 +3 часа', callback_data: `snooze_set_habit:${habitId}:180` }
    ],
    [{ text: '⬅️ Назад', callback_data: `habit_back:${habitId}` }]
  ]
});

const keyboardReplyMain = {
  remove_keyboard: true
};

const telegramRequest = async <T>(method: string, payload: Record<string, unknown>): Promise<T | null> => {
  if (!isEnabled()) return null;
  const response = await telegramFetch(`${TELEGRAM_API}/bot${BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!response.ok) {
    const text = await response.text();
    console.error('[Telegram] API error', { method, status: response.status, text: text.slice(0, 500) });
    return null;
  }
  return response.json() as Promise<T>;
};

const sendMessage = async (chatId: string, text: string, replyMarkup?: Record<string, unknown>) => {
  const result = await telegramRequest('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    reply_markup: replyMarkup ?? keyboardReplyMain
  });
  return Boolean(result);
};

const TELEGRAM_MAX_MESSAGE_LENGTH = 4096;
const SAFE_MAX_MESSAGE_LENGTH = TELEGRAM_MAX_MESSAGE_LENGTH - 200;
const MAX_TASK_DESCRIPTION_LENGTH = 150;
const MIN_SUBTASK_LINES_IN_DETAILS = 5;
const TASK_DETAILS_SUBTASKS_PER_PAGE = 10;

const splitTextByLimit = (lines: string[], limit: number) => {
  const chunks: string[] = [];
  let current: string[] = [];
  let currentLength = 0;

  for (const line of lines) {
    const nextLength = currentLength + line.length + 1;
    if (current.length > 0 && nextLength > limit) {
      chunks.push(current.join('\n'));
      current = [line];
      currentLength = line.length;
      continue;
    }

    current.push(line);
    currentLength = nextLength;
  }

  if (current.length > 0) {
    chunks.push(current.join('\n'));
  }

  return chunks;
};

const truncateText = (value: string, maxLength: number) => {
  const characters = Array.from(value);
  if (characters.length <= maxLength) return value;
  return `${characters.slice(0, Math.max(0, maxLength - 1)).join('').trimEnd()}…`;
};

const decodeHtmlEntity = (entity: string) => {
  const namedEntities: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' '
  };

  const named = entity.match(/^&([a-zA-Z][a-zA-Z0-9]+);$/);
  if (named) return namedEntities[named[1]] ?? entity;

  const decimal = entity.match(/^&#(\d+);$/);
  if (decimal) {
    const codePoint = Number(decimal[1]);
    return Number.isFinite(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : entity;
  }

  const hex = entity.match(/^&#x([\da-fA-F]+);$/);
  if (hex) {
    const codePoint = Number.parseInt(hex[1], 16);
    return Number.isFinite(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : entity;
  }

  return entity;
};

const noteHtmlToTelegramText = (value?: string | null) => {
  const raw = value?.trim();
  if (!raw) return 'Без описания';

  const plain = raw
    .replace(/<\s*br\s*\/?\s*>/gi, '\n')
    .replace(/<\s*li[^>]*>/gi, '• ')
    .replace(/<\/\s*(p|div|li|ul|ol|h[1-6]|blockquote)\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:[a-zA-Z][a-zA-Z0-9]+|#\d+|#x[\da-fA-F]+);/g, decodeHtmlEntity)
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return plain || 'Без описания';
};

const escapeTaskDescription = (value?: string | null) => escapeHtml(truncateText(
  noteHtmlToTelegramText(value),
  MAX_TASK_DESCRIPTION_LENGTH
));

const editMessage = async (chatId: string, messageId: number, text: string, replyMarkup?: Record<string, unknown>) => {
  await telegramRequest('editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: 'HTML',
    reply_markup: replyMarkup
  });
};

const answerCallback = async (callbackQueryId: string, text?: string) => {
  await telegramRequest('answerCallbackQuery', {
    callback_query_id: callbackQueryId,
    text,
    show_alert: false
  });
};


const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const normalizeHabitReminderTimes = (value: unknown, fallback?: string | null) => {
  const source = Array.isArray(value) ? value : (fallback ? [fallback] : []);
  return Array.from(new Set(source
    .map((item) => typeof item === 'string' ? item.trim() : '')
    .filter((item) => TIME_PATTERN.test(item))))
    .sort((a, b) => a.localeCompare(b));
};

const dateKeyInTimeZone = (date: Date, timeZone?: string | null) => {
  const format = (targetTimeZone: string) => new Intl.DateTimeFormat('en-CA', {
    timeZone: targetTimeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = format(timeZone || MOSCOW_TIMEZONE);
  } catch {
    parts = format(MOSCOW_TIMEZONE);
  }
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
};

const timeInTimeZone = (date: Date, timeZone?: string | null) => {
  const format = (targetTimeZone: string) => new Intl.DateTimeFormat('ru-RU', {
    timeZone: targetTimeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = format(timeZone || MOSCOW_TIMEZONE);
  } catch {
    parts = format(MOSCOW_TIMEZONE);
  }
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '00';
  return `${get('hour')}:${get('minute')}`;
};

const getHabitReminderText = (habit: { name: string; icon: string; targetCount: number }, completed: number, label: string) => [
  '🔔 <b>Напоминание о привычке</b>',
  '',
  `${escapeHtml(habit.icon || '✨')} <b>${escapeHtml(habit.name)}</b>`,
  `⏰ ${escapeHtml(label)}`,
  `✅ Сегодня: <b>${completed}/${habit.targetCount}</b>`
].join('\n');

const getTaskNotificationText = async (taskId: string, userId: string) => {
  const task = await prisma.task.findFirst({
    where: {
      id: taskId,
      OR: [{ userId }, { collaboration: { members: { some: { userId, isHidden: false } } } }]
    },
    include: {
      subtasks: {
        where: { status: { not: 'DONE' } },
        orderBy: [
          { urgency: 'desc' },
          { dueDate: 'asc' },
          { createdAt: 'asc' }
        ],
        take: MAX_NOTIFICATION_SUBTASKS
      },
      parentTask: true
    }
  });

  if (!task) return null;

  const title = escapeHtml(task.title);
  const description = escapeTaskDescription(task.description);
  const lines = [
    `🧩 <b>${title}</b>`,
    formatDeadlineLeft(task.dueDate)
  ];

  if (description) {
    lines.push('', `${description}`);
  }

  if (task.parentTaskId) {
    lines.push('', '📌 <b>Основная задача</b>');
    lines.push(`• <b>${escapeHtml(task.parentTask?.title ?? '—')}</b>`);
    lines.push(`${escapeTaskDescription(task.parentTask?.description)}`);
  } else if (task.subtasks.length > 0) {
    lines.push('', '🗂 <b>Подзадачи</b>');
    for (const subtask of task.subtasks) {
      lines.push(`• <b>${escapeHtml(subtask.title)}</b> — ${formatDate(subtask.dueDate)}`);
    }
  }

  return lines.join('\n');
};

const getTaskDetailsText = async (taskId: string, userId: string, taskIndex?: number, subtaskPage = 1) => {
  const task = await prisma.task.findFirst({
    where: { id: taskId, userId, parentTaskId: null },
    include: {
      subtasks: { orderBy: { createdAt: 'asc' } }
    }
  });

  if (!task) return null;

  const subtitle = typeof taskIndex === 'number'
    ? `📌 <b>Детали задачи #${taskIndex}</b>`
    : '📌 <b>Детали задачи</b>';

  const sortedSubtasks = sortSubtasksByStatusAndDeadline(task.subtasks);
  const allSubtaskLines = sortedSubtasks.length
    ? sortedSubtasks.map((subtask, index) => {
      const title = escapeHtml(subtask.title);
      const decoratedTitle = subtask.status === 'DONE' ? `<s>${title}</s>` : title;
      return `${index + 1}. ${subtask.status === 'DONE' ? '✅' : '▫️'} ${decoratedTitle}`;
    })
    : ['— подзадач пока нет'];

  const totalPages = Math.max(1, Math.ceil(allSubtaskLines.length / TASK_DETAILS_SUBTASKS_PER_PAGE));
  const currentPage = Math.min(Math.max(1, subtaskPage), totalPages);
  const pageStart = (currentPage - 1) * TASK_DETAILS_SUBTASKS_PER_PAGE;
  const pageEnd = pageStart + TASK_DETAILS_SUBTASKS_PER_PAGE;
  let subtaskLines = allSubtaskLines.slice(pageStart, pageEnd);
  const escapedDescription = escapeTaskDescription(task.description);

  let lines = [
    subtitle,
    '',
    `📍 <b>${escapeHtml(task.title)}</b>`,
    '',
    '🧩 <b>Описание подзадачи</b>',
    escapedDescription,
    '',
    `⏳ <b>Дедлайн:</b> ${escapeHtml(formatDate(task.dueDate))}`,
    '',
    `☑️ <b>Подзадачи:</b> (страница ${currentPage}/${totalPages})`,
    ...subtaskLines
  ];

  let result = lines.join('\n');
  while (result.length > SAFE_MAX_MESSAGE_LENGTH && subtaskLines.length > MIN_SUBTASK_LINES_IN_DETAILS) {
    subtaskLines = subtaskLines.slice(0, -1);
    lines = [
      subtitle,
      '',
      `📍 <b>${escapeHtml(task.title)}</b>`,
      '',
      '🧩 <b>Описание подзадачи</b>',
      escapedDescription,
      '',
      `⏳ <b>Дедлайн:</b> ${escapeHtml(formatDate(task.dueDate))}`,
      '',
      `☑️ <b>Подзадачи:</b> (страница ${currentPage}/${totalPages}, показано ${subtaskLines.length})`,
      ...subtaskLines
    ];
    result = lines.join('\n');
  }

  if (result.length > SAFE_MAX_MESSAGE_LENGTH) {
    const shortLines = [
      subtitle,
      '',
      `📍 <b>${escapeHtml(task.title)}</b>`,
      '',
      '🧩 <b>Описание подзадачи</b>',
      escapedDescription,
      '',
      `⏳ <b>Дедлайн:</b> ${escapeHtml(formatDate(task.dueDate))}`,
      '',
      `☑️ <b>Подзадачи:</b> всего ${allSubtaskLines.length}`
    ];
    return {
      text: shortLines.join('\n'),
      page: currentPage,
      totalPages
    };
  }

  return {
    text: result,
    page: currentPage,
    totalPages
  };
};

const getSubtaskDetailsByIndex = async (parentTaskId: string, userId: string, subtaskIndex: number) => {
  if (!Number.isInteger(subtaskIndex) || subtaskIndex < 1) return null;

  const parentTask = await prisma.task.findFirst({
    where: { id: parentTaskId, userId, parentTaskId: null },
    include: {
      subtasks: { orderBy: { createdAt: 'asc' } }
    }
  });

  if (!parentTask) return null;

  const sortedSubtasks = sortSubtasksByStatusAndDeadline(parentTask.subtasks);
  const subtask = sortedSubtasks[subtaskIndex - 1];
  if (!subtask) return null;

  const lines = [
    `🧷 <b>Подзадача #${subtaskIndex}</b>`,
    '',
    `📍 <b>${escapeHtml(subtask.title)}</b>`,
    '',
    '🧩 <b>Описание</b>',
    escapeTaskDescription(subtask.description),
    '',
    `⏳ <b>Дедлайн:</b> ${escapeHtml(formatDate(subtask.dueDate))}`,
    `📌 <b>Статус:</b> ${subtask.status === 'DONE' ? '✅ Выполнена' : '▫️ Активна'}`
  ];

  return {
    text: lines.join('\n'),
    subtaskId: subtask.id
  };
};

const sendOverdueTaskNotification = async (taskId: string, userId: string, aiMessage: string, creditsSpentMilli?: number) => {
  const task = await prisma.task.findFirst({
    where: { id: taskId, userId },
    select: {
      id: true,
      title: true,
      description: true,
      user: { select: { telegramChatId: true } }
    }
  });

  if (!task?.user.telegramChatId) return;

  const description = escapeTaskDescription(task.description);
  const lines = [
    `📅 <b>${escapeHtml(task.title)}</b>`,
    '',
    '⏰ <b>Напоминание о задаче</b>'
  ];

  if (description) {
    lines.push('', description);
  }

  if (aiMessage.trim()) {
    lines.push('', escapeHtml(aiMessage));
  }
  if (typeof creditsSpentMilli === 'number' && creditsSpentMilli > 0) {
    lines.push('', `💳 Потрачено: ${escapeHtml(formatCreditsSpent(creditsSpentMilli))}`);
  }

  await sendMessage(task.user.telegramChatId, lines.join('\n'), keyboardMain(task.id));
};

const setSession = async (chatId: string, patch: { userId?: string | null; mode?: string; activeTaskId?: string | null; registrationLogin?: string | null; registrationPasswordHash?: string | null }) => {
  const update: Prisma.TelegramSessionUpdateInput = {};
  if (patch.userId !== undefined) {
    update.user = patch.userId ? { connect: { id: patch.userId } } : { disconnect: true };
  }
  if (patch.mode !== undefined) {
    update.mode = patch.mode;
  }
  if (patch.activeTaskId !== undefined) {
    update.activeTaskId = patch.activeTaskId;
  }
  if (patch.registrationLogin !== undefined) update.registrationLogin = patch.registrationLogin;
  if (patch.registrationPasswordHash !== undefined) update.registrationPasswordHash = patch.registrationPasswordHash;

  await prisma.telegramSession.upsert({
    where: { chatId },
    update,
    create: {
      chatId,
      userId: patch.userId ?? null,
      mode: patch.mode ?? 'IDLE',
      activeTaskId: patch.activeTaskId ?? null,
      registrationLogin: patch.registrationLogin ?? null,
      registrationPasswordHash: patch.registrationPasswordHash ?? null
    }
  });
};

const resetBotMenuState = async (chatId: string) => {
  listTaskIdsByChatId.delete(chatId);
  pendingAiAttachmentByChatId.delete(chatId);
  quickAiHistoryByChatId.delete(chatId);
  await setSession(chatId, { mode: 'IDLE', activeTaskId: null, registrationLogin: null, registrationPasswordHash: null });
};

// Password-based bot signups must complete the email challenge in the
// verified web form. The legacy text flow had no mailbox ownership check.
const promptRegistrationInWebApp = async (chatId: string) => {
  await resetBotMenuState(chatId);
  const url = (TELEGRAM_AUTH_URL || 'https://planirovych.ru/telegram-auth') + '?mode=register';
  await sendMessage(chatId,
    'Для регистрации обязательно подтвердите электронную почту. Нажмите кнопку ниже, создайте аккаунт и введите код из письма.',
    { inline_keyboard: [[{ text: '✉️ Создать аккаунт с подтверждением почты', web_app: { url } }]] }
  );
};

const handleLoginInput = async (chatId: string, text: string) => {
  const [loginRaw, passwordRaw] = text.trim().split(/\s+/, 2);
  const login = (loginRaw ?? '').trim().toLowerCase();
  const password = (passwordRaw ?? '').trim();

  if (!login || !password) {
    await sendMessage(chatId, '⚠️ Введите в формате: <b>логин пароль</b>.\n\nПример:\n<code>ivan qwerty123</code>');
    return;
  }

  const user = await prisma.user.findUnique({ where: { username: login } });
  if (!user?.passwordHash || !authService.verifyPassword(password, user.passwordHash)) {
    await sendMessage(chatId, '❌ Неверный логин или пароль. Попробуйте снова.');
    return;
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      telegramChatId: chatId,
      telegramLinkedAt: new Date()
    }
  });

  await resetBotMenuState(chatId);
  await setSession(chatId, { userId: user.id });
  await sendMessage(
    chatId,
    `✅ <b>Аккаунт подключён.</b>\nТеперь я буду присылать уведомления по задачам, ${escapeHtml(user.name ?? user.username ?? '')} 🙌\n\nПросто напишите сообщение — я сразу отправлю его в общий чат с ИИ.`,
    keyboardReplyMain
  );
};

const buildTaskListTextParts = async (userId: string, chatId: string) => {
  const tasks = await prisma.task.findMany({
    where: { userId, status: { not: 'DONE' }, parentTaskId: null },
    select: { id: true, title: true, dueDate: true },
    orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }]
  });

  const withDate = tasks.filter((task) => task.dueDate);
  const withoutDate = tasks.filter((task) => !task.dueDate);
  const ordered = [...withDate, ...withoutDate];

  listTaskIdsByChatId.set(chatId, ordered.map((task) => task.id));

  if (ordered.length === 0) {
    return ['📭 <b>Активных задач пока нет.</b>\n\nСоздайте новую задачу через «🤖 Создать задачу ИИ».'];
  }

  const lines = ['📋 <b>Список задач</b>', '', 'Введите номер задачи, чтобы открыть детали:'];
  ordered.forEach((task, index) => {
    lines.push(`${index + 1}. <b><u>Задача: ${escapeHtml(task.title)}</u></b>`);
    lines.push(`   ⏳ Дедлайн: ${escapeHtml(formatDate(task.dueDate))}`);
  });

  return splitTextByLimit(lines, SAFE_MAX_MESSAGE_LENGTH);
};

const createTaskFromAiPrompt = async (userId: string, prompt: string, attachment?: ChatAttachment) => {
  const generated = await aiAssistantService.generateTaskFromPrompt({
    userId,
    prompt,
    sphereId: null,
    autoAssignSphere: true,
    attachments: attachment ? [attachment] : []
  });

  const importance = generated.task.importance ?? 3;
  const urgency = generated.task.urgency ?? 3;

  const createdTask = await prisma.task.create({
    data: {
      title: generated.task.title,
      description: generated.task.description,
      userId,
      sphereId: generated.suggestedSphereId ?? null,
      importance,
      urgency,
      priorityScore: Number((importance * 0.6 + urgency * 0.4).toFixed(2)),
      status: 'TODO',
      dueDate: generated.task.dueDate ? new Date(generated.task.dueDate) : null,
      notifyBeforeMinutes: generated.task.notifyBeforeMinutes
    }
  });

  if (attachment) {
    try {
      // Telegram file bytes came from the authenticated bot download, not a client MIME override.
      await taskAttachmentService.create(createdTask.id, userId, attachment, true);
    } catch (error) {
      // The generated task has not been announced or populated with subtasks yet.
      await prisma.task.deleteMany({ where: { id: createdTask.id, userId } });
      throw error;
    }
  }

  if (generated.task.subtasks.length > 0) {
    await prisma.$transaction(generated.task.subtasks.map((subtask) => prisma.task.create({
      data: {
        title: subtask.title,
        description: subtask.description,
        userId,
        parentTaskId: createdTask.id,
        sphereId: null,
        importance: 3,
        urgency: 3,
        priorityScore: 3,
        status: 'TODO',
        dueDate: subtask.dueDate ? new Date(subtask.dueDate) : null,
        notifyBeforeMinutes: 0
      }
    })));
  }

  await aiAssistantService.appendTaskDialogMessages({
    userId,
    taskId: createdTask.id,
    messages: [{ role: 'assistant', content: generated.firstAssistantMessage }]
  });

  return { createdTask, generated };
};

const createTaskFromPromptAndNotify = async (
  chatId: string,
  userId: string,
  prompt: string,
  attachment?: ChatAttachment,
  transcript?: string,
  requestId?: string
) => {
  if (requestId) {
    const exists = await prisma.aiTaskProposal.findUnique({
      where: { userId_requestId: { userId, requestId } }, select: { id: true }
    });
    if (exists) {
      await sendMessage(chatId, '✅ Эта задача уже создана. Карточка доступна в общем чате Планировыча.', keyboardReplyMain);
      return;
    }
  }
  await sendMessage(chatId, '🧠 Формирую задачу через ИИ...');

  try {
    const created = await createTaskFromAiPrompt(userId, prompt, attachment);
    let createdProposalId: string | null = null;
    try {
      const proposal = await recordAppliedTelegramBotTask({
        userId, requestId: requestId ?? 'telegram-create:' + crypto.randomUUID(),
        taskId: created.createdTask.id,
        title: created.createdTask.title,
        dueDate: created.createdTask.dueDate
      });
      createdProposalId = proposal.status === 'APPLIED' ? proposal.id : null;
      await aiAssistantService.appendGeneralDialogMessages({
        userId, messages: [{ role: 'user', content: prompt }]
      });
      await aiAssistantService.appendGeneralDialogAssistantMessage({
        userId, content: 'Создал задачу «' + created.createdTask.title + '».',
        creditsSpentMilli: 0, taskProposalId: proposal.id
      });
    } catch (recordError) {
      console.error('[Telegram task create] task created but proposal history could not be saved', recordError);
    }
    pendingAiAttachmentByChatId.delete(chatId);
    await resetBotMenuState(chatId);

    const dueDateLabel = created.createdTask.dueDate ? formatDate(created.createdTask.dueDate) : 'не указан';
    const lines = [
      '✅ <b>Задача создана!</b>',
      '',
      transcript ? `🎤 <b>Расшифровка:</b> ${escapeHtml(transcript)}` : null,
      transcript ? '' : null,
      `🧩 <b>${escapeHtml(created.createdTask.title)}</b>`,
      `${escapeTaskDescription(created.createdTask.description)}`,
      `⏰ Дедлайн: <b>${escapeHtml(dueDateLabel)}</b>`,
      `🗂 Подзадач: <b>${created.generated.task.subtasks.length}</b>`,
      attachment ? '📎 Файл прикреплён к задаче.' : '📎 Файл не прикреплялся.',
      '',
      `🤖 <b>Первое сообщение ИИ:</b>\n${formatAiTextWithBold(created.generated.firstAssistantMessage)}`
    ].filter((line): line is string => Boolean(line));

    await sendMessage(chatId, lines.join('\n'), createdProposalId
      ? telegramAiActionKeyboard(createdProposalId, buildMiniAppQuickAiUrl())
      : keyboardReplyMain);
  } catch (error) {
    const message = normalizeAiErrorMessage(error instanceof Error ? error.message : 'Не удалось создать задачу через ИИ.');
    await sendMessage(chatId, `❌ ${escapeHtml(message)}`, keyboardReplyMain);
  }
};

const loadTelegramAttachment = async (message: TelegramUpdate['message']): Promise<ChatAttachment | null> => {
  if (!isEnabled() || !message) return null;

  const document = message.document;
  const voice = message.voice;
  const audio = message.audio;
  const photo = Array.isArray(message.photo) && message.photo.length > 0
    ? message.photo[message.photo.length - 1]
    : null;

  const candidate = voice ?? audio ?? document ?? photo;
  if (!candidate?.file_id) return null;

  const resolvedMimeType = voice?.mime_type || audio?.mime_type || document?.mime_type || 'image/jpeg';
  const resolvedName = voice
    ? `telegram-voice-${Date.now()}.ogg`
    : audio?.file_name?.trim() || document?.file_name?.trim() || `telegram-file-${Date.now()}.${document ? 'bin' : 'jpg'}`;

  const fileInfo = await telegramRequest<{ ok: boolean; result?: { file_path?: string; file_size?: number } }>('getFile', {
    file_id: candidate.file_id
  });

  const filePath = fileInfo?.result?.file_path;
  if (!filePath) {
    throw new Error('Не удалось получить файл из Telegram.');
  }

  const response = await telegramFetch(`${TELEGRAM_API}/file/bot${BOT_TOKEN}/${filePath}`);
  if (!response.ok) {
    throw new Error('Не удалось скачать файл из Telegram.');
  }

  const arrayBuffer = await response.arrayBuffer();
  const size = arrayBuffer.byteLength;

  if (size > MAX_ATTACHMENT_BYTES) {
    throw new Error('Файл слишком большой. Максимальный размер — 8 MB.');
  }

  return {
    name: resolvedName.slice(0, 180),
    mimeType: resolvedMimeType,
    size,
    contentBase64: Buffer.from(arrayBuffer).toString('base64')
  };
};

const handleIncomingMessage = async (updateMessage: NonNullable<TelegramUpdate['message']>) => {
  const chatId = String(updateMessage.chat.id);
  const text = typeof updateMessage.text === 'string' ? updateMessage.text.trim() : '';
  const caption = typeof updateMessage.caption === 'string' ? updateMessage.caption.trim() : '';
  const isVoiceMessage = Boolean(updateMessage.voice || updateMessage.audio);
  const descriptionText = text || caption;

  console.info(
    `[Telegram] incoming message chatId=${chatId} hasText=${Boolean(text)} hasCaption=${Boolean(caption)} hasVoice=${isVoiceMessage} hasDocument=${Boolean(updateMessage.document)} hasPhoto=${Boolean(updateMessage.photo?.length)} isStartCommand=${descriptionText.startsWith('/start')}`
  );

  const session = await prisma.telegramSession.findUnique({ where: { chatId } });
  console.info(`[Telegram] session lookup chatId=${chatId} found=${Boolean(session)} userId=${session?.userId ?? ''} mode=${session?.mode ?? ''}`);

  if (descriptionText.startsWith('/start')) {
    const [, payloadRaw = ''] = descriptionText.split(/\s+/, 2);
    const payload = payloadRaw.trim();
    console.info(`[TelegramLink] /start received chatId=${chatId} payloadLength=${payload.length} isLinkPayload=${payload.startsWith(TELEGRAM_DEEP_LINK_PREFIX)}`);

    if (payload.startsWith(TELEGRAM_DEEP_LINK_PREFIX)) {
      const token = payload.slice(TELEGRAM_DEEP_LINK_PREFIX.length);
      const result = await consumeTelegramLinkToken(token, chatId);
      if (result.ok) {
        await sendMessage(chatId, `✅ <b>Telegram подключён.</b>\nАккаунт ${escapeHtml(result.user.name ?? result.user.username ?? 'пользователя')} успешно привязан.`);
        return;
      }

      console.warn(`[TelegramLink] /start link payload failed chatId=${chatId} reason=${result.reason}`);
      const errorText = result.reason === 'expired'
        ? '⌛️ Ссылка устарела. Откройте сайт и сгенерируйте новый QR-код.'
        : '❌ Не удалось подтвердить ссылку. Сгенерируйте новый QR-код в приложении.';
      await sendMessage(chatId, errorText);
      return;
    }

    console.info(`[TelegramLink] /start without link payload chatId=${chatId} payloadLength=${payload.length}`);
    await resetBotMenuState(chatId);
    await sendMessage(
      chatId,
      '👋 <b>Планировыч AI</b>\n\nВойдите в существующий аккаунт или создайте новый.',
      {
        inline_keyboard: [[
          TELEGRAM_AUTH_URL
            ? { text: '🔐 Войти', web_app: { url: TELEGRAM_AUTH_URL } }
            : { text: '🔐 Войти', callback_data: 'auth_login' },
          TELEGRAM_AUTH_URL
            ? { text: '✨ Создать аккаунт', web_app: { url: `${TELEGRAM_AUTH_URL}?mode=register` } }
            : { text: '✨ Создать аккаунт', callback_data: 'auth_register' }
        ]]
      }
    );
    return;
  }

  if (session?.mode === 'AWAITING_LINK_CREDENTIALS') {
    await handleLoginInput(chatId, descriptionText);
    return;
  }

  if (session && ['AWAITING_REGISTRATION_LOGIN', 'AWAITING_REGISTRATION_PASSWORD', 'AWAITING_REGISTRATION_NAME'].includes(session.mode)) {
    await promptRegistrationInWebApp(chatId);
    return;
  }

  if (!session?.userId) {
    await sendMessage(chatId, 'ℹ️ Нажмите <b>/start</b>, чтобы подключить аккаунт.');
    return;
  }

  if (isVoiceMessage) {
    await sendMessage(chatId, '🎤 Голосовое получено. Расшифровываю и отправляю в быстрые запросы ИИ...');
    let voiceCreditsSpentMilli = 0;

    try {
      const voiceAttachment = await loadTelegramAttachment(updateMessage);
      if (!voiceAttachment) {
        await sendMessage(chatId, '⚠️ Не удалось прочитать голосовое сообщение. Попробуйте ещё раз.', keyboardReplyMain);
        return;
      }

      const transcription = await aiAssistantService.transcribeAudio({
        userId: session.userId,
        fileName: voiceAttachment.name,
        mimeType: voiceAttachment.mimeType,
        contentBase64: voiceAttachment.contentBase64
      });
      const transcript = transcription.text;
      voiceCreditsSpentMilli = transcription.billing.creditsSpentMilli;

      // One conversation across Telegram, Mini App and the website.
      // In-memory chat state is not authoritative and is lost on server restarts.
      const history = (await aiAssistantService.listGeneralDialog({ userId: session.userId })).slice(-20);
      const owner = await prisma.user.findUnique({ where: { id: session.userId }, select: { timeZone: true } });
      const userTimeZone = owner?.timeZone || MOSCOW_TIMEZONE;
      const result = await aiAssistantService.askAiChat({
        userId: session.userId,
        question: transcript,
        history,
        model: 'gpt-6-luna',
        projectTitle: 'Личный проект',
        chatTitle: 'Быстрые запросы',
        userTimeZone,
        autoApplyTaskActions: true,
        autoApplyEconomicActions: true,
        requestId: `telegram-voice:${chatId}:${updateMessage.message_id ?? crypto.randomUUID()}`
      });
      const nextHistory: ChatMessage[] = [
        ...history,
        { role: 'user' as const, content: transcript },
        { role: 'assistant' as const, content: result.answer }
      ].slice(-20);
      quickAiHistoryByChatId.set(chatId, nextHistory);
      await aiAssistantService.appendGeneralDialogMessages({ userId: session.userId, messages: [
        { role: 'user', content: transcript }
      ] });
      await aiAssistantService.appendGeneralDialogAssistantMessage({
        userId: session.userId, content: result.answer, creditsSpentMilli: result.billing?.creditsSpentMilli ?? 0,
        taskProposalId: result.taskProposal?.id,
        economicProposals: result.economicProposals
      });

      const totalCreditsSpentMilli =
        voiceCreditsSpentMilli + (result.billing?.creditsSpentMilli ?? 0);
      voiceCreditsSpentMilli = totalCreditsSpentMilli;
      const formattedCredits = formatCreditsSpent(totalCreditsSpentMilli).replace(/ кредит(?:а|ов)?$/, '');
      const lines = [
        `🎤 <b>Расшифровка:</b> ${escapeHtml(transcript)}`,
        '',
        `🤖 <b>Ответ ИИ</b>\n\n${formatAiTextWithBold(result.answer)}`
      ];
      const taskChanges = formatTelegramTaskChanges(result.taskProposal);
      if (taskChanges.length) {
        lines.push('', '<b>Что изменил ИИ:</b>', ...taskChanges.map(change => `• ${escapeHtml(change)}`));
      } else if ((result.actionReports ?? []).length > 0) {
        lines.push('', '<b>Что изменил ИИ:</b>', ...(result.actionReports ?? []).map(report => `• ${escapeHtml(report)}`));
      }
      if (result.webSources?.length) lines.push('', '<b>Источники:</b>', ...result.webSources.map((source, index) => `${index + 1}. <a href="${escapeHtml(source.url)}">${escapeHtml(source.title)}</a>`));
      lines.push('', `<b>Потрачено кредитов:</b> ${escapeHtml(formattedCredits)}`);

      await setSession(chatId, { mode: 'GENERAL_AI_CHAT', activeTaskId: null });
      await sendMessage(chatId, lines.join('\n'), keyboardForGeneralAiReply(result));
      return;
    } catch (error) {
      const message = normalizeAiErrorMessage(error instanceof Error ? error.message : 'Не удалось обработать голосовое.');
      const billingSuffix = voiceCreditsSpentMilli > 0
        ? `\n\n<b>Потрачено кредитов:</b> ${escapeHtml(formatCreditsSpent(voiceCreditsSpentMilli).replace(/ кредит(?:а|ов)?$/, ''))}`
        : '';
      await sendMessage(chatId, `❌ ${escapeHtml(message)}${billingSuffix}`, keyboardReplyMain);
      return;
    }
  }

  if (descriptionText) {
    await setSession(chatId, { mode: 'GENERAL_AI_CHAT', activeTaskId: null });
  }

  if (session.mode === 'GENERAL_AI_CHAT' || descriptionText) {
    if (!descriptionText) {
      await sendMessage(chatId, '⚠️ Сообщение пустое. Напишите вопрос для ИИ.', keyboardReplyMain);
      return;
    }

    // One conversation across Telegram, Mini App and the website.
      // In-memory chat state is not authoritative and is lost on server restarts.
      const history = (await aiAssistantService.listGeneralDialog({ userId: session.userId })).slice(-20);
    const result = await aiAssistantService.askAiChat({
      userId: session.userId,
      question: descriptionText,
      history,
      model: 'gpt-6-luna',
      projectTitle: 'Личный проект',
      chatTitle: 'Быстрые запросы',
      autoApplyTaskActions: true,
      autoApplyEconomicActions: true,
      requestId: `telegram-text:${chatId}:${updateMessage.message_id ?? crypto.randomUUID()}`
    });
    const nextHistory: ChatMessage[] = [
      ...history,
      { role: 'user' as const, content: descriptionText },
      { role: 'assistant' as const, content: result.answer }
    ].slice(-20);
    quickAiHistoryByChatId.set(chatId, nextHistory);
    await aiAssistantService.appendGeneralDialogMessages({ userId: session.userId, messages: [
      { role: 'user', content: descriptionText }
    ] });
    await aiAssistantService.appendGeneralDialogAssistantMessage({
      userId: session.userId, content: result.answer, creditsSpentMilli: result.billing?.creditsSpentMilli ?? 0,
      taskProposalId: result.taskProposal?.id,
        economicProposals: result.economicProposals
    });

    const lines = [
      `🤖 <b>Ответ ИИ</b>\n\n${formatAiTextWithBold(result.answer)}`
    ];
    const taskChanges = formatTelegramTaskChanges(result.taskProposal);
    if (taskChanges.length) {
      lines.push('', '<b>Что изменил ИИ:</b>', ...taskChanges.map(change => `• ${escapeHtml(change)}`));
    } else if ((result.actionReports ?? []).length > 0) {
      lines.push('', '<b>Что изменил ИИ:</b>', ...(result.actionReports ?? []).map(report => `• ${escapeHtml(report)}`));
    }
    if (result.webSources?.length) lines.push('', '<b>Источники:</b>', ...result.webSources.map((source, index) => `${index + 1}. <a href="${escapeHtml(source.url)}">${escapeHtml(source.title)}</a>`));

    await sendMessage(chatId, lines.join('\n'), keyboardForGeneralAiReply(result));
    return;
  }

  if ((session.mode === 'AI_CHAT' || session.mode === 'AWAITING_AI_MESSAGE') && session.activeTaskId) {
    let attachment: ChatAttachment | undefined;
    if (updateMessage.document || (updateMessage.photo && updateMessage.photo.length > 0)) {
      try {
        const loaded = await loadTelegramAttachment(updateMessage);
        if (loaded) {
          attachment = loaded;
        }
      } catch (error) {
        const message = normalizeAiErrorMessage(error instanceof Error ? error.message : 'Не удалось обработать файл.');
        await sendMessage(chatId, `⚠️ ${escapeHtml(message)}`, keyboardBackTask(session.activeTaskId));
        return;
      }
    }

    const question = descriptionText;
    if (attachment && !question) {
      pendingAiAttachmentByChatId.set(chatId, attachment);
      await sendMessage(chatId, '📎 Файл получил. Теперь пришлите текстовый вопрос к ИИ по этой задаче.', keyboardBackTask(session.activeTaskId));
      return;
    }

    if (!attachment && pendingAiAttachmentByChatId.has(chatId)) {
      attachment = pendingAiAttachmentByChatId.get(chatId);
    }

    if (!question && !attachment) {
      await sendMessage(chatId, '⚠️ Сообщение пустое. Напишите вопрос ИИ или нажмите «Назад».', keyboardBackTask(session.activeTaskId));
      return;
    }

    const history = await aiAssistantService.listTaskDialogForContext({ userId: session.userId, taskId: session.activeTaskId });
    const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { timeZone: true } });
    const userMessage = attachment
      ? `${question || 'Пользователь отправил сообщение с вложением.'}\n\n📎 Файл: ${attachment.name}`
      : question;
    try {
      const result = await aiAssistantService.askTaskAssistant({
        userId: session.userId,
        taskId: session.activeTaskId,
        question: question || 'Пользователь отправил сообщение с вложением. Проанализируй содержимое файла и ответь по задаче.',
        history,
        mode: 'fast',
        autoApplyTaskActions: true,
        currentMessageId: `telegram-task:${chatId}:${updateMessage.message_id ?? crypto.randomUUID()}`,
        attachments: attachment ? [attachment] : [],
        userTimeZone: user?.timeZone || MOSCOW_TIMEZONE
      });

      await aiAssistantService.appendTaskDialogMessages({
        userId: session.userId,
        taskId: session.activeTaskId,
        messages: [{ role: 'user', content: userMessage }]
      });
      await aiAssistantService.appendTaskDialogAssistantMessage({
        userId: session.userId, taskId: session.activeTaskId,
        content: result.answer, creditsSpentMilli: result.billing?.creditsSpentMilli ?? 0,
        taskProposalId: result.taskProposal?.id
      });

      pendingAiAttachmentByChatId.delete(chatId);
      await setSession(chatId, { mode: 'AI_CHAT' });
      await sendMessage(
        chatId,
        [
          `🤖 <b>Ответ ИИ</b>\n\n${formatAiTextWithBold(result.answer)}`,
          ...(formatTelegramTaskChanges(result.taskProposal, user?.timeZone || MOSCOW_TIMEZONE).length
            ? ['', '<b>Что изменил ИИ:</b>', ...formatTelegramTaskChanges(result.taskProposal, user?.timeZone || MOSCOW_TIMEZONE).map(change => `• ${escapeHtml(change)}`)]
            : []),
          '', '✍️ Можете отправить следующее сообщение, чтобы продолжить диалог.'
        ].join('\n'),
        keyboardForAppliedAiProposal(result.taskProposal, session.activeTaskId)
      );
    } catch (error) {
      const message = normalizeAiErrorMessage(error instanceof Error ? error.message : 'Не удалось получить ответ ИИ.');
      await sendMessage(chatId, `❌ ${escapeHtml(message)}`, keyboardBackTask(session.activeTaskId));
    }
    return;
  }

  if (session.mode === 'VIEWING_TASK_LIST') {
    const selectedIndex = Number(descriptionText);
    const taskIds = listTaskIdsByChatId.get(chatId) ?? [];

    if (!Number.isInteger(selectedIndex) || selectedIndex < 1 || selectedIndex > taskIds.length) {
      await sendMessage(chatId, '⚠️ Введите корректный номер задачи из списка или нажмите «⬅️ Назад».', keyboardReplyMain);
      return;
    }

    const taskId = taskIds[selectedIndex - 1];
    const taskDetails = await getTaskDetailsText(taskId, session.userId, selectedIndex, 1);
    if (!taskDetails) {
      await sendMessage(chatId, '⚠️ Не удалось найти задачу. Обновите список через «📋 Посмотреть задачи».', keyboardReplyMain);
      return;
    }

    await sendMessage(chatId, taskDetails.text, keyboardTaskDetails(taskId, taskDetails.page, taskDetails.totalPages));
    await setSession(chatId, { mode: 'VIEWING_TASK_DETAILS', activeTaskId: taskId });
    return;
  }

  if (session.mode === 'VIEWING_TASK_DETAILS' && session.activeTaskId) {
    const selectedSubtaskIndex = Number(descriptionText);
    const subtaskDetails = await getSubtaskDetailsByIndex(session.activeTaskId, session.userId, selectedSubtaskIndex);

    if (!subtaskDetails) {
      await sendMessage(
        chatId,
        '⚠️ Введите корректный номер подзадачи из списка или нажмите «⬅️ Назад к списку».',
        keyboardTaskDetails(session.activeTaskId)
      );
      return;
    }

    await sendMessage(chatId, subtaskDetails.text, keyboardSubtaskDetails(subtaskDetails.subtaskId, session.activeTaskId));
    return;
  }

  if (session.mode === 'AWAITING_AI_TASK_PROMPT') {
    let attachment: ChatAttachment | undefined;

    if (updateMessage.document || (updateMessage.photo && updateMessage.photo.length > 0)) {
      try {
        const loaded = await loadTelegramAttachment(updateMessage);
        if (loaded) {
          attachment = loaded;
        }
      } catch (error) {
        const message = normalizeAiErrorMessage(error instanceof Error ? error.message : 'Не удалось обработать файл.');
        await sendMessage(chatId, `⚠️ ${escapeHtml(message)}`, keyboardReplyMain);
        return;
      }
    }

    const prompt = descriptionText;

    if (attachment && !prompt) {
      pendingAiAttachmentByChatId.set(chatId, attachment);
      await sendMessage(chatId, '📎 Файл получил. Теперь пришлите текстовое описание задачи, чтобы ИИ мог её сформировать.', keyboardReplyMain);
      return;
    }

    if (!attachment && pendingAiAttachmentByChatId.has(chatId)) {
      attachment = pendingAiAttachmentByChatId.get(chatId);
    }

    if (!prompt) {
      await sendMessage(chatId, '⚠️ Нужен текст с описанием задачи. Можно с файлом или без него.', keyboardReplyMain);
      return;
    }

    await createTaskFromPromptAndNotify(chatId, session.userId, prompt, attachment, undefined,
      `telegram-create:${chatId}:${updateMessage.message_id ?? crypto.randomUUID()}`);
    return;
  }

  await sendMessage(chatId, '⚠️ Сообщение пустое. Напишите вопрос для ИИ.', keyboardReplyMain);
};

const handleCallback = async (update: TelegramUpdate) => {
  const callback = update.callback_query;
  if (!callback?.data || !callback.message) return;

  const chatId = String(callback.message.chat.id);
  const messageId = callback.message.message_id;
  const data = callback.data;

  if (data === 'auth_login') {
    await setSession(chatId, { mode: 'AWAITING_LINK_CREDENTIALS', activeTaskId: null });
    await answerCallback(callback.id);
    await sendMessage(chatId, '🔐 Отправьте одним сообщением: <b>логин пароль</b>.\n\nПример:\n<code>ivan qwerty123</code>', keyboardReplyMain);
    return;
  }

  if (data === 'auth_register') {
    await answerCallback(callback.id);
    await promptRegistrationInWebApp(chatId);
    return;
  }

  if (data === 'noop') {
    await answerCallback(callback.id);
    return;
  }

  const parts = data.split(':');
  const action = parts[0];
  const taskId = parts[1];
  const value = parts[2];
  const session = await prisma.telegramSession.findUnique({ where: { chatId } });

  if (!session?.userId) {
    await answerCallback(callback.id, 'Сначала авторизуйтесь через /start');
    return;
  }
  const userId = session.userId;

  // Legacy AI-checkup approval callbacks are intentionally disabled.
  // All selection and approval now happens inside the application's chip.
  if (action === 'ckap' || action === 'ckrj') {
    await answerCallback(callback.id, 'Откройте ИИ-чекап в приложении для выбора изменений');
    return;
  }

  if (action === 'tgpa' || action === 'tgpr') {
    // Callback data carries only a proposal identifier, never authority.
    // Telegram session AND owner's linked bot chat must match.
    const owner = await prisma.user.findFirst({
      where: { id: userId, telegramChatId: chatId }, select: { id: true }
    });
    if (!owner || !taskId || taskId.length > 50 || !/^[a-zA-Z0-9_-]+$/.test(taskId)) {
      await answerCallback(callback.id, 'Предложение недоступно');
      return;
    }
    try {
      const existing = await prisma.aiTaskProposal.findFirst({
        where: { id: taskId, userId, source: 'telegram_assistant' },
        select: { id: true, status: true, requestId: true }
      });
      if (!existing) {
        await answerCallback(callback.id, 'Предложение не найдено');
        return;
      }
      const event = await prisma.telegramAiInboxEvent.findFirst({
        where: { id: existing.requestId, userId },
        select: { policyId: true }
      });
      if (!event) {
        await answerCallback(callback.id, 'Переписка недоступна');
        return;
      }
      const outcome = existing.status === 'PENDING'
        ? action === 'tgpa' ? await applyTaskProposal(userId, taskId)
          : await rejectTaskProposal(userId, taskId)
        : await getTaskProposal(userId, taskId);
      await answerCallback(callback.id,
        outcome.status === 'APPLIED' ? 'Задачи созданы' :
        outcome.status === 'REJECTED' ? 'Предложение отклонено' :
        outcome.status === 'PENDING' ? 'Решение не применено' :
        'Статус: ' + outcome.status);
      // The old callback buttons may also exist on a second device. The
      // compare-and-swap in applyTaskProposal/rejectTaskProposal prevents replay.
      await telegramRequest('editMessageReplyMarkup', {
        chat_id: chatId, message_id: messageId,
        reply_markup: telegramAssistantProposalKeyboard(taskId, event.policyId, outcome.status === 'PENDING')
      });
    } catch (error) {
      console.error('[Telegram] task proposal callback failed', error);
      await answerCallback(callback.id, 'Не удалось выполнить действие');
    }
    return;
  }

  if (action === 'aiundo') {
    // Telegram callback payloads are not an authentication credential. Only
    // the account linked to this private bot chat can reverse its own proposal.
    const owner = await prisma.user.findFirst({
      where: { id: userId, telegramChatId: chatId }, select: { id: true }
    });
    if (!owner || !taskId || taskId.length > 50 || !/^[a-zA-Z0-9_-]+$/.test(taskId)) {
      await answerCallback(callback.id, 'Недоступно для этого чата');
      return;
    }
    try {
      const existing = await getTaskProposal(userId, taskId);
      if (!['telegram_bot', 'telegram_bot_task'].includes(existing.source)) {
        await answerCallback(callback.id, 'Эту карточку нельзя отменить через бота');
        return;
      }
      if (existing.status === 'UNDONE') {
        await answerCallback(callback.id, 'Изменения уже отменены');
        await telegramRequest('editMessageReplyMarkup', {
          chat_id: chatId, message_id: messageId,
          reply_markup: telegramAiActionKeyboard(null, buildMiniAppQuickAiUrl())
        });
        return;
      }
      if (existing.status !== 'APPLIED') {
        await answerCallback(callback.id, 'Это изменение не было применено');
        return;
      }
      const outcome = await undoTaskProposal(userId, taskId);
      if (outcome.status !== 'UNDONE') {
        await answerCallback(callback.id, outcome.error || 'Не удалось вернуть изменения');
        return;
      }
      await answerCallback(callback.id, 'Изменения отменены');
      await telegramRequest('editMessageReplyMarkup', {
        chat_id: chatId, message_id: messageId,
        reply_markup: telegramAiActionKeyboard(null, buildMiniAppQuickAiUrl())
      });
      await sendMessage(chatId, '↩️ <b>Изменения ИИ отменены.</b> Они также отмечены как отменённые в карточке в приложении.');
    } catch (error) {
      console.error('[Telegram] AI undo callback failed', error);
      await answerCallback(callback.id, 'Не удалось отменить изменения');
    }
    return;
  }

  if (!taskId && action !== 'noop' && action !== 'backlist') {
    await answerCallback(callback.id, 'Некорректные данные');
    return;
  }
  const resolvedTaskId = taskId as string;

  if (action === 'backlist') {
    await setSession(chatId, { mode: 'VIEWING_TASK_LIST', activeTaskId: null });
    const listParts = await buildTaskListTextParts(userId, chatId);
    await answerCallback(callback.id);
    await editMessage(chatId, messageId, listParts[0]);
    for (const extraPart of listParts.slice(1)) {
      await sendMessage(chatId, extraPart, keyboardReplyMain);
    }
    return;
  }

  if (action === 'snooze') {
    await answerCallback(callback.id);
    await editMessage(chatId, messageId, '⏳ <b>На сколько отложить задачу?</b>', keyboardSnooze(resolvedTaskId));
    return;
  }

  if (action === 'snooze_set') {
    const minutes = Number(value);
    const task = await prisma.task.findFirst({ where: { id: resolvedTaskId, userId } });
    if (!task) {
      await answerCallback(callback.id, 'Задача не найдена');
      return;
    }

    if (task.aiMonitoringEnabled || (task.parentTaskId && await prisma.task.findFirst({
      where: { id: task.parentTaskId, aiMonitoringEnabled: true }, select: { id: true }
    }))) {
      await answerCallback(callback.id, 'Время задачи управляется триггерами автомониторинга');
      return;
    }
    const baseTime = task.dueDate && task.dueDate.getTime() > Date.now() ? task.dueDate : new Date();
    const dueDate = new Date(baseTime.getTime() + minutes * 60_000);

    await prisma.task.update({
      where: { id: task.id },
      data: { dueDate, telegramNotifiedAt: null }
    });
    await refreshMonitoringAfterExternalWrite([task.id]);

    await answerCallback(callback.id, `Отложено на ${minutes} мин`);
    await editMessage(chatId, messageId, `✅ <b>Готово.</b>\nЗадача отложена на <b>${minutes} мин</b>.\nНовый дедлайн: <b>${formatDate(dueDate)}</b>`, keyboardMain(task.id));
    return;
  }

  if (action === 'snooze_subtask') {
    const subtask = await prisma.task.findFirst({
      where: { id: resolvedTaskId, userId, parentTaskId: { not: null } },
      select: { id: true, parentTaskId: true,dueDate:true }
    });
    if (!subtask?.parentTaskId) {
      await answerCallback(callback.id, 'Подзадача не найдена');
      return;
    }

    await answerCallback(callback.id);
    await editMessage(chatId, messageId, '⏳ <b>На сколько перенести подзадачу?</b>', keyboardSubtaskSnooze(resolvedTaskId, subtask.parentTaskId));
    return;
  }

  if (action === 'snooze_set_subtask') {
    const minutes = Number(parts[2]);
    if (!Number.isFinite(minutes)) {
      await answerCallback(callback.id, 'Некорректные данные');
      return;
    }

    const subtask = await prisma.task.findFirst({
      where: { id: resolvedTaskId, userId, parentTaskId: { not: null } },
      select: { id: true, parentTaskId: true, dueDate: true }
    });
    if (!subtask?.parentTaskId) {
      await answerCallback(callback.id, 'Подзадача не найдена');
      return;
    }

    if (await prisma.task.findFirst({ where: { id: subtask.parentTaskId, aiMonitoringEnabled: true }, select: { id: true } })) {
      await answerCallback(callback.id, 'Время подзадачи управляется триггерами');
      return;
    }
    const baseTime = subtask.dueDate && subtask.dueDate.getTime() > Date.now() ? subtask.dueDate : new Date();
    const dueDate = new Date(baseTime.getTime() + minutes * 60_000);
    await prisma.task.update({
      where: { id: subtask.id },
      data: { dueDate, telegramNotifiedAt: null }
    });
    await refreshMonitoringAfterExternalWrite([subtask.id]);

    await answerCallback(callback.id, `Перенесено на ${minutes} мин`);
    await editMessage(
      chatId,
      messageId,
      `✅ <b>Готово.</b>\nПодзадача перенесена на <b>${minutes} мин</b>.\nНовый дедлайн: <b>${formatDate(dueDate)}</b>`,
      keyboardSubtaskDetails(subtask.id, subtask.parentTaskId)
    );
    return;
  }


  if (action === 'habit_back') {
    const habit = await prisma.habit.findFirst({ where: { id: resolvedTaskId, userId, isArchived: false, isAutoCompleted: false } });
    await answerCallback(callback.id);
    await editMessage(
      chatId,
      messageId,
      habit ? `🔔 <b>Напоминание о привычке</b>

${escapeHtml(habit.icon || '✨')} <b>${escapeHtml(habit.name)}</b>` : '⚠️ <b>Привычка не найдена.</b>',
      habit ? keyboardHabitReminder(habit.id) : undefined
    );
    return;
  }

  if (action === 'snooze_habit') {
    const habit = await prisma.habit.findFirst({ where: { id: resolvedTaskId, userId, isArchived: false, isAutoCompleted: false }, select: { id: true } });
    if (!habit) {
      await answerCallback(callback.id, 'Привычка не найдена');
      return;
    }
    await answerCallback(callback.id);
    await editMessage(chatId, messageId, '⏳ <b>На сколько перенести привычку?</b>', keyboardHabitSnooze(resolvedTaskId));
    return;
  }

  if (action === 'snooze_set_habit') {
    const minutes = Number(value);
    if (!Number.isFinite(minutes)) {
      await answerCallback(callback.id, 'Некорректные данные');
      return;
    }
    const habit = await prisma.habit.findFirst({ where: { id: resolvedTaskId, userId, isArchived: false, isAutoCompleted: false }, select: { id: true } });
    if (!habit) {
      await answerCallback(callback.id, 'Привычка не найдена');
      return;
    }
    const reminderSnoozedUntil = new Date(Date.now() + minutes * 60_000);
    await prisma.habit.update({
      where: { id: habit.id },
      data: { reminderSnoozedUntil, lastReminderNotifiedKey: null }
    });
    await answerCallback(callback.id, `Перенесено на ${minutes} мин`);
    await editMessage(chatId, messageId, `✅ <b>Готово.</b>
Привычка перенесена на <b>${minutes} мин</b>.`, keyboardHabitReminder(habit.id));
    return;
  }

  if (action === 'done_habit') {
    const habit = await prisma.habit.findFirst({
      where: { id: resolvedTaskId, userId, isArchived: false, isAutoCompleted: false },
      include: { user: { select: { timeZone: true } } }
    });
    if (!habit) {
      await answerCallback(callback.id, 'Привычка не найдена');
      return;
    }
    const dateKey = dateKeyInTimeZone(new Date(), habit.user.timeZone);
    await prisma.habitCompletion.create({
      data: {
        habit: { connect: { id: habit.id } },
        user: { connect: { id: userId } },
        amount: 1,
        dateKey,
        completedAt: new Date(),
        targetAtCompletion: habit.targetCount,
        recurrenceSnapshot: {
          recurrenceType: habit.recurrenceType,
          intervalDays: habit.intervalDays,
          weekdays: habit.weekdays,
          reminderTime: habit.reminderTime,
          reminderTimes: normalizeHabitReminderTimes(habit.reminderTimes, habit.reminderTime),
          durationMode: habit.durationMode,
          endDate: habit.endDate?.toISOString() ?? null,
          totalRepeatTarget: habit.totalRepeatTarget
        }
      }
    });
    await prisma.habit.update({ where: { id: habit.id }, data: { reminderSnoozedUntil: null } });
    await answerCallback(callback.id, 'Привычка выполнена');
    await editMessage(chatId, messageId, `✅ <b>Привычка выполнена.</b>
${escapeHtml(habit.icon || '✨')} ${escapeHtml(habit.name)}`);
    return;
  }

  if (action === 'done') {
    const completed = await prisma.$transaction(async (tx) => {
      const parentTask = await tx.task.findFirst({
        where: { id: resolvedTaskId, userId },
        select: { id: true, parentTaskId: true, taskType:true,status:true,dueDate:true }
      });
      if (!parentTask) return null;
      const completedDueDates:(Date|null)[]=[parentTask.dueDate];

      await tx.task.update({
        where: { id: parentTask.id },
        data: { status: 'DONE', telegramNotifiedAt: null }
      });

      let childCount = 0;
      if (!parentTask.parentTaskId) {
        const children=await tx.task.findMany({where:{parentTaskId:parentTask.id,userId,status:{not:'DONE'}},select:{dueDate:true}});
        completedDueDates.push(...children.map(child=>child.dueDate));
        const result = await tx.task.updateMany({
          where: { parentTaskId: parentTask.id, userId, status: { not: 'DONE' } },
          data: { status: 'DONE', telegramNotifiedAt: null }
        });
        childCount = result.count;
      }
      if(parentTask.taskType==='TASK'&&parentTask.status!=='DONE')await grantTaskCompletionRewards(tx,userId,completedDueDates);
      return { taskId: parentTask.id, childCount };
    });
    if (completed) {
      await prisma.taskMonitoringTrigger.updateMany({
        where: { taskId: completed.taskId, state: { in: ['pending', 'fired'] } },
        data: { state: 'cancelled' }
      });
      if (completed.childCount > 0) {
        await rescheduleMonitoringTree(prisma, completed.taskId);
        signalTaskMonitoringWakeup();
      } else {
        await refreshMonitoringAfterExternalWrite([completed.taskId]);
      }
    }
    if (completed) console.info('[Task] status mutation', { source: 'telegram:callback', userId, taskId: completed.taskId, afterStatus: 'DONE', childrenCompleted: completed.childCount });
    await answerCallback(callback.id, 'Задача закрыта');
    await editMessage(chatId, messageId, '✅ <b>Задача выполнена и закрыта.</b> Отличная работа!');
    return;
  }

  if (action === 'delete') {
    const deleted = await prisma.task.deleteMany({
      where: { id: resolvedTaskId, userId }
    });
    if (deleted.count) {
      await cancelMonitoringSource(prisma, resolvedTaskId);
      signalTaskMonitoringWakeup();
    }
    await answerCallback(callback.id, deleted.count ? 'Задача удалена' : 'Задача не найдена');
    await setSession(chatId, { mode: 'IDLE', activeTaskId: null });
    await editMessage(chatId, messageId, deleted.count ? '🗑 <b>Задача удалена.</b>' : '⚠️ <b>Задача не найдена.</b>');
    return;
  }

  if (action === 'done_subtask') {
    const subtask = await prisma.task.findFirst({
      where: { id: resolvedTaskId, userId, parentTaskId: { not: null } },
      select: { id: true, parentTaskId: true, dueDate: true }
    });
    if (!subtask?.parentTaskId) {
      await answerCallback(callback.id, 'Подзадача не найдена');
      return;
    }

    const parentTaskId = subtask.parentTaskId;
    const updated = await prisma.$transaction(async tx => {
      const result = await tx.task.updateMany({
        where: { id: resolvedTaskId, userId, parentTaskId, status: { not: 'DONE' } },
        data: { status: 'DONE', telegramNotifiedAt: null }
      });
      if (result.count) {
        await grantTaskCompletionRewards(tx,userId,[subtask.dueDate]);
        const root = await tx.task.findFirst({
          where: { id: parentTaskId, userId, aiMonitoringEnabled: true,
            parentTaskId: null, collaborationId: null, status: { not: 'DONE' }, taskType: 'TASK' },
          select: { id: true }
        });
        if (root) {
          const changed = await tx.task.findUniqueOrThrow({
            where: { id: resolvedTaskId }, select: { updatedAt: true }
          });
          await tx.taskMonitoringRun.createMany({
            data: [{
              taskId: root.id, userId, sourceTaskId: resolvedTaskId,
              eventKey: 'subtask-completed:' + resolvedTaskId + ':' + changed.updatedAt.toISOString(),
              kind: 'subtask_completed', state: 'scheduled', dueAt: new Date()
            }], skipDuplicates: true
          });
        }
      }
      return result;
    });
    if (updated.count) await refreshMonitoringAfterExternalWrite([resolvedTaskId]);
    if (updated.count) console.info('[Task] status mutation', { source: 'telegram:callback', userId, taskId: resolvedTaskId, parentTaskId: subtask.parentTaskId, afterStatus: 'DONE' });
    await answerCallback(callback.id, updated.count ? 'Подзадача закрыта' : 'Подзадача не найдена');
    await editMessage(
      chatId,
      messageId,
      updated.count ? '✅ <b>Подзадача закрыта.</b>' : '⚠️ <b>Подзадача не найдена.</b>',
      keyboardBackTask(subtask.parentTaskId)
    );
    return;
  }

  if (action === 'delete_subtask') {
    const subtask = await prisma.task.findFirst({
      where: { id: resolvedTaskId, userId, parentTaskId: { not: null } },
      select: { id: true, parentTaskId: true }
    });
    if (!subtask?.parentTaskId) {
      await answerCallback(callback.id, 'Подзадача не найдена');
      return;
    }

    const deleted = await prisma.task.deleteMany({
      where: { id: resolvedTaskId, userId, parentTaskId: subtask.parentTaskId }
    });
    await answerCallback(callback.id, deleted.count ? 'Подзадача удалена' : 'Подзадача не найдена');
    await editMessage(
      chatId,
      messageId,
      deleted.count ? '🗑 <b>Подзадача удалена.</b>' : '⚠️ <b>Подзадача не найдена.</b>',
      keyboardBackTask(subtask.parentTaskId)
    );
    return;
  }

  if (action === 'subtasks_page') {
    const page = Number(value);
    const taskIds = listTaskIdsByChatId.get(chatId) ?? [];
    const index = taskIds.findIndex((id) => id === resolvedTaskId);
    const details = await getTaskDetailsText(resolvedTaskId, userId, index >= 0 ? index + 1 : undefined, Number.isFinite(page) ? page : 1);

    await answerCallback(callback.id);
    if (!details) {
      await editMessage(chatId, messageId, '⚠️ Не удалось открыть задачу. Обновите список через «📋 Посмотреть задачи».', keyboardReplyMain);
      return;
    }

    await editMessage(chatId, messageId, details.text, keyboardTaskDetails(resolvedTaskId, details.page, details.totalPages));
    await setSession(chatId, { mode: 'VIEWING_TASK_DETAILS', activeTaskId: resolvedTaskId });
    return;
  }

  if (action === 'opensubtask') {
    const subtask = await prisma.task.findFirst({
      where: { id: resolvedTaskId, userId, parentTaskId: { not: null } },
      select: { parentTaskId: true }
    });
    if (!subtask?.parentTaskId) {
      await answerCallback(callback.id, 'Подзадача не найдена');
      return;
    }

    const parentTask = await prisma.task.findFirst({
      where: { id: subtask.parentTaskId, userId, parentTaskId: null },
      include: { subtasks: { orderBy: { createdAt: 'asc' } } }
    });

    await answerCallback(callback.id);
    if (!parentTask) {
      await editMessage(chatId, messageId, '⚠️ Родительская задача не найдена.', keyboardReplyMain);
      return;
    }

    const sortedSubtasks = sortSubtasksByStatusAndDeadline(parentTask.subtasks);
    const subtaskIndex = sortedSubtasks.findIndex((item) => item.id === resolvedTaskId);
    if (subtaskIndex < 0) {
      await editMessage(chatId, messageId, '⚠️ Подзадача не найдена.', keyboardBackTask(subtask.parentTaskId));
      return;
    }

    const subtaskDetails = await getSubtaskDetailsByIndex(subtask.parentTaskId, userId, subtaskIndex + 1);
    if (!subtaskDetails) {
      await editMessage(chatId, messageId, '⚠️ Подзадача не найдена.', keyboardBackTask(subtask.parentTaskId));
      return;
    }

    await editMessage(chatId, messageId, subtaskDetails.text, keyboardSubtaskDetails(subtaskDetails.subtaskId, subtask.parentTaskId));
    return;
  }

  if (action === 'backtask') {
    await setSession(chatId, { mode: 'VIEWING_TASK_DETAILS', activeTaskId: resolvedTaskId });
    const taskIds = listTaskIdsByChatId.get(chatId) ?? [];
    const index = taskIds.findIndex((id) => id === resolvedTaskId);
    const details = await getTaskDetailsText(resolvedTaskId, userId, index >= 0 ? index + 1 : undefined, 1);
    await answerCallback(callback.id);
    if (details) {
      await editMessage(chatId, messageId, details.text, keyboardTaskDetails(resolvedTaskId, details.page, details.totalPages));
    } else {
      await editMessage(chatId, messageId, '⬅️ Возврат в меню уведомления.', keyboardTaskDetails(resolvedTaskId));
    }
  }
};

type AdminBroadcastImage = {
  fileName: string;
  mimeType: string;
  contentBase64: string;
};

const sendAdminBroadcastPhoto = async (chatId: string, image: AdminBroadcastImage, caption?: string) => {
  if (!isEnabled()) return false;
  const bytes = Buffer.from(image.contentBase64, 'base64');
  const form = new FormData();
  form.append('chat_id', chatId);
  form.append('photo', new Blob([bytes], { type: image.mimeType }), image.fileName || 'broadcast-image.jpg');
  if (caption) {
    form.append('caption', caption);
    form.append('parse_mode', 'HTML');
  }
  const response = await telegramFetch(`${TELEGRAM_API}/bot${BOT_TOKEN}/sendPhoto`, { method: 'POST', body: form });
  if (!response.ok) {
    const text = await response.text();
    console.error('[Telegram] broadcast photo error', { chatId, status: response.status, text: text.slice(0, 500) });
    return false;
  }
  return true;
};

const sendAdminBroadcastText = async (chatId: string, rawText: string) => {
  const normalized = rawText.trim();
  if (!normalized) return true;
  const safeLines = normalized.split('\n').flatMap((line) => {
    if (line.length <= SAFE_MAX_MESSAGE_LENGTH) return [line];
    const chunks: string[] = [];
    for (let offset = 0; offset < line.length; offset += SAFE_MAX_MESSAGE_LENGTH) chunks.push(line.slice(offset, offset + SAFE_MAX_MESSAGE_LENGTH));
    return chunks;
  });
  const chunks = splitTextByLimit(safeLines, SAFE_MAX_MESSAGE_LENGTH);
  for (const chunk of chunks) {
    const sent = await sendMessage(chatId, formatAiTextWithBold(chunk), keyboardReplyMain);
    if (!sent) return false;
  }
  return true;
};

const sendAdminBroadcast = async (chatId: string, input: { text?: string; image?: AdminBroadcastImage | null }) => {
  const rawText = input.text?.trim() ?? '';
  if (!rawText && !input.image) return false;

  if (input.image) {
    const caption = rawText && rawText.length <= 900 ? formatAiTextWithBold(rawText) : undefined;
    const photoSent = await sendAdminBroadcastPhoto(chatId, input.image, caption);
    if (!photoSent) return false;
    if (!caption && rawText) return sendAdminBroadcastText(chatId, rawText);
    return true;
  }

  return sendAdminBroadcastText(chatId, rawText);
};

export const telegramService = {
  isEnabled,
  createTelegramLinkToken,
  sendAdminBroadcast,
  async sendEconomicRepeat(chatId: string, title: string) {
    return sendMessage(chatId, 'Повтор операции <b>' + escapeHtml(title) + '</b>. Подробности в чипе.', { inline_keyboard: [[{ text: 'Открыть чип', web_app: { url: buildMiniAppQuickAiUrl() } }]] });
  },
  /**
   * One message per existing private chat. The durable outreach worker owns
   * deduplication; this function only performs the Telegram send once.
   */
  async sendEmailVerificationOutreach(chatId: string, hasEmail: boolean): Promise<boolean> {
    if (!/^[1-9][0-9]{0,19}$/.test(chatId) || !isEnabled()) return false;
    const introduction = hasEmail
      ? 'В вашем аккаунте уже указан адрес почты, но его нужно подтвердить (или подтвердить новый адрес, если вы его меняли).'
      : 'В вашем аккаунте пока нет подтверждённого адреса почты. Укажите его, чтобы защитить доступ к Планировычу.';
    const message = [
      '✉️ <b>Планировыч AI: подтвердите почту</b>',
      '',
      introduction,
      '',
      '<b>Как это сделать:</b>',
      '1. Нажмите «Открыть Планировыч» под этим сообщением и войдите в свой аккаунт.',
      '2. Откройте ⚙️ Настройки → «Аккаунт» (в Telegram Mini App) или «Настройки аккаунта» (на сайте).',
      '3. В разделе электронной почты укажите адрес, если его ещё нет, или проверьте указанный.',
      '4. Нажмите «Сохранить email и подтвердить» либо отправьте письмо подтверждения повторно.',
      '5. Откройте полученное письмо: введите шестизначный код в Планировыче или перейдите по ссылке активации.',
      '',
      'После подтверждения в настройках появится отметка «Почта подтверждена».',
      'Если письмо не видно, проверьте папку «Спам». Никому не сообщайте код или пароль, в том числе в этот чат.',
      '',
      'https://planirovych.ru'
    ].join('\n');
    const miniAppUrl = MINI_APP_URL.startsWith('https://')
      ? MINI_APP_URL
      : 'https://planirovych.ru/miniapp';
    return sendMessage(chatId, message, {
      inline_keyboard: [[{ text: '📱 Открыть Планировыч', web_app: { url: miniAppUrl } }]]
    });
  },
  async completeWebLogin(chatId: string, user: { id: string; name: string | null; username: string | null }, isNewAccount = false) {
    await prisma.$transaction(async (tx) => {
      await tx.user.updateMany({ where: { telegramChatId: chatId, id: { not: user.id } }, data: { telegramChatId: null, telegramLinkedAt: null } });
      await tx.user.update({ where: { id: user.id }, data: { telegramChatId: chatId, telegramLinkedAt: new Date() } });
      await tx.telegramSession.upsert({
        where: { chatId },
        update: { userId: user.id, mode: 'IDLE', activeTaskId: null, registrationLogin: null, registrationPasswordHash: null },
        create: { chatId, userId: user.id, mode: 'IDLE' }
      });
    });
    listTaskIdsByChatId.delete(chatId);
    pendingAiAttachmentByChatId.delete(chatId);
    quickAiHistoryByChatId.delete(chatId);
    await sendMessage(
      chatId,
      `✅ <b>${isNewAccount ? 'Аккаунт создан.' : 'Аккаунт подключён.'}</b>\nДобро пожаловать, ${escapeHtml(user.name ?? user.username ?? '')}! Теперь логин и пароль не нужно отправлять сообщением.`,
      keyboardReplyMain
    );
  },
  isWebhookConfigured() {
    return isTelegramWebhookSecretConfigured(WEBHOOK_SECRET);
  },
  isWebhookAuthorized(headers: Record<string, unknown>) {
    return isTelegramWebhookSecretValid(WEBHOOK_SECRET, headers['x-telegram-bot-api-secret-token']);
  },
  async processWebhookUpdate(update: TelegramUpdate) {
    if (!isEnabled()) return;
    try {
      console.info(`[Telegram] processing update hasMessage=${Boolean(update.message)} hasCallback=${Boolean(update.callback_query)}`);
      if (update.callback_query) {
        await handleCallback(update);
        return;
      }

      if (update.message) {
        await handleIncomingMessage(update.message);
        return;
      }

      console.info('[Telegram] ignored update without message/callback_query');
    } catch (error) {
      console.error('[Telegram] Failed to process update', error);
      throw error;
    }
  },
  async notifyShiningTasks() {
    const now = new Date();
    // Reminders are an independent timeline type. They fire at their scheduled
    // instant, not at a task deadline, and appear exactly once per due date.
    const scheduledReminders = await prisma.task.findMany({
      where: {
        taskType: 'REMINDER', status: { not: 'DONE' },
        dueDate: { not: null, lte: now }, parentTaskId: null
      },
      select: {
        id: true, title: true, userId: true, dueDate: true,
        telegramNotifiedAt: true,isRecurring:true,recurrenceJson:true,recurrenceUntil:true,
        user: { select: { telegramChatId: true } }
      }
    });
    const existingReminderNotifications = await findExistingSystemNotificationKeys(prisma,
      scheduledReminders.filter(reminder => reminder.dueDate !== null)
        .map(reminder => 'reminder:' + reminder.id + ':' + reminder.dueDate!.toISOString()));
    for (const reminder of scheduledReminders) {
      if (!reminder.dueDate) continue;
      const content = `Напоминание: ${reminder.title}`;
      const eventKey = `reminder:${reminder.id}:${reminder.dueDate.toISOString()}`;
      await createSystemNotificationUnlessExists(prisma, existingReminderNotifications,
        { userId: reminder.userId, taskId: reminder.id, eventKey, content });
      const advance=async()=>{
        if(!reminder.isRecurring||!reminder.dueDate)return;
        const rule=reminder.recurrenceJson as Parameters<typeof computeNextRecurringDueDate>[0]|null;
        if(!rule)return;
        try{const next=computeNextRecurringDueDate({...rule,until:reminder.recurrenceUntil?.toISOString()??rule.until},now);
          await prisma.task.updateMany({where:{id:reminder.id,dueDate:reminder.dueDate,isRecurring:true,status:{not:'DONE'}},data:next?{dueDate:next,telegramNotifiedAt:null}:{status:'DONE',telegramNotifiedAt:null}});
        }catch(error){console.warn('[Reminder] invalid recurrence',reminder.id,error);}
      };
      if (!isEnabled() || !reminder.user.telegramChatId) {await advance();continue;}
      if(reminder.telegramNotifiedAt){if(now.getTime()-reminder.telegramNotifiedAt.getTime()>120000)await advance();continue;}
      // Atomic claim prevents two active scheduler replicas from sending twice.
      const claimed = await prisma.task.updateMany({
        where: { id: reminder.id, userId: reminder.userId, taskType: 'REMINDER',
          dueDate: reminder.dueDate, telegramNotifiedAt: null },
        data: { telegramNotifiedAt: now }
      });
      if (!claimed.count) continue;
      try {
        const sent = await sendMessage(reminder.user.telegramChatId, escapeHtml(content));
        if (!sent) throw new Error('Telegram API did not accept reminder');
        await advance();
      } catch (error) {
        console.error('[Telegram] reminder delivery failed', { reminderId: reminder.id, error });
        await prisma.task.updateMany({
          where: { id: reminder.id, telegramNotifiedAt: now },
          data: { telegramNotifiedAt: null }
        });
      }
    }

    // The timing logic below caps upcoming notifications at 180 minutes.
    // Do not hydrate every distant-future task and its relations on each tick:
    // in production this previously caused ~1,400 SELECT:Task calls per cycle.
    // Overdue items remain included, preserving their one-off event keys.
    const latestNotifiableDueDate = new Date(now.getTime() + MAX_SHINE_WINDOW_MINUTES * 60_000);
    const tasks = await prisma.task.findMany({
      where: {
        taskType: { not: 'REMINDER' },
        aiMonitoringEnabled: false,
        AND: [{ OR: [{ parentTaskId: null }, { parentTask: { aiMonitoringEnabled: false } }] }],
        dueDate: { not: null, lte: latestNotifiableDueDate },
        OR: [
          { status: { not: 'DONE' }, notifyBeforeMinutes: { not: null } },
          { collaborationId: { not: null }, parentTaskId: null }
        ]
      },
      select: {
        id: true,
        title: true,
        parentTaskId: true,
        taskType: true,
        dueDate: true,
        notifyBeforeMinutes: true,
        telegramNotifiedAt: true,
        userId: true,
        status: true,
        user: { select: { telegramChatId: true } },
        collaboration: {
          select: {
            members: {
              where: { isHidden: false },
              select: {
                id: true,
                userId: true,
                statusOverride: true,
                notifyBeforeMinutes: true,
                telegramNotifiedAt: true,
                user: { select: { telegramChatId: true } }
              }
            }
          }
        }
      }
    });

    // A task's overdue eventKey is stable until its due date changes. Fetch all
    // existing keys once instead of retrying hundreds of duplicate INSERTs
    // every minute. The Telegram delivery path below stays unchanged.
    const candidateTaskEventKeys = tasks.flatMap(task => {
      const sharedRoot = Boolean(task.collaboration && !task.parentTaskId);
      const recipients = sharedRoot && task.collaboration
        ? task.collaboration.members.map(member => ({
            userId: member.userId,
            status: member.statusOverride ?? task.status,
            notifyBeforeMinutes: member.notifyBeforeMinutes
          }))
        : [{ userId: task.userId, status: task.status, notifyBeforeMinutes: task.notifyBeforeMinutes }];
      const dueAtMs = task.dueDate?.getTime() ?? 0;
      const dueKey = task.dueDate?.toISOString() ?? 'no-date';
      return recipients.flatMap(recipient => {
        if (recipient.status === 'DONE' || recipient.notifyBeforeMinutes === null) return [];
        const { notificationKind } = taskNotificationTiming(
          dueAtMs, now.getTime(), recipient.notifyBeforeMinutes, MAX_SHINE_WINDOW_MINUTES
        );
        return notificationKind
          ? [taskSystemNotificationEventKey(task.id, dueKey, recipient.userId, sharedRoot, notificationKind)]
          : [];
      });
    });
    const existingTaskNotifications = await findExistingSystemNotificationKeys(prisma, candidateTaskEventKeys);

    for (const task of tasks) {
      const sharedRoot = Boolean(task.collaboration && !task.parentTaskId);
      const recipients = sharedRoot && task.collaboration
        ? task.collaboration.members.map((member) => ({
            memberId: member.id,
            userId: member.userId,
            status: member.statusOverride ?? task.status,
            notifyBeforeMinutes: member.notifyBeforeMinutes,
            telegramNotifiedAt: member.telegramNotifiedAt,
            telegramChatId: member.user.telegramChatId
          }))
        : [{
            memberId: null as string | null,
            userId: task.userId,
            status: task.status,
            notifyBeforeMinutes: task.notifyBeforeMinutes,
            telegramNotifiedAt: task.telegramNotifiedAt,
            telegramChatId: task.user.telegramChatId
          }];

      for (const recipient of recipients) {
        if (recipient.status === 'DONE' || recipient.notifyBeforeMinutes === null) continue;

        const { diffMs, isShining, notificationKind } = taskNotificationTiming(
          task.dueDate?.getTime() ?? 0, now.getTime(), recipient.notifyBeforeMinutes, MAX_SHINE_WINDOW_MINUTES
        );
        if (notificationKind) {
          const dueKey = task.dueDate?.toISOString() ?? 'no-date';
          const totalMinutes = Math.max(1, Math.ceil(diffMs / 60_000));
          const timeLeft = totalMinutes < 60
            ? `${totalMinutes} мин.`
            : `${Math.floor(totalMinutes / 60)} ч.${totalMinutes % 60 ? ` ${totalMinutes % 60} мин.` : ''}`;
          const content = task.taskType === 'EVENT'
            ? (diffMs > 0 ? `Событие «${task.title}» через ${timeLeft}` : `Событие «${task.title}» начинается сейчас`)
            : notificationKind === 'overdue'
            ? `⏰Напоминание о задаче «${task.title}»`
            : `⏰ До дедлайна задачи «${task.title}» осталось ${timeLeft}`;
          await createSystemNotificationUnlessExists(prisma, existingTaskNotifications, {
            userId: recipient.userId,
            taskId: task.id,
            eventKey: taskSystemNotificationEventKey(task.id, dueKey, recipient.userId, sharedRoot, notificationKind),
            content
          });
        }

        // Only hydrate task/subtask details when a Telegram message can actually
        // be sent. The old path queried Task once for every eligible overdue
        // recipient, even without a bot, recipient chat or pending delivery.
        if (isShining && !recipient.telegramNotifiedAt && isEnabled() && recipient.telegramChatId) {
          const text = await getTaskNotificationText(task.id, recipient.userId);
          if (text) {
            const keyboard = sharedRoot && recipient.userId !== task.userId
              ? {
                  inline_keyboard: [
                    [{ text: '📱 Посмотреть задачу', web_app: { url: buildMiniAppTaskUrl(task.id) } }],
                    [{ text: '🤖 Написать ИИ', web_app: { url: buildMiniAppTaskAiUrl(task.id) } }]
                  ]
                }
              : keyboardMain(task.parentTaskId ?? task.id);
            await sendMessage(recipient.telegramChatId, text, keyboard);
            if (recipient.memberId) {
              await prisma.collaborativeTaskMember.update({
                where: { id: recipient.memberId },
                data: { telegramNotifiedAt: now }
              });
            } else {
              await prisma.task.update({ where: { id: task.id }, data: { telegramNotifiedAt: now } });
            }
          }
        }

        if (!isShining && recipient.telegramNotifiedAt) {
          if (recipient.memberId) {
            await prisma.collaborativeTaskMember.update({
              where: { id: recipient.memberId },
              data: { telegramNotifiedAt: null }
            });
          } else {
            await prisma.task.update({ where: { id: task.id }, data: { telegramNotifiedAt: null } });
          }
        }
      }
    }

    // Advance elapsed calendar events after their notification path. A recurring
    // event does not require the user to manually mark an appointment completed.
    const elapsedEvents=await prisma.task.findMany({where:{taskType:'EVENT',isRecurring:true,status:{not:'DONE'},collaborationId:null,parentTaskId:null,dueDate:{lte:now}},select:{id:true,dueDate:true,recurrenceJson:true,recurrenceUntil:true}});
    for(const event of elapsedEvents){
      const rule=event.recurrenceJson as Parameters<typeof computeNextRecurringDueDate>[0]|null;
      if(!rule||!event.dueDate)continue;
      try{const next=computeNextRecurringDueDate({...rule,until:event.recurrenceUntil?.toISOString()??rule.until},now);
        await prisma.task.updateMany({where:{id:event.id,dueDate:event.dueDate,isRecurring:true,status:{not:'DONE'}},data:next?{dueDate:next,telegramNotifiedAt:null}:{status:'DONE',telegramNotifiedAt:null}});
      }catch(error){console.warn('[Event] invalid recurrence',event.id,error);}
    }

    // The persisted notification feed powers Android and browser delivery.
    // Habit alerts must be produced even for users without linked Telegram.
    const habits = await prisma.habit.findMany({
      where: {
        isArchived: false,
        isAutoCompleted: false
      },
      include: { user: { select: { telegramChatId: true, timeZone: true } } }
    });

    for (const habit of habits) {
      const chatId = habit.user.telegramChatId;

      const currentDateKey = dateKeyInTimeZone(now, habit.user.timeZone);
      const createdDateKey = dateKeyInTimeZone(habit.createdAt, habit.user.timeZone);
      // Only generate notifications on a scheduled occurrence. This guards
      // BOTH the system feed (Android/Mini App) and Telegram bot messages.
      // Snoozed reminders remain pending until the next scheduled day.
      if (!habitScheduledOnLocalDay(habit, currentDateKey, createdDateKey)) continue;
      const currentTime = timeInTimeZone(now, habit.user.timeZone);
      const reminderTimes = normalizeHabitReminderTimes(habit.reminderTimes, habit.reminderTime);
      let notificationKey: string | null = null;
      let label: string | null = null;

      if (habit.reminderSnoozedUntil && habit.reminderSnoozedUntil.getTime() <= now.getTime()) {
        notificationKey = `${currentDateKey}:snooze:${habit.reminderSnoozedUntil.toISOString()}`;
        label = 'Перенесённое напоминание';
      } else if (reminderTimes.includes(currentTime)) {
        notificationKey = `${currentDateKey}:${currentTime}`;
        label = currentTime;
      }

      if (!notificationKey || habit.lastReminderNotifiedKey === notificationKey) continue;

      const completion = await prisma.habitCompletion.aggregate({
        where: { habitId: habit.id, userId: habit.userId, dateKey: currentDateKey },
        _sum: { amount: true }
      });
      const completed = completion._sum.amount ?? 0;
      const reminderText = getHabitReminderText(habit, completed, label ?? '—');
      const eventKey = `habit-reminder:${habit.id}:${notificationKey}`;
      await prisma.systemNotification.create({
        data: {
          userId: habit.userId,
          eventKey,
          content: reminderText.replace(/<[^>]*>/g, '')
        }
      }).catch((error: unknown) => {
        if (!(typeof error === 'object' && error !== null &&
          'code' in error && error.code === 'P2002')) throw error;
      });
      if (isEnabled() && chatId) {
        await sendMessage(chatId, reminderText, keyboardHabitReminder(habit.id));
      }
      await prisma.habit.update({
        where: { id: habit.id },
        data: {
          lastReminderNotifiedKey: notificationKey,
          ...(habit.reminderSnoozedUntil && habit.reminderSnoozedUntil.getTime() <= now.getTime() ? { reminderSnoozedUntil: null } : {})
        }
      });
    }
  },
  async notifyMonitoringTaskReply(input: { taskId: string; userId: string; taskTitle: string; answer: string; kind: 'overdue' | 'trigger' | 'subtask_completed' | 'monitoring_intro'; monitoringEnabled?: boolean }): Promise<boolean> {
    if (!isEnabled()) return false;
    const owner = await prisma.user.findUnique({
      where: { id: input.userId }, select: { telegramChatId: true }
    });
    if (!owner?.telegramChatId) return false;
    // Telegram HTML is escaped; never let the model inject arbitrary markup.
    const alert = formatMonitoringAlert(input.taskTitle, input.answer, input.monitoringEnabled !== false);
    return sendMessage(owner.telegramChatId,
      '<b>' + escapeHtml(alert.headline) + '</b>\n' +
      (input.monitoringEnabled === false ? '⏰Напоминание по задаче <i>«' : '✅Мониторинг задачи <i>«') +
       escapeHtml(input.taskTitle.trim().slice(0, 150)) + '»</i>',
      { inline_keyboard: [[{
        text: '↩️ Ответить', web_app: { url: buildMiniAppTaskAiUrl(input.taskId) }
      }]] }
    );
  },
  async notifyOverdueTaskAiMessage(input: { taskId: string; userId: string; aiMessage: string; creditsSpentMilli?: number }) {
    if (!isEnabled()) return;
    if (!input.aiMessage.trim()) return;
    await sendOverdueTaskNotification(input.taskId, input.userId, input.aiMessage, input.creditsSpentMilli);
  },
  async notifyTelegramAiTaskProposal(input: {
    userId: string; proposalId: string; policyId: string; pending: boolean; text: string
  }): Promise<boolean> {
    if (!isEnabled() || !input.text.trim()) return false;
    const owner = await prisma.user.findUnique({
      where: { id: input.userId }, select: { telegramChatId: true }
    });
    if (!owner?.telegramChatId) return false;
    // All actions occur through the bot private chat linked to the same user.
    return sendMessage(owner.telegramChatId, input.text,
      telegramAssistantProposalKeyboard(input.proposalId, input.policyId, input.pending));
  },
  async notifyDailyAiCheckup(input: { userId: string; text: string; proposalId?: string | null }) {
    if (!isEnabled() || !input.text.trim()) return;
    const user = await prisma.user.findUnique({
      where: { id: input.userId }, select: { telegramChatId: true }
    });
    if (!user?.telegramChatId) return;
    const preview = formatTelegramDailyCheckupPreview(input.text);
    // Even for a short checkup, provide an explicit path to its complete
    // message and proposal card, not a duplicate in a different conversation.
    await sendMessage(user.telegramChatId, preview,
      telegramDailyCheckupKeyboard(input.proposalId));
  }
};
