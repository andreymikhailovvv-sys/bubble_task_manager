import { useEffect, useState } from 'react';
import { api, type AdminStorageBackup } from '../lib/api';

const fmt=(bytes:number)=>(bytes/1e6).toLocaleString('ru-RU',{maximumFractionDigits:2})+' МБ';
const date=(value:string|null)=>value?new Date(value).toLocaleString('ru-RU'):'—';
const labels:Record<string,string>={IDLE:'Не запущено',RUNNING:'Выполняется',PAUSED:'Приостановлено',COMPLETE:'Завершено',FAILED:'Ошибка'};
const button='rounded-lg border border-slate-600 px-3 py-2 text-sm disabled:opacity-50';

export default function AdminStorageBackup({password}:{password:string}) {
  const [status,setStatus]=useState<AdminStorageBackup|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [lifecycleConfirmed,setLifecycleConfirmed]=useState(false);
  useEffect(()=>{
    if(!password || busy) return;
    let cancelled=false, loading=false;
    const refresh=async()=>{
      if(loading) return;
      loading=true;
      try{const next=await api.adminStorageBackupStatus(password);if(!cancelled){setStatus(next);setError('');}}
      catch{if(!cancelled)setError('Не удалось получить состояние резервного копирования.');}
      finally{loading=false;}
    };
    void refresh();
    const timer=window.setInterval(()=>void refresh(),15000);
    return ()=>{cancelled=true;window.clearInterval(timer);};
  },[password,busy]);
  async function control(action:'start'|'pause'|'resume'|'abandon'){
    setBusy(true);setError('');
    try{setStatus(await api.adminStorageBackupControl(password,action));}
    catch(e){setError(e instanceof Error?e.message:'Не удалось изменить задание.');}
    finally{setBusy(false);}
  }
  async function policy(incremental:boolean){
    setBusy(true);setError('');
    try{setStatus(await api.adminStorageBackupPolicy(password,incremental,lifecycleConfirmed));setLifecycleConfirmed(false);}
    catch(e){setError(e instanceof Error?e.message:'Не удалось изменить режим.');}
    finally{setBusy(false);}
  }
  const progress=status?.count?Math.floor(100*status.verifiedCount/status.count):0;
  const last=status?.lastSuccess;
  return <section className="space-y-3 rounded-xl border border-slate-700 p-4" aria-label="Резервное копирование S3">
    <div className="flex flex-wrap justify-between gap-2"><strong>Резервное копирование S3</strong><span className="text-sm">{status?labels[status.status]??status.status:'Загрузка состояния…'}</span></div>
    <p className="text-sm text-slate-400">Независимый приватный бакет. Личные и корпоративные файлы, известные приложению на момент начала задания. Каждый объект проверяется по SHA-256; рабочие данные не меняются.</p>
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    {status && <>
      <div className="grid gap-3 sm:grid-cols-3">
        <div><p className="text-xs text-slate-400">Расписание</p><p className="font-semibold">{status.automatic?'Ежедневно':'Вручную / отключено'}</p></div>
        <div><p className="text-xs text-slate-400">Проверенные файлы</p><p className="font-semibold">{status.verifiedCount} из {status.count}</p></div>
        <div><p className="text-xs text-slate-400">Объём копии</p><p className="font-semibold">{fmt(status.verifiedBytes)} из {fmt(status.bytes)}</p></div>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-700" role="progressbar" aria-label="Прогресс резервного копирования" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-emerald-500" style={{width:progress+'%'}}/></div>
      {status.reason&&<p role="alert" className="text-sm text-amber-300">{status.reason}</p>}
      {status.lastError&&<p role="alert" className="text-sm text-rose-300">{status.lastError}</p>}
      <p className="text-xs text-slate-400">Начало: {date(status.startedAt)} · завершение: {date(status.completedAt)}</p>
      <div className="flex flex-wrap gap-2">
        {status.status==='RUNNING'?<button className={button} disabled={busy} onClick={()=>void control('pause')}>Приостановить</button>:status.status==='PAUSED'?<>
          <button className={button} disabled={busy||!!status.reason} onClick={()=>void control('resume')}>Продолжить</button>
          <button className={button} disabled={busy||status.inFlight} onClick={()=>void control('abandon')}>Завершить неполное задание</button>
        </>:<button className={button} disabled={busy||!!status.reason||status.inFlight} onClick={()=>void control('start')}>Создать резервную копию</button>}
      </div>
      <div className="space-y-2 rounded-lg border border-slate-700 p-3 text-sm">
        <strong>Экономия места: {status.incremental?'Инкрементальный режим':'Полные копии'}</strong>
        <p>Текущая копия: {status.formatVersion===2?'инкрементальная':'полная'}. Записано новых данных: {fmt(status.uploadedBytes)}; повторно использовано: {fmt(status.reusedBytes)}.</p>
        <p className="text-xs text-slate-400">Файлы с одинаковым SHA-256 и размером сохраняются один раз за 7-дневное поколение. Каждый ежедневный манифест содержит полный список файлов. Смена поколения ограничивает срок хранения удалённых данных без удаления общих объектов самим сервисом.</p>
        {!status.incremental&&<label className="flex items-start gap-2"><input type="checkbox" checked={lifecycleConfirmed} onChange={e=>setLifecycleConfirmed(e.target.checked)}/>На отдельном резервном бакете настроены правила: bubble-backups/v2/manifests/ — 14 дней; bubble-backups/v2/objects/ — 23 дня. Нет общего правила, удаляющего эти объекты раньше; учтены версии и правила хранения персональных данных.</label>}
        <button type="button" className={button} disabled={busy||!!status.reason||status.inFlight||status.status==='RUNNING'||status.status==='PAUSED'||(!status.incremental&&!lifecycleConfirmed)} onClick={()=>void policy(!status.incremental)}>{status.incremental?'Вернуть полные копии':'Включить инкрементальные копии'}</button>
      </div>
      <div className="space-y-1 rounded-lg bg-slate-950/60 p-3 text-sm">
        <strong>Последняя успешно проверенная копия</strong>
        <p>{last?date(last.completedAt):'Ещё нет'}</p>
        {last && <><p className="break-all text-xs text-slate-400">Манифест: {last.manifestKey}</p><p className="break-all text-xs text-slate-400">SHA-256: {last.manifestHash}</p>
        {(!last.targetMatches||!last.withinRetention)&&<p role="alert" className="text-amber-300">Копия устарела или настройки изменились. Не использовать как основание для очистки базы.</p>}</>}
      </div>
      <p className="text-xs text-slate-400">Срок хранения манифестов 14 дней, файлов v2 — 23 дня; правила задаются у провайдера отдельно. Успешная запись не заменяет проверку восстановления и не подтверждает, что копия до сих пор существует. Согласуйте снимок с бэкапом PostgreSQL. Никакие файлы в рабочем S3 и оригиналы в БД этот модуль не удаляет.</p>
    </>}
  </section>;
}
