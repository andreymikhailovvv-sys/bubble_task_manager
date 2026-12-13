import './PrimaryWorkspaceSidebar.css';
import type { CSSProperties } from 'react';
import type { CurrentUser, SubscriptionPlan, SubscriptionWindow } from '../lib/api';
export const PLAN_FEATURES = {"start":["Запросы и управление задачами","Создание Word и Excel","Поиск в интернете"],"pro":["Все функции Старта","Почтовый ИИ-ассистент","Живое общение с ИИ","Набор образов для ИИ-ассистента"],"max":["Все функции Про","Создание и редактирование изображений","Telegram ИИ-ассистент","Автомониторинг задач","Расширенный набор образов для ИИ-ассистента"]} as const;
export const PLAN_BADGES = { start: 'Для регулярного старта', pro: 'Оптимальный выбор', max: 'Все возможности' } as const;
export function subscriptionPlanFeatures(plan: SubscriptionPlan): string[] {
  return [`${plan.creditsAmount.toLocaleString('ru-RU')} кредитов в месяц`, ...PLAN_FEATURES[plan.key]];
}
export function isWardrobeFeature(feature: string) { return /набор образов для ИИ-ассистента/i.test(feature); }

export function subscriptionDailyRemaining(limit: CurrentUser['subscriptionLimit']): number | undefined {
  if (!limit?.daily) return undefined;
  return Math.max(0, Math.min(100, limit.daily.remainingPercent));
}
export function SubscriptionDailyRing({ limit, compact = false }: { limit: CurrentUser['subscriptionLimit']; compact?: boolean }) {
  const remaining = subscriptionDailyRemaining(limit);
  return <span className={'subscription-daily-ring' + (compact ? ' subscription-daily-ring--compact' : '')}
    title={remaining === undefined ? 'Загрузка дневного лимита' : `Доступно сейчас: ${remaining}% дневного лимита` + (limit?.daily?.settledRemainingPercent !== undefined ? ` · после подтверждённых списаний: ${limit.daily.settledRemainingPercent}%` : '')}
    aria-label={remaining === undefined ? 'Дневной лимит загружается' : `Осталось ${remaining}% дневного лимита`}>
    <span className="subscription-daily-ring__indicator" style={{ '--daily-remaining': `${remaining ?? 0}%` } as CSSProperties} aria-hidden="true"/>
    <span className="subscription-daily-ring__text"><span className="subscription-daily-ring__label">Лимит </span>{remaining === undefined ? '…' : remaining + '%'}</span>
  </span>;
}

function WindowProgress({ title, window }: { title: string; window: SubscriptionWindow }) {
  const left = Math.max(0, Math.min(100, window.remainingPercent));
  return <div className="mt-3">
    <div className="flex items-center justify-between gap-2 text-sm text-secondary"><strong>{title}</strong><span>Осталось {left}%</span></div>
    <div className="primary-widget-progress mt-2" role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={left}>
      <span style={{ width: left + '%', background: 'var(--accent-strong)' }}/>
    </div>
    {window.usedMilli !== undefined && <p className="mt-1 text-xs text-muted">Списано: {(window.usedMilli / 1000).toLocaleString('ru-RU')} из {(window.capMilli / 1000).toLocaleString('ru-RU')} кредитов. Временно зарезервировано: {((window.reservedMilli ?? 0) / 1000).toLocaleString('ru-RU')}.</p>}
    <p className="mt-1 text-xs text-muted">Обновление: {new Date(window.resetsAt).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}</p>
  </div>;
}

export function SubscriptionLimitPanel({ limit }: { limit: CurrentUser['subscriptionLimit'] }) {
  if (!limit) return null;
  // Older clients and cached account responses retain the original monthly field.
  if (!limit.daily || !limit.weekly) {
    const left = Math.max(0, Math.min(100, 100 - limit.usedPercent));
    return <div className="subscription-limit-panel mt-3 rounded-2xl border border-slate-500/20 p-4"><strong>{limit.planName}</strong>
      <div className="primary-widget-progress mt-3" role="progressbar" aria-label="Остаток лимита ИИ" aria-valuemin={0} aria-valuemax={100} aria-valuenow={left}><span style={{width:left+'%'}}/></div>
      <p className="mt-2 text-xs text-muted">Осталось {left}%</p></div>;
  }
  return <div className="subscription-limit-panel mt-3 rounded-2xl border border-slate-500/20 p-4">
    <strong className="text-sm text-secondary">{limit.planName}</strong>
    <WindowProgress title="Дневной лимит" window={limit.daily}/>
    <WindowProgress title="Недельный лимит" window={limit.weekly}/>
    {limit.daily.ownRemainingMilli !== undefined && limit.daily.remainingMilli < limit.daily.ownRemainingMilli && <p className="mt-2 text-xs text-muted">Доступный дневной остаток дополнительно ограничен недельным или месячным балансом.</p>}
    <p className="mt-2 text-xs text-muted">Лимиты обновляются по UTC. В выгрузке расходы сгруппированы по часовому поясу аккаунта. Резерв не является окончательным списанием.</p>
    {Math.min(limit.daily.remainingMilli,limit.weekly.remainingMilli) <= 0 && <p className="mt-3 text-sm text-secondary">Функции с дневным и недельным ограничением, включая веб-поиск и изображения, недоступны до обновления лимита. Базовые функции продолжают работать в пределах доступного баланса.</p>}
  </div>;
}
