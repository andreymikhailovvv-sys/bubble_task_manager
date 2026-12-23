import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {CreditCard,WalletCards,X} from 'lucide-react';
import {formatMinorRub as money} from './lib/economicMoney';

export type EconomicMetricKind='balance'|'income'|'expense'|'category';
type Group={totalMinor:string;categories:{name:string;amountMinor:string}[]};
type Report={income:Group;expense:Group};
type Operation={id:string;title:string;amountMinor:string;occurredAt:string;accountName:string};
type Page={operations:Operation[];nextCursor:string|null};
type Snapshot={accounts:{id:string;name:string;accountType:string;balanceMinor:string}[];totals:{balanceMinor:string;monthIncomeMinor:string;monthExpenseMinor:string;topExpenseCategory:string|null;topExpenseCategoryMinor:string}};
const share=(amount:string,total:string)=>BigInt(total)>0n?Math.min(100,Math.max(0,Number(BigInt(amount)*10000n/BigInt(total))/100)):0;
function utcMonth(){const now=new Date(),year=now.getUTCFullYear(),month=now.getUTCMonth();return {start:new Date(Date.UTC(year,month,1)).toISOString(),end:new Date(Date.UTC(year,month+1,1)).toISOString()};}
async function request<T>(path:string,signal:AbortSignal):Promise<T>{
  const response=await fetch('/api/economic/'+path,{credentials:'include',cache:'no-store',signal});
  const data=await response.json() as T&{error?:string};
  if(!response.ok)throw new Error(data.error||'Не удалось загрузить данные');return data;
}
export default function EconomicMetricDialog({kind,snapshot,light,onClose}:{kind:EconomicMetricKind;snapshot:Snapshot;light:boolean;onClose:()=>void}){
  const {totals,accounts}=snapshot,category=totals.topExpenseCategory;
  const title=kind==='balance'?'Общий баланс':kind==='income'?'Доходы за месяц':kind==='expense'?'Расходы за месяц':category||'Главная категория';
  const [report,setReport]=useState<Report|null>(null),[rows,setRows]=useState<Operation[]>([]),[nextCursor,setNextCursor]=useState<string|null>(null);
  const [pending,setPending]=useState<{cursor:string|null;attempt:number}>({cursor:null,attempt:0});
  const [busy,setBusy]=useState(kind!=='balance'&&(kind!=='category'||!!category)),[error,setError]=useState('');
  const [month]=useState(utcMonth);
  const closeRef=useRef(onClose);closeRef.current=onClose;
  const panelRef=useRef<HTMLElement>(null);
  useEffect(()=>{
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
    panelRef.current?.querySelector('button')?.focus();
    const keyboard=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeRef.current();}
      if(event.key==='Tab'){
        const buttons=Array.from(panelRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')??[]);
        const first=buttons[0],last=buttons[buttons.length-1];
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
      }
    };
    document.addEventListener('keydown',keyboard,true);
    return()=>{document.removeEventListener('keydown',keyboard,true);previous?.focus();};
  },[]);
  useEffect(()=>{
    if(kind==='balance'||(kind==='category'&&!category))return;
    const abort=new AbortController();setBusy(true);setError('');
    const load=async()=>{
      try{
        if(kind==='category'){
          const params=new URLSearchParams({...month,kind:'EXPENSE',category:category!});
          if(pending.cursor)params.set('cursor',pending.cursor);
          const page=await request<Page>('report/operations?'+params,abort.signal);
          if(abort.signal.aborted)return;
          setRows(old=>pending.cursor?[...old,...page.operations.filter(op=>!old.some(existing=>existing.id===op.id))]:page.operations);
          setNextCursor(page.nextCursor===pending.cursor?null:page.nextCursor);
        }else{
          const data=await request<Report>('report?period=month&offset=0',abort.signal);
          if(!abort.signal.aborted)setReport(data);
        }
      }catch(cause){if(!abort.signal.aborted)setError(cause instanceof Error?cause.message:'Не удалось загрузить данные');}
      finally{if(!abort.signal.aborted)setBusy(false);}
    };void load();return()=>abort.abort();
  },[kind,category,month,pending]);
  const group=kind==='income'?report?.income:report?.expense;
  const amount=kind==='balance'?totals.balanceMinor:kind==='income'?(group?.totalMinor??totals.monthIncomeMinor):kind==='expense'?(group?.totalMinor??totals.monthExpenseMinor):totals.topExpenseCategoryMinor;
  const maximum=group?.categories.reduce((max,item)=>BigInt(item.amountMinor)>max?BigInt(item.amountMinor):max,0n).toString()??'0';
  const accountGroup=(credit:boolean)=>{
    const items=accounts.filter(a=>(a.accountType==='CREDIT_CARD')===credit);
    if(credit&&!items.length)return null;
    return <section className="econ-metric-group"><h3>{credit?'Кредитные карты не входят в баланс собственных средств':'Счета, входящие в общий баланс'}</h3>{items.length?items.map(a=><div className="econ-metric-row" key={a.id}>{credit?<CreditCard size={18}/>:<WalletCards size={18}/>}<span>{a.name}</span><strong>{money(a.balanceMinor)}</strong></div>):<p>Нет счетов</p>}</section>;
  };
  return createPortal(<div className={'econ-root econ-dialog-layer'+(light?' econ-light':'')}><div className="econ-modal-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}>
    <section ref={panelRef} className={'econ-modal econ-metric-modal econ-metric-kind-'+kind} role="dialog" aria-modal="true" aria-label={title}>
      <header><h2>{title}</h2><button type="button" onClick={onClose} aria-label="Закрыть"><X size={19}/></button></header>
      <div className="econ-metric-content" aria-busy={busy}>
        <div className="econ-metric-summary"><strong>{money(amount)}</strong>{kind!=='balance'&&<small>Текущий календарный месяц (UTC)</small>}</div>
        {kind==='balance'&&<>{accountGroup(false)}{accountGroup(true)}</>}
        {(kind==='income'||kind==='expense')&&group&&<>
          <section className="econ-metric-group"><h3>График по категориям</h3>{group.categories.length?group.categories.map(item=><div className="econ-metric-chart-row" key={item.name}><span>{item.name}</span><div className="econ-metric-track" aria-hidden="true"><i style={{width:share(item.amountMinor,maximum)+'%'}}/></div></div>):<p>За месяц нет операций</p>}</section>
          {group.categories.length>0&&<section className="econ-metric-group"><h3>Разбивка по категориям</h3>{group.categories.map(item=><div className="econ-metric-category" key={item.name}><div className="econ-metric-row"><span>{item.name}</span><strong>{money(item.amountMinor)}</strong></div><div className="econ-metric-track" role="progressbar" aria-label={item.name} aria-valuenow={share(item.amountMinor,group.totalMinor)} aria-valuemin={0} aria-valuemax={100}><i style={{width:share(item.amountMinor,group.totalMinor)+'%'}}/></div></div>)}</section>}
        </>}
        {kind==='category'&&<section className="econ-metric-group"><h3>Операции категории за месяц</h3>{rows.map(op=><div key={op.id} className="econ-metric-category"><div className="econ-metric-row"><span>{op.title}</span><strong>{money(op.amountMinor)}</strong></div><small>{new Date(op.occurredAt).toLocaleDateString('ru-RU',{timeZone:'UTC'})} · {op.accountName}</small></div>)}{!busy&&!error&&!rows.length&&<p>Нет операций</p>}{nextCursor&&!busy&&!error&&<button type="button" className="econ-load-more" onClick={()=>setPending(old=>({cursor:nextCursor,attempt:old.attempt+1}))}>Показать ещё</button>}</section>}
        {busy&&<p role="status">Загрузка…</p>}{error&&<div role="alert"><p>{error}</p><button className="econ-load-more" type="button" onClick={()=>setPending(old=>({...old,attempt:old.attempt+1}))}>Повторить</button></div>}
      </div>
    </section>
  </div></div>,document.body);
}
