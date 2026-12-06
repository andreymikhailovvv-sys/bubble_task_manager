import {useState} from 'react';
import {ChevronLeft,ChevronRight} from 'lucide-react';
import WorkCreateDialog from './WorkCreateDialog';
import {addCalendarDays,calendarDate,calendarRange,weekStart} from './lib/workScheduleCalendar';
export type ScheduleView='day'|'week'|'month'|'table';
export default function WorkScheduleDatePicker({day,view,tableAvailable=true,onClose,onSelect}:{day:string;view:ScheduleView;tableAvailable?:boolean;onClose:()=>void;onSelect:(day:string,view:ScheduleView)=>void}){
 const [month,setMonth]=useState(day.slice(0,7)+'-01'),[mode,setMode]=useState<ScheduleView>(view);
 const label=new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'T12:00Z'));
 const start=weekStart(month),days=Array.from({length:42},(_,i)=>addCalendarDays(start,i)),active=new Set(calendarRange(day,mode).days);
 const move=(n:number)=>setMonth(d=>new Date(Date.UTC(Number(d.slice(0,4)),Number(d.slice(5,7))-1+n,1)).toISOString().slice(0,10));
 return <WorkCreateDialog title="Период расписания" onClose={onClose}><div className="work-schedule-form"><div className="work-schedule-segment">{(['day','week','month','table'] as const).map(v=><button type="button" key={v} aria-pressed={mode===v} disabled={v==='table'&&!tableAvailable} onClick={()=>setMode(v)}>{{day:'День',week:'Неделя',month:'Месяц',table:'Таблица'}[v]}</button>)}</div><div className="work-schedule-date-control"><button type="button" className="work-schedule-icon" aria-label="Предыдущий месяц" onClick={()=>move(-1)}><ChevronLeft size={18}/></button><strong>{label}</strong><button type="button" className="work-schedule-icon" aria-label="Следующий месяц" onClick={()=>move(1)}><ChevronRight size={18}/></button></div><div className="work-period-grid">{['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(d=><span key={d}>{d}</span>)}{days.map(d=><button type="button" key={d} className={(d.slice(0,7)!==month.slice(0,7)?'outside ':'')+(active.has(d)?'selected':'')} onClick={()=>onSelect(d,mode)} aria-label={d}>{Number(d.slice(8))}</button>)}</div><p>{mode==='week'?'Нажмите любой день нужной недели.':mode==='month'||mode==='table'?'Нажмите любой день нужного месяца.':'Выберите день.'}</p><button type="button" className="work-schedule-secondary" onClick={()=>onSelect(calendarDate(new Date()),mode)}>Сегодня</button></div></WorkCreateDialog>;
}
