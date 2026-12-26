import './PrimaryWorkspaceSidebar.css';
import { useState, type CSSProperties } from 'react';
import type { CurrentUser, SubscriptionPlan, SubscriptionWindow } from '../lib/api';
export const PLAN_FEATURES = {"start":["Запросы и управление задачами","Создание Word и Excel","Поиск в интернете"],"pro":["Все функции Старта","Почтовый ИИ-ассистент","Живое общение с ИИ","Набор образов для ИИ-ассистента"],"max":["Все функции Про","Создание и редактирование изображений","Telegram ИИ-ассистент","Автомониторинг задач","Расширенный набор образов для ИИ-ассистента"]} as const;
export const PLAN_BADGES = { start: 'Для регулярного старта', pro: 'Оптимальный выбор', max: 'Все возможности' } as const;
export function subscriptionPlanFeatures(plan: SubscriptionPlan): string[] {
  return [`${plan.creditsAmount.toLocaleString('ru-RU')} кредитов в месяц`, ...PLAN_FEATURES[plan.key]];
}
export function isWardrobeFeature(feature: string) { return /набор образов для ИИ-ассистента/i.test(feature); }

export function subscriptionWeeklyRemaining(limit: CurrentUser['subscriptionLimit']): number | undefined {
  if (!limit?.weekly) return undefined;
  return Math.max(0, Math.min(100, limit.weekly.remainingPercent));
}
export function SubscriptionWeeklyRing({ limit, compact = false }: { limit: CurrentUser['subscriptionLimit']; compact?: boolean }) {
  const remaining = subscriptionWeeklyRemaining(limit);
  return <span className={'subscription-daily-ring' + (compact ? ' subscription-daily-ring--compact' : '')}
    title={remaining === undefined ? 'Загрузка недельного лимита' : `Доступно сейчас: ${remaining}% недельного лимита` + (limit?.weekly?.settledRemainingPercent !== undefined ? ` · после подтверждённых списаний: ${limit.weekly.settledRemainingPercent}%` : '')}
    aria-label={remaining === undefined ? 'Недельный лимит загружается' : `Осталось ${remaining}% недельного лимита`}>
    <span className="subscription-daily-ring__indicator" style={{ '--daily-remaining': `${remaining ?? 0}%` } as CSSProperties} aria-hidden="true"/>
    <span className="subscription-daily-ring__text"><span className="subscription-daily-ring__label">Лимит </span>{remaining === undefined ? '…' : remaining + '%'}</span>
  </span>;
}

function WindowProgress({ title, window }: { title: string; window: SubscriptionWindow }) {
  const [helpOpen, setHelpOpen] = useState(false);
  const left = Math.max(0, Math.min(100, window.remainingPercent));
  return <div className="mt-3">
    <div className="flex items-center justify-between gap-2 text-sm text-secondary"><span className="flex items-center gap-2"><strong>{title}</strong><button type="button" className="rounded-full border border-current w-5 h-5 text-xs" aria-label="Что будет, когда закончится лимит?" aria-expanded={helpOpen} onClick={() => setHelpOpen(v => !v)}>?</button></span><span>Осталось {left}%</span></div>
    <div className="primary-widget-progress mt-2" role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={left}>
      <span style={{ width: left + '%', background: 'var(--accent-strong)' }}/>
    </div>
    {window.usedMilli !== undefined && <p className="mt-1 text-xs text-muted">Списано: {(window.usedMilli / 1000).toLocaleString('ru-RU')} из {(window.capMilli / 1000).toLocaleString('ru-RU')} кредитов.</p>}
    {helpOpen && <div className="mt-2 rounded-xl border border-slate-500/20 p-3 text-sm text-secondary"><button type="button" className="float-right" aria-label="Закрыть пояснение" onClick={() => setHelpOpen(false)}>×</button>Когда недельный лимит закончится, базовые функции ИИ продолжат работать в пределах доступного баланса. Недельный лимит обновится автоматически.</div>}
    <p className="mt-1 text-xs text-muted">Обновление: {new Date(window.resetsAt).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}</p>
  </div>;
}

export function SubscriptionLimitPanel({ limit }: { limit: CurrentUser['subscriptionLimit'] }) {
  if (!limit) return null;
  if (!limit.weekly) return <div className="subscription-limit-panel mt-3 rounded-2xl border border-slate-500/20 p-4"><strong>{limit.planName}</strong><p className="mt-2 text-xs text-muted">Недельный лимит загружается…</p></div>;
  return <div className="subscription-limit-panel mt-3 rounded-2xl border border-slate-500/20 p-4">
    <strong className="text-sm text-secondary">{limit.planName}</strong>
    <WindowProgress title="Недельный лимит" window={limit.weekly}/>
  </div>;
}
