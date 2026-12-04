import { useState, type FormEvent } from 'react';
import { X, Check } from 'lucide-react';
import { api } from '../lib/api';
import type {Task} from '../lib/types';
const asLocal=(d:Date)=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
export function ClassicTimelineReminderDialog({date,task,onClose,onSaved}:{date:Date;task?:Task|null;onClose:()=>void;onSaved:()=>Promise<void>}){
  const [title,setTitle]=useState(task?.title??''),[due,setDue]=useState(asLocal(date)),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const save=async(event:FormEvent)=>{event.preventDefault();if(busy||!title.trim())return;setBusy(true);setError('');try{
    if(task)await api.updateTask(task.id,{title:title.trim(),dueDate:new Date(due).toISOString()});
    else await api.createTask({title:title.trim(),taskType:'REMINDER',dueDate:new Date(due).toISOString(),notifyBeforeMinutes:0,importance:1,urgency:1});
    await onSaved();
  }catch(cause){setError(cause instanceof Error?cause.message:'Не удалось сохранить напоминание');}finally{setBusy(false);}};
  return <div className="modal-backdrop fixed inset-0 z-[190] flex items-center justify-center p-4 backdrop-blur-sm" onMouseDown={event=>{if(event.target===event.currentTarget&&!busy)onClose();}}>
    <form className="dialog-surface w-full max-w-sm rounded-2xl border p-5 shadow-xl" role="dialog" aria-modal="true" aria-label={task?"Редактирование напоминания":"Новое напоминание"} onSubmit={save}>
      <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold text-primary">{task?"Редактировать напоминание":"Новое напоминание"}</h2><button type="button" onClick={onClose} disabled={busy} aria-label="Закрыть"><X size={18}/></button></div>
      <label className="mt-4 block text-sm text-muted">Название<input className="form-field mt-1 w-full rounded-lg border px-3 py-2" required value={title} onChange={event=>setTitle(event.target.value)}/></label>
      <label className="mt-3 block text-sm text-muted">Дата и время<input className="form-field mt-1 w-full rounded-lg border px-3 py-2" required type="datetime-local" value={due} onChange={event=>setDue(event.target.value)}/></label>
      {error&&<p role="alert" className="mt-3 text-sm text-rose-500">{error}</p>}
      <button type="submit" className="primary-button mt-5 flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2" disabled={busy}><Check size={16}/> {busy?'Сохраняем…':'Сохранить'}</button>
    </form>
  </div>;
}
