import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Check, Copy, Loader2, Send, Users, X } from 'lucide-react';
import { api } from './lib/api';
import type { Sphere, Task, TaskComment } from './lib/types';

const colors=['#8b5cf6','#ec4899','#06b6d4','#f97316','#22c55e','#eab308'];
const message=(error:unknown)=>error instanceof Error?error.message:'Не удалось выполнить действие.';
export function SharedTaskIcon({task}:{task:Task}){
  return task.isCollaborative?<Users size={15} className="tp-shared-icon" aria-label="Совместная задача" role="img"/>:null;
}
function CollaborationDialog({title,onClose,children}:{title:string;onClose:()=>void;children:ReactNode}){
  return <div className="tp-overlay tp-collaboration-overlay" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}>
    <section className="tp-dialog tp-collaboration-dialog" role="dialog" aria-modal="true" aria-label={title}>
      <header><div><span className="tp-eyebrow">СОВМЕСТНАЯ РАБОТА</span><h2>{title}</h2></div><button type="button" aria-label="Закрыть" onClick={onClose}><X size={19}/></button></header>
      <div className="tp-dialog-content">{children}</div>
    </section>
  </div>;
}
export function TestPageCollaboration({task,onClose,onChanged}:{task:Task;onClose:()=>void;onChanged:()=>Promise<unknown>}){
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[link,setLink]=useState(''),[copied,setCopied]=useState(false);
  const run=async(action:()=>Promise<unknown>)=>{
    if(busy)return;
    setBusy(true);setError('');
    try{await action();await onChanged();}
    catch(cause){setError(message(cause));}finally{setBusy(false);}
  };
  return <CollaborationDialog title={task.isCollaborative?'Участники задачи':'Совместная задача'} onClose={onClose}>
    <strong>{task.title}</strong>
    {error&&<p role="alert" className="tp-alert">{error}</p>}
    <p>Пригласите зарегистрированного пользователя. Задача, подзадачи и общение с ИИ будут доступны участникам.</p>
    <button type="button" className="tp-primary tp-action-shared" disabled={busy} onClick={()=>void run(async()=>{
      const {token}=await api.createTaskShare(task.id);
      setLink(window.location.origin+'/test-page?joinTask='+encodeURIComponent(token));setCopied(false);
    })}>{busy?<Loader2 className="tp-spin" size={16}/>:<Users size={16}/>} {link?'Получить актуальную ссылку':'Создать ссылку-приглашение'}</button>
    {link&&<div className="tp-share-link"><input readOnly aria-label="Ссылка-приглашение" value={link} onFocus={event=>event.currentTarget.select()}/><button type="button" className="tp-secondary tp-action-shared tp-action-soft" onClick={()=>{void navigator.clipboard.writeText(link).then(()=>setCopied(true)).catch(cause=>setError(message(cause)));}}>{copied?<Check size={16}/>:<Copy size={16}/>} {copied?'Скопировано':'Копировать'}</button></div>}
    {task.isCollaborative&&<>
      <h3>Ваш цвет</h3><div className="tp-collaboration-colors">{colors.map(color=><button type="button" key={color} style={{background:color}} aria-label={'Цвет '+color} aria-pressed={task.collaborationColor===color} disabled={busy} onClick={()=>void run(()=>api.updateTaskCollaboration(task.id,color))}>{task.collaborationColor===color&&<Check size={17}/>}</button>)}</div>
      <h3>Участники</h3>
      {(task.collaborationMembers||[]).map(member=><div className="tp-collaboration-member" key={member.userId}><i style={{background:member.color}}/><span>{member.name}{member.isOwner?' (создатель)':''}</span>
        {task.collaborationOwner&&!member.isOwner&&<button type="button" className="tp-text-action" disabled={busy} onClick={()=>{if(window.confirm('Исключить участника «'+member.name+'»? Прежние ссылки-приглашения перестанут действовать.'))void run(async()=>{await api.removeTaskCollaborator(task.id,member.userId);setLink('');setCopied(false);});}}>Исключить</button>}</div>)}
      {task.collaborationOwner&&<button type="button" className="tp-task-settings-danger" disabled={busy} onClick={()=>{if(window.confirm('Выключить совместный режим? У каждого участника останется отдельная копия задачи.'))void run(async()=>{await api.disableTaskCollaboration(task.id);setLink('');onClose();});}}>Выключить совместный режим</button>}
    </>}
  </CollaborationDialog>;
}
export function TestPageInvitation({token,spheres,authenticated,onLogin,onClose,onAccepted}:{token:string;spheres:Sphere[];authenticated:boolean;onLogin:()=>void;onClose:()=>void;onAccepted:(id:string)=>Promise<void>}){
  const [preview,setPreview]=useState<Awaited<ReturnType<typeof api.getTaskShare>>|null>(null),[sphereId,setSphereId]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>{
    if(!authenticated)return;
    let active=true;setBusy(true);setError('');setPreview(null);
    void api.getTaskShare(token).then(value=>{if(active)setPreview(value);}).catch(cause=>{if(active)setError(message(cause));}).finally(()=>{if(active)setBusy(false);});
    return()=>{active=false;};
  },[token,authenticated]);
  const accept=async()=>{if(busy||!preview)return;setBusy(true);setError('');
    try{const result=await api.acceptTaskShare(token,sphereId||null);await onAccepted(result.taskId);}
    catch(cause){setError(message(cause));}finally{setBusy(false);}
  };
  return <CollaborationDialog title="Приглашение в совместную задачу" onClose={onClose}>
    {!authenticated?<><p>Войдите в аккаунт, чтобы принять приглашение.</p><button className="tp-primary" type="button" onClick={onLogin}>Войти</button></>:<>
      {busy&&!preview&&<p>Загружаем приглашение…</p>}{error&&<p className="tp-alert" role="alert">{error}</p>}
      {preview&&<><h3>{preview.title}</h3><p>Автор: {preview.ownerName} · Подзадач: {preview.subtaskCount}</p><p className="tp-share-description">{preview.description||'Без описания'}</p><label>Добавить в сектор<select value={sphereId} onChange={event=>setSphereId(event.target.value)}><option value="">Без сектора</option>{spheres.map(sphere=><option key={sphere.id} value={sphere.id}>{sphere.name}</option>)}</select></label><button type="button" className="tp-primary tp-action-shared" disabled={busy} onClick={()=>void accept()}>Принять приглашение</button></>}
    </>}
  </CollaborationDialog>;
}
export function TestPageSubtaskComments({task,onClose,onChanged}:{task:Task;onClose:()=>void;onChanged:()=>Promise<unknown>}){
  const [comments,setComments]=useState<TaskComment[]>([]),[draft,setDraft]=useState(''),[reply,setReply]=useState<TaskComment|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const readId=useRef<string|null>(null);
  useEffect(()=>{
    let active=true,loading=false;
    const load=async()=>{if(loading||document.visibilityState==='hidden')return;loading=true;
      try{const result=await api.getTaskComments(task.id);if(!active)return;setComments(result.comments);
        const last=result.comments[result.comments.length-1]?.id;
        if(last&&last!==readId.current){await api.markTaskCommentsRead(task.id,last);if(active)readId.current=last;}
      }catch(cause){if(active)setError(message(cause));}finally{loading=false;}
    };
    void load();const timer=window.setInterval(load,5000);
    return()=>{active=false;window.clearInterval(timer);};
  },[task.id]);
  const send=async(event:FormEvent)=>{event.preventDefault();if(!draft.trim()||busy)return;setBusy(true);setError('');
    try{const item=await api.createTaskComment(task.id,{content:draft.trim(),parentCommentId:reply?.id});setComments(old=>old.some(comment=>comment.id===item.id)?old:[...old,item]);setDraft('');setReply(null);}
    catch(cause){setError(message(cause));}finally{setBusy(false);}
  };
  return <CollaborationDialog title="Комментарии к подзадаче" onClose={()=>{onClose();void onChanged();}}>
    <strong>{task.title}</strong>{error&&<p role="alert" className="tp-alert">{error}</p>}
    <div className="tp-shared-comments">{!comments.length&&<p className="tp-empty">Комментариев пока нет.</p>}{comments.map(comment=><article key={comment.id}><header><i style={{background:comment.authorColor||'#64748b'}}/><b>{comment.authorName}</b><small>{new Date(comment.createdAt).toLocaleString('ru-RU')}</small></header>{comment.parentCommentId&&<blockquote className="tp-comment-reply-quote"><strong>{comments.find(item=>item.id===comment.parentCommentId)?.authorName||'Ответ на комментарий'}</strong><span>{comments.find(item=>item.id===comment.parentCommentId)?.content.slice(0,100)||'Комментарий'}</span></blockquote>}<p>{comment.content}</p><button type="button" className="tp-comment-reply" onClick={()=>setReply(comment)}>Ответить</button></article>)}</div>
    <form className="tp-shared-comment-form" onSubmit={event=>void send(event)}>{reply&&<div>Ответ: {reply.authorName}<button type="button" onClick={()=>setReply(null)} aria-label="Отменить ответ"><X size={15}/></button></div>}<textarea aria-label="Комментарий" placeholder="Написать комментарий…" maxLength={3000} value={draft} onChange={event=>setDraft(event.target.value)}/><footer className="tp-task-settings-actions tp-comment-footer"><button className="tp-primary tp-action-create tp-comment-send" type="submit" disabled={busy||!draft.trim()}><Send size={16}/> Отправить</button></footer></form>
  </CollaborationDialog>;
}
