import { useEffect,useRef,useState } from 'react';
import { FileText,FileSpreadsheet,FileImage,FileType2,Paperclip,Loader2,X } from 'lucide-react';
import { api } from './lib/api';
import type { TaskAttachment,ChatAttachmentPayload } from './lib/types';
import {getAiAttachmentKind} from './components/AiAttachmentTiles';
const mimeByExt:Record<string,string>={pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',txt:'text/plain'};
const allowed=new Set(Object.values(mimeByExt));
const maxSize=20*1024*1024;
async function payload(file:File):Promise<ChatAttachmentPayload>{
 const ext=file.name.split('.').pop()?.toLowerCase()||'';
 const mimeType=allowed.has(file.type)?file.type:mimeByExt[ext];
 if(!mimeType)throw new Error('Поддерживаются PDF, DOCX, XLS/XLSX, TXT и изображения.');
 if(file.size>maxSize)throw new Error('Файл «'+file.name+'» превышает лимит 20 МБ.');
 const bytes=new Uint8Array(await file.arrayBuffer());let binary='';
 for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
 return {name:file.name,mimeType,size:file.size,contentBase64:btoa(binary)};
}
export function TestPageFocusAttachments({taskId}:{taskId:string}){
 const input=useRef<HTMLInputElement>(null),inFlight=useRef(false),mounted=useRef(false);
 const [items,setItems]=useState<TaskAttachment[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[drag,setDrag]=useState(false);
 const load=async()=>{const next=await api.getTaskAttachments(taskId);if(mounted.current)setItems(next);};
 useEffect(()=>{mounted.current=true;setLoading(true);void load().catch(e=>{if(mounted.current)setError(e instanceof Error?e.message:'Не удалось получить вложения');}).finally(()=>{if(mounted.current)setLoading(false);});return()=>{mounted.current=false;};},[taskId]);
 const run=async(action:()=>Promise<void>)=>{
  if(inFlight.current)return;inFlight.current=true;setBusy(true);setError('');
  try{await action();}catch(e){if(mounted.current)setError(e instanceof Error?e.message:'Не удалось изменить вложения');}
  finally{try{await load();}catch(e){if(mounted.current)setError(e instanceof Error?e.message:'Не удалось обновить список');}inFlight.current=false;if(mounted.current){setBusy(false);setDrag(false);}}
 };
 const upload=(files:File[])=>{if(!files.length)return;void run(async()=>{for(const file of files){await api.createTaskAttachment(taskId,await payload(file));}});};
 return <div className="tp-focus-attachments">
  <input ref={input} type="file" accept=".pdf,.docx,.xls,.xlsx,.txt,.png,.jpg,.jpeg,.webp,.gif" multiple hidden onChange={event=>{const files=Array.from(event.currentTarget.files||[]);event.currentTarget.value='';upload(files);}}/>
  <button type="button" className={'tp-focus-attach-button'+(drag?' is-dragging':'')} disabled={busy||loading} aria-label="Прикрепить файлы" title="Прикрепить файлы" onClick={()=>input.current?.click()} onDragOver={event=>{if(!event.dataTransfer.types.includes('Files'))return;event.preventDefault();event.stopPropagation();event.dataTransfer.dropEffect=busy||loading?'none':'copy';if(!busy&&!loading)setDrag(true);}} onDragLeave={event=>{if(!(event.relatedTarget instanceof Node)||!event.currentTarget.contains(event.relatedTarget))setDrag(false);}} onDrop={event=>{if(!event.dataTransfer.types.includes('Files'))return;event.preventDefault();event.stopPropagation();setDrag(false);if(!busy&&!loading)upload(Array.from(event.dataTransfer.files));}}>{busy||loading?<Loader2 size={19} className="tp-spin"/>:<Paperclip size={19}/>}</button>
  {items.map(item=>{const kind=getAiAttachmentKind(item.name,item.mimeType),Icon=kind==='image'?FileImage:kind==='excel'?FileSpreadsheet:kind==='pdf'?FileType2:FileText;return <span key={item.id} className={'tp-focus-file tp-focus-file-'+kind}><a href={api.getTaskAttachmentDownloadUrl(taskId,item.id)} download={item.name} title={item.name+' · Скачать'}><Icon size={14}/><span>{item.name}</span></a><button type="button" disabled={busy} title="Удалить вложение" aria-label={'Удалить '+item.name} onClick={()=>{if(window.confirm('Удалить вложение «'+item.name+'»?'))void run(()=>api.deleteTaskAttachment(taskId,item.id).then(()=>undefined));}}><X size={12}/></button></span>;})}
  {error&&<span className="tp-focus-file-error" role="alert">{error}<button type="button" onClick={()=>setError('')} aria-label="Скрыть ошибку"><X size={12}/></button></span>}
 </div>;
}
