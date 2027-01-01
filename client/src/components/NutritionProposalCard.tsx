import { isAppliedNutritionFood,signalNutritionFoodRecorded } from '../lib/nutritionMascotEvents';
import { useEffect,useState,type FormEvent } from 'react';
import { Utensils,Droplets,Target,ChevronDown,ChevronRight,Check,CheckCircle2,X,Pencil,Undo2,Plus } from 'lucide-react';
import './NutritionProposalCard.css';

type Meal='breakfast'|'lunch'|'dinner'|'snack';
const keys=['calories','protein','fat','carbs'] as const;
type Nutrient=typeof keys[number];
type Numbers=Record<Nutrient,number|null>;
type Position=Numbers&{name:string;description?:string|null;grams:number};
type Payload=Numbers&{description?:string|null;planned?:boolean;planEntryId?:string;day:string;mealTime?:string|null;name:string;meal:Meal;grams:number|null;positions:Position[];source:'manual'|'estimate'|'saved'|'catalog'};
type GoalValues=Numbers&{waterMl:number|null};
type GoalPayload=GoalValues&{kind:'goals';before:GoalValues;beforeVersion:string|null};
type ProposalBase={id:string;status:string;entryId:string|null;updatedAt:string};
type FoodProposal=ProposalBase&{payload:Payload};
type GoalProposal=ProposalBase&{payload:GoalPayload};
type WaterPayload={kind:'water';day:string;waterMl:number};
type WaterProposal=ProposalBase&{payload:WaterPayload};
export type NutritionProposal=FoodProposal|GoalProposal|WaterProposal;
const isGoal=(proposal:NutritionProposal):proposal is GoalProposal=>'kind' in proposal.payload&&proposal.payload.kind==='goals';
const isWater=(proposal:NutritionProposal):proposal is WaterProposal=>'kind' in proposal.payload&&proposal.payload.kind==='water';
const meals:Record<Meal,string>={breakfast:'Завтрак',lunch:'Обед',dinner:'Ужин',snack:'Перекус'};
const labels:Record<Nutrient,string>={calories:'Калории, ккал',protein:'Белки, г',fat:'Жиры, г',carbs:'Углеводы, г'};
const fmt=(n:number|null)=>n===null?'—':n.toLocaleString('ru-RU',{maximumFractionDigits:2});
const emptyPosition:Position={name:'',grams:0,calories:null,protein:null,fat:null,carbs:null};
export async function proposalRequest(id:string,method='GET',action='',body?:unknown,signal?:AbortSignal):Promise<NutritionProposal>{
 const response=await fetch('/api/nutrition/proposals/'+encodeURIComponent(id)+action,{method,signal,credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 const data=await response.json().catch(()=>null);
 if(!response.ok)throw new Error(data?.error||'Не удалось выполнить действие');
 return data;
}
const preferenceEvent='btm:nutrition-autoapply';
function NutritionAutoApply(){
 const [value,setValue]=useState<boolean|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{const abort=new AbortController();const update=(event:Event)=>setValue((event as CustomEvent<boolean>).detail);window.addEventListener(preferenceEvent,update);
 void fetch('/api/nutrition/preferences',{credentials:'same-origin',cache:'no-store',signal:abort.signal}).then(async res=>{if(!res.ok)throw Error('Не удалось загрузить настройку');return res.json();}).then(data=>{if(!abort.signal.aborted)setValue(data.autoApply===true);}).catch(()=>{if(!abort.signal.aborted)setError('Не удалось загрузить настройку');});
 return()=>{abort.abort();window.removeEventListener(preferenceEvent,update);};},[]);
 async function toggle(next:boolean){setBusy(true);setError('');try{const res=await fetch('/api/nutrition/preferences',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({autoApply:next})});if(!res.ok)throw Error('Не удалось сохранить настройку');const data=await res.json();setValue(data.autoApply===true);window.dispatchEvent(new CustomEvent(preferenceEvent,{detail:data.autoApply===true}));}catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить настройку');}finally{setBusy(false);}}
 return <><label className="tp-autoapply nutrition-autoapply"><input type="checkbox" checked={value===true} disabled={busy||value===null} onChange={event=>void toggle(event.target.checked)}/>Применять новые изменения автоматически</label>{error&&<small role="alert" className="nutrition-proposal-error">{error}</small>}</>;
}
function openNutritionEntry(id:string){if(window.location.pathname.replace(/\/$/,'')==='/nutrition'){window.dispatchEvent(new CustomEvent('btm:nutrition-open-entry',{detail:id}));}else{window.location.assign('/nutrition?entry='+encodeURIComponent(id));}}
export function NutritionProposalCard({initial,onApplied}:{initial:NutritionProposal;onApplied?:()=>void}){
 return isGoal(initial)?<NutritionGoalCard initial={initial} onApplied={onApplied}/>:isWater(initial)?<NutritionWaterCard initial={initial} onApplied={onApplied}/>:<NutritionFoodCard initial={initial} onApplied={onApplied}/>;
}
function NutritionFoodCard({initial,onApplied}:{initial:FoodProposal;onApplied?:()=>void}){
 const [item,setItem]=useState(initial),[expanded,setExpanded]=useState(false),[editing,setEditing]=useState(false),[draft,setDraft]=useState<Payload>(initial.payload),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{setItem(initial);},[initial]);
 useEffect(()=>{const abort=new AbortController();void proposalRequest(initial.id,'GET','',undefined,abort.signal).then(p=>{if(!abort.signal.aborted&&!isGoal(p)&&!isWater(p))setItem(p);}).catch(()=>undefined);return()=>abort.abort();},[initial.id]);
 const payload=item.payload;
 const update=(key:keyof Payload,value:unknown)=>setDraft(old=>({...old,[key]:value}));
 const number=(value:string)=>value.trim()===''?null:Number(value);
 const editPosition=(i:number,key:keyof Position,value:unknown)=>setDraft(old=>({...old,positions:old.positions.map((p,j)=>j===i?{...p,[key]:value}:p)}));
 async function act(action:'apply'|'reject'|'undo'|'edit',e?:FormEvent){
  e?.preventDefault();if(busy)return;setBusy(true);setError('');
  try{
   if(action==='apply'||action==='edit'){
    const response=await fetch('/api/nutrition/check-exclusions',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(action==='edit'?draft:payload)});
    if(!response.ok)throw Error('Не удалось проверить ограничения');
    const check=await response.json();if(check.message&&!window.confirm(check.message+' Продолжить?'))return;
   }
   const next=await proposalRequest(item.id,action==='edit'?'PUT':'POST',action==='edit'?'':'/'+action,action==='edit'?{...draft,expectedUpdatedAt:item.updatedAt}:{expectedUpdatedAt:item.updatedAt});
   if(isGoal(next)||isWater(next))throw new Error('Некорректный тип предложения');if(action==='apply'&&item.status==='PENDING'&&isAppliedNutritionFood(next))signalNutritionFoodRecorded();setItem(next);setEditing(false);if(action==='apply'||action==='undo')onApplied?.();
  }catch(cause){setError(cause instanceof Error?cause.message:'Не удалось выполнить действие');}finally{setBusy(false);}
 }
 const field=(k:Nutrient,value:number|null,onChange:(n:number|null)=>void)=><label key={k}>{labels[k]}<input type="number" step="any" min="0" max={k==='calories'?20000:k==='carbs'?3000:2000} value={value??''} onChange={e=>onChange(number(e.target.value))}/></label>;
 return <section className="nutrition-proposal" data-status={item.status}>
  <button type="button" className="nutrition-proposal-head" onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded}>
   <span className="nutrition-proposal-symbol"><Utensils size={17}/></span><span className="nutrition-proposal-heading"><strong>{item.status==='APPLIED'?(payload.planned?'Еда запланирована':'Еда записана'):item.status==='REJECTED'?'Отклонено':item.status==='UNDONE'?'Запись отменена':payload.planned?'Запланировать еду':payload.planEntryId?'Подтвердить приём пищи':'Добавить в дневник питания'}</strong><small>{payload.name} · {payload.grams===null?'вес не указан':fmt(payload.grams)+' г'}</small></span>{item.status==='APPLIED'?<CheckCircle2 size={18} className="nutrition-applied-check"/>:<ChevronDown size={16} className={expanded?'is-open':''}/>}
  </button>
  <div className="nutrition-proposal-items">{item.status==='APPLIED'&&item.entryId?<button type="button" className="nutrition-proposal-entry" onClick={()=>openNutritionEntry(item.entryId!)}><span><small>{payload.planned?'План питания':'Запись питания'} · {meals[payload.meal]}</small><strong>{payload.name}</strong><small>{fmt(payload.grams)} г · {fmt(payload.calories)} ккал · Б {fmt(payload.protein)} · Ж {fmt(payload.fat)} · У {fmt(payload.carbs)}</small></span><ChevronRight size={16}/></button>:<div className="nutrition-proposal-summary"><span>{fmt(payload.calories)} ккал</span><span>Б {fmt(payload.protein)}</span><span>Ж {fmt(payload.fat)}</span><span>У {fmt(payload.carbs)}</span></div>}</div>
  {(expanded||editing)&&<div className="nutrition-proposal-details"><small>{payload.day} · {payload.mealTime||'Время не указано'} · {meals[payload.meal]}</small>{payload.description&&<p className="nutrition-proposal-description">{payload.description}</p>}<small>{payload.source==='catalog'?'USDA SR Legacy · справочные значения':payload.source==='saved'?'Из сохранённого блюда':payload.source==='manual'?'Уточнено вручную':'Оценка AI, проверьте состав и пищевую ценность'}</small>{(payload.positions||[]).map((p,i)=><div className="nutrition-proposal-position" key={i}><strong>{p.name} · {fmt(p.grams)} г</strong>{p.description&&<small>{p.description}</small>}<small>{fmt(p.calories)} ккал · Б {fmt(p.protein)} · Ж {fmt(p.fat)} · У {fmt(p.carbs)}</small></div>)}</div>}
  {editing&&item.status==='PENDING'&&<form className="nutrition-proposal-editor" onSubmit={e=>void act('edit',e)}>
   <label>Блюдо<input required maxLength={150} value={draft.name} onChange={e=>update('name',e.target.value)}/></label><label>Описание / рецепт<textarea rows={3} maxLength={4000} value={draft.description??''} onChange={e=>update('description',e.target.value)}/></label><div className="nutrition-proposal-fields"><label>Дата<input type="date" required disabled={!!payload.planEntryId} min="2000-01-01" max="2099-12-31" value={draft.day} onChange={e=>update('day',e.target.value)}/></label><label>Время<input type="time" required disabled={!!payload.planEntryId} value={draft.mealTime||''} onChange={e=>update('mealTime',e.target.value)}/></label><label>Приём пищи<select value={draft.meal} onChange={e=>update('meal',e.target.value)}>{Object.entries(meals).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></div>
   {!draft.positions.length?<><label>Вес порции, г<input type="number" min=".1" max="20000" step="any" value={draft.grams??''} onChange={e=>update('grams',number(e.target.value))}/></label><div className="nutrition-proposal-fields">{keys.map(k=>field(k,draft[k],v=>update(k,v)))}</div></>:draft.positions.map((p,i)=><div className="nutrition-proposal-position" key={i}><div className="nutrition-proposal-actions"><strong>Позиция {i+1}</strong><button type="button" aria-label="Удалить позицию" onClick={()=>update('positions',draft.positions.filter((_,j)=>i!==j))}><X size={14}/></button></div><label>Название<input required maxLength={150} value={p.name} onChange={e=>editPosition(i,'name',e.target.value)}/></label><label>Описание<textarea rows={2} maxLength={4000} value={p.description??''} onChange={e=>editPosition(i,'description',e.target.value)}/></label><label>Вес, г<input type="number" required min=".1" max="20000" step="any" value={p.grams||''} onChange={e=>editPosition(i,'grams',Number(e.target.value))}/></label><div className="nutrition-proposal-fields">{keys.map(k=>field(k,p[k],v=>editPosition(i,k,v)))}</div></div>)}
   <button type="button" disabled={draft.positions.length>=30} onClick={()=>update('positions',[...draft.positions,{...emptyPosition}])}><Plus size={14}/>Позиция</button>
   <div className="nutrition-proposal-actions"><button type="button" disabled={busy} onClick={()=>setEditing(false)}>Отмена</button><button type="submit" className="nutrition-proposal-accept" disabled={busy}>Сохранить</button></div>
  </form>}
  {!editing&&item.status==='PENDING'&&<div className="nutrition-proposal-actions tp-proposal-actions"><button type="button" className="tp-secondary tp-action-edit" disabled={busy} onClick={()=>{setDraft({...payload,mealTime:payload.mealTime??new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date()),positions:payload.positions||[]});setExpanded(true);setEditing(true);}}><Pencil size={14}/>Изменить</button><button type="button" className="tp-primary tp-action-complete nutrition-proposal-accept" disabled={busy} onClick={()=>void act('apply')}><Check size={15}/>Применить</button><button type="button" className="tp-secondary tp-action-delete tp-proposal-cancel" disabled={busy} onClick={()=>void act('reject')}><X size={15}/>Отменить</button></div>}
  {item.status==='APPLIED'&&<div className="nutrition-proposal-actions tp-proposal-actions">{item.entryId&&<button type="button" className="tp-secondary tp-action-edit" onClick={()=>openNutritionEntry(item.entryId!)}><Pencil size={14}/>Изменить</button>}<button type="button" className="tp-secondary tp-action-delete tp-proposal-cancel" disabled={busy} onClick={()=>void act('undo')}><Undo2 size={15}/>Отменить</button></div>}
  {!payload.planned&&!payload.planEntryId&&<NutritionAutoApply/>}
  {error&&<small role="alert" className="nutrition-proposal-error">{error}</small>}
 </section>;
}

function NutritionWaterCard({initial,onApplied}:{initial:WaterProposal;onApplied?:()=>void}){
 const [item,setItem]=useState(initial),[expanded,setExpanded]=useState(false),[editing,setEditing]=useState(false),[draft,setDraft]=useState<WaterPayload>(initial.payload),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{setItem(initial);},[initial]);
 useEffect(()=>{const abort=new AbortController();void proposalRequest(initial.id,'GET','',undefined,abort.signal).then(p=>{if(!abort.signal.aborted&&isWater(p))setItem(p);}).catch(()=>undefined);return()=>abort.abort();},[initial.id]);
 async function act(action:'apply'|'reject'|'undo'|'edit',e?:FormEvent){
  e?.preventDefault();if(busy)return;setBusy(true);setError('');
  try{
   const next=await proposalRequest(item.id,action==='edit'?'PUT':'POST',action==='edit'?'':'/'+action,action==='edit'?{...draft,expectedUpdatedAt:item.updatedAt}:{expectedUpdatedAt:item.updatedAt});
   if(!isWater(next))throw new Error('Некорректный тип предложения');
   setItem(next);setEditing(false);if(action==='apply'||action==='undo')onApplied?.();
  }catch(cause){setError(cause instanceof Error?cause.message:'Не удалось выполнить действие');}finally{setBusy(false);}
 }
 const p=item.payload;
 return <section className="nutrition-proposal" data-status={item.status}>
  <button type="button" className="nutrition-proposal-head" onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded}><span className="nutrition-proposal-symbol"><Droplets size={17}/></span><span className="nutrition-proposal-heading"><strong>{item.status==='APPLIED'?'Вода записана':item.status==='REJECTED'?'Отклонено':item.status==='UNDONE'?'Запись отменена':'Записать воду'}</strong><small>{fmt(p.waterMl)} мл · {p.day}</small></span>{item.status==='APPLIED'?<CheckCircle2 size={18} className="nutrition-applied-check"/>:<ChevronDown size={16} className={expanded?'is-open':''}/>}</button>
  {item.status==='APPLIED'&&item.entryId?<button type="button" className="nutrition-proposal-entry" onClick={()=>openNutritionEntry(item.entryId!)}><span><small>Запись воды</small><strong>{fmt(p.waterMl)} мл</strong><small>{p.day}</small></span><ChevronRight size={16}/></button>:<div className="nutrition-proposal-summary"><span>Вода {fmt(p.waterMl)} мл</span></div>}
  {expanded&&<div className="nutrition-proposal-details"><small>Дата: {p.day}</small><small>Фактически выпитая вода, не изменение дневной цели.</small></div>}
  {editing&&item.status==='PENDING'&&<form className="nutrition-proposal-editor" onSubmit={e=>void act('edit',e)}><div className="nutrition-proposal-fields"><label>Дата<input type="date" required min="2000-01-01" max="2099-12-31" value={draft.day} onChange={e=>setDraft(old=>({...old,day:e.target.value}))}/></label><label>Объём, мл<input type="number" required min="1" max="10000" step="1" value={draft.waterMl||''} onChange={e=>setDraft(old=>({...old,waterMl:Number(e.target.value)}))}/></label></div><div className="nutrition-proposal-actions"><button type="button" disabled={busy} onClick={()=>setEditing(false)}>Отмена</button><button type="submit" className="nutrition-proposal-accept" disabled={busy}>Сохранить</button></div></form>}
  {!editing&&item.status==='PENDING'&&<div className="nutrition-proposal-actions tp-proposal-actions"><button type="button" className="tp-secondary tp-action-edit" disabled={busy} onClick={()=>{setDraft(p);setExpanded(true);setEditing(true);}}><Pencil size={14}/>Изменить</button><button type="button" className="tp-primary tp-action-complete nutrition-proposal-accept" disabled={busy} onClick={()=>void act('apply')}><Check size={15}/>Применить</button><button type="button" className="tp-secondary tp-action-delete tp-proposal-cancel" disabled={busy} onClick={()=>void act('reject')}><X size={15}/>Отменить</button></div>}
  {item.status==='APPLIED'&&<div className="nutrition-proposal-actions tp-proposal-actions">{item.entryId&&<button type="button" className="tp-secondary tp-action-edit" onClick={()=>openNutritionEntry(item.entryId!)}><Pencil size={14}/>Изменить</button>}<button type="button" className="tp-secondary tp-action-delete tp-proposal-cancel" disabled={busy} onClick={()=>void act('undo')}><Undo2 size={15}/>Отменить</button></div>}
  <NutritionAutoApply/>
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
 return <section className="nutrition-proposal" data-status={item.status}>
 <button type="button" className="nutrition-proposal-head" onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded}><span className="nutrition-proposal-symbol"><Target size={17}/></span><span className="nutrition-proposal-heading"><strong>{item.status==='APPLIED'?'Дневные цели установлены':item.status==='REJECTED'?'Отклонено':item.status==='UNDONE'?'Цели восстановлены':'Установить дневные цели'}</strong><small>Ежедневные ориентиры питания</small></span>{item.status==='APPLIED'?<CheckCircle2 size={18} className="nutrition-applied-check"/>:<ChevronDown size={16} className={expanded?'is-open':''}/>}</button>
 <div className="nutrition-proposal-summary"><span>{fmt(p.calories)} ккал</span><span>Б {fmt(p.protein)}</span><span>Ж {fmt(p.fat)}</span><span>У {fmt(p.carbs)}</span><span>Вода {fmt(p.waterMl)} мл</span></div>
 {(expanded||editing)&&<div className="nutrition-proposal-details">{goalKeys.map(k=><small key={k}>{goalLabels[k]}: {fmt(p.before[k])} → {fmt(p[k])}</small>)}</div>}
 {editing&&item.status==='PENDING'&&<form className="nutrition-proposal-editor" onSubmit={e=>void act('edit',e)}><div className="nutrition-proposal-fields">{goalKeys.map(k=><label key={k}>{goalLabels[k]}<input type="number" step="1" min="1" max={goalMax[k]} value={draft[k]??''} onChange={e=>setDraft(old=>({...old,[k]:e.target.value===''?null:Number(e.target.value)}))}/></label>)}</div><div className="nutrition-proposal-actions"><button type="button" disabled={busy} onClick={()=>setEditing(false)}>Отмена</button><button type="submit" className="nutrition-proposal-accept" disabled={busy}>Сохранить</button></div></form>}
 {!editing&&item.status==='PENDING'&&<div className="nutrition-proposal-actions tp-proposal-actions"><button type="button" className="tp-secondary tp-action-edit" disabled={busy} onClick={()=>{setDraft(p);setExpanded(true);setEditing(true);}}><Pencil size={14}/>Изменить</button><button type="button" className="tp-primary tp-action-complete nutrition-proposal-accept" disabled={busy} onClick={()=>void act('apply')}><Check size={15}/>Применить</button><button type="button" className="tp-secondary tp-action-delete tp-proposal-cancel" disabled={busy} onClick={()=>void act('reject')}><X size={15}/>Отменить</button></div>}
 {item.status==='APPLIED'&&<div className="nutrition-proposal-actions tp-proposal-actions"><button type="button" className="tp-secondary tp-action-delete tp-proposal-cancel" disabled={busy} onClick={()=>void act('undo')}><Undo2 size={15}/>Вернуть прежние цели</button></div>}
 <NutritionAutoApply/>
 {error&&<small role="alert" className="nutrition-proposal-error">{error}</small>}
 </section>;
}
