import {useCompletedTaskControls} from './hooks/useCompletedTaskControls';
import { SharedTaskIcon } from './TestPageCollaboration';
import { TestPageFocusAttachments } from './TestPageFocusAttachments';
import { TestPageWindowPresence } from './TestPageWindowPresence';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Loader2, MessageCircle, Settings2, Sparkles, Trash2, X } from 'lucide-react';
import type { Task } from './lib/types';
import { TaskDescriptionInput } from './components/TaskDescriptionInput';
import { ResizableDescriptionSurface } from './components/ResizableDescriptionSurface';
import { overdueLabel } from './lib/testPageDeadlines';
import { NotesEditor } from './components/NotesEditor';

type Props={
  task:Task;
  parentTask?:Task;
  userId:string;
  timeZone:string;
  completing?:boolean;
  reopening?:boolean;
  renderParentChip?:(openParent:()=>void)=>ReactNode;
  onOpenParent?:()=>void;
  onOpenDeadline?:()=>void;
  onClose:()=>void;
  onSaveDescription:(description:string)=>Promise<void>;
  onToggleComplete:()=>Promise<void>;
  onSettings:()=>void;
  onDelete:()=>Promise<void>;
  onAskAi:()=>void;
  onOpenComments?:()=>void;
};
const dateLabel=(date:string|null|undefined,timeZone:string)=>{
  if(!date)return 'Без срока';
  try{return new Date(date).toLocaleDateString('ru-RU',{timeZone,day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'});}
  catch{return 'Без срока';}
};
export function TestPageSubtaskFocus({task,parentTask,userId,timeZone,completing=false,reopening=false,renderParentChip,onOpenParent,onOpenDeadline,onClose,onSaveDescription,
  onToggleComplete,onSettings,onDelete,onAskAi,onOpenComments}:Props) {
  const [description,setDescription]=useState(task.description||'');
  const descriptionRef=useRef(task.description||'');
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [notesOpen,setNotesOpen]=useState(false);
  const savedDescriptionRef=useRef(task.description||'');
  const saveQueue=useRef<Promise<void>>(Promise.resolve());
  const saveTimer=useRef<number|undefined>(undefined);
  const savingAction=useRef(false);
  const completedRef=useCompletedTaskControls(task.status==='DONE');
  const saveHandler=useRef(onSaveDescription);
  saveHandler.current=onSaveDescription;
  // The focus is keyed by task ID and unmounted while its settings are open.
  // Never allow an older autosave to land after the explicit save.
  const persist=(next:string)=>{
    const operation=saveQueue.current.catch(()=>undefined).then(async()=>{
      if(next===savedDescriptionRef.current)return;
      await saveHandler.current(next);
      savedDescriptionRef.current=next;
    });
    saveQueue.current=operation;
    return operation;
  };
  useEffect(()=>{
    if(task.status==='DONE')return;
    saveTimer.current=window.setTimeout(()=>{
      saveTimer.current=undefined;
      void persist(description).catch(cause=>setError(cause instanceof Error?cause.message:'Не удалось сохранить описание.'));
    },900);
    return()=>window.clearTimeout(saveTimer.current);
  },[description,task.status]);
  const flush=async()=>{
    window.clearTimeout(saveTimer.current);
    if(task.status==='DONE')return;
    let snapshot=descriptionRef.current;
    do{
      snapshot=descriptionRef.current;
      window.clearTimeout(saveTimer.current);
      await persist(snapshot);
    }while(descriptionRef.current!==snapshot);
  };
  const navigate=async(action:()=>void|Promise<void>)=>{
    if(savingAction.current)return;
    savingAction.current=true;
    setSaving(true);setError('');
    try{await flush();await action();}
    catch(cause){setError(cause instanceof Error?cause.message:'Не удалось сохранить описание.');}
    finally{savingAction.current=false;setSaving(false);}
  };
  return <div className="tp-overlay tp-subtask-focus-overlay" onMouseDown={event=>{
    if(event.target===event.currentTarget)void navigate(onClose);
  }}>
    <section ref={completedRef} className={'tp-dialog tp-subtask-focus-dialog'+(completing?' is-completing':'')+(reopening?' is-reopening':'')}
      role="dialog" aria-modal="true" aria-label="Подзадача">
      <header><div className="tp-subtask-focus-heading">
        <span className="tp-eyebrow">ПОДЗАДАЧА</span>
        <h2>{task.title} <SharedTaskIcon task={task}/></h2>
        <div className="tp-focus-meta">{renderParentChip?.(()=>{if(onOpenParent)void navigate(onOpenParent);})||<span className="tp-parent-chip">{parentTask?.title||'Родительская задача'}</span>}<button type="button" className="tp-focus-date" disabled={!onOpenDeadline||task.aiMonitoringEnabled||parentTask?.aiMonitoringEnabled} onClick={onOpenDeadline}>{task.status!=='DONE'&&task.dueDate&&Date.parse(task.dueDate)<Date.now()?overdueLabel(task.dueDate):dateLabel(task.dueDate,timeZone)}</button></div>
      </div><div className="tp-subtask-header-actions">
        <button type="button" className={'tp-subtask-complete'+(task.status==='DONE'?' is-complete':'')}
          disabled={saving||completing} onClick={()=>void navigate(onToggleComplete)}
          data-completed-task-allow aria-label={task.status==='DONE'?'Вернуть подзадачу в работу':'Выполнить подзадачу'}>
          <Check size={16}/>{task.status==='DONE'?'Вернуть в работу':'Выполнить'}
        </button>
        <button type="button" className="tp-save-close" data-completed-task-allow title="Сохранить и закрыть" aria-label="Сохранить и закрыть" onClick={()=>void navigate(onClose)} disabled={saving||completing}><Check size={19}/></button>
        <button type="button" data-completed-task-allow onClick={()=>void navigate(onClose)} aria-label="Закрыть" disabled={saving||completing}><X size={19}/></button>
      </div></header>
      {error&&<p className="tp-alert" role="alert">{error}</p>}
      <div className="tp-subtask-focus-body">
        <label className="tp-focus-description-label">Описание подзадачи</label>
        <ResizableDescriptionSurface storageKey={'btm:'+userId+':test-page:subtask-description-height'}
          initialHeight={160} minHeight={100} maxHeight={300} className="tp-focus-description-resizable tp-subtask-description-resizable">
          <TaskDescriptionInput readOnly={task.status==='DONE'} className="tp-focus-description-editor" value={description} onChange={next=>{descriptionRef.current=next;setDescription(next);}}
            richInlineEditing enterCreatesLineBreak placeholder="Нажмите, чтобы добавить описание…"/>
        </ResizableDescriptionSurface>
        <div className="tp-focus-attachment-tools"><button type="button" className="tp-description-notes-button" onClick={()=>setNotesOpen(true)}>
          <Settings2 size={15}/> Редактировать описание
        </button><TestPageFocusAttachments key={task.id} taskId={task.id} readOnly={task.status==='DONE'}/></div>
      </div>
      <TestPageWindowPresence>{notesOpen&&task.status!=='DONE'&&<NotesEditor heading="Описание подзадачи" value={description}
        onChange={next=>{descriptionRef.current=next;setDescription(next);}}
        showSaveAction onClose={()=>void navigate(()=>setNotesOpen(false))}/>}</TestPageWindowPresence>
      <div className="tp-focus-actions">
        <button type="button" className="tp-secondary tp-focus-delete" disabled={saving||completing} onClick={()=>void navigate(onDelete)}><Trash2 size={16}/> Удалить</button>
        {onOpenComments&&<button type="button" className="tp-secondary tp-action-shared tp-subtask-comments-action" disabled={saving} onClick={()=>void navigate(onOpenComments)}><MessageCircle size={16}/> Комментарии{task.unreadCommentCount?' ('+task.unreadCommentCount+')':''}</button>}
        <button type="button" className="tp-secondary tp-task-config-action" disabled={saving} onClick={()=>void navigate(onSettings)}>
          <Settings2 size={16}/> Настроить подзадачу</button>
        <button type="button" className="tp-primary tp-ask-ai tp-action-feature tp-action-soft" disabled={saving} onClick={()=>void navigate(onAskAi)}>
          {saving?<Loader2 className="tp-spin" size={16}/>:<Sparkles size={16}/>} Спросить ИИ</button>
      </div>
    </section>
  </div>;
}
