import { TestPageTimelinePick } from './TestPageTimelinePick';
import { useState, type FormEvent } from 'react';
import { Check, X } from 'lucide-react';
import type { Sphere, Task } from './lib/types';
import { calendarInstant, calendarLocalValue } from './lib/testPageCalendar';
export function TestPageEventDialog({task,day,initialTime='09:00',initialKind='EVENT',timeZone,spheres,tasks,onSave,onDelete,onClose}:{
  task?:Task;day:string;initialTime?:string;initialKind?:'EVENT'|'REMINDER';timeZone:string;spheres:Sphere[];tasks?:Task[];onSave:(payload:Partial<Task>)=>Promise<void>;onDelete?:()=>Promise<void>;onClose:()=>void;
}){
  const [title,setTitle]=useState(task?.title||''),[description,setDescription]=useState(task?.description||'');
  const [date,setDate]=useState(task?.dueDate?calendarLocalValue(task.dueDate,timeZone):day+'T'+initialTime);
  const [location,setLocation]=useState(task?.location||''),[sphere,setSphere]=useState(task?.sphereId||'');
  const [kind,setKind]=useState<'EVENT'|'REMINDER'>(task?.taskType==='REMINDER'?'REMINDER':initialKind);
  const [notify,setNotify]=useState(task?.notifyBeforeMinutes===null?'off':String(task?.notifyBeforeMinutes??0));
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const run=async(action:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError('');try{await action();}catch(cause){setError(cause instanceof Error?cause.message:'Не удалось сохранить');}finally{setBusy(false);}};
  const submit=(event:FormEvent)=>{event.preventDefault();if(!title.trim())return;void run(()=>onSave({title:title.trim(),description,taskType:kind,...(task?.isRecurring&&task.dueDate&&date===calendarLocalValue(task.dueDate,timeZone)?{}:{dueDate:calendarInstant(date,timeZone)}),sphereId:kind==='EVENT'?sphere||null:null,location:location.trim()||null,notifyBeforeMinutes:notify==='off'?null:Number(notify),...(!task?{importance:1,urgency:1,status:'TODO'}:{})}));};
  return <div className="tp-overlay tp-event-overlay" onMouseDown={event=>{if(event.target===event.currentTarget&&!busy)onClose();}}>
    <section className={"tp-dialog tp-event-dialog"+(kind==='REMINDER'?' tp-reminder-dialog':'')} role="dialog" aria-modal="true" aria-label={kind==='REMINDER'?'Напоминание':'Событие календаря'}><header><div><span className="tp-eyebrow">КАЛЕНДАРЬ</span><h2>{kind==='REMINDER'?(task?'Редактировать напоминание':'Новое напоминание'):(task?'Редактировать событие':'Новое событие')}</h2></div><div className="tp-settings-header-actions"><button type="submit" form="tp-event-form" className="tp-save-close" disabled={busy} aria-label="Сохранить и закрыть"><Check size={19}/></button><button type="button" disabled={busy} onClick={onClose} aria-label="Закрыть"><X size={19}/></button></div></header>
      <form id="tp-event-form" className="tp-dialog-content tp-event-form" onSubmit={submit}>
        <label>Тип<select value={kind} disabled={!!task} onChange={event=>setKind(event.target.value as 'EVENT'|'REMINDER')}><option value="EVENT">Событие</option><option value="REMINDER">Напоминание</option></select></label>
        <label>Название<input required value={title} onChange={event=>setTitle(event.target.value)}/></label>
        <label>Дата и время<input required type="datetime-local" value={date} onChange={event=>setDate(event.target.value)}/></label><TestPageTimelinePick value={date} timeZone={timeZone} tasks={tasks} spheres={spheres} excludeId={task?.id} disabled={busy} onPick={setDate}/>
        {task?.isRecurring&&<p>Изменение даты переносит ближайшее повторение, не меняя расписание.</p>}
        {kind==='EVENT'&&<label>Сектор<select value={sphere} onChange={event=>setSphere(event.target.value)}><option value="">Без сектора</option>{spheres.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
        {kind==='EVENT'&&<label>Место<input value={location} onChange={event=>setLocation(event.target.value)}/></label>}
        <label>Уведомление<select value={notify} onChange={event=>setNotify(event.target.value)}>{Array.from(new Set(['off','0','15','30','60','180',notify])).map(v=><option key={v} value={v}>{v==='off'?'Без уведомления':v==='0'?'В момент начала':'За '+v+' мин.'}</option>)}</select></label>
        <label>Описание<textarea rows={kind==='REMINDER'?2:3} value={description} onChange={event=>setDescription(event.target.value)}/></label>
        {error&&<p className="tp-alert" role="alert">{error}</p>}
        <div className="tp-event-actions">{onDelete&&<button type="button" disabled={busy} className="tp-task-settings-danger" onClick={()=>{if(window.confirm(kind==='REMINDER'?'Удалить напоминание?':'Удалить событие?'))void run(onDelete);}}>Удалить</button>}<button type="submit" className={task?'tp-primary tp-action-complete':'tp-primary tp-action-create'} disabled={busy}>{busy?'Сохраняем…':'Сохранить'}</button></div>
      </form>
    </section>
  </div>;
}
