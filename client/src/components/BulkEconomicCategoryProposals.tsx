import {useCallback,useEffect,useState} from 'react';
import {Check,ChevronDown,ChevronUp,Layers,Loader2,RotateCcw,X} from 'lucide-react';
import type {EconomicAiProposal} from './EconomicAiProposalCard';
import {announceAppliedEconomicProposals} from './EconomicMoneyGesture';
import './BulkEconomicCategoryProposals.css';

export function isBulkEconomicCategoryBatch(proposals:readonly EconomicAiProposal[]){
 return proposals.length>5&&!!proposals[0]?.messageId&&proposals.every(p=>p.messageId===proposals[0].messageId&&p.entity==='operation'&&p.action==='update'&&Object.keys(p.payload??{}).length===1&&typeof p.payload?.category==='string');
}
type Action='approve'|'reject'|'undo';
type Result={proposals:EconomicAiProposal[];failures:Array<{id:string;error:string}>};
async function request<T>(path:string,body?:unknown):Promise<T>{
 const response=await fetch('/api/economic/assistant'+path,{credentials:'include',cache:'no-store',method:body===undefined?'GET':'POST',
  headers:{Accept:'application/json',...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const value=await response.json().catch(()=>({})) as T&{error?:string};
 if(!response.ok)throw new Error(value.error||'Не удалось обработать финансовые предложения.');
 return value;
}
const status:Record<string,string>={PENDING:'Ожидает подтверждения',APPLIED:'Применено',REJECTED:'Отклонено',UNDONE:'Отменено',CONFLICT:'Конфликт',APPLYING:'Применяется',UNDOING:'Отменяется'};
/** One request to read the whole batch; individual ledger mutations stay on the server. */
export function BulkEconomicCategoryProposals({proposals,onApplied,generalChat=true}:{proposals:EconomicAiProposal[];onApplied?:()=>void|Promise<void>;generalChat?:boolean}){
 const messageId=proposals[0]?.messageId??'';
 const root='/messages/'+encodeURIComponent(messageId);
 const [views,setViews]=useState(proposals);
 const [open,setOpen]=useState(false);
 const [busy,setBusy]=useState(false);
 const [ready,setReady]=useState(false);
 const [error,setError]=useState('');
 const [failures,setFailures]=useState<Result['failures']>([]);
 const [excluded,setExcluded]=useState<Set<string>>(new Set());
 const reload=useCallback(async()=>{const fresh=await request<EconomicAiProposal[]>(root+'/proposals');setViews(fresh);setReady(true);},[root]);
 useEffect(()=>{
  let active=true;setReady(false);setError('');setExcluded(new Set());setFailures([]);
  request<EconomicAiProposal[]>(root+'/proposals').then(fresh=>{if(active){setViews(fresh);setReady(true);}}).catch(cause=>{if(active)setError(cause instanceof Error?cause.message:'Не удалось проверить статус.');});
  return()=>{active=false;};
 },[root]);
 const eligible=views.filter(p=>p.entity==='operation'&&p.action==='update'&&Object.keys(p.payload??{}).length===1&&typeof p.payload?.category==='string');
 const pending=eligible.filter(p=>p.status==='PENDING'),applied=eligible.filter(p=>p.status==='APPLIED');
 const selection=pending.filter(p=>!excluded.has(p.id));
 const run=async(action:Action,rows:EconomicAiProposal[])=>{
  if(busy||!ready||!rows.length)return;
  setBusy(true);setError('');setFailures([]);
  try{
   const result=await request<Result>(root+'/category-batch',{action,items:rows.map(p=>({id:p.id,category:p.payload?.category}))});
   setViews(result.proposals);setFailures(result.failures);
   if(action==='approve')announceAppliedEconomicProposals(result.proposals,generalChat);
   if(action!=='reject')await onApplied?.();
  }catch(cause){
   setError(cause instanceof Error?cause.message:'Не удалось обработать пакет.');
   try{await reload();}catch{setReady(false);}
  }finally{setBusy(false);}
 };
 return <section className="econ-category-batch" aria-label="Распределение операций по категориям">
  <header className="econ-category-batch-head"><span className="econ-category-batch-icon"><Layers size={20}/></span><div><strong>Изменение категорий</strong><small>{views.length} операций · {applied.length} применено · {pending.length} ожидает</small></div></header>
  <div className="econ-category-batch-note">Меняются только категории. Суммы, даты и счета остаются прежними.</div>
  <button type="button" className="econ-category-batch-expand" onClick={()=>setOpen(v=>!v)} aria-expanded={open}>{open?'Свернуть список':'Проверить список операций'}{open?<ChevronUp size={16}/>:<ChevronDown size={16}/>}</button>
  {open&&<div className="econ-category-batch-list">{views.map(p=>{
   const failure=failures.find(f=>f.id===p.id);
   const selectable=p.status==='PENDING'&&eligible.includes(p);
   return <div key={p.id} className="econ-category-batch-row">
    {selectable&&<input type="checkbox" checked={!excluded.has(p.id)} disabled={busy} aria-label={'Выбрать '+p.description} onChange={e=>{const checked=e.target.checked;setExcluded(prev=>{const next=new Set(prev);if(checked)next.delete(p.id);else next.add(p.id);return next;});}}/>}
    <div><strong>{p.description||p.title}</strong><small>{p.details.join(' · ')}</small><small>{status[p.status]??p.status}</small>{failure&&<small role="status">{failure.error}</small>}</div>
    {p.status==='APPLIED'&&eligible.includes(p)&&<button type="button" title="Отменить эту операцию" aria-label={'Отменить '+p.description} disabled={!ready||busy} onClick={()=>void run('undo',[p])}><RotateCcw size={15}/></button>}
   </div>;
  })}</div>}
  {failures.length>0&&<div role="status" className="econ-category-batch-note">Не удалось обработать {failures.length} из выбранных операций. Проверьте список: остальные имеют фактический статус.</div>}
  {error&&<div role="status" className="econ-category-batch-note">{error} {!ready&&<button type="button" onClick={()=>{setError('');void reload().catch(cause=>setError(String(cause)));}}>Повторить проверку</button>}</div>}
  <div className="econ-category-batch-actions">
   {pending.length>0&&<><button type="button" className="econ-category-batch-primary" disabled={busy||!ready||!selection.length} onClick={()=>void run('approve',selection)}>{busy?<Loader2 size={15} className="econ-category-batch-spin"/>:<Check size={15}/>} Принять {selection.length}</button>
   <button type="button" disabled={busy||!ready||!selection.length} onClick={()=>void run('reject',selection)}><X size={15}/> Отклонить</button></>}
   {applied.length>0&&<button type="button" disabled={busy||!ready} onClick={()=>void run('undo',applied)}><RotateCcw size={15}/> Отменить {applied.length}</button>}
  </div>
 </section>;
}
