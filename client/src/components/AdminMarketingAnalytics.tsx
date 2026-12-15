import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, type MarketingAnalytics } from '../lib/api';

const fmt=(n:number)=>n.toLocaleString('ru-RU');
const sourceName=(source:string)=>source==='direct'?'Источник не определён':source==='other'||source==='remaining'?'Другие источники':source;
const field='rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:ring-2 focus:ring-cyan-400';
const button='rounded-lg border border-slate-600 px-3 py-2 text-sm hover:border-cyan-400 disabled:opacity-50';
type Period=MarketingAnalytics['period'];

export default function AdminMarketingAnalytics({password}:{password:string}) {
  const [period,setPeriod]=useState<Period>('all');
  const [slug,setSlug]=useState<string|null>(null);
  const [data,setData]=useState<MarketingAnalytics|null>(null);
  const [busy,setBusy]=useState(false);
  const [creating,setCreating]=useState(false);
  const [error,setError]=useState('');
  const [copy,setCopy]=useState('');
  const [label,setLabel]=useState('');
  const [newSlug,setNewSlug]=useState('');
  const [revision,setRevision]=useState(0);
  const sequence=useRef(0);
  useEffect(()=>{
    if(!password)return;
    const id=++sequence.current;
    setBusy(true);setError('');
    void api.adminMarketingStats(password,period,slug).then(value=>{if(sequence.current===id)setData(value);}).catch(e=>{if(sequence.current===id)setError(e instanceof Error?e.message:'Не удалось получить статистику');}).finally(()=>{if(sequence.current===id)setBusy(false);});
    return()=>{sequence.current++;};
  },[password,period,slug,revision]);
  async function create(e:FormEvent){
    e.preventDefault();if(creating||!password)return;setCreating(true);setError('');
    try{const item=await api.adminCreateMarketingLink(password,newSlug,label);setLabel('');setNewSlug('');setSlug(item.slug);setRevision(n=>n+1);}
    catch(e){setError(e instanceof Error?e.message:'Не удалось создать ссылку');}
    finally{setCreating(false);}
  }
  async function copyLink(url:string){
    try{await navigator.clipboard.writeText(url);setCopy(url);}
    catch{setCopy('');setError('Автоматическое копирование недоступно. Скопируйте адрес из поля вручную.');}
  }
  const max=Math.max(1,...(data?.days.map(d=>d.clicks)??[]));
  const sources=data?.sources??[];
  const matching=data?.period===period&&data.slug===slug;
  return <section className="space-y-4 rounded-xl border border-slate-700 bg-slate-900/70 p-4" aria-label="Маркетинговые ссылки">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">Маркетинговые ссылки</h2><p className="text-sm text-slate-400">Переходы с форумов, публикаций и других площадок. Без бонусов и привязки к аккаунтам.</p></div><button type="button" className={button} disabled={!password||busy} onClick={()=>setRevision(n=>n+1)}>{busy?'Обновление…':'Обновить'}</button></div>
    {!password&&<p className="text-sm text-slate-400">Введите пароль администратора.</p>}
    {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}
    <div className="space-y-2 rounded-xl border border-slate-700 bg-slate-950/40 p-3"><h3 className="font-semibold">Общая ссылка для форумов</h3><div className="flex flex-wrap gap-2"><input readOnly aria-label="Общая ссылка" className={field+' min-w-0 flex-1'} value="https://planirovych.ru/r/forum" onFocus={e=>e.currentTarget.select()}/><button type="button" className={button} onClick={()=>void copyLink('https://planirovych.ru/r/forum')}>{copy==='https://planirovych.ru/r/forum'?'Скопировано':'Копировать'}</button></div><p className="text-xs text-slate-400">Если площадка скрывает источник перехода, создайте для неё отдельную ссылку.</p></div>
    <div className="flex flex-wrap gap-2">
      <select aria-label="Период статистики" className={field} value={period} onChange={e=>setPeriod(e.target.value as Period)}>{([['7','7 дней'],['30','30 дней'],['90','90 дней'],['all','Всё время']] as const).map(([v,t])=><option key={v} value={v}>{t}</option>)}</select>
      <select aria-label="Фильтр по ссылке" className={field} value={slug??''} onChange={e=>setSlug(e.target.value||null)}><option value="">Все ссылки</option>{data?.links.map(link=><option key={link.slug} value={link.slug}>{link.label}</option>)}</select>
    </div>
    {matching&&data&&<>
      <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl border border-slate-700 p-3"><p className="text-xs text-slate-400">Переходы за период</p><p className="text-2xl font-semibold tabular-nums">{fmt(data.total)}</p></div><div className="rounded-xl border border-slate-700 p-3"><p className="text-xs text-slate-400">Активные ссылки за период</p><p className="text-2xl font-semibold tabular-nums">{fmt(data.links.filter(l=>l.clicks>0&&(!slug||l.slug===slug)).length)}</p></div></div>
      <div className="rounded-xl border border-slate-700 p-3 space-y-3"><h3 className="font-semibold">Источники переходов</h3>{sources.length===0&&<p className="text-sm text-slate-400">Переходов пока нет.</p>}
        {sources.map(s=><div key={s.source} className="space-y-1"><div className="flex justify-between gap-2 text-sm"><span className="break-all">{sourceName(s.source)}</span><strong className="shrink-0 tabular-nums">{fmt(s.clicks)} · {(100*s.clicks/Math.max(1,data.total)).toFixed(1)}%</strong></div><div className="h-1.5 overflow-hidden rounded-full bg-slate-700"><div className="h-full bg-cyan-500" style={{width:Math.min(100,100*s.clicks/Math.max(1,data.total))+'%'}}/></div></div>)}
        <p className="text-xs text-slate-400">Источник определяется по домену, переданному браузером; при скрытом Referer он неизвестен. Метка ссылки сохраняется независимо от источника.</p>
      </div>
      <div className="rounded-xl border border-slate-700 p-3 space-y-2"><h3 className="font-semibold">Динамика за последние 30 дней</h3>
        {data.days.length?<><div className="flex h-24 items-end gap-1" aria-label="Переходы по дням">{data.days.map(d=><div key={d.day} className="min-w-0 flex-1 rounded-t bg-cyan-500/80" style={{height:Math.max(2,100*d.clicks/max)+'%'}} title={d.day+' · '+fmt(d.clicks)}/>)}</div><div className="flex justify-between text-xs text-slate-400"><span>{data.days[0].day}</span><span>{data.days[data.days.length-1].day}</span></div></>:<p className="text-sm text-slate-400">Нет переходов за этот период.</p>}
      </div>
      <div className="space-y-2"><h3 className="font-semibold">Все ссылки</h3>{data.links.map(link=><div key={link.slug} className="space-y-2 rounded-xl border border-slate-700 p-3"><div className="flex justify-between gap-2"><button type="button" onClick={()=>setSlug(link.slug)} className="text-left text-sm font-medium hover:text-cyan-300">{link.label}</button><span className="shrink-0 text-sm tabular-nums">{fmt(link.clicks)} переходов</span></div><div className="flex flex-wrap gap-2"><input readOnly aria-label={'Ссылка '+link.label} className={field+' min-w-0 flex-1'} value={link.url} onFocus={e=>e.currentTarget.select()}/><button type="button" className={button} onClick={()=>void copyLink(link.url)}>{copy===link.url?'Скопировано':'Копировать'}</button></div></div>)}</div>
      <p className="text-xs text-slate-400">Обновлено: {new Date(data.checkedAt).toLocaleString('ru-RU')}. Статистика считает переходы, не уникальных людей; повторы учитываются. Известные боты и предпросмотры исключаются по техническим признакам.</p>
    </>}
    {busy&&<p role="status" className="text-sm text-slate-400">Загружаем статистику…</p>}
    <form onSubmit={create} className="space-y-3 rounded-xl border border-slate-700 p-3"><h3 className="font-semibold">Создать отдельную ссылку</h3><div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-sm">Название<input className={field} required maxLength={100} value={label} placeholder="Например, Хабр" onChange={e=>setLabel(e.target.value)}/></label><label className="grid gap-1 text-sm">Метка ссылки<input className={field} required maxLength={40} pattern="[a-z0-9][a-z0-9-]{0,39}" value={newSlug} placeholder="habr" onChange={e=>setNewSlug(e.target.value.toLowerCase())}/></label></div><p className="break-all text-xs text-slate-400">https://planirovych.ru/r/{newSlug||'метка'}</p><button type="submit" className="rounded-lg bg-cyan-700 px-3 py-2 text-sm font-medium text-white hover:bg-cyan-600 disabled:opacity-50" disabled={!password||creating||!label.trim()||!/^[a-z0-9][a-z0-9-]{0,39}$/.test(newSlug)}>{creating?'Создаём…':'Создать ссылку'}</button></form>
  </section>;
}
