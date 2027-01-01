import { signalNutritionFoodRecorded } from './lib/nutritionMascotEvents';
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode, type MouseEvent, type KeyboardEvent } from 'react';
import { Utensils, LayoutDashboard, BookOpen, Settings2, Menu, X, Plus, ChevronLeft, ChevronRight, Flame, Droplets, Beef, Nut, Wheat, Coffee, Sun, Moon, Apple, Pencil, Trash2, Sparkles, Coins, Star, Leaf, Dumbbell, Scale, CalendarDays } from 'lucide-react';
import ModuleRail from './components/ModuleRail';
import { ModuleSwitcher } from './components/PlannerNavigation';
import { SubscriptionWeeklyRing } from './components/SubscriptionLimitPanel';
import { PlanikMascot } from './components/PlanikMascot';
import { hasNutritionArrival } from './components/NutritionMascotSkins';
import { useMascotWardrobe, MascotWardrobeTrigger, MascotWardrobeDialog } from './components/MascotWardrobe';
import { PlanikReplySpeech } from './components/PlanikReplySpeech';
import { TestPageChat } from './TestPageChat';
import { createPortal } from 'react-dom';
import './TestPage.css';
import { api, type CurrentUser } from './lib/api';
import { loadThemePreference, resolveThemeMode, type EffectiveTheme } from './lib/autoTheme';
import { connectWorkspaceChanges, listenWorkspaceChanges } from './lib/workspaceChanges';
import { plannerModuleHref } from './lib/plannerWorkspaceMode';
import { calculateNutritionTemplate, nutritionTemplateInfo, type NutritionTemplate, type NutritionTemplateInput } from './lib/nutritionGoalTemplates';
import { scaledDish } from './lib/nutritionPortions';
import { nutritionGoalTransitions,claimNutritionGoalNotice,type NutritionGoalObservation } from './lib/nutritionGoalNotices';
import { calendarLocalValue } from './lib/testPageCalendar';
import { NutritionCalendar, type NutritionCalendarData } from './components/NutritionCalendar';
import { NutritionMealReminders } from './components/NutritionMealReminder';
import { NutritionGoalRing } from './components/NutritionGoalRing';
import type { StrikeStatus } from './lib/strikeMode';
import './NutritionApp.css';

const measures = ['calories','protein','fat','carbs','waterMl'] as const;
type Measure = typeof measures[number];
type Values = Record<Measure,number>;
type Goals = Record<Measure,number|null>;
type Meal = 'breakfast'|'lunch'|'dinner'|'snack';
type Position={name:string;description?:string|null;grams:number;calories:number|null;protein:number|null;fat:number|null;carbs:number|null};
type Dish=Position & {id:string;positions:Position[]|null;catalogFdcId?:number};
type CatalogProduct={fdcId:number;name:string;originalName:string;category:string|null;source:string}&Pick<Position,'calories'|'protein'|'fat'|'carbs'>;
const catalogReference=(p:CatalogProduct):Dish=>({id:'catalog:'+p.fdcId,catalogFdcId:p.fdcId,name:p.name.slice(0,150),grams:100,calories:p.calories,protein:p.protein,fat:p.fat,carbs:p.carbs,positions:[]});
export type Entry = {id:string;day:string;mealTime?:string|null;plannedAt?:string|null;kind:'food'|'water';meal:Meal|null;name:string|null;description?:string|null;grams:number|null;positions?:Position[]|null;source?:string} & Goals;
type Exclusion={id:string;name:string;reason:'allergy'|'restriction'|'preference';note?:string|null};
type Snapshot = {exclusions?:Exclusion[];goals:Goals;entries:Entry[];dishes:Dish[];total:Values;missing:Record<Exclude<Measure,'waterMl'>,number>};
type Section = 'overview'|'diary'|'dishes'|'calendar';
type Editor = {kind:'food'|'water'|'goals';entry?:Entry;meal?:Meal;dish?:Dish;saveDishOnly?:boolean;planned?:boolean;day?:string;mealTime?:string};
const mealGroups = [{key:'breakfast',name:'Завтрак',Icon:Coffee},{key:'lunch',name:'Обед',Icon:Sun},{key:'snack',name:'Перекус',Icon:Apple},{key:'dinner',name:'Ужин',Icon:Moon}] as const;
const metrics = [{key:'protein',name:'Белки',Icon:Beef},{key:'fat',name:'Жиры',Icon:Nut},{key:'carbs',name:'Углеводы',Icon:Wheat}] as const;
const goalLabels:Record<Measure,string>={calories:'Калории, ккал',protein:'Белки, г',fat:'Жиры, г',carbs:'Углеводы, г',waterMl:'Вода, мл'};
const fmt=(n:number)=>n.toLocaleString('ru-RU',{maximumFractionDigits:1});
function today(timeZone?:string|null){
  try{
    const parts=new Intl.DateTimeFormat('en-CA',{timeZone:timeZone||undefined,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const part=(type:string)=>parts.find(p=>p.type===type)?.value;
    return part('year')+'-'+part('month')+'-'+part('day');
  }catch{return today(null);}
}
function shift(day:string,delta:number){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+delta);return d.toISOString().slice(0,10);}
function prettyDay(day:string){return new Date(day+'T12:00:00Z').toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});}
async function request<T>(path:string,method='GET',body?:unknown,signal?:AbortSignal):Promise<T>{
  const response=await fetch('/api/nutrition'+path,{method,credentials:'same-origin',cache:'no-store',signal,...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw new Error(data?.error||'Не удалось выполнить запрос');
  return data as T;
}
function Progress({value,goal}:{value:number;goal:number|null}){
  const percent=goal?Math.min(100,Math.max(0,value/goal*100)):0;
  return <div className="nu-progress" role="progressbar" aria-label="Прогресс к цели" aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100}><span style={{width:percent+'%'}}/></div>;
}
function Dialog({title,close,children,busy=false}:{title:string;close:()=>void;children:ReactNode;busy?:boolean}){
  const ref=useRef<HTMLDialogElement>(null);
  const backdropPressRef=useRef(false);
  useEffect(()=>{const dialog=ref.current;if(dialog&&!dialog.open)dialog.showModal();return()=>{if(dialog?.open)dialog.close();};},[]);
  return <dialog ref={ref} className="nu-dialog" aria-labelledby="nu-dialog-title" onCancel={e=>{e.preventDefault();if(!busy)close();}} onPointerDown={e=>{backdropPressRef.current=e.target===e.currentTarget&&e.button===0;}} onPointerCancel={()=>{backdropPressRef.current=false;}} onClick={e=>{const dismiss=backdropPressRef.current&&e.target===e.currentTarget;backdropPressRef.current=false;if(dismiss&&!busy)close();}}>
    <div className="nu-dialog-inner"><header><h2 id="nu-dialog-title">{title}</h2><button type="button" className="nu-icon nu-close" aria-label="Закрыть" onClick={close} disabled={busy}><X size={19}/></button></header>{children}</div>
  </dialog>;
}
const foodKeys=['calories','protein','fat','carbs'] as const;
const positionFields=['name','description','grams',...foodKeys] as const;
type PositionDraft=Record<typeof positionFields[number],string>&{catalog?:Dish};
const toDraft=(p?:Position):PositionDraft=>({
  name:p?.name??'',
  description:p?.description??'',
  grams:p?.grams==null?'':String(p.grams),
  calories:p?.calories==null?'':String(p.calories),
  protein:p?.protein==null?'':String(p.protein),
  fat:p?.fat==null?'':String(p.fat),
  carbs:p?.carbs==null?'':String(p.carbs),
});
const fromDraft=(p:PositionDraft):Position=>({name:p.name,description:p.description,grams:Number(p.grams),calories:p.calories.trim()?Number(p.calories):null,protein:p.protein.trim()?Number(p.protein):null,fat:p.fat.trim()?Number(p.fat):null,carbs:p.carbs.trim()?Number(p.carbs):null});

const metricNames:Record<Measure,string>={calories:'Калории за день',protein:'Белки за день',fat:'Жиры за день',carbs:'Углеводы за день',waterMl:'Вода за день'};
function MetricDetail({metric,data,day,close,onEntry}:{metric:Measure;data:Snapshot;day:string;close:()=>void;onEntry:(entry:Entry)=>void}){
  const goal=data.goals[metric], total=data.total[metric], unit=metric==='waterMl'?'мл':metric==='calories'?'ккал':'г';
  const missing=metric==='waterMl'?0:data.missing[metric];
  const rows=data.entries.filter(entry=>!entry.plannedAt&&(metric==='waterMl'?entry.kind==='water':entry.kind==='food'));
  const percent=goal===null?null:Math.round(total/goal*100);
  const css=metric==='waterMl'?'nu-water-detail':metric==='calories'?'nu-calorie-detail':'nu-'+metric;
  const amount=(value:number|null)=>value===null?'Не указано':fmt(value)+' '+unit;
  return <Dialog title={metricNames[metric]} close={close}><div className={'nu-metric-detail '+css}>
    <p className="nu-note">{prettyDay(day)}</p>
    <div className="nu-detail-total"><div><strong>{amount(total)}</strong><small>{goal===null?'Цель не установлена':'Цель: '+amount(goal)}</small></div>{percent!==null&&<b>{percent}%</b>}</div>
    {goal!==null&&<Progress value={total} goal={goal}/>}
    {missing>0&&<p className="nu-note">Неполные данные: {missing} записей без значения. Итог учитывает только известные значения.</p>}
    <h3>{metric==='waterMl'?'Записи воды':'Источники за день'}</h3>
    {!rows.length?<p className="nu-note">За этот день записей пока нет.</p>:<div className="nu-detail-list">{rows.map((entry,index)=>{
      const value=entry[metric],meal=mealGroups.find(group=>group.key===entry.meal)?.name;
      return <button type="button" className="nu-detail-row" key={entry.id} onClick={()=>onEntry(entry)}>
        <span className="nu-detail-row-head"><strong>{entry.kind==='water'?'Вода '+(index+1):entry.name}</strong><b>{amount(value)}</b></span>
        {entry.kind==='food'&&<small>{[meal,entry.grams!==null?fmt(entry.grams)+' г':null,entry.source==='estimate'?'Оценка AI':entry.source==='catalog'?'USDA SR Legacy':null].filter(Boolean).join(' · ')}</small>}
        {value!==null&&total>0&&<div className="nu-progress" role="progressbar" aria-label="Доля в известном дневном итоге" aria-valuenow={Math.round(value/total*100)} aria-valuemin={0} aria-valuemax={100}><span style={{width:Math.min(100,value/total*100)+'%'}}/></div>}
        {value!==null&&total>0&&<small>{Math.round(value/total*100)}% от известного итога</small>}
      </button>;
    })}</div>}
    </div></Dialog>;
}
type CatalogPage={products:CatalogProduct[];total:number;nextOffset:number|null;savedDishes?:Dish[]};
const dishSearchKey=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function CatalogPicker({value,onChange,onChoose,dishes,onChooseDish,disabled=false,autoFocus=false}:{value:string;onChange:(name:string)=>void;onChoose:(product:CatalogProduct)=>void;dishes?:Dish[];onChooseDish?:(dish:Dish)=>void;disabled?:boolean;autoFocus?:boolean}){
  const [open,setOpen]=useState(false),[results,setResults]=useState<(CatalogPage&{query:string})|null>(null),[error,setError]=useState(''),[loadingMore,setLoadingMore]=useState(false);
  const controllerRef=useRef<AbortController|null>(null);
  const anchorRef=useRef<HTMLInputElement>(null),popupRef=useRef<HTMLDivElement>(null);
  const [placement,setPlacement]=useState<{left:number;top:number;width:number;maxHeight:number}|null>(null);
  const [portalHost,setPortalHost]=useState<HTMLElement|null>(null);
  useEffect(()=>{
    if(!open||disabled)return;
    const input=anchorRef.current;if(!input)return;
    const dialog=input.closest('dialog');if(!dialog)return;
    setPortalHost(dialog);
    const position=()=>{
      const r=input.getBoundingClientRect(),d=dialog.getBoundingClientRect();
      const visual=window.visualViewport;
      const bottom=Math.min(d.bottom-8,(visual?.offsetTop??0)+(visual?.height??window.innerHeight)-8);
      const topLimit=Math.max(d.top+8,visual?.offsetTop??8);
      const below=bottom-r.bottom-5,above=r.top-topLimit-5;
      const flip=below<160&&above>below;
      const height=Math.max(80,flip?above:below);
      const width=Math.min(r.width,window.innerWidth-16);
      setPlacement({left:Math.max(8,Math.min(r.left,window.innerWidth-width-8)),top:flip?Math.max(topLimit,r.top-height-5):r.bottom+5,width,maxHeight:height});
    };
    position();window.addEventListener('resize',position);dialog.addEventListener('scroll',position);
    window.visualViewport?.addEventListener('resize',position);window.visualViewport?.addEventListener('scroll',position);
    const outside=(e:PointerEvent)=>{if(e.target instanceof Node&&!input.contains(e.target)&&!popupRef.current?.contains(e.target))setOpen(false);};
    document.addEventListener('pointerdown',outside,true);
    return()=>{window.removeEventListener('resize',position);dialog.removeEventListener('scroll',position);window.visualViewport?.removeEventListener('resize',position);window.visualViewport?.removeEventListener('scroll',position);document.removeEventListener('pointerdown',outside,true);};
  },[open,disabled]);
  const q=value.trim(),includeSaved=!!onChooseDish;
  useEffect(()=>{
    setError('');setLoadingMore(false);
    if(q.length<2||disabled||!open)return;
    const controller=new AbortController();controllerRef.current=controller;
    const timer=window.setTimeout(()=>{void request<CatalogPage>('/catalog?q='+encodeURIComponent(q)+(includeSaved?'&saved=1':''),'GET',undefined,controller.signal).then(data=>{if(!controller.signal.aborted)setResults({query:q,...data});}).catch(()=>{if(!controller.signal.aborted)setError('Каталог временно недоступен. Можно заполнить вручную.');});},250);
    return()=>{window.clearTimeout(timer);controller.abort();if(controllerRef.current===controller)controllerRef.current=null;};
  },[q,disabled,open,includeSaved]);
  const matches=results?.query===q?results:null;
  const localSaved=(dishes||[]).filter(d=>dishSearchKey(q).split(' ').every(word=>dishSearchKey(d.name).includes(word)));
  const savedMatches=includeSaved?(matches?.savedDishes??localSaved):[];
  const showMatches=open&&!disabled&&!!portalHost&&!!placement&&(savedMatches.length>0||q.length>=2);
  useEffect(()=>{
    const popup=popupRef.current;
    if(!showMatches||!popup||typeof popup.showPopover!=='function')return;
    // Keep the popup in the native dialog for modal accessibility, but lift it
    // above clipping and scrolling ancestors with a manual top-layer popover.
    popup.setAttribute('popover','manual');
    try{popup.showPopover();}catch{popup.removeAttribute('popover');return;}
    return()=>{if(popup.matches(':popover-open'))popup.hidePopover();popup.removeAttribute('popover');};
  },[showMatches,portalHost]);
  const more=()=>{
    if(!matches||matches.nextOffset===null||loadingMore||disabled)return;
    const controller=controllerRef.current;if(!controller||controller.signal.aborted)return;
    setLoadingMore(true);setError('');
    void request<CatalogPage>('/catalog?q='+encodeURIComponent(q)+'&offset='+matches.nextOffset,'GET',undefined,controller.signal).then(page=>{
      if(!controller.signal.aborted)setResults(old=>old?.query===q?{...old,total:page.total,nextOffset:page.nextOffset,products:[...old.products,...page.products.filter(p=>!old.products.some(existing=>existing.fdcId===p.fdcId))]}:old);
    }).catch(()=>{if(!controller.signal.aborted)setError('Не удалось загрузить ещё. Повторите попытку.');}).finally(()=>{if(!controller.signal.aborted)setLoadingMore(false);});
  };
  const finish=()=>{setOpen(false);setResults(null);setError('');};
  return <div className="nu-catalog-picker" onKeyDown={e=>{if(e.key==='Escape'&&open){e.preventDefault();e.stopPropagation();setOpen(false);anchorRef.current?.focus();}}} onBlur={e=>{const target=e.relatedTarget as Node|null;if(target&&!e.currentTarget.contains(target)&&!popupRef.current?.contains(target))setOpen(false);}}>
    <label>Введите блюдо или продукт<input ref={anchorRef} type="text" autoFocus={autoFocus} aria-expanded={open} required maxLength={150} disabled={disabled} value={value} onFocus={()=>setOpen(true)} onClick={()=>setOpen(true)} onChange={e=>{onChange(e.target.value);setOpen(true);if(e.target.value.trim()!==q){setResults(null);setError('');}}} placeholder="Например, омлет или макароны" autoComplete="off"/></label>
    {showMatches&&portalHost&&placement&&createPortal(<div ref={popupRef} className="nu-catalog-results nu-catalog-overlay" style={placement} aria-label="Совпадения блюд и продуктов">
      {savedMatches.length>0&&<><p className="nu-note nu-search-heading">Сохранённые блюда</p>{savedMatches.map(d=><button type="button" className="nu-catalog-result" key={'dish:'+d.id} onMouseDown={e=>e.preventDefault()} onClick={()=>{onChooseDish?.(d);finish();}}><strong className="nu-saved-dish-name"><Star size={15} fill="currentColor"/>{d.name}</strong><small>Порция {fmt(d.grams)} г · {d.calories===null?'—':fmt(d.calories)} ккал</small></button>)}</>}
      {q.length>=2&&(matches===null?<p role="status" className="nu-note">{error||'Ищем в каталоге…'}</p>:matches.total===0?<p role="status" className="nu-note">{savedMatches.length?'В каталоге совпадений нет.':'Совпадений нет. Можно оставить название вручную.'}</p>:<><p role="status" className="nu-note nu-search-heading">Каталог · найдено {matches.total.toLocaleString('ru-RU')} · показано {matches.products.length.toLocaleString('ru-RU')}</p>{matches.products.map(product=><button type="button" className="nu-catalog-result" title={product.originalName} key={product.fdcId} onMouseDown={e=>e.preventDefault()} onClick={()=>{onChoose(product);finish();}}><strong>{product.name}</strong><small>На 100 г: {product.calories===null?'—':fmt(product.calories)} ккал · Б {product.protein===null?'—':fmt(product.protein)} · Ж {product.fat===null?'—':fmt(product.fat)} · У {product.carbs===null?'—':fmt(product.carbs)}</small><small>{product.category?product.category+' · ':''}{product.source}</small></button>)}{matches.nextOffset!==null&&<button type="button" className="nu-secondary nu-catalog-more" disabled={loadingMore} onMouseDown={e=>e.preventDefault()} onClick={more}>{loadingMore?'Загружаем…':'Показать ещё'}</button>}</>)}
      {matches&&error&&<p role="status" className="nu-note">{error}</p>}
      <button type="button" className="nu-secondary nu-catalog-close" onMouseDown={e=>e.preventDefault()} onClick={finish}>Закрыть</button>
    </div>,portalHost)}
  </div>;
}
const templateIcons={maintain:Leaf,loss:Scale,gain:Dumbbell};
const templateKeys=['maintain','loss','gain'] as const;
function GoalTemplateForm({template,back,apply}:{template:NutritionTemplate;back:()=>void;apply:(goals:Goals)=>void}){
 const [sex,setSex]=useState<''|'male'|'female'>(''),[age,setAge]=useState(''),[height,setHeight]=useState(''),[weight,setWeight]=useState(''),[activity,setActivity]=useState<''|'1.4'|'1.6'|'1.8'|'2'>(''),[eligible,setEligible]=useState(false),[strengthTraining,setStrengthTraining]=useState(false);
 const [result,setResult]=useState<ReturnType<typeof calculateNutritionTemplate>|null>(null),[error,setError]=useState('');
 const reset=()=>{setResult(null);setError('');};
 const calculate=(e:FormEvent)=>{e.preventDefault();reset();try{
   if(!sex||!activity)throw new Error('Заполните все параметры.');
   setResult(calculateNutritionTemplate(template,{sex,age:Number(age),height:Number(height),weight:Number(weight),activity:Number(activity) as NutritionTemplateInput['activity'],eligible,strengthTraining}));
 }catch(e){setError(e instanceof Error?e.message:'Не удалось рассчитать цели');}};
 return <form onSubmit={calculate} className="nu-template-form">
   <p className="nu-note">{nutritionTemplateInfo[template].description}. Расчёт приблизительный; параметры тела используются только в этом окне и не сохраняются.</p>
   <div className="nu-fields"><label>Пол для формулы<select required value={sex} onChange={e=>{setSex(e.target.value as typeof sex);reset();}}><option value="">Выберите</option><option value="female">Женский</option><option value="male">Мужской</option></select></label><label>Возраст, лет<input required type="number" min="19" max="78" step="1" value={age} onChange={e=>{setAge(e.target.value);reset();}}/></label><label>Рост, см<input required type="number" min="120" max="230" step="any" value={height} onChange={e=>{setHeight(e.target.value);reset();}}/></label><label>Вес, кг<input required type="number" min="35" max="250" step="any" value={weight} onChange={e=>{setWeight(e.target.value);reset();}}/></label></div>
   <label>Уровень активности<select required value={activity} onChange={e=>{setActivity(e.target.value as typeof activity);reset();}}><option value="">Выберите</option><option value="1.4">Низкий · преимущественно сидячий образ жизни</option><option value="1.6">Умеренный · ходьба и регулярная лёгкая активность</option><option value="1.8">Активный · регулярная физическая нагрузка</option><option value="2">Очень активный · интенсивная физическая работа / спорт</option></select></label>
   <label className="nu-remember"><input type="checkbox" required checked={eligible} onChange={e=>{setEligible(e.target.checked);reset();}}/>Мне 19–78 лет, нет беременности, грудного вскармливания, расстройства пищевого поведения, заболеваний или назначений, требующих индивидуальной диеты или ограничения жидкости.</label>
   {template==='gain'&&<label className="nu-remember"><input type="checkbox" required checked={strengthTraining} onChange={e=>{setStrengthTraining(e.target.checked);reset();}}/>Регулярно занимаюсь силовыми тренировками.</label>}
   {error&&<p role="alert" className="nu-error">{error}</p>}
   {result&&<div className="nu-template-preview"><strong>Ваши ориентиры на день</strong><div className="nu-template-preview-energy"><span><Flame size={18}/><b>{fmt(result.calories)}</b> ккал</span><span><Droplets size={18}/><b>{fmt(result.waterMl)}</b> мл</span></div><div className="nu-template-preview-macros">{(['protein','fat','carbs'] as const).map(key=><div key={key}><small>{goalLabels[key]}</small><b>{fmt(result[key])} г</b><small>{Math.round(result.ratios[key])}% энергии</small></div>)}</div><p className="nu-note">Поддержание: около {fmt(result.maintenance)} ккал. Вода — ориентир по всем безалкогольным напиткам, не только чистой воде. В жару и при потоотделении потребность меняется; не пейте через силу.</p><p className="nu-note">Это стартовая оценка, а не назначение. Цели можно изменить перед сохранением.</p></div>}
   <details className="nu-template-sources"><summary>Методика и источники</summary><p className="nu-note">Миффлин — Сан Жеор × PAL, диапазоны AMDR, умеренная поправка энергии; для набора — белок 1,6 г/кг при силовых тренировках. Вода: ориентиры NASEM с учётом воды из еды.</p><div><a href="https://pubmed.ncbi.nlm.nih.gov/2305711/" target="_blank" rel="noreferrer">Mifflin–St Jeor</a><a href="https://www.efsa.europa.eu/en/glossary/physical-activity-level-pal" target="_blank" rel="noreferrer">EFSA · активность</a><a href="https://www.nationalacademies.org/read/27957/chapter/5" target="_blank" rel="noreferrer">NASEM · БЖУ</a><a href="https://pubmed.ncbi.nlm.nih.gov/28642676/" target="_blank" rel="noreferrer">ISSN · белок</a><a href="https://pubmed.ncbi.nlm.nih.gov/37914977/" target="_blank" rel="noreferrer">Sports Medicine · профицит</a><a href="https://www.nationalacademies.org/read/10925/chapter/2" target="_blank" rel="noreferrer">NASEM · вода</a></div></details>
   <footer><button type="button" className="nu-secondary" onClick={back}>Назад</button><span/>{result?<button type="button" className="nu-primary" onClick={()=>apply({calories:result.calories,waterMl:result.waterMl,protein:result.protein,fat:result.fat,carbs:result.carbs})}>Применить</button>:<button type="submit" className="nu-primary">Рассчитать</button>}</footer>
 </form>;
}
function EntryEditor({editor,day,timeZone,goals,dishes,close,saved}:{editor:Editor;day:string;timeZone:string;goals:Goals;dishes:Dish[];close:()=>void;saved:()=>void}){
  const entry=editor.entry;
  const planned=!!(editor.planned||entry?.plannedAt);
  const defaultLocal=calendarLocalValue(new Date(Date.now()+(planned?3600000:0)).toISOString(),timeZone);
  const selectedDay=entry?.day??editor.day??day;
  const [foodDay,setFoodDay]=useState(planned&&!entry&&!editor.mealTime&&selectedDay===today(timeZone)&&defaultLocal.slice(0,10)>selectedDay?defaultLocal.slice(0,10):selectedDay);
  const [mealTime,setMealTime]=useState(entry?.mealTime??editor.mealTime??defaultLocal.slice(11));
  const [template,setTemplate]=useState<NutritionTemplate|null>(null);
  const [values,setValues]=useState<Record<string,string>>(()=>Object.fromEntries(['name','description','meal','grams',...measures].map(key=>{
    const value=editor.kind==='goals'?goals[key as Measure]:entry?.[key as keyof Entry]??editor.dish?.[key as keyof Dish];
    return [key,value==null?(key==='meal'?editor.meal||'breakfast':key==='waterMl'&&editor.kind==='water'?'250':''):String(value)];
  })));
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const [reference,setReference]=useState<Dish|null>(editor.dish??null);
  const [positions,setPositions]=useState<PositionDraft[]>(()=>((entry?.positions??editor.dish?.positions)??[]).map(toDraft));
  const [remember,setRemember]=useState(!entry&&!editor.dish);
  const choose=(dish:Dish)=>{
    setReference(dish);setRemember(false);
    setValues(old=>({...old,...Object.fromEntries(['name','description','grams',...foodKeys].map(key=>[key,dish[key as keyof Dish]==null?'':String(dish[key as keyof Dish])]))}));
    setPositions((dish.positions||[]).map(toDraft));
  };
  const chooseCatalog=(product:CatalogProduct)=>{
    const reference=catalogReference(product),grams=Number(values.grams);
    choose(scaledDish(reference,Number.isFinite(grams)&&grams>=.1&&grams<=20000?grams:100));
    setReference(reference);
  };
  const choosePositionCatalog=(index:number,product:CatalogProduct)=>{
    const reference=catalogReference(product);setReference(null);
    setPositions(old=>old.map((p,i)=>{if(i!==index)return p;const grams=Number(p.grams);return {...toDraft(scaledDish(reference,Number.isFinite(grams)&&grams>=.1&&grams<=20000?grams:100)),catalog:reference};}));
  };
  const changeWeight=(raw:string)=>{
    const grams=Number(raw);if(reference&&grams>0&&Number.isFinite(grams)){
      const d=scaledDish(reference,grams);
      setValues(old=>({...old,grams:raw,...Object.fromEntries(foodKeys.map(k=>[k,d[k]===null?'':String(d[k])]))}));
      setPositions((d.positions||[]).map(toDraft));
    }else setValues(old=>({...old,grams:raw}));
  };
  const changePosition=(index:number,key:typeof positionFields[number],value:string)=>{setReference(null);setPositions(old=>old.map((p,i)=>{
    if(i!==index)return p;
    if(key==='grams'&&p.catalog){const grams=Number(value);return Number.isFinite(grams)&&grams>=.1&&grams<=20000?{...toDraft(scaledDish(p.catalog,grams)),description:p.description,grams:value,catalog:p.catalog}:{...p,grams:value};}
    return {...p,...(key==='name'&&p.catalog?Object.fromEntries(foodKeys.map(k=>[k,''])):{}),[key]:value,catalog:undefined};
  }));};
  const sums=positions.length?{grams:positions.reduce((s,p)=>s+(Number(p.grams)||0),0),...Object.fromEntries(foodKeys.map(k=>[k,positions.some(p=>!p[k].trim())?null:positions.reduce((s,p)=>s+Number(p[k]),0)]))} as Position:null;
  const update=(key:string,value:string)=>{if(key==='name'||foodKeys.some(k=>k===key))setReference(null);setValues(old=>({...old,...(key==='name'&&reference&&!positions.length?Object.fromEntries(foodKeys.map(k=>[k,''])):{}),[key]:value}));};
  const number=(key:string)=>values[key]?.trim()===''?null:Number(values[key]);
  async function submit(e:FormEvent){e.preventDefault();if(busy)return;setBusy(true);setError('');
    try{
      if(editor.kind==='goals')await request('/goals','PUT',Object.fromEntries(measures.map(key=>[key,number(key)])));
      else{
        const body=editor.kind==='water'?{day,kind:'water',waterMl:number('waterMl')}:{day:foodDay,mealTime,kind:'food',planned,name:values.name,description:values.description,meal:values.meal,grams:number('grams'),...Object.fromEntries(foodKeys.map(key=>[key,number(key)])),catalogFdcId:positions.length?undefined:reference?.catalogFdcId,positions:positions.map(p=>({...fromDraft(p),catalogFdcId:p.catalog?.catalogFdcId})),remember:remember&&(positions.length>0||Number(values.grams)>0)};
        if(editor.kind==='food'){
          const check=await request<{message:string|null}>('/check-exclusions','POST',body);
          if(check.message&&!window.confirm(check.message+' Продолжить сохранение?'))return;
        }
        await request(editor.saveDishOnly?(editor.dish?'/dishes/'+editor.dish.id:'/dishes'):entry?'/entries/'+entry.id:'/entries',entry||editor.saveDishOnly&&editor.dish?'PUT':'POST',body);
        if(editor.kind==='food'&&!planned&&!entry&&!editor.saveDishOnly)signalNutritionFoodRecorded();
      }
      saved();
    }catch(cause){setError(cause instanceof Error?cause.message:'Не удалось сохранить');}finally{setBusy(false);}
  }
  async function confirmPlan(){if(!entry||busy)return;setBusy(true);setError('');try{const check=await request<{message:string|null}>('/check-exclusions','POST',entry);if(check.message&&!window.confirm(check.message+' Подтвердить приём?'))return;await request('/entries/'+entry.id+'/confirm','POST',{});signalNutritionFoodRecorded();saved();}catch(cause){setError(cause instanceof Error?cause.message:'Не удалось подтвердить');}finally{setBusy(false);}}
  async function remove(){if(!entry||busy||!window.confirm('Удалить эту запись из дневника питания?'))return;setBusy(true);setError('');try{await request('/entries/'+entry.id,'DELETE');saved();}catch(cause){setError(cause instanceof Error?cause.message:'Не удалось удалить');}finally{setBusy(false);}}
  const field=(key:string,label:string,max:number,step='1',min='0',required=false)=><label key={key}>{label}<input type="number" inputMode="decimal" min={min} max={max} step={step} required={required} value={values[key]||''} onChange={e=>update(key,e.target.value)} placeholder="Не указано"/></label>;
  if(template&&editor.kind==='goals')return <Dialog title={nutritionTemplateInfo[template].name} close={()=>setTemplate(null)}><GoalTemplateForm key={template} template={template} back={()=>setTemplate(null)} apply={next=>{setValues(old=>({...old,...Object.fromEntries(measures.map(key=>[key,String(next[key])]))}));setTemplate(null);}}/></Dialog>;
  return <Dialog title={editor.saveDishOnly?(editor.dish?'Изменить блюдо':'Добавить блюдо'):editor.kind==='goals'?'Дневные цели':editor.kind==='water'?(entry?'Изменить запись воды':'Добавить воду'):(planned?'Запланировать еду':entry?'Изменить запись':'Добавить еду')} close={close} busy={busy}>
    <form onSubmit={submit}>
      {planned&&<p className="nu-note">План не учитывается в дневном итоге до подтверждения.</p>}
      {editor.kind==='food'&&!editor.saveDishOnly&&<div className="nu-fields"><label>Дата<input type="date" min={planned?today(timeZone):"2000-01-01"} max="2099-12-31" required value={foodDay} onChange={e=>setFoodDay(e.target.value)}/></label><label>Время<input type="time" required value={mealTime} onChange={e=>setMealTime(e.target.value)}/></label></div>}
      {editor.kind==='food'&&<><CatalogPicker value={values.name||''} onChange={name=>update('name',name)} onChoose={chooseCatalog} dishes={dishes} onChooseDish={dish=>{const grams=Number(values.grams);choose(Number.isFinite(grams)&&grams>=.1&&grams<=20000?scaledDish(dish,grams):dish);setReference(dish);}} disabled={busy} autoFocus/><label>Описание / рецепт<textarea maxLength={4000} rows={3} value={values.description||''} onChange={e=>update('description',e.target.value)} placeholder="Состав, рецепт, особенности приготовления"/></label><label>Приём пищи<select value={values.meal} onChange={e=>update('meal',e.target.value)}>{mealGroups.map(m=><option key={m.key} value={m.key}>{m.name}</option>)}</select></label>{(!positions.length||reference)&&<label>Вес порции, г<input type="number" min=".1" max="20000" step="any" value={values.grams||''} onChange={e=>changeWeight(e.target.value)} required={!!reference||!!editor.saveDishOnly}/></label>}{reference&&<p className="nu-note">{reference.catalogFdcId?'USDA SR Legacy · пересчёт от 100 г.':'Пересчёт от сохранённой порции: '+fmt(reference.grams)+' г.'}</p>}<p className="nu-note">Пищевая ценность всей порции, не на 100 г. Неизвестные значения можно оставить пустыми.</p>{!positions.length?<div className="nu-fields">{field('calories',goalLabels.calories,20000,'any')}{field('protein',goalLabels.protein,2000,'any')}{field('fat',goalLabels.fat,2000,'any')}{field('carbs',goalLabels.carbs,3000,'any')}</div>:<><div className="nu-positions">{positions.map((p,i)=><div className="nu-position" key={i}><div className="nu-position-head"><strong>Позиция {i+1}</strong><button className="nu-icon" type="button" aria-label="Удалить позицию" onClick={()=>{setReference(null);setPositions(old=>old.filter((_,j)=>j!==i));}}><X size={15}/></button></div><CatalogPicker value={p.name} onChange={name=>changePosition(i,'name',name)} onChoose={product=>choosePositionCatalog(i,product)} disabled={busy}/><label>Описание позиции<textarea maxLength={4000} rows={2} value={p.description} onChange={e=>changePosition(i,'description',e.target.value)}/></label>{p.catalog&&<p className="nu-note">USDA SR Legacy · пересчёт от 100 г.</p>}<div className="nu-fields">{(['grams',...foodKeys] as const).map(k=><label key={k}>{k==='grams'?'Вес, г':goalLabels[k]}<input type="number" min={k==='grams'?'.1':'0'} max={k==='grams'||k==='calories'?20000:k==='carbs'?3000:2000} step="any" required={k==='grams'} value={p[k]} onChange={e=>changePosition(i,k,e.target.value)}/></label>)}</div></div>)}</div><div className="nu-position-total"><strong>Итого: {fmt(sums!.grams)} г</strong>{foodKeys.map(k=><span key={k}>{goalLabels[k]}: {sums![k]===null?'—':fmt(sums![k]!)}</span>)}</div></>}<button type="button" className="nu-secondary" disabled={positions.length>=30} onClick={()=>{setReference(null);setPositions(old=>[...old,toDraft()]);}}><Plus size={16}/>Добавить позицию</button>{!editor.saveDishOnly&&<label className="nu-remember"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/> {positions.length?'Запомнить каждую позицию отдельно':'Запомнить или обновить блюдо по названию (если указан вес)'}</label>}</>}
      {editor.kind==='water'&&<>{field('waterMl','Объём, мл',10000,'1','1',true)}<div className="nu-water-presets">{[150,250,500].map(v=><button className="nu-secondary" type="button" key={v} onClick={()=>update('waterMl',String(v))}>{v} мл</button>)}</div></>}
      {editor.kind==='goals'&&<><p className="nu-note">Задайте собственные дневные ориентиры. Пустое поле означает, что цель не установлена.</p><div className="nu-fields nu-goal-energy-fields">{field('calories',goalLabels.calories,20000,'1','1')}{field('waterMl',goalLabels.waterMl,30000,'1','1')}</div><div className="nu-goal-macro-fields">{field('protein',goalLabels.protein,2000,'1','1')}{field('fat',goalLabels.fat,2000,'1','1')}{field('carbs',goalLabels.carbs,3000,'1','1')}</div><section className="nu-templates"><strong>Шаблоны целей</strong><p className="nu-note">Рассчитайте ориентиры по параметрам тела и активности.</p>{templateKeys.map(key=>{const Icon=templateIcons[key];return <button key={key} type="button" className="nu-template-card" onClick={()=>setTemplate(key)} disabled={busy}><span className="nu-template-icon"><Icon size={20}/></span><span><strong>{nutritionTemplateInfo[key].name}</strong><small>{nutritionTemplateInfo[key].description}</small></span><ChevronRight size={17}/></button>;})}</section></>}
      {error&&<p role="alert" className="nu-error">{error}</p>}
      <footer>{entry?.plannedAt&&Date.parse(entry.plannedAt)<=Date.now()&&<button type="button" className="nu-primary" disabled={busy} onClick={()=>void confirmPlan()}>Подтвердить приём</button>}{entry&&<button type="button" disabled={busy} className="nu-delete" onClick={()=>void remove()}><Trash2 size={15}/>Удалить</button>}<span/><button type="button" disabled={busy} className="nu-secondary" onClick={close}>Отмена</button><button type="submit" className="nu-primary" disabled={busy}>{busy?'Сохраняем…':'Сохранить'}</button></footer>
    </form>
  </Dialog>;
}
export default function NutritionApp(){
  const [user,setUser]=useState<CurrentUser|null>(null),[authState,setAuthState]=useState<'loading'|'ready'|'error'>('loading');
  const [theme,setTheme]=useState<EffectiveTheme>(()=>window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark');
  const [day,setDay]=useState(()=>today()),[section,setSection]=useState<Section>('overview'),[menu,setMenu]=useState(false);
  const [snapshot,setSnapshot]=useState<{day:string;data:Snapshot}|null>(null),[error,setError]=useState(''),[revision,setRevision]=useState(0);
  const [editor,setEditor]=useState<Editor|null>(null),[assistant,setAssistant]=useState(false),[metricDetail,setMetricDetail]=useState<Measure|null>(null);
  const userId=user?.id;
  const wardrobe=useMascotWardrobe(userId,user?.subscriptionPlan,user?.subscriptionExpiresAt);
  const nutritionSkin=wardrobe.selected('nutrition');
  const switchTheme=()=>{const next=theme==='light'?'dark':'light';setTheme(next);try{if(userId)localStorage.setItem('btm:'+userId+':theme-mode',next);}catch{}};
  const [activity,setActivity]=useState<{busy:boolean;progress:string|null;reply?:string}>({busy:false,progress:null});
  useEffect(()=>{let alive=true;void api.getMe().then(({user})=>{if(!alive)return;setUser(user);setDay(today(user.timeZone));setAuthState('ready');}).catch(()=>{if(alive)setAuthState('error');});return()=>{alive=false;};},[]);
  useEffect(()=>{if(!user)return;const refreshTheme=()=>{let preference:'auto'|'light'|'dark'='auto';try{preference=loadThemePreference(localStorage,'btm:'+user.id+':theme-mode');}catch{}setTheme(resolveThemeMode(preference,user.timeZone||Intl.DateTimeFormat().resolvedOptions().timeZone,new Date()));};refreshTheme();window.addEventListener('focus',refreshTheme);window.addEventListener('storage',refreshTheme);return()=>{window.removeEventListener('focus',refreshTheme);window.removeEventListener('storage',refreshTheme);};},[userId,user?.timeZone]);
  useEffect(()=>{document.body.dataset.theme=theme;document.documentElement.style.colorScheme=theme;document.documentElement.style.background=theme==='light'?'#eef2f7':'#171719';},[theme]);
  const loadCalendar=useCallback((start:string,end:string,signal:AbortSignal)=>request<NutritionCalendarData>('/calendar?start='+start+'&end='+end,'GET',undefined,signal),[]);
  const reload=useCallback(()=>setRevision(v=>v+1),[]);
  const refreshLimit=useCallback(()=>{if(!userId)return;void api.getMe().then(({user:next})=>setUser(old=>old?.id===userId&&next.id===userId?{...old,subscriptionPlan:next.subscriptionPlan,subscriptionExpiresAt:next.subscriptionExpiresAt,subscriptionLimit:next.subscriptionLimit,aiCredits:next.aiCredits,aiCreditsMilli:next.aiCreditsMilli}:old)).catch(()=>undefined);},[userId]);
  useEffect(()=>{window.addEventListener('focus',refreshLimit);return()=>window.removeEventListener('focus',refreshLimit);},[refreshLimit]);
  useEffect(()=>{if(!user)return;const disconnect=connectWorkspaceChanges(user.id);const unlisten=listenWorkspaceChanges(()=>{reload();refreshLimit();});return()=>{disconnect();unlisten();};},[userId,reload,refreshLimit]);
  useEffect(()=>{if(!user)return;const controller=new AbortController();setError('');void request<Snapshot>('/day?day='+encodeURIComponent(day),'GET',undefined,controller.signal).then(data=>{if(!controller.signal.aborted)setSnapshot({day,data});}).catch(cause=>{if(!controller.signal.aborted)setError(cause instanceof Error?cause.message:'Не удалось загрузить дневник');});return()=>controller.abort();},[userId,day,revision]);
  useEffect(()=>{if(!userId)return;let active=true;let serial=0;const openEntry=(id:string)=>{if(!id)return;const requestId=++serial;void request<Entry>('/entries/'+encodeURIComponent(id)).then(entry=>{if(!active||requestId!==serial)return;setDay(entry.day);setSection('diary');setEditor({kind:entry.kind,entry});}).catch(cause=>{if(active&&requestId===serial)setError(cause instanceof Error?cause.message:'Запись не найдена');});};const listener=(event:Event)=>{const id=(event as CustomEvent<string>).detail;if(typeof id==='string')openEntry(id);};window.addEventListener('btm:nutrition-open-entry',listener);const url=new URL(window.location.href);const initial=url.searchParams.get('entry');if(initial){openEntry(initial);}return()=>{active=false;window.removeEventListener('btm:nutrition-open-entry',listener);};},[userId]);
  const data=snapshot?.day===day?snapshot.data:null;
  const previousGoalObservation=useRef<NutritionGoalObservation|null>(null);
  const goalNoticeSeen=useRef(new Set<string>());
  const strikeSeen=useRef(new Set<string>());
  useEffect(()=>{if(!userId)return;const controller=new AbortController();void request<StrikeStatus>('/strike','GET',undefined,controller.signal).then(status=>{if(controller.signal.aborted||status.userId!==userId||!status.qualified)return;const key='btm:'+userId+':nutrition-strike:'+status.today;if(strikeSeen.current.has(key))return;try{if(localStorage.getItem(key)==='1')return;localStorage.setItem(key,'1');}catch{}strikeSeen.current.add(key);window.dispatchEvent(new CustomEvent('btm:central-nutrition-strike',{detail:status}));}).catch(()=>undefined);return()=>controller.abort();},[userId,revision]);
  useEffect(()=>{
    if(!userId||day!==today(user?.timeZone)){previousGoalObservation.current=null;return;}
    if(!data)return;
    const next={userId,day,goals:{calories:data.goals.calories,waterMl:data.goals.waterMl},total:{calories:data.total.calories,waterMl:data.total.waterMl}};
    const previous=previousGoalObservation.current;
    if(previous&&(previous.day!==day||previous.userId!==userId))goalNoticeSeen.current.clear();
    previousGoalObservation.current=next;
    let storage:Storage|undefined;try{storage=window.localStorage;}catch{}
    for(const notice of nutritionGoalTransitions(previous,next)){
      if(notice.metric==='waterMl'&&claimNutritionGoalNotice(userId,notice,goalNoticeSeen.current,storage))window.dispatchEvent(new CustomEvent('btm:central-nutrition-goal',{detail:{userId,...notice}}));
    }
  },[userId,user?.timeZone,day,data]);
  const closeEditor=()=>{setEditor(null);const url=new URL(window.location.href);if(url.searchParams.has('entry')){url.searchParams.delete('entry');window.history.replaceState(null,'',url.pathname+url.search+url.hash);}};
  const saved=()=>{closeEditor();reload();};
  const open=(kind:Editor['kind'],entry?:Entry,meal?:Meal)=>{setMetricDetail(null);setEditor({kind,entry,meal});};
  const metricCard=(metric:Measure)=>({
    onClick:(event:MouseEvent<HTMLElement>)=>{if(!(event.target as HTMLElement).closest('button,a,input'))setMetricDetail(metric);},
    onKeyDown:(event:KeyboardEvent<HTMLElement>)=>{if(event.target===event.currentTarget&&(event.key==='Enter'||event.key===' ')){event.preventDefault();setMetricDetail(metric);}},
    tabIndex:0,role:'group' as const,'aria-label':metricNames[metric]+', открыть подробности'
  });
  const select=(next:Section)=>{if(next==='overview'||next==='calendar')setDay(today(user?.timeZone));setSection(next);setMenu(false);};
  const removeDish=async(id:string)=>{if(!window.confirm('Удалить сохранённое блюдо? Записи в дневнике останутся.'))return;try{await request('/dishes/'+id,'DELETE');reload();}catch(cause){setError(cause instanceof Error?cause.message:'Не удалось удалить блюдо');}};
  if(authState!=='ready'||!user)return <div className="nutrition-root" data-theme={theme}><main className="nu-auth"><Utensils size={38}/><h1>Рационыч AI</h1>{authState==='loading'?<p role="status">Загружаем…</p>:<><p>Войдите в Планировыч, чтобы открыть дневник питания.</p><a className="nu-primary" href={plannerModuleHref}>Войти в Планировыч</a></>}</main></div>;
  const currentDay=today(user.timeZone);
  const percent=data?.goals.calories?Math.round(data.total.calories/data.goals.calories*100):null;
  const renderEntry=(item:Entry)=><button type="button" className="nu-entry nu-record-card" data-planned={!!item.plannedAt} key={item.id} onClick={()=>open(item.kind,item)}>
    <span className="nu-entry-name"><strong>{item.kind==='water'?'Вода':item.name}{item.plannedAt&&<small>Запланировано · {item.mealTime}</small>}</strong><small>{item.kind==='water'?'Запись воды':[(item.grams==null?null:fmt(item.grams)+' г'),(item.protein==null?null:'Б '+fmt(item.protein)),(item.fat==null?null:'Ж '+fmt(item.fat)),(item.carbs==null?null:'У '+fmt(item.carbs)),(item.source==='estimate'?'Оценка AI':item.source==='catalog'?'USDA SR Legacy':null),(item.positions?.length?item.positions.length+' поз.':null)].filter(Boolean).join(' · ')||'Без дополнительных данных'}</small>{item.description&&<small className="nu-record-description">{item.description}</small>}</span><b>{item.kind==='water'?fmt(item.waterMl??0)+' мл':item.calories==null?'— ккал':(item.source==='estimate'?'≈ ':'')+fmt(item.calories)+' ккал'}</b><Pencil size={15}/></button>;
  return <div className="nutrition-root" data-theme={theme}>
    <div className="nu-desktop-rail"><ModuleRail active="nutrition"/></div>
    <div className="nu-shell">
      {menu&&<button type="button" className="nu-menu-backdrop" aria-label="Закрыть меню" onClick={()=>setMenu(false)}/>}
      <aside className={'nu-sidebar'+(menu?' is-open':'')} aria-label="Навигация Рационыча">
        <div className="nu-brand"><span className="nu-brand-icon"><Utensils size={24}/></span><div className="nu-brand-copy"><strong>Рационыч AI</strong><small>Личное пространство</small></div><button type="button" className="nu-icon nu-mobile-close" aria-label="Закрыть меню" onClick={()=>setMenu(false)}><X size={20}/></button></div>
        <div className="nu-nav-label">РАБОЧЕЕ ПРОСТРАНСТВО</div><nav className="nu-nav"><button type="button" aria-current={section==='overview'?'page':undefined} onClick={()=>select('overview')}><LayoutDashboard size={19}/>Обзор</button><button type="button" aria-current={section==='diary'?'page':undefined} onClick={()=>select('diary')}><BookOpen size={19}/>Дневник питания</button><button type="button" aria-current={section==='calendar'?'page':undefined} onClick={()=>select('calendar')}><CalendarDays size={19}/>Календарь</button><button type="button" aria-current={section==='dishes'?'page':undefined} onClick={()=>select('dishes')}><Utensils size={19}/>Мои блюда</button><button type="button" disabled={!data} onClick={()=>{setMenu(false);open('goals');}}><Settings2 size={19}/>Дневные цели</button></nav>
        <div className="nu-user"><span>{(user.name||user.username||'П').slice(0,1).toUpperCase()}</span><strong>{user.name||user.username||'Пользователь'}</strong></div>
      </aside>
      <main className="nu-main" data-section={section}>
        <header className="nu-top"><div className="nu-heading"><button className="nu-icon nu-menu-trigger" type="button" aria-label="Открыть меню" aria-expanded={menu} onClick={()=>setMenu(true)}><Menu size={23}/></button><div><div className="nu-module-switch"><ModuleSwitcher active="nutrition"/></div><div className="nu-eyebrow">РАЦИОНЫЧ AI</div><h1>{section==='overview'?'Обзор питания':section==='dishes'?'Мои блюда':section==='calendar'?'Календарь питания':'Дневник питания'}</h1></div></div><div className="nu-top-actions"><a className="nu-secondary nu-limit" href="/?enter=1&openCredits=1" aria-label="Открыть лимиты ИИ в Планировыче">{user.subscriptionLimit?<SubscriptionWeeklyRing limit={user.subscriptionLimit}/>:<><Coins size={16}/>Кредиты: {fmt((user.aiCreditsMilli??(user.aiCredits??0)*1000)/1000)}</>}</a><button type="button" className="nu-icon nu-theme-toggle" aria-label={theme==='light'?'Включить тёмную тему':'Включить светлую тему'} title={theme==='light'?'Тёмная тема':'Светлая тема'} onClick={switchTheme}>{theme==='light'?<Moon size={18}/>:<Sun size={18}/>}</button></div></header>
        {section==='overview'&&<section className="nu-hero"><div className="nu-hero-copy"><div className="nu-hero-kicker"><Sparkles size={16}/> Ваш день в балансе</div><h2>Питание<br/><span>под контролем.</span></h2><p>Дневник питания, вода и дневные цели в одном пространстве.</p><button className="nu-primary" type="button" disabled={!data} onClick={()=>open('food')}><Plus size={18}/>Добавить еду</button></div><div className="nu-hero-art" aria-hidden="true"><i/><i/><div className="nu-hero-symbol"><Utensils strokeWidth={2.2}/></div></div></section>}
        {section==='diary'&&<div className="nu-date"><button className="nu-icon" type="button" aria-label="Предыдущий день" onClick={()=>setDay(shift(day,-1))}><ChevronLeft size={20}/></button><label className="nu-date-label"><span>{day===currentDay?'Сегодня, ':''}{prettyDay(day)}</span><input type="date" aria-label="Выбрать дату" min="2000-01-01" max="2099-12-31" value={day} onChange={e=>{if(e.target.value)setDay(e.target.value);}}/></label><button className="nu-icon" type="button" aria-label="Следующий день" onClick={()=>setDay(shift(day,1))}><ChevronRight size={20}/></button>{day!==currentDay&&<button type="button" className="nu-secondary" onClick={()=>setDay(currentDay)}>Сегодня</button>}</div>}
        {error&&<div className="nu-error nu-card" role="alert">{error} <button type="button" className="nu-secondary" onClick={reload}>Повторить</button></div>}
        {section!=='calendar'&&!data&&!error&&<p className="nu-loading" role="status">Загружаем дневник…</p>}
        <NutritionMealReminders key={user.id} revision={revision} onApplied={reload}/>
        {section==='calendar'&&<NutritionCalendar currentDay={currentDay} currentTime={calendarLocalValue(new Date().toISOString(),user.timeZone||Intl.DateTimeFormat().resolvedOptions().timeZone).slice(11)} revision={revision} onOpen={entry=>setEditor({kind:'food',entry})} onAdd={(selectedDay,selectedTime,planned)=>setEditor({kind:'food',day:selectedDay,mealTime:selectedTime,planned})} load={loadCalendar}/>}
        {data&&<>
          {section==='overview'&&<div className="nu-overview">
            <div className="nu-daily-grid"><section className="nu-card nu-energy nu-metric-interactive" {...metricCard('calories')}><div className="nu-metric-title"><Flame size={22}/>Калории за день</div><div className="nu-big">{fmt(data.total.calories)} <small>ккал{data.goals.calories?' / '+fmt(data.goals.calories):''}</small></div><p>{data.missing.calories>0?'Не все калории указаны':data.goals.calories?data.total.calories>data.goals.calories?'Выше ориентира на '+fmt(data.total.calories-data.goals.calories)+' ккал':'До ориентира '+fmt(data.goals.calories-data.total.calories)+' ккал':'Цель не установлена'}</p><button className="nu-goal-link" type="button" onClick={()=>open('goals')}><Settings2 size={15}/>{data.goals.calories?'Изменить цель':'Указать цель'}</button><div className="nu-ring" role="img" aria-label={percent===null?'Цель не установлена':percent+'% от цели'}><svg viewBox="0 0 120 120" aria-hidden="true"><circle className="nu-ring-track" cx="60" cy="60" r="51"/>{percent!==null&&percent>0&&<circle className="nu-ring-value" cx="60" cy="60" r="51" pathLength="100" strokeDasharray={Math.min(100,percent)+' 100'} strokeLinecap="round" transform="rotate(-90 60 60)"/>}</svg><div><strong>{percent==null?'—':percent+'%'}</strong><small>от цели</small></div></div></section>
            <section className="nu-card nu-water nu-metric-interactive" {...metricCard('waterMl')}><div className="nu-metric-title"><Droplets size={22}/>Вода за день</div><div className="nu-big">{(data.total.waterMl/1000).toLocaleString("ru-RU",{maximumFractionDigits:3})} <small>л{data.goals.waterMl?' / '+(data.goals.waterMl/1000).toLocaleString("ru-RU",{maximumFractionDigits:3})+' л':''}</small></div><div className="nu-water-footer"><Progress value={data.total.waterMl} goal={data.goals.waterMl}/><button className="nu-primary nu-water-add" type="button" onClick={()=>open('water')}><Plus size={17}/>Добавить воду</button></div></section>
            </div>
            <div className="nu-macros">{metrics.map(({key,name,Icon})=><section className={'nu-card nu-macro nu-metric-interactive nu-'+key} key={key} {...metricCard(key)}><div className="nu-metric-title"><Icon size={20}/>{name}</div><div className="nu-big">{fmt(data.total[key])} <small>г</small></div><Progress value={data.total[key]} goal={data.goals[key]}/><p>{data.goals[key]?'Цель: '+fmt(data.goals[key]!)+' г':'Цель не установлена'}{data.missing[key]>0?' · неполные данные':''}</p></section>)}</div>
          </div>}
          {section==='diary'&&<section className="nu-card nu-diary-progress" aria-label="Выполнение дневных целей">{(['calories','waterMl'] as const).map(metric=><button type="button" className="nu-diary-progress-button" key={metric} onClick={()=>setMetricDetail(metric)}><NutritionGoalRing metric={metric} value={data.total[metric]} goal={data.goals[metric]}/><span><strong>{metric==='calories'?'Калории':'Вода'}</strong><small>{fmt(data.total[metric])}{data.goals[metric]?' / '+fmt(data.goals[metric]!):''} {metric==='calories'?'ккал':'мл'}</small><small>{data.goals[metric]===null?'Цель не установлена':'Подробнее'}</small></span></button>)}</section>}
          {section==='dishes'&&<><NutritionExclusions rows={data.exclusions??[]} reload={reload}/><section className="nu-card nu-diary"><header><h2>Сохранённые блюда</h2><button className="nu-primary" type="button" onClick={()=>setEditor({kind:'food',saveDishOnly:true})}><Plus size={17}/>Добавить блюдо</button></header>{!data.dishes.length&&<p className="nu-note">Добавьте еду с весом порции и отметьте «Запомнить блюдо».</p>}{data.dishes.map(d=><div key={d.id} className="nu-saved-row nu-record-card"><button type="button" className="nu-entry" onClick={()=>setEditor({kind:'food',dish:d})}><span className="nu-entry-name"><strong>{d.name}</strong><small>{fmt(d.grams)} г · {d.calories===null?'Калории не указаны':fmt(d.calories)+' ккал'}{d.positions?.length?' · '+d.positions.length+' поз.':''}</small>{d.description&&<small className="nu-record-description">{d.description}</small>}</span></button><button type="button" className="nu-icon" aria-label={'Изменить '+d.name} onClick={()=>setEditor({kind:'food',dish:d,saveDishOnly:true})}><Pencil size={16}/></button><button className="nu-icon" type="button" aria-label={'Удалить '+d.name} onClick={()=>void removeDish(d.id)}><Trash2 size={16}/></button></div>)}</section></>}
          {(section==='overview'||section==='diary')&&<section className="nu-card nu-diary"><header><h2>Дневник питания</h2>{section==='overview'&&<button type="button" className="nu-text-button" onClick={()=>select('diary')}>Все записи <ChevronRight size={16}/></button>}</header>
            {mealGroups.map(({key,name,Icon})=>{const items=data.entries.filter(e=>e.kind==='food'&&e.meal===key&&(section==='diary'||!e.plannedAt));const actual=items.filter(e=>!e.plannedAt);const known=actual.filter(e=>e.calories!==null);return <div className="nu-meal" key={key}><div className="nu-meal-header"><span className="nu-meal-icon"><Icon size={21}/></span><div><strong>{name}</strong><small>{actual.length?known.length?fmt(known.reduce((sum,e)=>sum+(e.calories??0),0))+' ккал'+(known.length<actual.length?' · частично':''):'Калории не указаны':'Нет записей'}</small></div><button className="nu-icon" type="button" aria-label={'Добавить: '+name} onClick={()=>open('food',undefined,key)}><Plus size={21}/></button></div>{items.map(renderEntry)}</div>;})}
          </section>}
          {section==='diary'&&<section className="nu-card nu-diary"><header><h2>Вода</h2><button type="button" className="nu-primary" onClick={()=>open('water')}><Plus size={17}/>Добавить воду</button></header>{data.entries.filter(e=>e.kind==='water').map(renderEntry)}{!data.entries.some(e=>e.kind==='water')&&<p className="nu-note">Нет записей воды</p>}</section>}
        </>}
      </main>
    </div>
    {createPortal(<div data-theme={theme} className={'tp-root tp-workspace tp-floating-layer '+(theme==='light'?'tp-light':'tp-dark')}>
      <TestPageChat key={user.id+':nutrition'} nutritionDay={day} historyOwnerId={user.id} visible={assistant} theme={theme} guest={Boolean(user.isGuest)} onRegister={()=>{window.location.assign(plannerModuleHref);}} activeSubscription={!!user.subscriptionLimit} tasks={[]} spheres={[]} onOpenTask={()=>{}} onActivityChange={setActivity} onClose={()=>setAssistant(false)} onDataChanged={()=>{reload();refreshLimit();}}/>
      <div className="mascot-wardrobe-anchor tp-mascot-dressing"><PlanikReplySpeech simple active={activity.busy} text={activity.reply??''} chatVisible={assistant}/><button type="button" className="tp-mascot" aria-label="Открыть чат с Рационычем" aria-expanded={assistant} onClick={()=>setAssistant(v=>!v)}><PlanikMascot size="launcher" variant="planner" skinId={nutritionSkin} busy={activity.busy} progress={activity.progress} arrivalKey={hasNutritionArrival(nutritionSkin)?1:0}/></button><MascotWardrobeTrigger onClick={wardrobe.show}/></div>
    </div>,document.body)}
    {wardrobe.open&&<MascotWardrobeDialog wardrobe={wardrobe} variant="nutrition" theme={theme}/>}
    {metricDetail&&data&&!editor&&<MetricDetail metric={metricDetail} data={data} day={day} close={()=>setMetricDetail(null)} onEntry={entry=>open(entry.kind,entry)}/>}
    {editor&&data&&<EntryEditor editor={editor} day={day} timeZone={user.timeZone||Intl.DateTimeFormat().resolvedOptions().timeZone} goals={data.goals} dishes={data.dishes} close={closeEditor} saved={saved}/>}
  </div>;
}

const exclusionReasons={allergy:'Аллергия',restriction:'Ограничение',preference:'Не ем / не люблю'} as const;
function NutritionExclusions({rows,reload}:{rows:Exclusion[];reload:()=>void}){
 const [name,setName]=useState(''),[reason,setReason]=useState<Exclusion['reason']>('preference'),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function save(event:FormEvent){event.preventDefault();if(busy)return;setBusy(true);setError('');try{await request('/exclusions','POST',{name,reason,note});setName('');setNote('');reload();}catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить');}finally{setBusy(false);}}
 async function remove(row:Exclusion){if(busy||!window.confirm('Удалить ограничение: '+row.name+'?'))return;setBusy(true);setError('');try{await request('/exclusions/'+encodeURIComponent(row.id),'DELETE');reload();}catch(e){setError(e instanceof Error?e.message:'Не удалось удалить');}finally{setBusy(false);}}
 return <section className="nu-card nu-exclusions"><header><h2>Исключённые продукты</h2></header><p className="nu-note">Рационыч учитывает этот список при подборе еды. Проверяйте состав самостоятельно: скрытые ингредиенты и следы аллергенов могут быть неизвестны.</p>
 {rows.map(row=><div className="nu-saved-row nu-record-card" key={row.id}><span className="nu-entry-name"><strong>{row.name}</strong><small>{exclusionReasons[row.reason]}{row.note?' · '+row.note:''}</small></span><button type="button" className="nu-icon" disabled={busy} aria-label={'Удалить '+row.name} onClick={()=>void remove(row)}><Trash2 size={16}/></button></div>)}
 <form onSubmit={save}><label>Продукт<input required maxLength={150} value={name} onChange={e=>setName(e.target.value)}/></label><label>Причина<select value={reason} onChange={e=>setReason(e.target.value as Exclusion['reason'])}>{Object.entries(exclusionReasons).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>Примечание<textarea maxLength={4000} rows={2} value={note} onChange={e=>setNote(e.target.value)}/></label><button className="nu-primary" disabled={busy} type="submit"><Plus size={16}/>Добавить исключение</button></form>{error&&<p role="alert" className="nu-error">{error}</p>}</section>;
}
