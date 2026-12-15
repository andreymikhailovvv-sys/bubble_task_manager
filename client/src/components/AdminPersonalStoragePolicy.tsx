import { useState } from 'react';
import { api, formatStorageMiB, type PersonalStoragePolicy, type PersonalStoragePlan } from '../lib/api';
const names:Record<PersonalStoragePlan,string>={guest:'Гости',free:'Free',start:'Старт',pro:'Про',max:'Максимум'};
const keys=Object.keys(names) as PersonalStoragePlan[];
const button='rounded-lg border border-slate-600 px-3 py-2 text-sm disabled:opacity-50';
const fmt=(n:number)=> (n/1e9).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ГБ';
export default function AdminPersonalStoragePolicy({password,onChanged}:{password:string;onChanged:()=>void}){
  const [data,setData]=useState<PersonalStoragePolicy|null>(null);
  const [draft,setDraft]=useState<Record<PersonalStoragePlan,string>>({guest:'5',free:'50',start:'100',pro:'200',max:'400'});
  const [capacity,setCapacity]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const apply=(value:PersonalStoragePolicy)=>{
    setData(value);setDraft(Object.fromEntries(keys.map(k=>[k,String(value.limits[k])])) as Record<PersonalStoragePlan,string>);
    setCapacity(value.capacityBytes===null?'':String(value.capacityBytes/1e9));
  };
  const refresh=async()=>{setBusy(true);setError('');setNotice('');try{apply(await api.adminPersonalStoragePolicy(password));}catch(e){setError(e instanceof Error?e.message:'Не удалось загрузить настройки');}finally{setBusy(false);}};
  const save=async()=>{
    if(!data||busy)return;
    const limits=Object.fromEntries(keys.map(k=>[k,Number(draft[k])])) as Record<PersonalStoragePlan,number>;
    const capacityBytes=capacity.trim()===''?null:Math.round(Number(capacity.replace(',','.'))*1e9);
    if(keys.some((k,i)=>!Number.isSafeInteger(limits[k])||limits[k]<1||limits[k]>1048576||(i>0&&limits[k]<limits[keys[i-1]]))||(capacityBytes!==null&&(!Number.isSafeInteger(capacityBytes)||capacityBytes<1))){setError('Проверьте целые положительные лимиты, их порядок и ёмкость.');return;}
    if(!window.confirm('Применить новые квоты? Старые файлы останутся, но новые загрузки сверх лимита будут запрещены. Ёмкость здесь должна соответствовать реальному тарифу S3.'))return;
    setBusy(true);setError('');setNotice('');
    try{apply(await api.adminPersonalStoragePolicy(password,{limits,capacityBytes}));setNotice('Настройки сохранены.');onChanged();}
    catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить настройки');}finally{setBusy(false);}
  };
  return <section className="space-y-3 rounded-xl border border-slate-700 p-3" aria-label="Квоты личного хранилища">
    <div className="flex flex-wrap justify-between gap-2"><strong>Квоты и ёмкость</strong><button className={button} type="button" disabled={busy||!password} onClick={()=>void refresh()}>{data?'Обновить':'Загрузить настройки'}</button></div>
    <p className="text-xs text-slate-400">Единая квота на задачи, входящие файлы ИИ, изображения и документы. Изменения действуют без перезапуска и не удаляют существующие данные.</p>
    {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}{notice&&<p role="status" className="text-sm text-emerald-300">{notice}</p>}
    {data&&<>
      <label className="grid gap-1 text-sm">Общая ёмкость S3, ГБ (десятичные)<input className="rounded-lg border border-slate-600 bg-slate-950/60 p-2" value={capacity} inputMode="decimal" placeholder={data.effectiveCapacityBytes==null?'Не задана':String(data.effectiveCapacityBytes/1e9)} disabled={busy} onChange={event=>setCapacity(event.target.value)}/><small className="text-slate-400">Пустое поле оставляет прежнюю конфигурацию окружения (или 100 ГБ по умолчанию). Это программный предел, а не покупка места у провайдера.</small></label>
      <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="text-slate-400"><tr><th className="p-2">Тариф</th><th className="p-2">Квота, МиБ</th><th className="p-2">Аккаунты / с файлами</th><th className="p-2">Занято</th><th className="p-2">Сумма квот*</th></tr></thead><tbody>{data.plans.map(row=><tr key={row.plan} className="border-t border-slate-700"><td className="p-2">{names[row.plan]}</td><td className="p-2"><input aria-label={'Квота '+names[row.plan]} className="w-20 rounded-lg border border-slate-600 bg-slate-950/60 p-2" inputMode="numeric" value={draft[row.plan]} disabled={busy} onChange={event=>setDraft(old=>({...old,[row.plan]:event.target.value}))}/></td><td className="p-2 tabular-nums">{row.accounts} / {row.activeAccounts}</td><td className="p-2 tabular-nums">{formatStorageMiB(row.usedBytes)}</td><td className="p-2 tabular-nums">{fmt(row.potentialBytes)}</td></tr>)}</tbody></table></div>
      <p className="text-xs text-slate-400">* Теоретическая сумма сохранённых квот всех аккаунтов, не зарезервированное место. Занято включает логические файлы и в PostgreSQL, и в S3, без двойного учёта.</p>
      <button type="button" className={button} disabled={busy} onClick={()=>void save()}>Сохранить настройки</button>
    </>}
  </section>;
}
