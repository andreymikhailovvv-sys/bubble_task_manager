import {useId,useState,type FormEvent} from 'react';
import {Check,Trash2} from 'lucide-react';
import {api,type WorkSubtask,type WorkWorkspace} from './lib/api';
import WorkCreateDialog from './WorkCreateDialog';

export default function WorkSubtaskDetailDialog({organizationId,projectId,taskId,subtask,workspace,selfMemberId,mayComplete,
 onClose,onUpdated,onDeleted,parentTaskTitle}:{
 organizationId:string;projectId:string;taskId:string;subtask:WorkSubtask;
 workspace:WorkWorkspace;selfMemberId:string|null;mayComplete?:boolean;onClose:()=>void;
 onUpdated:(next:WorkSubtask)=>void;onDeleted:(id:string)=>void;parentTaskTitle?:string;
}){
 const role=workspace.organization.projectRole??workspace.organization.role;
 const manager=['OWNER','ADMIN','MANAGER'].includes(role);
 const canEdit=manager||role==='MEMBER'&&!!selfMemberId&&subtask.createdByMemberId===selfMemberId&&mayComplete!==false;
 const [title,setTitle]=useState(subtask.title);
 const [description,setDescription]=useState(subtask.description||'');
 const formId=useId();
 const canComplete=mayComplete??canEdit;
 const initialDue=subtask.dueAt?new Date(new Date(subtask.dueAt).getTime()-new Date(subtask.dueAt).getTimezoneOffset()*60000).toISOString().slice(0,16):'';
 const [due,setDue]=useState(initialDue);
 const changes=()=>({title,description,...(due!==initialDue?{dueAt:due?new Date(due).toISOString():null}:{})});
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const run=async(action:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError('');try{await action();}catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить подзадачу');}finally{setBusy(false);}};
 const save=(event:FormEvent)=>{event.preventDefault();if(!canEdit)return;void run(async()=>{
  const result=await api.workUpdateSubtask(organizationId,projectId,taskId,subtask.id,changes());
  onUpdated(result.subtask);onClose();
 });};
 const complete=()=>{if(!canComplete)return;void run(async()=>{
  const result=await api.workUpdateSubtask(organizationId,projectId,taskId,subtask.id,{...(canEdit?changes():{}),isDone:!subtask.isDone});
  onUpdated(result.subtask);onClose();
 });};
 const del=()=>{if(canEdit&&window.confirm('Удалить подзадачу?'))void run(async()=>{await api.workDeleteSubtask(organizationId,projectId,taskId,subtask.id);onDeleted(subtask.id);onClose();});};
 return <WorkCreateDialog title="Подзадача" busy={busy} error={error} onClose={onClose} headerActions={<>{canComplete&&<button className="work-subtask-complete" type="button" disabled={busy||(canEdit&&title.trim().length<2)} onClick={complete}>{subtask.isDone?'Вернуть в работу':'Выполнить'}</button>}{canEdit&&<button className="work-subtask-save" type="submit" form={formId} disabled={busy||title.trim().length<2} aria-label="Сохранить и закрыть" title="Сохранить и закрыть"><Check size={19}/></button>}</>}>
  {parentTaskTitle&&<p className="work-config-help">{parentTaskTitle}</p>}
  <form id={formId} className="work-config-form" onSubmit={save}>
   <label>Название<input value={title} disabled={!canEdit||busy} minLength={2} maxLength={240} required onChange={e=>setTitle(e.target.value)}/></label>
   <label>Описание<textarea rows={5} value={description} disabled={!canEdit||busy} maxLength={20000} onChange={e=>setDescription(e.target.value)}/></label>
   <label>Срок<input type="datetime-local" value={due} disabled={!canEdit||busy} onChange={e=>setDue(e.target.value)}/></label>
   {canEdit&&<div className="work-subtask-footer"><button className="work-subtask-delete" type="button" disabled={busy} onClick={del}><Trash2 size={16}/> Удалить</button></div>}
  </form>
 </WorkCreateDialog>;
}
