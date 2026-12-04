import { TestPageTimelinePick } from './TestPageTimelinePick';
import {useState,type FormEvent} from 'react';
import {CalendarDays,Check,Trash2,X} from 'lucide-react';
import type {Task,Sphere} from './lib/types';
import {calendarInstant,calendarLocalValue} from './lib/testPageCalendar';
export function TestPageDeadlineDialog({task,timeZone,tasks,spheres,onSave,onClose}:{task:Task;timeZone:string;tasks?:Task[];spheres?:Sphere[];onSave:(value:string|null)=>Promise<void>;onClose:()=>void}){
 const initial=task.dueDate?calendarLocalValue(task.dueDate,timeZone):'';
 const [date,setDate]=useState(initial.slice(0,10)),[time,setTime]=useState(initial.slice(11)||'09:00'),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const apply=async(clear=false)=>{if(busy)return;setBusy(true);setError('');try{await onSave(clear?null:calendarInstant(date+'T'+(time||'00:00'),timeZone));}catch(e){setError(e instanceof Error?e.message:'Не удалось изменить срок');}finally{setBusy(false);}};
 return <div className="tp-overlay tp-deadline-overlay" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)onClose();}}><section className="tp-dialog tp-deadline-dialog" role="dialog" aria-modal="true" aria-label="Выбор даты и времени">
 <header><div><span className="tp-eyebrow"><CalendarDays size={14}/> СРОК</span><h2>Выбор даты и времени</h2></div><button type="button" disabled={busy} onClick={onClose} aria-label="Закрыть"><X size={18}/></button></header>
 <form className="tp-dialog-content tp-deadline-form" onSubmit={(e:FormEvent)=>{e.preventDefault();void apply();}}>
 <p className="tp-deadline-title">{task.title}</p><label>Дата<input required type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
 <label>Время<input required type="time" value={time} onChange={e=>setTime(e.target.value)}/></label>
 <TestPageTimelinePick value={date?date+'T'+time:''} timeZone={timeZone} tasks={tasks} spheres={spheres} excludeId={task.id} disabled={busy} onPick={local=>{setDate(local.slice(0,10));setTime(local.slice(11));}}/>
 {task.isRecurring&&<p className="tp-deadline-hint">Меняется срок ближайшего повторения, правило повторения сохраняется.</p>}
 {error&&<p className="tp-alert" role="alert">{error}</p>}
 <div className="tp-deadline-actions"><button type="button" className="tp-secondary tp-action-edit tp-action-soft" disabled={busy||!task.dueDate} onClick={()=>void apply(true)}><Trash2 size={15}/> Очистить</button><button type="submit" className="tp-secondary tp-action-complete" disabled={busy||!date}><Check size={16}/> {busy?'Сохраняем…':'Принять'}</button></div>
 </form></section></div>;
}
