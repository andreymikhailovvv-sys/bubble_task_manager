import {useEffect,useState} from 'react';
import {ChevronLeft,ChevronRight,Plus} from 'lucide-react';
import {calendarDays,calendarMove,type CalendarMode} from '../lib/testPageCalendar';
import type {Entry} from '../NutritionApp';
type Props={currentDay:string;revision:number;onOpen:(entry:Entry)=>void;onAdd:(day:string,time?:string)=>void;load:(start:string,end:string,signal:AbortSignal)=>Promise<{entries:Entry[]}>};
const label=(day:string,options:Intl.DateTimeFormatOptions)=>new Date(day+'T12:00:00Z').toLocaleDateString('ru-RU',{...options,timeZone:'UTC'});
const weekdays=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
const mealNames={breakfast:'Завтрак',lunch:'Обед',dinner:'Ужин',snack:'Перекус'};
export function NutritionCalendar({currentDay,revision,onOpen,onAdd,load}:Props){
 const [mode,setMode]=useState<CalendarMode>('month'),[anchor,setAnchor]=useState(currentDay);
 const [result,setResult]=useState<{key:string;entries:Entry[]}|null>(null),[error,setError]=useState('');
 const days=calendarDays(anchor,mode),start=days[0],end=days[days.length-1],key=start+':'+end+':'+revision;
 useEffect(()=>{const controller=new AbortController();setError('');void load(start,end,controller.signal).then(data=>{if(!controller.signal.aborted)setResult({key,entries:data.entries});}).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Не удалось загрузить календарь');});return()=>controller.abort();},[key,start,end,load]);
 const entries=result?.key===key?result.entries:[];
 const openDay=(day:string)=>{setAnchor(day);setMode('day');};
 const card=(entry:Entry)=><button type="button" className="nu-calendar-food" key={entry.id} onClick={()=>onOpen(entry)}><small>{entry.mealTime||'Без времени'} · {entry.meal?mealNames[entry.meal]:''}</small><strong>{entry.name}</strong><small>{entry.calories==null?'—':entry.calories.toLocaleString('ru-RU',{maximumFractionDigits:1})} ккал</small></button>;
 const dayButton=(day:string)=><button type="button" className="nu-calendar-day-button" data-today={day===currentDay} onClick={()=>openDay(day)}>{label(day,{day:'numeric',month:mode==='month'?undefined:'short'})}</button>;
 const slots=Array.from({length:mode==='day'?96:24},(_,i)=>String(Math.floor(i/(mode==='day'?4:1))).padStart(2,'0')+':'+String(mode==='day'?(i%4)*15:0).padStart(2,'0'));
 const bucket=(e:Entry)=>e.mealTime?e.mealTime.slice(0,2)+':'+String(mode==='day'?Math.floor(Number(e.mealTime.slice(3))/15)*15:0).padStart(2,'0'):null;
 return <section className="nu-card nu-calendar"><div className="nu-calendar-toolbar"><div className="nu-calendar-controls"><button type="button" className="nu-icon" aria-label="Предыдущий период" onClick={()=>setAnchor(calendarMove(anchor,mode,-1))}><ChevronLeft size={18}/></button><h2>{mode==='month'?label(anchor,{month:'long',year:'numeric'}):mode==='day'?label(anchor,{day:'numeric',month:'long',year:'numeric'}):label(start,{day:'numeric',month:'short'})+' – '+label(end,{day:'numeric',month:'short',year:'numeric'})}</h2><button type="button" className="nu-icon" aria-label="Следующий период" onClick={()=>setAnchor(calendarMove(anchor,mode,1))}><ChevronRight size={18}/></button><button type="button" className="nu-secondary" onClick={()=>setAnchor(currentDay)}>Сегодня</button></div><div className="nu-calendar-controls">{(['month','week','day'] as const).map(m=><button type="button" key={m} className="nu-secondary" aria-pressed={mode===m} onClick={()=>setMode(m)}>{{month:'Месяц',week:'Неделя',day:'День'}[m]}</button>)}<button type="button" className="nu-primary" onClick={()=>onAdd(anchor)}><Plus size={16}/>Добавить еду</button></div></div>
 {error?<p role="alert" className="nu-error">{error}</p>:result?.key!==key?<p role="status" className="nu-note">Загружаем календарь…</p>:null}
 <div className="nu-calendar-scroll"><div className="nu-calendar-grid" data-mode={mode}>
 {mode==='month'?<>{weekdays.map(d=><div key={d} className="nu-calendar-weekday">{d}</div>)}{days.map(day=><div key={day} className="nu-calendar-cell" data-outside={day.slice(0,7)!==anchor.slice(0,7)}>{dayButton(day)}{entries.filter(e=>e.day===day).map(card)}<button type="button" className="nu-calendar-add-slot" aria-label={'Добавить еду '+day} onClick={()=>onAdd(day)}>+ Еда</button></div>)}</>:<>
 <div className="nu-calendar-weekday">Время</div>{days.map(d=><div className="nu-calendar-weekday" key={d}>{dayButton(d)}</div>)}
 <div className="nu-calendar-hour">Без времени</div>{days.map(d=><div className="nu-calendar-slot" key={'untimed:'+d}>{entries.filter(e=>e.day===d&&!e.mealTime).map(card)}</div>)}
 {slots.flatMap(time=>[<div className="nu-calendar-hour" key={time}>{time}</div>,...days.map(d=><div className="nu-calendar-slot" key={d+time}>{entries.filter(e=>e.day===d&&bucket(e)===time).map(card)}<button type="button" className="nu-calendar-add-slot" aria-label={'Добавить еду '+d+' '+time} onClick={()=>onAdd(d,time)}>+</button></div>)])}</>}
 </div></div></section>;
}
