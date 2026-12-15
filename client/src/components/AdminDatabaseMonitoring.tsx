import { useEffect, useRef, useState } from 'react';
import { api, type AdminDatabaseMonitoring as DatabaseStatus } from '../lib/api';

const labels:Record<string,string>={tasks:'Задачи, цели и привычки',chats:'Чаты и память ИИ',notes:'Заметки и комментарии',files:'Метаданные и остатки файлов',finance:'Финансы',accounts:'Аккаунты (включая историю проектов ИИ)',work:'Корпоративные модули',other:'Другие таблицы'};
const fmt=(bytes:number)=>bytes>=1e9?(bytes/1e9).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ГБ':(bytes/1e6).toLocaleString('ru-RU',{maximumFractionDigits:2})+' МБ';
const count=(n:number)=>n.toLocaleString('ru-RU');
const button='rounded-lg border border-slate-600 px-3 py-2 text-sm disabled:opacity-50';

export default function AdminDatabaseMonitoring({password}:{password:string}) {
  const [data,setData]=useState<DatabaseStatus|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const mounted=useRef(false);
  const pending=useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  async function refresh(){
    if(!password || pending.current)return;
    pending.current=true;setBusy(true);setError('');
    try{const result=await api.adminDatabaseMonitoring(password);if(mounted.current)setData(result);}
    catch(e){if(mounted.current)setError(e instanceof Error?e.message:'Не удалось получить статистику PostgreSQL');}
    finally{pending.current=false;if(mounted.current)setBusy(false);}
  }
  const percent=data?.capacityBytes?100*data.bytes/data.capacityBytes:null;
  const maxHistory=Math.max(1,...(data?.history.map(sample=>sample.bytes)??[]));
  const history=data?.history??[];
  const growth=history.length>1?history[history.length-1].bytes-history[0].bytes:null;
  return <section className="space-y-3 rounded-xl border border-slate-700 bg-slate-950/40 p-4" aria-label="Мониторинг PostgreSQL">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><h3 className="text-lg font-semibold">База данных PostgreSQL</h3><p className="text-sm text-slate-400">Физический объём базы, отдельно от файлов S3.</p></div>
      <button type="button" className={button} disabled={!password||busy} onClick={()=>void refresh()}>{busy?'Обновление…':'Обновить БД'}</button>
    </div>
    {!data&&!busy&&!error&&<p className="text-sm text-slate-400">Загрузите показатели базы данных.</p>}
    {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}
    {data&&<>
      <div className="grid gap-3 sm:grid-cols-3">
        {[[ 'Занято в PostgreSQL',fmt(data.bytes)],['Ёмкость по тарифу',data.capacityBytes?fmt(data.capacityBytes):'Не задана'],['Соединения с БД',count(data.connections)+' / '+count(data.maxConnections)]].map(([label,value])=><div key={label} className="rounded-xl border border-slate-700 p-3"><p className="text-xs text-slate-400">{label}</p><p className="mt-1 text-xl font-semibold tabular-nums">{value}</p></div>)}
      </div>
      {percent!==null?<div><div className="mb-1 flex justify-between text-sm"><span>Заполнено</span><strong>{percent.toFixed(1)}%</strong></div><div className="h-2 overflow-hidden rounded-full bg-slate-700" role="progressbar" aria-label="Заполнение PostgreSQL" aria-valuenow={Math.min(100,Math.round(percent))} aria-valuemin={0} aria-valuemax={100}><div className={'h-full '+(percent>=85?'bg-amber-400':'bg-cyan-500')} style={{width:Math.min(100,percent)+'%'}}/></div></div>:<p className="text-xs text-slate-400">Для процента заполнения задайте DATABASE_CAPACITY_GB по фактическому тарифу Timeweb.</p>}
      <p className="text-xs text-slate-400">Соединения относятся к текущей базе; верхний предел PostgreSQL общий для сервера. Объём не включает WAL, резервные копии и другие базы.</p>
      <div className="rounded-xl border border-slate-700 p-3 space-y-3">
        <h4 className="font-semibold">Распределение по данным</h4>
        {data.categories.map(item=><div key={item.name} className="space-y-1"><div className="flex justify-between gap-2 text-sm"><span>{labels[item.name]??item.name}</span><strong className="tabular-nums">{fmt(item.totalBytes)}</strong></div><div className="h-1.5 rounded-full bg-slate-700 overflow-hidden"><div className="h-full bg-cyan-500" style={{width:Math.min(100,100*item.totalBytes/Math.max(1,data.bytes))+'%'}}/></div><p className="text-xs text-slate-400">Данные: {fmt(item.dataBytes)} · Индексы: {fmt(item.indexBytes)}</p></div>)}
        <p className="text-xs text-slate-400">Размеры таблиц текущей схемы с TOAST и индексами; системные данные и прочие схемы могут давать разницу с общим объёмом.</p>
      </div>
      <div className="rounded-xl border border-slate-700 p-3 space-y-2"><h4 className="font-semibold">Динамика объёма</h4>
        {growth!==null&&<p className="text-sm">Изменение за период: {growth>=0?'+':'−'}{fmt(Math.abs(growth))}</p>}
        <div className="flex h-24 items-end gap-1" aria-label="Последние замеры размера базы">{history.map(sample=><div key={sample.day} className="flex-1 rounded-t bg-cyan-500/80 min-w-0" style={{height:Math.max(2,100*sample.bytes/maxHistory)+'%'}} title={sample.day+' · '+fmt(sample.bytes)}/>)}</div>
        {history.length>0&&<div className="flex justify-between text-xs text-slate-400"><span>{history[0].day}</span><span>{history[history.length-1].day}</span></div>}
        <p className="text-xs text-slate-400">До 30 дневных замеров, сохраняется первый запрос каждого дня. Дни без посещения панели не измеряются.</p>
      </div>
      <details className="rounded-xl border border-slate-700 p-3"><summary className="cursor-pointer font-semibold">15 крупнейших таблиц</summary><div className="mt-2 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-xs text-slate-400"><tr><th className="p-2">Таблица</th><th className="p-2">Размер</th><th className="p-2">Строки (оценка)</th></tr></thead><tbody>{data.tables.map(t=><tr key={t.name} className="border-t border-slate-700"><td className="p-2 break-all">{t.name}</td><td className="p-2 whitespace-nowrap">{fmt(t.totalBytes)}</td><td className="p-2">{count(t.estimatedRows)}</td></tr>)}</tbody></table></div></details>
      <details className="rounded-xl border border-slate-700 p-3"><summary className="cursor-pointer font-semibold">Аккаунты с наибольшим количеством задач</summary><p className="mt-2 text-xs text-slate-400">Собственные задачи, включая завершённые; не рейтинг по байтам.</p>{data.topOwners.map(owner=><div key={owner.userId} className="flex justify-between gap-3 border-t border-slate-700 py-2 text-sm"><span className="break-all">{owner.userId}</span><span className="shrink-0 tabular-nums">{count(owner.taskCount)} / 3 000</span></div>)}</details>
      <p className="text-xs text-slate-400">Замер: {new Date(data.checkedAt).toLocaleString('ru-RU')}. Серверный кэш 60 секунд.</p>
    </>}
    <div className="rounded-lg border border-slate-700 p-3 text-sm"><strong>Защитные лимиты личного планировщика</strong><p className="mt-1 text-slate-400">3 000 собственных записей суммарно · 500 подзадач на родительскую задачу · описание 120 000 символов · название 1 000 символов. Старые данные не удаляются.</p></div>
  </section>;
}
