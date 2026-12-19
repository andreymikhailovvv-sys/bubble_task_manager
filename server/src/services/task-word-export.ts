import { Parser } from 'htmlparser2';
import type { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { taskAccessWhere } from '../lib/task-access.js';
import { renderWordDocument, type WordDocumentBlock } from './word-document.service.js';

function readable(value: string) {
  if (!/<(?:a|b|strong|i|em|u|s|strike|del|h1|h2|p|div|br|ul|ol|li|label|input|span)(?:\s[^>]*)?>/i.test(value)) return value;
  let result = '';
  let link = '';
  const boundary = () => { if (result && !result.endsWith('\n')) result += '\n'; };
  const block = new Set(['div','p','li','h1','h2','ul','ol']);
  new Parser({
    ontext(text) { result += text; },
    onopentag(tag, attrs) {
      if (block.has(tag)) boundary();
      if (tag === 'br') result += '\n';
      if (tag === 'li') result += '• ';
      if (tag === 'input') result += 'checked' in attrs ? '☑ ' : '☐ ';
      if (tag === 'a') link = attrs.href || '';
    },
    onclosetag(tag) {
      if (tag === 'a' && link && !result.endsWith(link)) result += ' (' + link + ')';
      if (block.has(tag)) boundary();
    }
  }).end(value);
  return result.trim();
}

const fields = {
  title: true, description: true, taskType: true, location: true, status: true,
  dueDate: true, createdAt: true, updatedAt: true, importance: true, urgency: true,
  notifyBeforeMinutes: true, isRecurring: true, recurrenceSummary: true, recurrenceText: true,
  recurrenceUntil: true, aiMonitoringEnabled: true, aiNotificationsEnabled: true,
  attachments: { select: { name: true, size: true } },
  comments: { orderBy: { createdAt: 'asc' }, select: {
    content: true, createdAt: true, user: { select: { name: true, username: true } }
  } }
} satisfies Prisma.TaskSelect;
type Entry = Prisma.TaskGetPayload<{ select: typeof fields }>;

export function taskDocument(root: Entry, children: Entry[], zone: string, context: string[]) {
  const format = new Intl.DateTimeFormat('ru-RU', { timeZone: zone, dateStyle: 'short', timeStyle: 'short' });
  const blocks: WordDocumentBlock[] = [];
  const add = (text: string, type: 'paragraph' | 'heading' = 'paragraph') => {
    blocks.push({ type, text: text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '') });
  };
  const entry = (item: Entry) => {
    const status = { TODO: 'К выполнению', IN_PROGRESS: 'В работе', DONE: 'Выполнено' }[item.status];
    const minutes = item.notifyBeforeMinutes;
    const alert = minutes == null ? 'нет' : minutes === 0 ? 'в момент срока' : 'за ' + minutes + ' мин.';
    add([status, 'Срок — ' + (item.dueDate ? format.format(item.dueDate) : 'не задан'),
      'Важность ' + item.importance + '/5', 'Срочность ' + item.urgency + '/5'].join('   ·   '));
    if (item.location) add('Место — ' + item.location);
    add('Напоминание — ' + alert + (item.isRecurring ? '   ·   Повтор — ' +
      (item.recurrenceSummary || item.recurrenceText || 'включён') +
      (item.recurrenceUntil ? ' до ' + format.format(item.recurrenceUntil) : '') : ''));
    add('Создано ' + format.format(item.createdAt) + '   ·   Изменено ' + format.format(item.updatedAt));
    add(item.description ? readable(item.description) : 'Без описания');
    for (const file of item.attachments) add('Вложение — ' + file.name + ' (' + file.size + ' байт)');
    if (item.comments.length) add('Комментарии');
    for (const c of item.comments) add(format.format(c.createdAt) + ' · ' + (c.user.name || c.user.username || 'Участник') + '\n' + c.content);
  };
  add([{ TASK: 'Задача', EVENT: 'Событие', REMINDER: 'Напоминание' }[root.taskType], zone, ...context].join('   ·   '));
  add(root.title, 'heading');
  add('Автомониторинг — ' + (root.aiMonitoringEnabled ? 'вкл.' : 'выкл.') +
    '   ·   Уведомления ИИ — ' + (root.aiNotificationsEnabled ? 'вкл.' : 'выкл.'));
  entry(root);
  add('Подзадачи · ' + children.filter(c => c.status === 'DONE').length + ' из ' + children.length + ' выполнено', 'heading');
  children.forEach((child, i) => { add((i + 1) + '. ' + child.title, 'heading'); entry(child); });
  return renderWordDocument({ fileName: 'task.docx', blocks });
}

export async function exportTaskWord(userId: string, id: string) {
  const access = taskAccessWhere(userId);
  const task = await prisma.task.findFirst({
    where: { id, parentTaskId: null, AND: [access] },
    select: { ...fields, sphereId: true, goalId: true,
      collaboration: { select: { members: { where: { userId, isHidden: false }, select: {
        statusOverride: true, sphereId: true, importance: true, urgency: true, notifyBeforeMinutes: true,
        aiNotificationsEnabled: true, isRecurring: true, recurrenceSummary: true, recurrenceText: true, recurrenceUntil: true
      } } } },
      subtasks: { where: access, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], select: fields }
    }
  });
  if (!task) return null;
  const member = task.collaboration?.members[0];
  if (task.collaboration && !member) return null;
  const root = { ...task, ...member, status: member?.statusOverride ?? task.status };
  const [user, sphere, goal] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timeZone: true } }),
    root.sphereId && prisma.sphere.findFirst({ where: { id: root.sphereId, userId }, select: { name: true } }),
    root.goalId && prisma.plannerGoal.findFirst({ where: { id: root.goalId, userId }, select: { title: true } })
  ]);
  const context = [];
  if (member) context.push('Совместная задача');
  if (sphere) context.push('Сфера — ' + sphere.name);
  if (goal) context.push('Цель — ' + goal.title);
  return taskDocument(root, task.subtasks, user.timeZone || 'Europe/Moscow', context);
}
