import { useEffect,useLayoutEffect,useRef,useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText,FileSpreadsheet,FileImage,FileType2,Paperclip,Loader2,Trash2,X } from 'lucide-react';
import { api } from './lib/api';
import type { TaskAttachment } from './lib/types';
import { getAiAttachmentKind } from './components/AiAttachmentTiles';

function AttachmentThumbnail({taskId,item}:{taskId:string;item:TaskAttachment}){
 const kind=getAiAttachmentKind(item.name,item.mimeType);
 const [failed,setFailed]=useState(false);
 const Icon=kind==='image'?FileImage:kind==='excel'?FileSpreadsheet:kind==='pdf'?FileType2:FileText;
 return <span className="tp-attachment-preview-thumb">{kind==='image'&&!failed?<img src={api.getTaskAttachmentDownloadUrl(taskId,item.id)} alt={item.name} loading="lazy" onError={()=>setFailed(true)}/>:<Icon size={24}/>}</span>;
}
export function TestPageAttachmentPopover({taskId,count,theme}:{taskId:string;count:number;theme:'light'|'dark'}){
 const button=useRef<HTMLButtonElement>(null),panel=useRef<HTMLElement>(null),alive=useRef(false),deleting=useRef(false);
 const [open,setOpen]=useState(false),[items,setItems]=useState<TaskAttachment[]>([]),[loading,setLoading]=useState(false),[busy,setBusy]=useState<string|null>(null),[error,setError]=useState('');
 const [position,setPosition]=useState({left:0,top:0,origin:'top right'});
 const close=()=>{setOpen(false);button.current?.focus({preventScroll:true});};
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useEffect(()=>{
  if(!open)return;
  let active=true;setLoading(true);setError('');setItems([]);
  void api.getTaskAttachments(taskId).then(next=>{if(active)setItems(next);}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Не удалось загрузить вложения');}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[open,taskId]);
 useLayoutEffect(()=>{
  if(!open)return;
  const place=()=>{
   const anchor=button.current?.getBoundingClientRect(),box=panel.current?.getBoundingClientRect();
   if(!anchor||!box)return;
   const width=Math.min(320,window.innerWidth-20),height=panel.current?.offsetHeight??box.height;
   const left=Math.max(10,Math.min(window.innerWidth-width-10,anchor.right-width));
   const above=anchor.bottom+8+height>window.innerHeight-10&&anchor.top>window.innerHeight-anchor.bottom;
   const top=Math.max(10,Math.min(window.innerHeight-height-10,above?anchor.top-height-8:anchor.bottom+8));
   const origin=above?'bottom right':'top right';
   setPosition(current=>current.left===left&&current.top===top&&current.origin===origin?current:{left,top,origin});
  };
  place();window.addEventListener('resize',place);window.addEventListener('scroll',place,true);
  const observer=new ResizeObserver(place);if(panel.current)observer.observe(panel.current);
  return()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);observer.disconnect();};
 },[open,items.length,loading,error]);
 useEffect(()=>{
  if(!open)return;
  const outside=(e:PointerEvent)=>{if(e.target instanceof Node&&!button.current?.contains(e.target)&&!panel.current?.contains(e.target))setOpen(false);};
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();close();}};
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',key,true);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key,true);};
 },[open]);
 const remove=async(item:TaskAttachment)=>{
  if(deleting.current||!window.confirm('Удалить вложение «'+item.name+'»?'))return;
  deleting.current=true;setBusy(item.id);setError('');
  try{
   await api.deleteTaskAttachment(taskId,item.id);
   const next=items.filter(file=>file.id!==item.id);
   if(alive.current)setItems(next);
   window.dispatchEvent(new CustomEvent('btm:task-attachment-count',{detail:{taskId,count:next.length}}));
  }catch(e){if(alive.current)setError(e instanceof Error?e.message:'Не удалось удалить вложение');}
  finally{deleting.current=false;if(alive.current)setBusy(null);}
 };
 return <>
  <button ref={button} type="button" className="tp-row-edit tp-attachment-indicator" title={'Вложения: '+count} aria-label={'Вложения подзадачи: '+count} aria-expanded={open} aria-haspopup="dialog" onClick={()=>setOpen(v=>!v)}><Paperclip size={16}/></button>
  {open&&createPortal(<div className={'tp-root tp-floating-layer tp-'+theme}><section ref={panel} className="tp-attachment-popover" role="dialog" aria-label="Вложения подзадачи" style={{left:position.left,top:position.top,transformOrigin:position.origin}}><header><strong>Вложения</strong><button type="button" aria-label="Закрыть вложения" onClick={close}><X size={15}/></button></header>
  {loading&&<Loader2 size={18} className="tp-spin"/>}{error&&<p role="alert">{error}</p>}
  {!loading&&!items.length&&!error&&<p>Нет вложений</p>}
  {items.map(item=><div key={item.id} className="tp-attachment-preview-row"><a className="tp-attachment-preview-link" href={api.getTaskAttachmentDownloadUrl(taskId,item.id)} download={item.name} title={'Скачать '+item.name}><AttachmentThumbnail taskId={taskId} item={item}/><span>{item.name}</span></a><button type="button" className="tp-attachment-preview-delete" aria-label={'Удалить '+item.name} disabled={busy!==null} onClick={()=>void remove(item)}>{busy===item.id?<Loader2 size={16} className="tp-spin"/>:<Trash2 size={16}/>}</button></div>)}
  </section></div>,document.body)}
 </>;
}
