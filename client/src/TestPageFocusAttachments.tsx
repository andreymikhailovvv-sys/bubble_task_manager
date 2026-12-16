import { useEffect,useRef,useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText,FileSpreadsheet,FileImage,FileType2,Paperclip,Loader2,X,UploadCloud } from 'lucide-react';
import { api } from './lib/api';
import type { TaskAttachment,ChatAttachmentPayload } from './lib/types';
import {getAiAttachmentKind} from './components/AiAttachmentTiles';
const mimeByExt:Record<string,string>={pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',txt:'text/plain'};
const allowed=new Set(Object.values(mimeByExt));
const maxSize=20*1024*1024;
export function validateFocusAttachment(file:File){
 const ext=file.name.split('.').pop()?.toLowerCase()||'';
 const mimeType=allowed.has(file.type)?file.type:mimeByExt[ext];
 if(!mimeType)throw new Error('Поддерживаются PDF, DOCX, XLS/XLSX, TXT и изображения.');
 if(file.size>maxSize)throw new Error('Файл «'+file.name+'» превышает лимит 20 МБ.');
 return mimeType;
}
export async function focusAttachmentPayload(file:File):Promise<ChatAttachmentPayload>{
 const mimeType=validateFocusAttachment(file);
 const bytes=new Uint8Array(await file.arrayBuffer());let binary='';
 for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
 return {name:file.name,mimeType,size:file.size,contentBase64:btoa(binary)};
}
export function TestPageFocusAttachments({taskId,readOnly=false}:{taskId:string;readOnly?:boolean}){
 const input=useRef<HTMLInputElement>(null),inFlight=useRef(false),mounted=useRef(false);
 const [dropHost,setDropHost]=useState<HTMLElement|null>(null);
 const dragDepth=useRef(0);
 const [items,setItems]=useState<TaskAttachment[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[drag,setDrag]=useState(false);
 const load=async()=>{const next=await api.getTaskAttachments(taskId);if(mounted.current)setItems(next);};
 useEffect(()=>{mounted.current=true;setLoading(true);void load().catch(e=>{if(mounted.current)setError(e instanceof Error?e.message:'Не удалось получить вложения');}).finally(()=>{if(mounted.current)setLoading(false);});return()=>{mounted.current=false;};},[taskId]);
 const run=async(action:()=>Promise<void>)=>{
  if(readOnly||inFlight.current)return;inFlight.current=true;setBusy(true);setError('');
  try{await action();}catch(e){if(mounted.current)setError(e instanceof Error?e.message:'Не удалось изменить вложения');}
  finally{try{const next=await api.getTaskAttachments(taskId);if(mounted.current)setItems(next);window.dispatchEvent(new CustomEvent('btm:task-attachment-count',{detail:{taskId,count:next.length}}));}catch(e){if(mounted.current)setError(e instanceof Error?e.message:'Не удалось обновить список');}inFlight.current=false;if(mounted.current){setBusy(false);setDrag(false);}}
 };
 const upload=(files:File[])=>{if(!files.length)return;void run(async()=>{for(const file of files){await api.createTaskAttachment(taskId,await focusAttachmentPayload(file));}});};
 // Resolve the nearest focus dialog, not the document or any nested editor.
 useEffect(()=>{
  const host=input.current?.closest<HTMLElement>('.tp-focus-dialog,.tp-subtask-focus-dialog')??null;
  setDropHost(host);
 },[taskId]);
 useEffect(()=>{
  if(!dropHost||readOnly)return;
  const isFileDrag=(event:DragEvent)=>Array.from(event.dataTransfer?.types??[]).includes('Files');
  const owns=(event:DragEvent)=>event.target instanceof Element&&event.target.closest('[role="dialog"]')===dropHost;
  const enter=(event:DragEvent)=>{
   if(!isFileDrag(event)||!owns(event))return;
   event.preventDefault();event.stopPropagation();
   dragDepth.current+=1;
   if(!busy&&!loading)setDrag(true);
  };
  const over=(event:DragEvent)=>{
   if(!isFileDrag(event)||!owns(event))return;
   event.preventDefault();event.stopPropagation();
   if(event.dataTransfer)event.dataTransfer.dropEffect=busy||loading?'none':'copy';
   if(!busy&&!loading)setDrag(true);
  };
  const reset=()=>{dragDepth.current=0;setDrag(false);};
  const leave=(event:DragEvent)=>{
   if(!isFileDrag(event))return;
   dragDepth.current=Math.max(0,dragDepth.current-1);
   if(event.relatedTarget instanceof Node&&dropHost.contains(event.relatedTarget))return;
   if(dragDepth.current===0||!(event.relatedTarget instanceof Node))reset();
  };
  const drop=(event:DragEvent)=>{
   if(!isFileDrag(event)||!owns(event))return;
   event.preventDefault();event.stopPropagation();reset();
   if(!busy&&!loading&&event.dataTransfer)upload(Array.from(event.dataTransfer.files));
  };
  dropHost.addEventListener('dragenter',enter);dropHost.addEventListener('dragover',over);
  dropHost.addEventListener('dragleave',leave);dropHost.addEventListener('drop',drop);
  window.addEventListener('dragend',reset);window.addEventListener('blur',reset);
  return()=>{dropHost.removeEventListener('dragenter',enter);dropHost.removeEventListener('dragover',over);dropHost.removeEventListener('dragleave',leave);dropHost.removeEventListener('drop',drop);window.removeEventListener('dragend',reset);window.removeEventListener('blur',reset);dragDepth.current=0;};
 },[dropHost,busy,loading,taskId,readOnly]);
 return <div className="tp-focus-attachments">
  {drag&&dropHost&&!busy&&!loading&&createPortal(<div className="tp-focus-file-drop-overlay" role="status"><div><UploadCloud size={38}/><strong>Перетащите файлы сюда</strong><span>Отпустите, чтобы прикрепить к задаче</span></div></div>,dropHost)}
  <input ref={input} type="file" accept=".pdf,.docx,.xls,.xlsx,.txt,.png,.jpg,.jpeg,.webp,.gif" multiple hidden onChange={event=>{const files=Array.from(event.currentTarget.files||[]);event.currentTarget.value='';upload(files);}}/>
  <button type="button" className={'tp-focus-attach-button'+(drag?' is-dragging':'')} disabled={readOnly||busy||loading} aria-label="Прикрепить файлы" title="Прикрепить файлы" onClick={()=>input.current?.click()}>{busy||loading?<Loader2 size={19} className="tp-spin"/>:<Paperclip size={19}/>}</button>
  {items.map(item=>{const kind=getAiAttachmentKind(item.name,item.mimeType),Icon=kind==='image'?FileImage:kind==='excel'?FileSpreadsheet:kind==='pdf'?FileType2:FileText;return <span key={item.id} data-personal-attachment={item.id} className={'tp-focus-file tp-focus-file-'+kind}><a href={api.getTaskAttachmentDownloadUrl(taskId,item.id)} download={item.name} title={item.name+' · Скачать'}><Icon size={14}/><span>{item.name}</span></a><button type="button" disabled={readOnly||busy} title="Удалить вложение" aria-label={'Удалить '+item.name} onClick={()=>{if(window.confirm('Удалить вложение «'+item.name+'»?'))void run(()=>api.deleteTaskAttachment(taskId,item.id).then(()=>undefined));}}><X size={12}/></button></span>;})}
  {error&&<span className="tp-focus-file-error" role="alert">{error}<button type="button" onClick={()=>setError('')} aria-label="Скрыть ошибку"><X size={12}/></button></span>}
 </div>;
}

/** Files stay local until the new task or subtask has a server ID. */
export function TestPageDraftAttachments({files,onChange,disabled=false}:{files:File[];onChange:(files:File[])=>void;disabled?:boolean}){
 const input=useRef<HTMLInputElement>(null),[host,setHost]=useState<HTMLElement|null>(null),[drag,setDrag]=useState(false),[error,setError]=useState('');
 const current=useRef(files);current.current=files;
 const add=(incoming:File[])=>{
  const next=[...current.current],errors:string[]=[];
  for(const file of incoming){try{validateFocusAttachment(file);if(!next.some(f=>f.name===file.name&&f.size===file.size&&f.lastModified===file.lastModified))next.push(file);}catch(e){errors.push(e instanceof Error?e.message:'Недопустимый файл');}}
  current.current=next;onChange(next);setError(errors.join(' '));
 };
 const addRef=useRef(add);addRef.current=add;
 useEffect(()=>{setHost(input.current?.closest<HTMLElement>('.tp-task-settings-dialog')??null);},[]);
 useEffect(()=>{
  if(!host)return;
  const owns=(e:DragEvent)=>Array.from(e.dataTransfer?.types??[]).includes('Files')&&e.target instanceof Element&&e.target.closest('[role="dialog"]')===host;
  const over=(e:DragEvent)=>{if(!owns(e))return;e.preventDefault();e.stopPropagation();if(e.dataTransfer)e.dataTransfer.dropEffect=disabled?'none':'copy';if(!disabled)setDrag(true);};
  const reset=()=>setDrag(false);
  const leave=(e:DragEvent)=>{if(e.relatedTarget instanceof Node&&host.contains(e.relatedTarget))return;reset();};
  const drop=(e:DragEvent)=>{if(!owns(e))return;e.preventDefault();e.stopPropagation();reset();if(!disabled&&e.dataTransfer)addRef.current(Array.from(e.dataTransfer.files));};
  host.addEventListener('dragenter',over);host.addEventListener('dragover',over);host.addEventListener('dragleave',leave);host.addEventListener('drop',drop);
  window.addEventListener('dragend',reset);window.addEventListener('blur',reset);
  return()=>{host.removeEventListener('dragenter',over);host.removeEventListener('dragover',over);host.removeEventListener('dragleave',leave);host.removeEventListener('drop',drop);window.removeEventListener('dragend',reset);window.removeEventListener('blur',reset);};
 },[host,disabled]);
 return <div className="tp-focus-attachments tp-draft-attachments">
  {drag&&host&&!disabled&&createPortal(<div className="tp-focus-file-drop-overlay" role="status"><div><UploadCloud size={38}/><strong>Перетащите файлы сюда</strong><span>Отпустите, чтобы прикрепить файлы</span></div></div>,host)}
  <input ref={input} type="file" accept=".pdf,.docx,.xls,.xlsx,.txt,.png,.jpg,.jpeg,.webp,.gif" multiple hidden onChange={event=>{add(Array.from(event.currentTarget.files??[]));event.currentTarget.value='';}}/>
  <button type="button" className={'tp-focus-attach-button'+(drag?' is-dragging':'')} disabled={disabled} aria-label="Прикрепить файлы" title="Прикрепить файлы" onClick={()=>input.current?.click()}><Paperclip size={19}/></button>
  {files.map((file,index)=><span className="tp-focus-file" key={file.name+':'+file.lastModified+':'+index}><FileText size={14}/><span title={file.name}>{file.name}</span><button type="button" disabled={disabled} aria-label={'Удалить '+file.name} onClick={()=>onChange(files.filter((_,i)=>i!==index))}><X size={12}/></button></span>)}
  {error&&<span className="tp-focus-file-error" role="alert">{error}</span>}
 </div>;
}
