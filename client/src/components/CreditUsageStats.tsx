import { useState } from 'react';
import type { CreditUsageStatistics } from '../lib/api';

type CreditUsageStatsProps = {
  statistics: CreditUsageStatistics | null;
  loading?: boolean;
  error?: string | null;
  compact?: boolean;
  allowanceMilli?: number;
};

export const formatCreditsMilli = (creditsMilli: number) => {
  const credits = creditsMilli / 1000;
  if (credits === 0) return '0';
  if (Number.isInteger(credits)) return credits.toLocaleString('ru-RU');
  return credits.toLocaleString('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
};

export function CreditUsageStats({ statistics, loading = false, error = null, compact = false, allowanceMilli }: CreditUsageStatsProps) {
  const [period,setPeriod]=useState<'day'|'week'|'month'>('month');
  if (loading) return <div className="rounded-xl border border-slate-500/20 p-4 text-sm text-muted">Загружаем статистику…</div>;
  if (error) return <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-300">{error}</div>;
  if (!statistics) return <div className="rounded-xl border border-slate-500/20 p-4 text-sm text-muted">Статистика пока недоступна.</div>;

  const format = (value: number) => allowanceMilli && allowanceMilli > 0 ? `${(value * 100 / allowanceMilli).toLocaleString('ru-RU', { maximumFractionDigits: 2 })}%` : formatCreditsMilli(value);
  const summary = [
    ['Сегодня', statistics.todayCreditsMilli],
    ['7 дней', statistics.weekCreditsMilli],
    ['30 дней', statistics.monthCreditsMilli],
    ['Среднее / день · 30 дн.', statistics.averageDailyCreditsMilli]
  ] as const;

  const selected=statistics.breakdowns?.[period]??(period==='month'?statistics:null);
  const periodLabel={day:'Сегодня',week:'7 дней',month:'30 дней'}[period];
  const renderBreakdown = (title: string, items: CreditUsageStatistics['byModel']) => (
    <section className="rounded-xl border border-slate-500/20 p-3">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</h4>
      {items.length ? (
        <div className="mt-2 space-y-1.5">
          {items.map((item) => (
            <div key={item.key} className="space-y-1">
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0 truncate text-secondary">{item.label}</span>
                <span className="shrink-0 font-semibold tabular-nums text-primary">{format(item.creditsMilli)}</span>
              </div>
              {item.children?.map(child => (
                <div key={child.key} className="ml-3 flex items-center justify-between gap-3 border-l border-slate-500/20 pl-3 text-xs">
                  <span className="min-w-0 truncate text-muted">{child.label}</span>
                  <span className="shrink-0 tabular-nums text-secondary">{format(child.creditsMilli)}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : <p className="mt-2 text-xs text-muted">Пока нет списаний.</p>}
    </section>
  );

  return (
    <div className={compact ? 'space-y-2' : 'space-y-3'}>
      <div className="grid grid-cols-2 gap-2">
        {summary.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-slate-500/20 bg-slate-500/5 p-3">
            <div className="text-[11px] text-muted">{label}</div>
            <div className="mt-1 text-lg font-bold tabular-nums text-primary">{format(value)}</div>
          </div>
        ))}
      </div>
      <div role="group" aria-label="Период статистики" className="flex flex-wrap gap-2">
        {(['day','week','month'] as const).map(p=><button type="button" key={p} aria-pressed={p===period} onClick={()=>setPeriod(p)} className={'rounded-lg border px-3 py-1.5 text-xs '+(p===period?'border-violet-400 bg-violet-500/15 text-primary':'border-slate-500/30 text-muted')}>{p==='day'?'День':p==='week'?'Неделя':'Месяц'}</button>)}
      </div>
      {selected?<div className={compact ? 'space-y-2' : 'grid gap-3 md:grid-cols-2'}>
        {renderBreakdown('По моделям · '+periodLabel, selected.byModel)}
        {renderBreakdown('По ИИ-инструментам · '+periodLabel, selected.byFeature)}
      </div>:<p className="text-xs text-muted">Разбивка за этот период пока недоступна.</p>}
      <p className="text-[10px] leading-relaxed text-muted">
        {allowanceMilli ? 'Расход за выбранные интервалы в процентах от текущего общего лимита. Включены все подтверждённые списания, в том числе из дополнительного баланса.' : 'Учитываются подтверждённые списания, записанные после включения этой статистики.'}
      </p>
    </div>
  );
}
