import { useEffect,useState } from 'react';
import { api,type AdminStorageCleanup } from '../lib/api';
const labels:Record<string,string>={IDLE:'Не запущен',AUDITING:'Аудит',AUDITED:'Аудит пройден',CLEARING:'Очистка',PAUSED:'Приостановлено',FAILED:'Ошибка',COMPLETE:'Завершено'};
const fmt=(bytes:number)=>(bytes/1e6).toLocaleString('ru-RU',{maximumFractionDigits:2})+' МБ';
const button='rounded-lg border border-slate-600 px-3 py-2 text-sm disabled:opacity-50';
export default function AdminStorageCleanup({password}:{password:string}){
 const [status,setStatus]=useState<AdminStorageCleanup|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [db,setDb]=useState(false),[restore,setRestore]=useState(false),[confirmation,setConfirmation]=useState('');
 useEffect(()=>{
  if(!password||busy)return;
  let cancelled=false,loading=false;
  async function refresh(){
   if(loading)return;loading=true;
   try{const next=await api.adminStorageCleanupStatus(password);if(!cancelled)setStatus(next);}
   catch{if(!cancelled)setError('Не удалось получить состояние аудита.');}
   finally{loading=false;}
  }
  void refresh();const timer=window.setInterval(()=>void refresh(),15000);
  return()=>{cancelled=true;window.clearInterval(timer);};
 },[password,busy]);
 useEffect(()=>{setDb(false);setRestore(false);setConfirmation('');},[status?.id,status?.status]);
 async function control(action:'audit'|'clear'|'pause'){
  setBusy(true);setError('');
  try{setStatus(await api.adminStorageCleanupControl(password,action,{jobId:status?.id,confirmation,databaseBackupConfirmed:db,restoreConfirmed:restore}));}
  catch(e){setError(e instanceof Error?e.message:'Ошибка операции.');}
  finally{setBusy(false);}
 }
 const active=status&&['AUDITING','AUDITED','CLEARING'].includes(status.status);
 return <section className="space-y-3 rounded-xl border border-slate-700 p-4" aria-label="Аудит и очистка PostgreSQL">
  <div className="flex flex-wrap justify-between gap-2"><strong>Аудит и очистка PostgreSQL</strong><span className="text-sm">{status?labels[status.status]??status.status:'Загрузка…'}</span></div>
  <p className="text-sm text-slate-400">Сначала проверяются все оригиналы в БД, основное S3 и независимая резервная копия. Затем, только после отдельного подтверждения, удаляется содержимое Base64. Метаданные и файлы S3 остаются.</p>
  {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}
  {status&&<>
   <div className="grid gap-3 sm:grid-cols-3 text-sm">
    <div><p className="text-xs text-slate-400">Аудит</p><strong>{status.auditedCount} из {status.totalCount}</strong></div>
    <div><p className="text-xs text-slate-400">Очищено</p><strong>{status.clearedCount} · {fmt(status.clearedBytes)}</strong></div>
    <div><p className="text-xs text-slate-400">Осталось в БД</p><strong>{status.remainingCount} · {fmt(status.remainingBytes)}</strong></div>
   </div>
   {(['audit','clear'] as const).map(kind=>{
    const value=status.totalCount?Math.floor(100*(kind==='audit'?status.auditedCount:status.clearedCount)/status.totalCount):0;
    return <div key={kind}><p className="mb-1 text-xs text-slate-400">{kind==='audit'?'Аудит':'Очистка'} · {value}%</p><div className="h-2 overflow-hidden rounded-full bg-slate-700" role="progressbar" aria-label={kind==='audit'?'Аудит':'Очистка'} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-emerald-500" style={{width:value+'%'}}/></div></div>;
   })}
   {status.backupRunId&&<p className="break-all text-xs text-slate-400">Резервная копия: {status.backupRunId}</p>}
   {status.blocker&&<p role="alert" className="text-sm text-amber-300">{status.blocker}</p>}
   {status.lastError&&<p role="alert" className="text-sm text-rose-300">{status.lastError}</p>}
   {status.status==='AUDITED'&&<div className="space-y-2 rounded-lg border border-amber-600/60 p-3 text-sm">
    <p>Очистка необратима для содержимого БД без восстановления из резервной копии. Убедитесь, что бэкап актуален, а восстановление проверено в изолированной среде.</p>
    <label className="flex items-start gap-2"><input type="checkbox" checked={db} onChange={e=>setDb(e.target.checked)}/>Создан актуальный резервный бэкап PostgreSQL.</label>
    <label className="flex items-start gap-2"><input type="checkbox" checked={restore} onChange={e=>setRestore(e.target.checked)}/>Проверено совместное восстановление БД и файлов S3 вне рабочего сервиса.</label>
    <label className="block">Введите ОЧИСТИТЬ POSTGRESQL<input className="mt-1 w-full rounded-lg border border-slate-600 bg-slate-950/60 p-2" value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></label>
    <button type="button" className={button+' border-amber-500'} disabled={busy||status.inFlight||!!status.blocker||!db||!restore||confirmation!=='ОЧИСТИТЬ POSTGRESQL'} onClick={()=>void control('clear')}>Начать очистку содержимого</button>
   </div>}
   <div className="flex flex-wrap gap-2">{active?<button type="button" className={button} disabled={busy} onClick={()=>void control('pause')}>Остановить задание</button>:<button type="button" className={button} disabled={busy||status.inFlight||!!status.blocker||status.remainingCount===0} onClick={()=>void control('audit')}>Начать независимый аудит</button>}</div>
   <p className="text-xs text-slate-400">При остановке или ошибке требуется новый аудит оставшихся файлов. Новые записи не добавляются в уже утверждённое задание. Физический размер PostgreSQL может не уменьшиться сразу.</p>
  </>}
 </section>;
}
