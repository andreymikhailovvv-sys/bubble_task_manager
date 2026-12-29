import { useEffect,useState,type FormEvent } from 'react';
import { Utensils,Target,ChevronDown,Check,X,Pencil,Undo2,Plus } from 'lucide-react';
import './NutritionProposalCard.css';

type Meal='breakfast'|'lunch'|'dinner'|'snack';
const keys=['calories','protein','fat','carbs'] as const;
type Nutrient=typeof keys[number];
type Numbers=Record<Nutrient,number|null>;
type Position=Numbers&{name:string;grams:number};
type Payload=Numbers&{day:string;name:string;meal:Meal;grams:number|null;positions:Position[];source:'manual'|'estimate'|'saved'};
type GoalValues=Numbers&{waterMl:number|null};
type GoalPayload=GoalValues&{kind:'goals';before:GoalValues;beforeVersion:string|null};
type ProposalBase={id:string;status:string;entryId:string|null;updatedAt:string};
type FoodProposal=ProposalBase&{payload:Payload};
type GoalProposal=ProposalBase&{payload:GoalPayload};
export type NutritionProposal=FoodProposal|GoalProposal;
const isGoal=(proposal:NutritionProposal):proposal is GoalProposal=>'kind' in proposal.payload&&proposal.payload.kind==='goals';
const meals:Record<Meal,string>={breakfast:'Завтрак',lunch:'Обед',dinner:'Ужин',snack:'Перекус'};
const labels:Record<Nutrient,string>={calories:'Калории, ккал',protein:'Белки, г',fat:'Жиры, г',carbs:'Углеводы, г'};
const fmt=(n:number|null)=>n===null?'—':n.toLocaleString('ru-RU',{maximumFractionDigits:2});
const emptyPosition:Position={name:'',grams:0,calories:null,protein:null,fat:null,carbs:null};
async function proposalRequest(id:string,method='GET',action='',body?:unknown,signal?:AbortSignal):Promise<NutritionProposal>{
 const response=await fetch('/api/nutrition/proposals/'+encodeURIComponent(id)+action,{method,signal,credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 const data=await response.json().catch(()=>null);
 if(!response.ok)throw new Error(data?.error||'Не удалось выполнить действие');
 return data;
}
export function NutritionProposalCard({initial,onApplied}:{initial:NutritionProposal;onApplied?:()=>void}){
 return isGoal(initial)?<NutritionGoalCard initial={initial} onApplied={onApplied}/>:<NutritionFoodCard initial={initial} onApplied={onApplied}/>;
}
function NutritionFoodCard({initial,onApplied}:{initial:FoodProposal;onApplied?:()=>void}){
 const [item,setItem]=useState(initial),[expanded,setExpanded]=useState(false),[editing,setEditing]=useState(false),[draft,setDraft]=useState<Payload>(initial.payload),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{setItem(initial);},[initial]);
 useEffect(()=>{const abort=new AbortController();void proposalRequest(initial.id,'GET','',undefined,abort.signal).then(p=>{if(!abort.signal.aborted&&!isGoal(p))setItem(p);}).catch(()=>undefined);return()=>abort.abort();},[initial.id]);
 const payload=item.payload;
 const update=(key:keyof Payload,value:unknown)=>setDraft(old=>({...old,[key]:value}));
 const number=(value:string)=>value.trim()===''?null:Number(value);
 const editPosition=(i:number,key:keyof Position,value:unknown)=>setDraft(old=>({...old,positions:old.positions.map((p,j)=>j===i?{...p,[key]:value}:p)}));
 async function act(action:'apply'|'reject'|'undo'|'edit',e?:FormEvent){
  e?.preventDefault();if(busy)return;setBusy(true);setError('');
  try{
   const next=await proposalRequest(item.id,action==='edit'?'PUT':'POST',action==='edit'?'':'/'+action,action==='edit'?{...draft,expectedUpdatedAt:item.updatedAt}:{expectedUpdatedAt:item.updatedAt});
   if(isGoal(next))throw new Error('Некорректный тип предложения');setItem(next);setEditing(false);if(action==='apply'||action==='undo')onApplied?.();
  }catch(cause){setError(cause instanceof Error?cause.message:'Не удалось выполнить действие');}finally{setBusy(false);}
 }
 const field=(k:Nutrient,value:number|null,onChange:(n:number|null)=>void)=><label key={k}>{labels[k]}<input type="number" step="any" min="0" max={k==='calories'?20000:k==='carbs'?3000:2000} value={value??''} onChange={e=>onChange(number(e.target.value))}/></label>;
 return <section className="nutrition-proposal">
  <button type="button" className="nutrition-proposal-head" onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded}>
   <span className="nutrition-proposal-symbol"><Utensils size={17}/></span><span className="nutrition-proposal-heading"><strong>{item.status==='APPLIED'?'Еда записана':item.status==='REJECTED'?'Отклонено':item.status==='UNDONE'?'Запись отменена':'Добавить в дневник питания'}</strong><small>{payload.name} · {payload.grams===null?'вес не указан':fmt(payload.grams)+' г'}</small></span><ChevronDown size={16} className={expanded?'is-open':''}/>
  </button>
  <div className="nutrition-proposal-summary"><span>{fmt(payload.calories)} ккал</span><span>Б {fmt(payload.protein)}</span><span>Ж {fmt(payload.fat)}</span><span>У {fmt(payload.carbs)}</span></div>
  {(expanded||editing)&&<div className="nutrition-proposal-details"><small>{payload.day} · {meals[payload.meal]}</small><small>{payload.source==='saved'?'Из сохранённого блюда':payload.source==='manual'?'Уточнено вручную':'Оценка AI, проверьте состав и пищевую ценность'}</small>{(payload.positions||[]).map((p,i)=><div className="nutrition-proposal-position" key={i}><strong>{p.name} · {fmt(p.grams)} г</strong><small>{fmt(p.calories)} ккал · Б {fmt(p.protein)} · Ж {fmt(p.fat)} · У {fmt(p.carbs)}</small></div>)}</div>}
  {editing&&item.status==='PENDING'&&<form className="nutrition-proposal-editor" onSubmit={e=>void act('edit',e)}>
   <label>Блюдо<input required maxLength={150} value={draft.name} onChange={e=>update('name',e.target.value)}/></label><div className="nutrition-proposal-fields"><label>Дата<input type="date" required min="2000-01-01" max="2099-12-31" value={draft.day} onChange={e=>update('day',e.target.value)}/></label><label>Приём пищи<select value={draft.meal} onChange={e=>update('meal',e.target.value)}>{Object.entries(meals).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></div>
   {!draft.positions.length?<><label>Вес порции, г<input type="number" min=".1" max="20000" step="any" value={draft.grams??''} onChange={e=>update('grams',number(e.target.value))}/></label><div className="nutrition-proposal-fields">{keys.map(k=>field(k,draft[k],v=>update(k,v)))}</div></>:draft.positions.map((p,i)=><div className="nutrition-proposal-position" key={i}><div className="nutrition-proposal-actions"><strong>Позиция {i+1}</strong><button type="button" aria-label="Удалить позицию" onClick={()=>update('positions',draft.positions.filter((_,j)=>i!==j))}><X size={14}/></button></div><label>Название<input required maxLength={150} value={p.name} onChange={e=>editPosition(i,'name',e.target.value)}/></label><label>Вес, г<input type="number" required min=".1" max="20000" step="any" value={p.grams||''} onChange={e=>editPosition(i,'grams',Number(e.target.value))}/></label><div className="nutrition-proposal-fields">{keys.map(k=>field(k,p[k],v=>editPosition(i,k,v)))}</div></div>)}
   <button type="button" disabled={draft.positions.length>=30} onClick={()=>update('positions',[...draft.positions,{...emptyPosition}])}><Plus size={14}/>Позиция</button>
   <div className="nutrition-proposal-actions"><button type="button" disabled={busy} onClick={()=>setEditing(false)}>Отмена</button><button type="submit" className="nutrition-proposal-accept" disabled={busy}>Сохранить</button></div>
  </form>}
  {!editing&&item.status==='PENDING'&&<div className="nutrition-proposal-actions"><button type="button" aria-label="Отклонить" disabled={busy} onClick={()=>void act('reject')}><X size={15}/></button><button type="button" disabled={busy} onClick={()=>{setDraft({...payload,positions:payload.positions||[]});setExpanded(true);setEditing(true);}}><Pencil size={14}/>Изменить</button><button type="button" className="nutrition-proposal-accept" disabled={busy} onClick={()=>void act('apply')}><Check size={15}/>Принять</button></div>}
  {item.status==='APPLIED'&&<div className="nutrition-proposal-actions"><button type="button" disabled={busy} onClick={()=>void act('undo')}><Undo2 size={15}/>Отменить внесение</button></div>}
  {error&&<small role="alert" className="nutrition-proposal-error">{error}</small>}
 </section>;
}

const goalKeys=['calories','protein','fat','carbs','waterMl'] as const;
const goalLabels={...labels,waterMl:'Вода, мл'};
const goalMax={calories:20000,protein:2000,fat:2000,carbs:3000,waterMl:30000};
function NutritionGoalCard({initial,onApplied}:{initial:GoalProposal;onApplied?:()=>void}){
 const [item,setItem]=useState(initial),[expanded,setExpanded]=useState(false),[editing,setEditing]=useState(false),[draft,setDraft]=useState<GoalValues>(initial.payload),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{setItem(initial);},[initial]);
 useEffect(()=>{const abort=new AbortController();void proposalRequest(initial.id,'GET','',undefined,abort.signal).then(p=>{if(!abort.signal.aborted&&isGoal(p))setItem(p);}).catch(()=>undefined);return()=>abort.abort();},[initial.id]);
 async function act(action:'apply'|'reject'|'undo'|'edit',e?:FormEvent){
  e?.preventDefault();if(busy)return;setBusy(true);setError('');
  try{
   const next=await proposalRequest(item.id,action==='edit'?'PUT':'POST',action==='edit'?'':'/'+action,action==='edit'?{...draft,expectedUpdatedAt:item.updatedAt}:{expectedUpdatedAt:item.updatedAt});
   if(!isGoal(next))throw new Error('Некорректный тип предложения');
   setItem(next);setEditing(false);if(action==='apply'||action==='undo')onApplied?.();
  }catch(cause){setError(cause instanceof Error?cause.message:'Не удалось выполнить действие');}finally{setBusy(false);}
 }
 const p=item.payload;
 return <section className="nutrition-proposal">
 <button type="button" className="nutrition-proposal-head" onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded}><span className="nutrition-proposal-symbol"><Target size={17}/></span><span className="nutrition-proposal-heading"><strong>{item.status==='APPLIED'?'Дневные цели установлены':item.status==='REJECTED'?'Отклонено':item.status==='UNDONE'?'Цели восстановлены':'Установить дневные цели'}</strong><small>Ежедневные ориентиры питания</small></span><ChevronDown size={16} className={expanded?'is-open':''}/></button>
 <div className="nutrition-proposal-summary"><span>{fmt(p.calories)} ккал</span><span>Б {fmt(p.protein)}</span><span>Ж {fmt(p.fat)}</span><span>У {fmt(p.carbs)}</span><span>Вода {fmt(p.waterMl)} мл</span></div>
 {(expanded||editing)&&<div className="nutrition-proposal-details">{goalKeys.map(k=><small key={k}>{goalLabels[k]}: {fmt(p.before[k])} → {fmt(p[k])}</small>)}</div>}
 {editing&&item.status==='PENDING'&&<form className="nutrition-proposal-editor" onSubmit={e=>void act('edit',e)}><div className="nutrition-proposal-fields">{goalKeys.map(k=><label key={k}>{goalLabels[k]}<input type="number" step="1" min="1" max={goalMax[k]} value={draft[k]??''} onChange={e=>setDraft(old=>({...old,[k]:e.target.value===''?null:Number(e.target.value)}))}/></label>)}</div><div className="nutrition-proposal-actions"><button type="button" disabled={busy} onClick={()=>setEditing(false)}>Отмена</button><button type="submit" className="nutrition-proposal-accept" disabled={busy}>Сохранить</button></div></form>}
 {!editing&&item.status==='PENDING'&&<div className="nutrition-proposal-actions"><button type="button" aria-label="Отклонить" disabled={busy} onClick={()=>void act('reject')}><X size={15}/></button><button type="button" disabled={busy} onClick={()=>{setDraft(p);setExpanded(true);setEditing(true);}}><Pencil size={14}/>Изменить</button><button type="button" className="nutrition-proposal-accept" disabled={busy} onClick={()=>void act('apply')}><Check size={15}/>Принять</button></div>}
 {item.status==='APPLIED'&&<div className="nutrition-proposal-actions"><button type="button" disabled={busy} onClick={()=>void act('undo')}><Undo2 size={15}/>Вернуть прежние цели</button></div>}
 {error&&<small role="alert" className="nutrition-proposal-error">{error}</small>}
 </section>;
}
