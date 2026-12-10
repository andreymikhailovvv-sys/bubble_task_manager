import {useEffect,useState} from 'react';
import {Check,Plus,Settings2,X,Pencil,FolderKanban,ChevronDown,ChevronRight,Trash2,CalendarDays,Flag,Users,FileText,ListTodo} from 'lucide-react';
import {FocusedTaskWindowFrame} from './components/FocusedTaskWindowFrame';
import {api,type WorkCompanyTask,type WorkDashboardTask,type WorkTaskStatus,type WorkTaskPriority,type WorkWorkspace,type WorkSubtask,type WorkProject} from './lib/api';
import WorkCreateDialog from './WorkCreateDialog';
import {FocusedSubtaskComposer} from './components/FocusedSubtaskComposer';
import {InlineDateTimePickerIcon} from './components/InlineDateTimePickerIcon';
import WorkSubtaskDetailDialog from './WorkSubtaskDetailDialog';
import WorkSubtaskCommentsDialog from './WorkSubtaskCommentsDialog';
import {MessageCircle} from 'lucide-react';
import './styles.css';
import './TestPage.css';
import {TaskDescriptionInput} from './components/TaskDescriptionInput';
import {ResizableDescriptionSurface} from './components/ResizableDescriptionSurface';
import {NotesEditor} from './components/NotesEditor';
import {useWorkTheme} from './WorkTheme';
import {TestPageWindowPresence} from './TestPageWindowPresence';

const statuses:Record<WorkTaskStatus,string>={TODO:'Новая',IN_PROGRESS:'В работе',REVIEW:'На проверке',DONE:'Выполнена'};
const priorities:Record<WorkTaskPriority,string>={LOW:'Низкая',NORMAL:'Обычная',HIGH:'Высокая',CRITICAL:'Критическая'};
const toError=(e:unknown)=>e instanceof Error?e.message:'Не удалось сохранить изменение';
export default function WorkTaskFocusDialog({organizationId,task,workspace,currentUserId,onClose,onChange,onDeleted}:
  {organizationId:string;task:WorkCompanyTask|WorkDashboardTask;workspace:WorkWorkspace;currentUserId:string;
   onClose:()=>void;onChange?:(updated:WorkCompanyTask)=>void;onDeleted?:(id:string)=>void}){
  const [current,setCurrent]=useState<WorkCompanyTask>(task);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [title,setTitle]=useState(task.title);
  const [description,setDescription]=useState(task.description||'');
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [showParticipants,setShowParticipants]=useState(false);
  const [editingDescription,setEditingDescription]=useState(false);
  const [titleEditing,setTitleEditing]=useState(false);
  const [projects,setProjects]=useState<WorkProject[]>([]);
  const [projectOpen,setProjectOpen]=useState(false);
  const [filterOpen,setFilterOpen]=useState(false);
  const [sort,setSort]=useState<'all'|'due'|'importance'>('all');
  const {theme}=useWorkTheme();
  const [subtasks,setSubtasks]=useState<WorkSubtask[]>([]);
  const [subtaskLoading,setSubtaskLoading]=useState(true);
  const [subtaskBusy,setSubtaskBusy]=useState(false);
  const [subtaskError,setSubtaskError]=useState('');
  const [subtaskTitle,setSubtaskTitle]=useState('');
  const [subtaskDue,setSubtaskDue]=useState<string|null>(null);
  const [addingSubtask,setAddingSubtask]=useState(false);
  const [hideCompleted,setHideCompleted]=useState(false);
  const [subtaskDetail,setSubtaskDetail]=useState<WorkSubtask|null>(null);
  const [subtaskComments,setSubtaskComments]=useState<WorkSubtask|null>(null);
  const role=workspace.organization.projectRole??workspace.organization.role;
  const manager=['OWNER','ADMIN','MANAGER'].includes(role);
  const member=workspace.members.find(m=>m.userId===currentUserId);
  const joint=Boolean(member&&(current.assignedMemberId===member.id||current.createdByMemberId===member.id));
  const mayComplete=manager||(role==='MEMBER'&&joint);
  const canCreateSubtask=mayComplete;
  const owner=workspace.organization.role==='OWNER';
  const projectName=projects.find(p=>p.id===current.projectId)?.name??(current.projectId.startsWith('work-inbox-')?'Без проекта':current.projectId===task.projectId&&'project' in task?task.project.name:'Проект');
  useEffect(()=>{let live=true;void api.listWorkProjects(organizationId).then(r=>{if(live)setProjects(r.projects);}).catch(()=>{});return()=>{live=false;};},[organizationId]);
  useEffect(()=>{let live=true;void api.markWorkAssignmentSeen(organizationId,task.id).then(()=>{if(live)window.dispatchEvent(new CustomEvent('work-assignment-seen',{detail:{organizationId,taskId:task.id}}));}).catch(()=>{});return()=>{live=false;};},[organizationId,task.id]);
  const memberName=(id:string|null)=>{
    const found=workspace.members.find(m=>m.id===id);
    return found?.name||found?.username||'Не назначен';
  };
  useEffect(()=>{
    const handler=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){
        if(addingSubtask||subtaskDetail||subtaskComments||editingDescription||titleEditing)return;
        if(settingsOpen){setSettingsOpen(false);return;}
        if(!busy)void closeFocus();
      }
    };
    window.addEventListener('keydown',handler);
    return()=>{window.removeEventListener('keydown',handler);};
  },[onClose,settingsOpen,addingSubtask,subtaskDetail,subtaskComments,busy,editingDescription,titleEditing,description,current]);
  useEffect(()=>{const original=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=original;};},[]);
  useEffect(()=>{
    let live=true;setSubtaskLoading(true);
    void api.workListSubtasks(organizationId,current.projectId,current.id).then(result=>{
      if(live)setSubtasks(result.subtasks);
    }).catch(err=>{if(live)setSubtaskError(toError(err));})
      .finally(()=>{if(live)setSubtaskLoading(false);});
    return()=>{live=false;};
  },[organizationId,current.projectId,current.id]);
  const patch=async(changes:Partial<Pick<WorkCompanyTask,'title'|'description'|'status'|'priority'|'dueAt'|'assignedMemberId'>>)=>{
    if(busy)return false;setBusy(true);setError('');
    try{
      const result=await api.updateWorkProjectTask(organizationId,current.projectId,current.id,changes);
      setCurrent(result.task);onChange?.(result.task);
      setTitle(result.task.title);setDescription(result.task.description||'');
      setEditingDescription(false);setTitleEditing(false);return true;
    }catch(err){setError(toError(err));return false;}
    finally{setBusy(false);}
  };
  const saveTitle=()=>{if(owner&&title.trim().length>=2)void patch({title:title.trim(),...(manager&&description!==(current.description||'')?{description}:{})});};
  const saveDescription=async()=>!manager||description===(current.description||'')||await patch({description});
  const closeFocus=async()=>{if(!busy&&await saveDescription())onClose();};
  const moveProject=async(value:string)=>{if(!owner||busy)return;setBusy(true);setError('');try{const result=await api.moveWorkAssignment(organizationId,current.id,value||null);setCurrent(result.task);onChange?.(result.task);setProjectOpen(false);}catch(e){setError(toError(e));}finally{setBusy(false);}};
  const deleteTask=async()=>{if(!manager||busy||!window.confirm('Удалить поручение?'))return;setBusy(true);try{await api.deleteWorkProjectTask(organizationId,current.projectId,current.id);onDeleted?.(current.id);onClose();}catch(e){setError(toError(e));}finally{setBusy(false);}};
  const updateSubtask=async(id:string,changes:Partial<Pick<WorkSubtask,'title'|'dueAt'|'isDone'>>)=>{
    if(subtaskBusy)return;setSubtaskBusy(true);setSubtaskError('');
    try{
      const result=await api.workUpdateSubtask(organizationId,current.projectId,current.id,id,changes);
      setSubtasks(prev=>prev.map(st=>st.id===id?result.subtask:st));
    }catch(err){setSubtaskError(toError(err));}
    finally{setSubtaskBusy(false);}
  };
  const createSubtask=async()=>{
    if(!canCreateSubtask||subtaskTitle.trim().length<2||subtaskBusy)return;
    setSubtaskBusy(true);setSubtaskError('');
    try{
      const result=await api.workAddSubtask(organizationId,current.projectId,current.id,subtaskTitle.trim(),subtaskDue);
      setSubtasks(prev=>[...prev,result.subtask]);
      setSubtaskTitle('');setSubtaskDue(null);setAddingSubtask(false);
    }catch(err){setSubtaskError(toError(err));}
    finally{setSubtaskBusy(false);}
  };
  const visibleSubtasks=(hideCompleted?subtasks.filter(st=>!st.isDone):[...subtasks]).sort((a,b)=>sort==='due'?(Date.parse(a.dueAt||'')||Infinity)-(Date.parse(b.dueAt||'')||Infinity):sort==='importance'?(b.importance??0)-(a.importance??0):Number(a.isDone)-Number(b.isDone));
  const projectColor=['#3569ab','#99704b','#267966','#7953ae'][Array.from(current.projectId).reduce((n,c)=>n+c.charCodeAt(0),0)%4];
  return <div className={'work-focus-personal tp-root tp-workspace tp-'+theme}><TestPageWindowPresence exitMs={100}><FocusedTaskWindowFrame>
    <section className={'tp-focus-dialog'+(!subtasks.length?' tp-focus-empty':'')} role="dialog" aria-modal="true" aria-label="Фокус поручения">
      <header><div><span className="tp-eyebrow">ФОКУС ПОРУЧЕНИЯ</span>
      <div className="tp-focus-title-line">{titleEditing&&owner?<form className="tp-focus-title-edit" onSubmit={e=>{e.preventDefault();saveTitle();}}><input autoFocus aria-label="Название поручения" value={title} maxLength={240} onChange={e=>setTitle(e.target.value)}/><button type="submit" disabled={busy||title.trim().length<2} aria-label="Сохранить название"><Check size={17}/></button><button type="button" aria-label="Отменить редактирование" onClick={()=>{setTitle(current.title);setTitleEditing(false);}}><X size={17}/></button></form>:<><h2>{current.title}</h2>{owner&&<button className="tp-title-pencil" type="button" aria-label="Изменить название поручения" onClick={()=>setTitleEditing(true)}><Pencil size={15}/></button>}</>}</div>
      <div className="tp-focus-meta"><div className="work-focus-project-wrap"><button type="button" className="tp-sector-chip" disabled={!owner||busy} style={{'--tp-sector-color':projectColor} as import('react').CSSProperties} aria-expanded={projectOpen} onClick={()=>setProjectOpen(v=>!v)}><span className="work-focus-project-dot"/>{projectName}{owner&&<ChevronDown size={12}/>}</button>{projectOpen&&owner&&<div className="tp-focus-filter-menu"><button type="button" onClick={()=>void moveProject('')}>Без проекта</button>{projects.filter(p=>!p.isArchived).map(p=><button type="button" key={p.id} onClick={()=>void moveProject(p.id)}>{p.name}</button>)}</div>}</div><button type="button" className="tp-focus-date" disabled={!manager} onClick={()=>void saveDescription().then(ok=>{if(ok)setSettingsOpen(true);})}>{current.dueAt?new Date(current.dueAt).toLocaleString('ru-RU'):'Без срока'}</button><span>{memberName(current.assignedMemberId)}</span></div></div>
      <div className="tp-focus-header-actions">{mayComplete&&<button type="button" className={'tp-focus-complete'+(current.status==='DONE'?' is-complete':'')} disabled={busy} onClick={()=>void patch({status:current.status==='DONE'?'TODO':'DONE',...(manager&&description!==(current.description||'')?{description}:{})})}>{current.status==='DONE'?'Вернуть в работу':'Выполнить'}</button>}<button type="button" className="tp-save-close" aria-label="Сохранить и закрыть" disabled={busy} onClick={()=>void closeFocus()}><Check size={19}/></button><button type="button" aria-label="Закрыть" disabled={busy} onClick={()=>void closeFocus()}><X size={19}/></button></div></header>
      <div className="tp-focus-scroll-body" onScroll={()=>{setFilterOpen(false);setProjectOpen(false);}}>
        <div className="tp-focus-description"><span className="tp-focus-description-label">Описание поручения</span>
          <ResizableDescriptionSurface storageKey={'btm:'+currentUserId+':work:focus-description-height'} initialHeight={146} minHeight={100} maxHeight={320} className="tp-focus-description-resizable">
            <TaskDescriptionInput value={description} onChange={setDescription} readOnly={!manager||busy} richInlineEditing enterCreatesLineBreak placeholder="Нажмите, чтобы добавить описание…" className="tp-focus-description-editor"/>
          </ResizableDescriptionSurface>
          {manager&&<div className="tp-focus-attachment-tools"><button type="button" className="tp-description-notes-button" onClick={()=>setEditingDescription(true)}><Settings2 size={15}/> Редактировать описание</button></div>}
        </div>
        <div className="tp-focus-subtitle"><strong>Подзадачи</strong><span>{subtasks.filter(st=>st.isDone).length} из {subtasks.length} выполнено</span><div className="tp-focus-filter"><button type="button" className="tp-secondary" aria-expanded={filterOpen} onClick={()=>setFilterOpen(v=>!v)}>Фильтровать</button>{filterOpen&&<div className="tp-focus-filter-menu"><button type="button" onClick={()=>{setHideCompleted(false);setSort('all');setFilterOpen(false);}}>Без фильтра</button><button type="button" onClick={()=>{setSort('due');setFilterOpen(false);}}>По срочности</button><button type="button" onClick={()=>{setSort('importance');setFilterOpen(false);}}>По важности</button><button type="button" onClick={()=>{setHideCompleted(v=>!v);setFilterOpen(false);}}>{hideCompleted?'Показать выполненные':'Скрыть выполненные'}</button></div>}</div>{canCreateSubtask&&<button type="button" className="tp-focus-add-subtask" onClick={()=>setAddingSubtask(true)}><Plus size={16}/> Добавить</button>}</div>
        {addingSubtask&&<WorkCreateDialog title="Создать подзадачу" busy={subtaskBusy} error={subtaskError} onClose={()=>{setAddingSubtask(false);setSubtaskTitle('');setSubtaskDue(null);}}><FocusedSubtaskComposer title={subtaskTitle} dueAt={subtaskDue} onTitleChange={setSubtaskTitle} onDueChange={setSubtaskDue} onAdd={()=>void createSubtask()} canAdd={subtaskTitle.trim().length>=2} disabled={subtaskBusy} popupZIndex={1600} modalMode onCancel={()=>{setAddingSubtask(false);setSubtaskTitle('');setSubtaskDue(null);}}/></WorkCreateDialog>}
        {subtaskError&&<p role="alert" className="tp-alert">{subtaskError}</p>}
        <div className="tp-focus-subtasks work-focus-subtasks-list">{subtaskLoading?<p className="tp-empty">Загружаем подзадачи…</p>:visibleSubtasks.map(st=>{
          const mayEdit=manager||(role==='MEMBER'&&joint&&st.createdByMemberId===member?.id);
          return <div className={'tp-task-row work-focus-subtask-row'+(st.isDone?' is-done':st.dueAt&&Date.parse(st.dueAt)<Date.now()?' is-overdue':'')} key={st.id}>
            <button type="button" className="tp-task-check" disabled={!mayComplete||subtaskBusy} aria-label={'Выполнена: '+st.title} onClick={()=>void updateSubtask(st.id,{isDone:!st.isDone})}>{st.isDone&&<Check size={16}/>}</button>
            <button type="button" className="tp-task-main" onClick={()=>setSubtaskDetail(st)}><strong>{st.title}</strong><small className="tp-row-deadline">{st.dueAt?new Date(st.dueAt).toLocaleString('ru-RU'):'Без срока'}</small></button>
            <button type="button" className="task-card-meta-indicator task-card-meta-action relative shrink-0" title="Открыть комментарии подзадачи" onClick={()=>setSubtaskComments(st)}><MessageCircle size={15}/>{Boolean(st.commentCount)&&<span className="ml-1 text-[10px]">{st.commentCount}</span>}</button>
            {st.createdByMemberId&&<span className="work-subtask-author" title={'Добавил: '+memberName(st.createdByMemberId)}>{memberName(st.createdByMemberId)}</span>}
            {mayEdit&&<InlineDateTimePickerIcon detachedPopup value={st.dueAt} title="Изменить срок подзадачи" onChange={value=>updateSubtask(st.id,{dueAt:value})}/>}
            <button type="button" className="tp-row-edit" aria-label="Открыть подзадачу" onClick={()=>setSubtaskDetail(st)}><ChevronRight size={17}/></button>
          </div>;})}{!subtaskLoading&&!visibleSubtasks.length&&<p className="tp-empty">Подзадач пока нет.</p>}</div>
        {error&&<p className="tp-alert" role="alert">{error}</p>}
      </div>
      <div className="tp-focus-actions">{manager&&<button type="button" className="tp-secondary tp-focus-delete" disabled={busy} onClick={()=>void deleteTask()}><Trash2 size={16}/> Удалить</button>}<button type="button" className="tp-secondary tp-task-config-action" disabled={busy} onClick={()=>void saveDescription().then(ok=>{if(ok)setSettingsOpen(true);})}><Settings2 size={16}/> Настроить поручение</button></div>
    </section>
    {editingDescription&&manager&&<NotesEditor heading="Описание поручения" value={description} onChange={setDescription} showSaveAction onClose={()=>void saveDescription().then(ok=>{if(ok)setEditingDescription(false);})}/>}
    {settingsOpen&&<div className="tp-overlay tp-task-settings-overlay"><section className="tp-dialog tp-task-settings-dialog" role="dialog" aria-modal="true" aria-label="Настроить поручение"><header><div><span className="tp-eyebrow">ПОРУЧЕНИЕ</span><h2>Настроить поручение</h2></div><div className="tp-settings-header-actions"><button type="button" className="tp-save-close" aria-label="Сохранить и закрыть" disabled={busy} onClick={()=>setSettingsOpen(false)}><Check size={19}/></button><button type="button" aria-label="Закрыть настройки" onClick={()=>setSettingsOpen(false)}><X size={19}/></button></div></header>
    <div className="tp-task-settings-form">
      <div className="tp-task-settings-row"><label htmlFor="work-focus-status"><span className="tp-task-field-icon" style={{background:'var(--tp-complete)'}}><ListTodo size={15}/></span>Статус</label><select id="work-focus-status" className="tp-task-native-select" value={current.status} disabled={!mayComplete||busy} onChange={e=>void patch({status:e.target.value as WorkTaskStatus})}>{Object.entries(statuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
      <div className="tp-task-settings-row"><label htmlFor="work-focus-project"><span className="tp-task-field-icon" style={{background:'var(--tp-create)'}}><FolderKanban size={15}/></span>Проект</label><select id="work-focus-project" className="tp-task-native-select" value={current.projectId.startsWith('work-inbox-')?'':current.projectId} disabled={!owner||busy} onChange={e=>void moveProject(e.target.value)}><option value="">Без проекта</option>{projects.map(p=><option key={p.id} value={p.id} disabled={p.isArchived}>{p.name}</option>)}</select></div>
      <div className="tp-task-settings-row"><label htmlFor="work-focus-due"><span className="tp-task-field-icon" style={{background:'var(--tp-edit)'}}><CalendarDays size={15}/></span>Дата и время</label><input id="work-focus-due" type="datetime-local" value={current.dueAt?new Date(new Date(current.dueAt).getTime()-new Date(current.dueAt).getTimezoneOffset()*60000).toISOString().slice(0,16):''} disabled={!manager||busy} onChange={e=>void patch({dueAt:e.target.value?new Date(e.target.value).toISOString():null})}/></div>
      <div className="tp-task-settings-row"><label htmlFor="work-focus-priority"><span className="tp-task-field-icon" style={{background:'var(--tp-delete)'}}><Flag size={15}/></span>Важность</label><select id="work-focus-priority" className="tp-task-native-select" value={current.priority} disabled={!manager||busy} onChange={e=>void patch({priority:e.target.value as WorkTaskPriority})}>{Object.entries(priorities).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div>
      <div className="tp-task-settings-row"><label htmlFor="work-focus-assignee"><span className="tp-task-field-icon" style={{background:'var(--tp-shared)'}}><Users size={15}/></span>Исполнитель</label><select id="work-focus-assignee" className="tp-task-native-select" value={current.assignedMemberId||''} disabled={!manager||busy} onChange={e=>void patch({assignedMemberId:e.target.value||null})}><option value="">Не назначен</option>{workspace.members.map(m=><option key={m.id} value={m.id}>{m.name||m.username||'Сотрудник'}</option>)}</select></div>
      <div className="tp-task-settings-row"><label><span className="tp-task-field-icon" style={{background:'#596578'}}><Users size={15}/></span>Участники поручения</label><button type="button" className="tp-secondary" aria-expanded={showParticipants} onClick={()=>setShowParticipants(v=>!v)}>{showParticipants?'Свернуть':'Показать'}</button>{showParticipants&&<div className="work-focus-participants"><p>Создатель: {memberName(current.createdByMemberId)}</p><p>Исполнитель: {memberName(current.assignedMemberId)}</p><p>Компания: {workspace.organization.name}</p></div>}</div>
      {manager&&<div className="tp-task-settings-row"><label><span className="tp-task-field-icon" style={{background:'#596578'}}><FileText size={15}/></span>Описание</label><button type="button" className="tp-description-notes-button" onClick={()=>{setSettingsOpen(false);setEditingDescription(true);}}>Редактировать описание</button></div>}
      {error&&<p className="tp-alert" role="alert">{error}</p>}
      <footer className="tp-task-settings-actions"><span className="tp-task-settings-space"/><button type="button" className="tp-primary tp-action-complete" disabled={busy} onClick={()=>setSettingsOpen(false)}><Check size={16}/> Готово</button></footer>
    </div></section></div>}
    {subtaskDetail&&<WorkSubtaskDetailDialog
      key={subtaskDetail.id} organizationId={organizationId} projectId={current.projectId}
      taskId={current.id} subtask={subtaskDetail} workspace={workspace}
      selfMemberId={member?.id||null} parentTaskTitle={current.title} onClose={()=>setSubtaskDetail(null)}
      onUpdated={updated=>{setSubtasks(prev=>prev.map(st=>st.id===updated.id?updated:st));setSubtaskDetail(updated);}}
      onDeleted={id=>setSubtasks(prev=>prev.filter(st=>st.id!==id))}
    />}
    {subtaskComments&&<WorkSubtaskCommentsDialog
      key={subtaskComments.id} organizationId={organizationId} projectId={current.projectId}
      taskId={current.id} subtask={subtaskComments} workspace={workspace}
      onClose={()=>setSubtaskComments(null)}
      onCountChange={count=>setSubtasks(prev=>prev.map(st=>st.id===subtaskComments.id?{...st,commentCount:count}:st))}
    />}
  </FocusedTaskWindowFrame></TestPageWindowPresence></div>;
}
