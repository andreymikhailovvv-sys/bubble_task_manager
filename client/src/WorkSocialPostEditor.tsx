import {useEffect,useRef,useState,type FormEvent} from 'react';
import {MessageSquareText,Send} from 'lucide-react';
import {workSocialApi,type WorkSocialStatus,type WorkSocialInput,type WorkSocialDetail,type WorkSocialComment,type WorkSocialCommentInput} from './lib/api';
import {socialDateLabel} from './lib/workSocialCalendar';
import WorkCreateDialog from './WorkCreateDialog';

export const socialStatuses:Record<WorkSocialStatus,string>={draft:'Черновик',in_review:'На проверке',needs_fixes:'Исправить',rejected:'Не одобрено',approved:'Утверждено',published:'Опубликовано'};
export function SocialStatus({status}:{status:WorkSocialStatus}){return <span className={'work-social-status '+status}>{socialStatuses[status]}</span>;}
const errorText=(error:unknown)=>error instanceof Error?error.message:'Не удалось выполнить действие';
const blank=(postDate:string):WorkSocialInput=>({postDate,postTime:'',title:'',body:'',source:'',channel:''});
type Anchor={selectedText:string;selectionStart:number;selectionEnd:number;contentRevision:number};
export default function WorkSocialPostEditor({organizationId,currentUserId,postId,date,canWrite,canReview,onClose,onChanged}:{organizationId:string;currentUserId:string;postId?:string;date:string;canWrite:boolean;canReview:boolean;onClose:()=>void;onChanged:(date?:string)=>void}){
 const [detail,setDetail]=useState<WorkSocialDetail|null>(null);
 const [input,setInput]=useState<WorkSocialInput>(blank(date));
 const [loading,setLoading]=useState(Boolean(postId));
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const [editing,setEditing]=useState(!postId);
 const [comment,setComment]=useState(''),[anchor,setAnchor]=useState<Anchor|null>(null),[replyTo,setReplyTo]=useState<WorkSocialComment|null>(null);
 const commentRef=useRef<HTMLTextAreaElement>(null);
 const post=detail?.post;
 const editable=canWrite&&post?.status!=='published';
 function applyDetail(value:WorkSocialDetail){
  setDetail(value);const {postDate,postTime,title,body,source,channel}=value.post;setInput({postDate,postTime,title,body,source,channel});
 }
 useEffect(()=>{
  if(!postId)return;
  let live=true;setLoading(true);setError('');
  void workSocialApi.detail(organizationId,postId).then(value=>{if(live)applyDetail(value);}).catch(e=>{if(live)setError(errorText(e));}).finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;};
 },[organizationId,postId]);
 const patch=(key:keyof WorkSocialInput,value:string)=>setInput(prev=>({...prev,[key]:value}));
 const perform=async(fn:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError('');try{await fn();}catch(e){setError(errorText(e));}finally{setBusy(false);}};
 const refresh=async()=>{if(postId)applyDetail(await workSocialApi.detail(organizationId,postId));};
 const save=(e:FormEvent)=>{e.preventDefault();void perform(async()=>{
  if(post)await workSocialApi.update(organizationId,post.id,input,post.revision);
  else await workSocialApi.create(organizationId,input);
  onChanged(input.postDate);onClose();
 });};
 const review=(status:WorkSocialStatus)=>{if(!post)return;void perform(async()=>{
  await workSocialApi.review(organizationId,post.id,status,post.revision);onChanged();await refresh();
 });};
 const remove=()=>{if(!post||!window.confirm('Удалить публикацию и все её комментарии?'))return;void perform(async()=>{
  await workSocialApi.remove(organizationId,post.id,post.revision);onChanged();onClose();
 });};
 const send=(e:FormEvent)=>{e.preventDefault();if(!post||!comment.trim())return;void perform(async()=>{
  const payload:WorkSocialCommentInput={text:comment,...(replyTo?{parentId:replyTo.id}:anchor??{})};
  await workSocialApi.comment(organizationId,post.id,payload);setComment('');setAnchor(null);setReplyTo(null);await refresh();
 });};
 const deleteComment=(id:string)=>{if(!post||!window.confirm('Удалить комментарий?'))return;void perform(async()=>{
  await workSocialApi.removeComment(organizationId,post.id,id);await refresh();
 });};
 const renderComment=(item:WorkSocialComment,isRoot:boolean)=><article key={item.id} className={'work-social-comment'+(isRoot?'':' reply')}>
  <div className="work-social-comment-head"><strong>{item.authorName}</strong><time>{new Date(item.createdAt).toLocaleString('ru-RU')}</time></div>
  {isRoot&&item.selectedText&&<blockquote>{item.selectedText}{item.contentRevision!==post?.contentRevision&&<small>Фрагмент предыдущей версии текста</small>}</blockquote>}
  <p>{item.text}</p>
  {canWrite&&<div className="work-social-inline"><button type="button" disabled={busy||editing} onClick={()=>{setAnchor(null);setReplyTo(item);commentRef.current?.focus();}}>Ответить</button>
    {(item.authorUserId===currentUserId||canReview)&&!detail?.comments.some(c=>c.parentId===item.id)&&<button type="button" disabled={busy||editing} onClick={()=>deleteComment(item.id)}>Удалить</button>}</div>}
 </article>;
 return <WorkCreateDialog title={postId?'Публикация':'Новая публикация'} busy={busy} error={error} onClose={onClose}>
 <div className="work-social-editor">
 {loading?<p role="status">Загружаем публикацию…</p>:postId&&!post?<button type="button" onClick={()=>void perform(refresh)}>Повторить загрузку</button>:<>
 {post&&<div className="work-social-editor-meta"><SocialStatus status={post.status}/><span>Автор: {post.authorName}</span></div>}
 {editing?<form onSubmit={save} className="work-social-form">
  <label>Тема<input required maxLength={200} value={input.title} onChange={e=>patch('title',e.target.value)}/></label>
  <div className="work-social-fields"><label>Дата<input type="date" min="2000-01-01" max="2099-12-31" required value={input.postDate} onChange={e=>patch('postDate',e.target.value)}/></label>
  <label>Время<input type="time" value={input.postTime} onChange={e=>patch('postTime',e.target.value)}/></label>
  <label>Площадка / канал<input maxLength={100} placeholder="Telegram, VK…" value={input.channel} onChange={e=>patch('channel',e.target.value)}/></label></div>
  <label>Текст публикации<textarea rows={10} maxLength={30000} value={input.body} onChange={e=>patch('body',e.target.value)}/><small>{input.body.length.toLocaleString('ru-RU')} знаков</small></label>
  <label>Источники<textarea rows={3} maxLength={4000} value={input.source} onChange={e=>patch('source',e.target.value)}/></label>
  <div className="work-social-inline">{post&&<button type="button" disabled={busy} onClick={()=>{if(detail)applyDetail(detail);setEditing(false);}}>Отмена</button>}<button type="submit" className="work-create-button" disabled={busy||!editable||!input.title.trim()}>{busy?'Сохраняем…':'Сохранить'}</button></div>
  {post&&post.status!=='draft'&&<small>Изменения вернут материал в черновики для повторной проверки.</small>}
 </form>:post&&<>
  <h3>{post.title}</h3><div className="work-social-editor-meta"><span>{socialDateLabel(post.postDate)} {post.postTime}</span>{post.channel&&<span>{post.channel}</span>}</div>
  <label className="work-social-read-label">Текст публикации<textarea readOnly rows={Math.min(16,Math.max(5,Math.ceil(post.body.length/85)))} value={post.body} onSelect={e=>{
    if(!canWrite)return;const {selectionStart,selectionEnd}=e.currentTarget;const selectedText=post.body.slice(selectionStart,selectionEnd);
    if(selectedText.trim()&&selectedText.length<=4000){setReplyTo(null);setAnchor({selectedText,selectionStart,selectionEnd,contentRevision:post.contentRevision});}
  }}/></label>
  {post.source&&<div className="work-social-source"><strong>Источники</strong><p>{post.source}</p></div>}
  {canWrite&&<small>Выделите фрагмент текста, чтобы оставить к нему замечание.</small>}
  <div className="work-social-inline">
   {editable&&<><button type="button" disabled={busy} onClick={()=>{setAnchor(null);setReplyTo(null);setEditing(true);}}>Редактировать</button><button type="button" disabled={busy} className="work-social-danger" onClick={remove}>Удалить</button></>}
   {canReview&&post.status==='in_review'&&<><button type="button" className="work-create-button" disabled={busy} onClick={()=>review('approved')}>Утвердить</button><button type="button" disabled={busy} onClick={()=>review('needs_fixes')}>На исправление</button><button type="button" disabled={busy} className="work-social-danger" onClick={()=>review('rejected')}>Не одобрить</button></>}
   {canReview&&post.status==='approved'&&<button type="button" disabled={busy} onClick={()=>review('published')}>Отметить опубликованным</button>}
  </div>
 </>}
 {post&&detail&&<section className="work-social-comments"><h3><MessageSquareText size={17}/> Комментарии <span>{detail.comments.length}</span></h3>
  {!detail.comments.length&&<p className="work-social-muted">Пока нет комментариев.</p>}
  {detail.comments.filter(c=>!c.parentId).map(item=><div key={item.id} className="work-social-thread">{renderComment(item,true)}{detail.comments.filter(c=>c.parentId===item.id).map(c=>renderComment(c,false))}</div>)}
  {canWrite&&!editing&&<form className="work-social-form" onSubmit={send}>
   {replyTo&&<div className="work-social-quote">Ответ: {replyTo.authorName}<button type="button" onClick={()=>setReplyTo(null)}>Сбросить</button></div>}
   {anchor&&<div className="work-social-quote"><span>К фрагменту: {anchor.selectedText}</span><button type="button" onClick={()=>setAnchor(null)}>Сбросить</button></div>}
   <label>Комментарий<textarea ref={commentRef} rows={3} maxLength={4000} value={comment} onChange={e=>setComment(e.target.value)}/></label>
   <button type="submit" className="work-create-button" disabled={busy||!comment.trim()}><Send size={15}/> Отправить</button>
  </form>}
 </section>}
 </>}
 </div></WorkCreateDialog>;
}
