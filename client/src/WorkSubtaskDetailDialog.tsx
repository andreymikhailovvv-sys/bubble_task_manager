import {useState,type FormEvent,type CSSProperties} from 'react';
import {api,type WorkSubtask,type WorkWorkspace} from './lib/api';
import WorkCreateDialog from './WorkCreateDialog';

export default function WorkSubtaskDetailDialog({organizationId,projectId,taskId,subtask,workspace,selfMemberId,
 onClose,onUpdated,onDeleted,parentTaskTitle}:{
 organizationId:string;projectId:string;taskId:string;subtask:WorkSubtask;
 workspace:WorkWorkspace;selfMemberId:string|null;onClose:()=>void;
 onUpdated:(next:WorkSubtask)=>void;onDeleted:(id:string)=>void;parentTaskTitle?:string;
}){
 const role=workspace.organization.projectRole??workspace.organization.role;
 const manager=['OWNER','ADMIN','MANAGER'].includes(role);
 const canEdit=manager||role==='MEMBER'&&!!selfMemberId&&subtask.createdByMemberId===selfMemberId;
 const [title,setTitle]=useState(subtask.title);
 const [description,setDescription]=useState(subtask.description||'');
 const [importance,setImportance]=useState(subtask.importance??3);
 const [due,setDue]=useState(subtask.dueAt?new Date(new Date(subtask.dueAt).getTime()-new Date(subtask.dueAt).getTimezoneOffset()*60000).toISOString().slice(0,16):'');
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const run=async(action:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError('');try{await action();}catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить подзадачу');}finally{setBusy(false);}};
 const save=(event:FormEvent)=>{event.preventDefault();if(!canEdit)return;void run(async()=>{
  const result=await api.workUpdateSubtask(organizationId,projectId,taskId,subtask.id,{title,description,importance,dueAt:due?new Date(due).toISOString():null});
  onUpdated(result.subtask);onClose();
 });};
 const complete=()=>void run(async()=>{
  const result=await api.workUpdateSubtask(organizationId,projectId,taskId,subtask.id,{isDone:!subtask.isDone});
  onUpdated(result.subtask);onClose();
 });
 const del=()=>{if(canEdit&&window.confirm('Удалить подзадачу?'))void run(async()=>{await api.workDeleteSubtask(organizationId,projectId,taskId,subtask.id);onDeleted(subtask.id);onClose();});};
 return <WorkCreateDialog title="Подзадача" busy={busy} error={error} onClose={onClose}>
  {parentTaskTitle&&<p className="work-config-help">{parentTaskTitle}</p>}
  <form className="work-config-form" onSubmit={save}>
   <label>Название<input value={title} disabled={!canEdit||busy} minLength={2} maxLength={240} required onChange={e=>setTitle(e.target.value)}/></label>
   <label>Описание<textarea rows={5} value={description} disabled={!canEdit||busy} maxLength={20000} onChange={e=>setDescription(e.target.value)}/></label>
   <label>Важность<div className="work-simple-priorities">{[1,2,3,4,5].map(level=><button type="button" key={level} aria-pressed={importance===level} disabled={!canEdit||busy} onClick={()=>setImportance(level)} style={{'--priority-color':['#568665','#5277a8','#8a73b8','#b67a46','#b6668a'][level-1]} as CSSProperties}>{level}</button>)}</div></label>
   <label>Срок<input type="datetime-local" value={due} disabled={!canEdit||busy} onChange={e=>setDue(e.target.value)}/></label>
   <div className="work-panel-actions">
    {role!=='VIEWER'&&<button className="work-simple-complete" type="button" disabled={busy} onClick={complete}>{subtask.isDone?'Вернуть в работу':'Выполнить'}</button>}
    {canEdit&&<><button className="work-delete-action" type="button" disabled={busy} onClick={del}>Удалить</button><button className="work-create-button" type="submit" disabled={busy}>Сохранить</button></>}
   </div>
  </form>
 </WorkCreateDialog>;
}
