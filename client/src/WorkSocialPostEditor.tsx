import {useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {Image as ImageIcon,MessageSquareText,Send,CheckCircle2,AlertTriangle,XCircle,Clock,CheckCheck,Pencil,Trash2,RotateCcw} from 'lucide-react';
import {workSocialApi,type WorkSocialStatus,type WorkSocialInput,type WorkSocialDetail,type WorkSocialComment,type WorkSocialCommentInput,type WorkSocialPost} from './lib/api';
import {socialDateLabel} from './lib/workSocialCalendar';
import WorkSocialRubric from './WorkSocialRubric';
import WorkCreateDialog from './WorkCreateDialog';
import WorkSocialVisualEditor,{SocialVisualDraftDialog} from './WorkSocialVisualEditor';
import {emptyVisual,templateForRubric,validSpaceVisual,visualTemplates} from './lib/workSocialVisual';

export const socialStatuses:Record<WorkSocialStatus,string>={draft:'Черновик',in_review:'На проверке',needs_fixes:'На доработке',rejected:'Не одобрено',approved:'Одобрено',published:'Опубликовано'};
const statusIcons={approved:CheckCircle2,needs_fixes:AlertTriangle,rejected:XCircle,in_review:Clock,published:CheckCheck};
export function SocialStatus({status,iconOnly=false}:{status:WorkSocialStatus;iconOnly?:boolean}){if(status==='draft')return null;const Icon=statusIcons[status];return <span className={'work-social-status '+status+(iconOnly?' icon-only':'')} title={socialStatuses[status]} aria-label={socialStatuses[status]}><Icon size={16} aria-hidden="true"/>{!iconOnly&&socialStatuses[status]}</span>;}
const errorText=(error:unknown)=>error instanceof Error?error.message:'Не удалось выполнить действие';
const blank=(postDate:string):WorkSocialInput=>({postDate,postTime:'',title:'',body:'',source:'',channel:'',rubric:''});
type Anchor={selectedText:string;selectionStart:number;selectionEnd:number;contentRevision:number};
function DocumentText({post,comments,onAnchor}:{post:WorkSocialPost;comments:WorkSocialComment[];onAnchor?:(anchor:Anchor)=>void}){
 const ref=useRef<HTMLDivElement>(null);
 const ranges=comments.filter(c=>!c.parentId&&c.contentRevision===post.contentRevision&&c.selectionStart!=null&&c.selectionEnd!=null&&post.body.slice(c.selectionStart,c.selectionEnd)===c.selectedText)
  .map(c=>[c.selectionStart!,c.selectionEnd!] as const);
 const bounds=[...new Set([0,post.body.length,...ranges.flat()])].sort((a,b)=>a-b);
 const capture=()=>{
  const el=ref.current,sel=window.getSelection();
  if(!onAnchor||!el||!sel||sel.isCollapsed||sel.rangeCount!==1)return;
  const range=sel.getRangeAt(0);
  if(!el.contains(range.startContainer)||!el.contains(range.endContainer))return;
  const prefix=range.cloneRange();prefix.selectNodeContents(el);prefix.setEnd(range.startContainer,range.startOffset);
  const selectionStart=prefix.toString().length,selectedText=range.toString(),selectionEnd=selectionStart+selectedText.length;
  if(selectedText.trim()&&selectedText.length<=4000&&post.body.slice(selectionStart,selectionEnd)===selectedText)onAnchor({selectedText,selectionStart,selectionEnd,contentRevision:post.contentRevision});
 };
 return <div ref={ref} className="work-social-document-text" tabIndex={0} onMouseUp={capture} onKeyUp={capture}>{bounds.slice(0,-1).map((start,i)=>{
  const end=bounds[i+1],text=post.body.slice(start,end);
  return ranges.some(([a,b])=>a<end&&b>start)?<mark key={start}>{text}</mark>:<span key={start}>{text}</span>;
 })}</div>;
}
export default function WorkSocialPostEditor({organizationId,currentUserId,postId,date,canWrite,canReview,onClose,onChanged,inline=false,initialPost,rubrics=[],visualPackage='',visualBrand=''}:{organizationId:string;currentUserId:string;postId?:string;date:string;canWrite:boolean;canReview:boolean;onClose:()=>void;onChanged:(date?:string)=>void;inline?:boolean;initialPost?:WorkSocialPost;rubrics?:string[];visualPackage?:string;visualBrand?:string}){
 const [detail,setDetail]=useState<WorkSocialDetail|null>(()=>initialPost?{post:initialPost,comments:[]}:null);
 const [input,setInput]=useState<WorkSocialInput>(()=>initialPost?{postDate:initialPost.postDate,postTime:initialPost.postTime,title:initialPost.title,body:initialPost.body,source:initialPost.source,channel:initialPost.channel,rubric:initialPost.rubric}:blank(date));
 const [loading,setLoading]=useState(Boolean(postId&&!initialPost));
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const [editing,setEditing]=useState(!postId);
 const [visualOpen,setVisualOpen]=useState(false),[presetVisual,setPresetVisual]=useState<WorkSocialInput['visual']>(undefined);
 const rubricListId=useId();
 const editRevision=useRef<number|null>(null);
 const [commentsOpen,setCommentsOpen]=useState(!inline),[commentsLoading,setCommentsLoading]=useState(false);
 const [comment,setComment]=useState(''),[anchor,setAnchor]=useState<Anchor|null>(null),[replyTo,setReplyTo]=useState<WorkSocialComment|null>(null);
 const commentRef=useRef<HTMLTextAreaElement>(null);
 const post=detail?.post;
 const editable=canWrite&&post?.status!=='published';
 const activeTemplate=visualPackage==='space-v1'?templateForRubric(input.rubric):undefined;
 const activeDraft=activeTemplate?(input.visual?.template===activeTemplate.id?input.visual:post?.visual?.template===activeTemplate.id?post.visual:presetVisual?.template===activeTemplate.id?presetVisual:emptyVisual(activeTemplate.id,visualBrand)):null;
 const invalidVisual=Boolean(input.visual&&(!activeTemplate||input.visual.template!==activeTemplate.id||!validSpaceVisual(input.visual)));
 const savedTemplate=post&&visualPackage==='space-v1'?templateForRubric(post.rubric):undefined;
 useEffect(()=>{
  if(!activeTemplate||input.visual||post?.visual?.template===activeTemplate.id)return;
  let live=true;void workSocialApi.template(organizationId,activeTemplate.rubric).then(result=>{if(live)setPresetVisual(result.visual??undefined);}).catch(()=>{if(live)setPresetVisual(undefined);});
  return()=>{live=false;};
 },[organizationId,activeTemplate?.id,post?.visual?.template]);
 function applyDetail(value:WorkSocialDetail){
  setDetail(value);const {postDate,postTime,title,body,source,channel,rubric}=value.post;setInput({postDate,postTime,title,body,source,channel,rubric});
 }
 useEffect(()=>{
  if(!postId||inline)return;
  let live=true;setLoading(true);setError('');
  void workSocialApi.detail(organizationId,postId).then(value=>{if(live)applyDetail(value);}).catch(e=>{if(live)setError(errorText(e));}).finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;};
 },[organizationId,postId,inline]);
 useEffect(()=>{
  if(!inline||!initialPost||editing)return;
  setDetail(old=>old&&old.post.revision<initialPost.revision?{post:initialPost,comments:old.comments}:old);
  if(!busy){const {postDate,postTime,title,body,source,channel,rubric}=initialPost;setInput({postDate,postTime,title,body,source,channel,rubric});}
 },[initialPost]);
 useEffect(()=>{
  if(!inline||!postId||!commentsOpen||editing)return;
  let live=true;setCommentsLoading(true);setError('');
  void workSocialApi.detail(organizationId,postId).then(value=>{if(live)setDetail(old=>old&&old.post.revision>value.post.revision?old:value);})
   .catch(e=>{if(live)setError(errorText(e));}).finally(()=>{if(live)setCommentsLoading(false);});
  return()=>{live=false;};
 },[organizationId,postId,inline,commentsOpen,initialPost?.commentCount,initialPost?.revision,editing]);

 const patch=(key:Exclude<keyof WorkSocialInput,'visual'>,value:string)=>{if(key==='rubric'&&visualPackage==='space-v1'&&templateForRubric(value)&&templateForRubric(input.rubric)?.id!==templateForRubric(value)?.id)setVisualOpen(true);setInput(prev=>({...prev,[key]:value,...(key==='rubric'&&templateForRubric(prev.rubric)?.id!==templateForRubric(value)?.id?{visual:undefined}:{})}));};
 const perform=async(fn:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError('');try{await fn();}catch(e){setError(errorText(e));}finally{setBusy(false);}};
 const refresh=async()=>{if(postId)applyDetail(await workSocialApi.detail(organizationId,postId));};
 const save=(e:FormEvent)=>{e.preventDefault();if(visualOpen)return;if(invalidVisual){setError('Заполните обязательные поля макета или сбросьте изменения.');return;}void perform(async()=>{
  if(post){const result=await workSocialApi.update(organizationId,post.id,input,editRevision.current??post.revision);if(inline){applyDetail({post:result.post,comments:detail?.comments??[]});setEditing(false);setAnchor(null);setReplyTo(null);}}
  else await workSocialApi.create(organizationId,input);
  onChanged(input.postDate);if(!inline)onClose();
 });};
 const review=(status:WorkSocialStatus)=>{if(!post)return;void perform(async()=>{
  await workSocialApi.review(organizationId,post.id,status,post.revision);await refresh();onChanged();
 });};
 const submitPost=()=>{if(!post)return;void perform(async()=>{await workSocialApi.submit(organizationId,post.id,post.revision);await refresh();onChanged();});};
 const remove=()=>{if(!post||!window.confirm('Удалить публикацию и все её комментарии?'))return;void perform(async()=>{
  await workSocialApi.remove(organizationId,post.id,post.revision);onChanged();onClose();
 });};
 const send=(e:FormEvent)=>{e.preventDefault();if(!post||!comment.trim())return;void perform(async()=>{
  const payload:WorkSocialCommentInput={text:comment,...(replyTo?{parentId:replyTo.id}:anchor??{})};
  await workSocialApi.comment(organizationId,post.id,payload);setComment('');setAnchor(null);setReplyTo(null);await refresh();onChanged();
 });};
 const deleteComment=(id:string)=>{if(!post||!window.confirm('Удалить комментарий?'))return;void perform(async()=>{
  await workSocialApi.removeComment(organizationId,post.id,id);await refresh();onChanged();
 });};
 const renderComment=(item:WorkSocialComment,isRoot:boolean)=><article key={item.id} className={'work-social-comment'+(isRoot?'':' reply')}>
  <div className="work-social-comment-head"><strong>{item.authorName}</strong><time>{new Date(item.createdAt).toLocaleString('ru-RU')}</time></div>
  {isRoot&&item.selectedText&&<blockquote>{item.selectedText}{item.contentRevision!==post?.contentRevision&&<small>Фрагмент предыдущей версии текста</small>}</blockquote>}
  <p>{item.text}</p>
  {canWrite&&<div className="work-social-inline"><button type="button" disabled={busy||editing} onClick={()=>{setAnchor(null);setReplyTo(item);commentRef.current?.focus();}}>Ответить</button>
    {(item.authorUserId===currentUserId||canReview)&&!detail?.comments.some(c=>c.parentId===item.id)&&<button type="button" disabled={busy||editing} onClick={()=>deleteComment(item.id)}>Удалить</button>}</div>}
 </article>;
 const content=<div className={'work-social-editor'+(inline?' inline-editor':'')}>
 {inline&&error&&<p role="alert" className="work-company-error">{error}</p>}
 {loading?<p role="status">Загружаем публикацию…</p>:postId&&!post?<button type="button" onClick={()=>void perform(refresh)}>Повторить загрузку</button>:<>
 {post&&<div className="work-social-editor-meta"><SocialStatus status={post.status}/><span>Автор: {post.authorName}</span></div>}
 {editing?<form onSubmit={save} className="work-social-form">
  <label>Тема<input required maxLength={200} value={input.title} onChange={e=>patch('title',e.target.value)}/></label>
  <label>Рубрика<input list={rubricListId} maxLength={100} placeholder="Выберите или введите новую рубрику" value={input.rubric} onChange={e=>patch('rubric',e.target.value)}/><datalist id={rubricListId}>{[...new Set([...rubrics.map(r=>visualPackage==='space-v1'&&r.trim().toLocaleLowerCase('ru-RU')==='три детали'?'Интересные детали':r),...(visualPackage==='space-v1'?visualTemplates.map(t=>t.rubric):[])])].map(name=><option key={name} value={name}/>)}</datalist></label>
  {activeDraft&&<section className="work-social-visual"><button type="button" disabled={busy||!editable} onClick={()=>setVisualOpen(true)}><ImageIcon size={16}/> Визуальный контент · {input.visual||post?.visual?.template===activeDraft.template?'Редактировать макет':'Создать макет'}</button><small>{input.visual?'Макет сохранится вместе с постом.':'Макет необязателен.'}</small>{input.visual&&<button type="button" disabled={busy} onClick={()=>setInput(prev=>({...prev,visual:undefined}))}>Сбросить изменения макета</button>}</section>}
  <div className="work-social-fields"><label>Дата<input type="date" min="2000-01-01" max="2099-12-31" required value={input.postDate} onChange={e=>patch('postDate',e.target.value)}/></label>
  <label>Время<input type="time" value={input.postTime} onChange={e=>patch('postTime',e.target.value)}/></label>
  <label>Площадка / канал<input maxLength={100} placeholder="Telegram, VK…" value={input.channel} onChange={e=>patch('channel',e.target.value)}/></label></div>
  <label>Текст публикации<textarea rows={10} maxLength={30000} value={input.body} onChange={e=>patch('body',e.target.value)}/><small>{input.body.length.toLocaleString('ru-RU')} знаков</small></label>
  <div className="work-social-inline">{post&&<button type="button" disabled={busy} onClick={()=>{if(initialPost&&(!detail||initialPost.revision>detail.post.revision))applyDetail({post:initialPost,comments:detail?.comments??[]});else if(detail)applyDetail(detail);setEditing(false);}}>Отмена</button>}<button type="submit" className="work-create-button" disabled={busy||!editable||visualOpen||invalidVisual||!input.title.trim()||Boolean(post&&editRevision.current!=null&&(post.revision!==editRevision.current||Boolean(initialPost&&initialPost.revision>editRevision.current)))}>{busy?'Сохраняем…':'Сохранить'}</button></div>
  {post&&editRevision.current!=null&&(post.revision!==editRevision.current||Boolean(initialPost&&initialPost.revision>editRevision.current))&&<p role="alert" className="work-company-error">Публикация изменена другим сотрудником. Скопируйте свои изменения перед отменой и обновлением.</p>}
  {post&&post.status==='needs_fixes'&&<small>После сохранения отправьте пост на повторную проверку.</small>}{post&&post.status!=='draft'&&post.status!=='needs_fixes'&&<small>Изменения снимут предыдущий статус согласования.</small>}
 </form>:post&&<>
  <h3>{post.title}</h3><div className="work-social-editor-meta"><span>{socialDateLabel(post.postDate)} {post.postTime}</span>{post.channel&&<span>{post.channel}</span>}<WorkSocialRubric rubric={post.rubric}/></div>
  <DocumentText post={post} comments={detail?.comments??[]} onAnchor={canWrite?value=>{setReplyTo(null);setAnchor(value);setCommentsOpen(true);}:undefined}/>
  {canWrite&&<small>Выделите фрагмент текста, чтобы оставить к нему замечание.</small>}
  <div className="work-social-inline">
   {editable&&<><button type="button" disabled={busy} onClick={()=>void perform(async()=>{const latest=inline?await workSocialApi.detail(organizationId,post.id):detail!;setAnchor(null);setReplyTo(null);applyDetail(latest);editRevision.current=latest.post.revision;setEditing(true);})}><Pencil size={15}/> Редактировать</button><button type="button" disabled={busy} className="work-social-danger" onClick={remove}><Trash2 size={15}/> Удалить</button></>}
   {canWrite&&!canReview&&post.status==='needs_fixes'&&<button type="button" className="work-create-button" disabled={busy} onClick={submitPost}><RotateCcw size={15}/> Отправить на повторную проверку</button>}
   {canReview&&post.status!=='published'&&<><button type="button" className="work-social-approve" aria-pressed={post.status==='approved'} disabled={busy||post.status==='approved'} onClick={()=>review('approved')}><CheckCircle2 size={16}/> Одобрить</button><button type="button" className="work-social-rework" aria-pressed={post.status==='needs_fixes'} disabled={busy||post.status==='needs_fixes'} onClick={()=>review('needs_fixes')}><AlertTriangle size={16}/> На доработку</button><button type="button" aria-pressed={post.status==='rejected'} disabled={busy||post.status==='rejected'} className="work-social-reject" onClick={()=>review('rejected')}><XCircle size={16}/> Не одобрить</button></>}
  </div>
  {(savedTemplate||post.visual)&&<WorkSocialVisualEditor key={post.id+':'+(post.visual?.template??savedTemplate?.id)} post={post} organizationId={organizationId} templateId={post.visual?.template??savedTemplate!.id} brand={visualBrand} enabled={Boolean(savedTemplate&&(!post.visual||post.visual.template===savedTemplate.id))} canWrite={editable&&!busy} onSaved={next=>{applyDetail({post:next,comments:detail?.comments??[]});onChanged();}}/>}
 </>}
 {inline&&post&&!editing&&<button type="button" className="work-social-comment-toggle" aria-expanded={commentsOpen} onClick={()=>setCommentsOpen(v=>!v)}><MessageSquareText size={16}/> {commentsOpen?'Скрыть комментарии':'Комментарии'} ({commentsOpen&&!commentsLoading?detail?.comments.length??0:initialPost?.commentCount??detail?.comments.length??0})</button>}
 {post&&detail&&commentsOpen&&<section className="work-social-comments"><h3><MessageSquareText size={17}/> Комментарии <span>{detail.comments.length}</span></h3>
  {commentsLoading?<p role="status">Загружаем комментарии…</p>:!detail.comments.length&&<p className="work-social-muted">Пока нет комментариев.</p>}
  {detail.comments.filter(c=>!c.parentId).map(item=><div key={item.id} className="work-social-thread">{renderComment(item,true)}{detail.comments.filter(c=>c.parentId===item.id).map(c=>renderComment(c,false))}</div>)}
  {canWrite&&!editing&&<form className="work-social-form" onSubmit={send}>
   {replyTo&&<div className="work-social-quote">Ответ: {replyTo.authorName}<button type="button" onClick={()=>setReplyTo(null)}>Сбросить</button></div>}
   {anchor&&<div className="work-social-quote"><span>К фрагменту: {anchor.selectedText}</span><button type="button" onClick={()=>setAnchor(null)}>Сбросить</button></div>}
   <label>Комментарий<textarea ref={commentRef} rows={3} maxLength={4000} value={comment} onChange={e=>setComment(e.target.value)}/></label>
   <button type="submit" className="work-create-button" disabled={busy||!comment.trim()}><Send size={15}/> Отправить</button>
  </form>}
 </section>}
 </>}
 </div>;
 const visualDialog=editing&&visualOpen&&activeDraft?<SocialVisualDraftDialog organizationId={organizationId} key={activeDraft.template} initial={activeDraft} date={input.postDate} onApply={visual=>setInput(prev=>({...prev,visual}))} onClose={()=>setVisualOpen(false)}/>:null;
 return inline?<>{content}{visualDialog}</>:<WorkCreateDialog title={postId?'Публикация':'Новая публикация'} busy={busy} error={error} onClose={onClose}>{content}{visualDialog}</WorkCreateDialog>;
}
