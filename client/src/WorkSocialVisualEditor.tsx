import {useEffect,useRef,useState,type PointerEvent} from 'react';
import {Image as ImageIcon,Download,Save,ExternalLink,Sun,Snowflake} from 'lucide-react';
import {workSocialApi,type WorkSocialPost,type WorkSocialVisual} from './lib/api';
import {emptyVisual,renderSpaceVisual,validSpaceVisual,allVisualTemplates,isPhotoTemplate,hasPhotoPayload,loadTemplateImages,detailsPhotoFrame,coveredPhotoRect,photoCoordinates,pointInPhotoFrame,detailMarkerPositions,addVisualDetail} from './lib/workSocialVisual';

import WorkCreateDialog from './WorkCreateDialog';
import {DetailsPhotoFields,ThenNowPhotoFields,PhotoCropFields} from './WorkSocialPhotoFields';

export function SocialVisualFields({value,onChange,disabled=false,date,showDownload=true,onUploadDelta,onReady}:{value:WorkSocialVisual;onChange:(value:WorkSocialVisual)=>void;disabled?:boolean;date:string;showDownload?:boolean;onUploadDelta?:(delta:number)=>void;onReady?:(ready:boolean)=>void}){
 const canvas=useRef<HTMLCanvasElement>(null);
 const [error,setError]=useState('');
 const template=allVisualTemplates.find(t=>t.id===value.template)!;
 const valid=validSpaceVisual(value);
 const [images,setImages]=useState<Awaited<ReturnType<typeof loadTemplateImages>>>({});
 const [imageLoading,setImageLoading]=useState(false);
 const [moving,setMoving]=useState<number|null>(null);
 const drag=useRef<{pointerId:number;index:number}|null>(null);
 const hidden=value.template==='space-details-v1'&&images.photo?detailMarkerPositions(value,images.photo).map((p,i)=>p.visible?null:i+1).filter(n=>n!==null):[];
 const canvasPoint=(e:PointerEvent<HTMLCanvasElement>)=>{const r=e.currentTarget.getBoundingClientRect();return {x:(e.clientX-r.left)*1080/r.width,y:(e.clientY-r.top)*1080/r.height};};
 function moveMarker(index:number,x:number,y:number){if(value.template!=='space-details-v1'||!images.photo)return;const frame=detailsPhotoFrame(value.details.length),rect=coveredPhotoRect(images.photo.naturalWidth,images.photo.naturalHeight,frame,value.crop);const point=photoCoordinates(rect,Math.max(frame.x+25,Math.min(frame.x+frame.width-25,x)),Math.max(frame.y+25,Math.min(frame.y+frame.height-25,y)));onChange({...value,details:value.details.map((d,i)=>i===index?{...d,...point}:d)});}
 function pointerDown(e:PointerEvent<HTMLCanvasElement>){if(disabled||imageLoading||e.button!==0||value.template!=='space-details-v1'||!images.photo)return;const p=canvasPoint(e),frame=detailsPhotoFrame(value.details.length);if(!pointInPhotoFrame(frame,p.x,p.y))return;e.preventDefault();const hits=detailMarkerPositions(value,images.photo);let index=moving??hits.findIndex(h=>h.visible&&Math.hypot(h.x-p.x,h.y-p.y)<=32);if(index>=0){drag.current={pointerId:e.pointerId,index};e.currentTarget.setPointerCapture(e.pointerId);moveMarker(index,p.x,p.y);setMoving(null);}else if(value.details.length<5){const nextFrame=detailsPhotoFrame(value.details.length+1),rect=coveredPhotoRect(images.photo.naturalWidth,images.photo.naturalHeight,nextFrame,value.crop),coords=photoCoordinates(rect,Math.max(nextFrame.x+25,Math.min(nextFrame.x+nextFrame.width-25,p.x)),Math.max(nextFrame.y+25,Math.min(nextFrame.y+nextFrame.height-25,p.y)));onChange({...value,details:addVisualDetail(value.details,coords.x,coords.y)});}}
 function pointerMove(e:PointerEvent<HTMLCanvasElement>){if(disabled||drag.current?.pointerId!==e.pointerId)return;const p=canvasPoint(e);moveMarker(drag.current.index,p.x,p.y);}
 function pointerEnd(e:PointerEvent<HTMLCanvasElement>){if(drag.current?.pointerId!==e.pointerId)return;drag.current=null;if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}
 const source1=value.template==='space-details-v1'?value.photo:value.template==='space-then-now-v1'?value.thenPhoto:'';
 const source2=value.template==='space-then-now-v1'?value.nowPhoto:'';
 const imagesReady=value.template==='space-details-v1'?Boolean(images.photo&&images.photo.src===source1):value.template==='space-then-now-v1'?Boolean(images.thenPhoto&&images.nowPhoto&&images.thenPhoto.src===source1&&images.nowPhoto.src===source2):true;
 const ready=valid&&imagesReady&&!imageLoading&&!hidden.length;
 useEffect(()=>{onReady?.(ready);},[ready,onReady]);
 useEffect(()=>{let live=true;setImages({});setImageLoading(true);setError('');void loadTemplateImages(value).then(result=>{if(live)setImages(result);}).catch(e=>{if(live)setError(e instanceof Error?e.message:'Ошибка фотографии');}).finally(()=>{if(live)setImageLoading(false);});return()=>{live=false;};},[value.template,source1,source2]);
 useEffect(()=>{if(canvas.current){try{renderSpaceVisual(canvas.current,value,images);}catch(e){setError(e instanceof Error?e.message:'Ошибка предпросмотра');}}},[value,images]);
 const download=async()=>{
  if(!ready||!canvas.current)return;
  // Render the exact latest values before export, even if React has not painted yet.
  try{const loaded=await loadTemplateImages(value);const target=document.createElement('canvas');renderSpaceVisual(target,value,loaded);target.toBlob(blob=>{if(!blob){setError('Не удалось экспортировать PNG');return;}const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=template.id+'-'+date+'-'+(value.season??'normal')+'.png';link.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);},'image/png');}catch(e){setError(e instanceof Error?e.message:'Ошибка экспорта');}
 };
 return <div className="work-social-visual-fields">
  <div className="work-social-visual-grid"><div className="work-social-visual-preview"><canvas ref={canvas} width={1080} height={1080} className={value.template==='space-details-v1'&&!disabled?'markable':undefined} aria-label={'Предпросмотр макета '+template.rubric} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerEnd} onPointerCancel={pointerEnd} onLostPointerCapture={()=>{drag.current=null;}}/><div className="work-social-inline"><small>1080 × 1080 · PNG</small>{showDownload&&<button type="button" disabled={!ready} onClick={()=>void download()}><Download size={16}/> Скачать PNG</button>}</div>{hidden.length>0&&<p role="alert" className="work-company-error">Метки за пределами кадра: {hidden.join(', ')}. Измените кадрирование или перенесите метки.</p>}</div>
  <div className="work-social-visual-controls"><strong>{template.rubric}</strong><div className="work-social-inline work-social-visual-season"><button type="button" disabled={disabled} aria-pressed={(value.season??'normal')==='normal'} onClick={()=>onChange({...value,season:'normal'})}><Sun size={16}/> Обычный</button><button type="button" disabled={disabled} aria-pressed={value.season==='winter'} onClick={()=>onChange({...value,season:'winter'})}><Snowflake size={16}/> Зимний</button></div>
  {value.template==='space-details-v1'&&<><div className="work-social-inline work-social-visual-season"><strong>Цвет меток</strong><button type="button" disabled={disabled} aria-pressed={(value.markerStyle??'dark')==='dark'} onClick={()=>onChange({...value,markerStyle:'dark'})}><span className="work-social-marker-sample dark">1</span> Тёмные</button><button type="button" disabled={disabled} aria-pressed={value.markerStyle==='light'} onClick={()=>onChange({...value,markerStyle:'light'})}><span className="work-social-marker-sample light">1</span> Светлые</button></div>{value.photo&&<PhotoCropFields crop={value.crop} disabled={disabled} onChange={crop=>onChange({...value,crop})}/>}</>}
   {value.template==='space-number-v1'?<>
    <label>Цифра<input disabled={disabled} maxLength={14} placeholder="7,9" value={value.value} onChange={e=>onChange({...value,value:e.target.value})}/></label>
    <label>Подпись<input disabled={disabled} maxLength={48} placeholder="км/с" value={value.unit} onChange={e=>onChange({...value,unit:e.target.value})}/></label>
    <label>Дополнительная информация<input disabled={disabled} maxLength={160} placeholder="Первая космическая скорость" value={value.caption} onChange={e=>onChange({...value,caption:e.target.value})}/><small>{value.caption.length}/160</small></label>
   </>:value.template==='space-details-v1'?<DetailsPhotoFields value={value} onChange={onChange} disabled={disabled} onUploadDelta={onUploadDelta} moving={moving} onMoving={setMoving}/>:value.template==='space-then-now-v1'?<ThenNowPhotoFields value={value} onChange={onChange} disabled={disabled} onUploadDelta={onUploadDelta}/>:<>
    <label>Название экспоната / темы<input disabled={disabled} maxLength={90} value={value.title} onChange={e=>onChange({...value,title:e.target.value})}/></label>
    {(['detail1','detail2','detail3'] as const).map((key,i)=><label key={key}>Деталь {i+1}<input disabled={disabled} maxLength={130} value={value[key]} onChange={e=>onChange({...value,[key]:e.target.value})}/><small>{value[key].length}/130</small></label>)}
   </>}
   <label>Название площадки<input disabled={disabled} maxLength={60} value={value.brand} onChange={e=>onChange({...value,brand:e.target.value})}/></label>
  </div></div>{error&&<p role="alert" className="work-company-error">{error}</p>}
 </div>;
}
export function SocialVisualDraftDialog({initial,date,onApply,onClose}:{initial:WorkSocialVisual;date:string;onApply:(v:WorkSocialVisual)=>void;onClose:()=>void}){
 const [value,setValue]=useState(initial),[uploads,setUploads]=useState(0),[dirty,setDirty]=useState(false),[ready,setReady]=useState(false);
 const close=()=>{if(!dirty||window.confirm('Закрыть без сохранения изменений макета?'))onClose();};
 return <WorkCreateDialog wide title="Визуальный контент" busy={uploads>0} onClose={close}><div className="work-social-editor work-social-visual-window"><SocialVisualFields value={value} date={date} onReady={setReady} onUploadDelta={delta=>setUploads(n=>Math.max(0,n+delta))} onChange={next=>{setValue(next);setDirty(true);}}/><div className="work-social-visual-footer"><small>Макет сохранится вместе с публикацией.</small><button type="button" disabled={uploads>0} onClick={close}>Отмена</button><button type="button" className="work-create-button" disabled={uploads>0||!ready||!validSpaceVisual(value)} onClick={()=>{onApply(value);onClose();}}><Save size={16}/> Применить макет</button></div></div></WorkCreateDialog>;
}
export default function WorkSocialVisualEditor({post,organizationId,enabled,canWrite,onSaved,templateId,brand=''}:{post:WorkSocialPost;organizationId:string;enabled:boolean;canWrite:boolean;onSaved:(post:WorkSocialPost)=>void;templateId:WorkSocialVisual['template'];brand?:string}){
 const fresh=()=>post.visual?.template===templateId?post.visual:emptyVisual(templateId,brand);
 const [open,setOpen]=useState(false),[value,setValue]=useState<WorkSocialVisual>(fresh),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [baseRevision,setBaseRevision]=useState(post.revision),[dirty,setDirty]=useState(false);
 const [photosLoading,setPhotosLoading]=useState(false);
 const [uploads,setUploads]=useState(0),[ready,setReady]=useState(false);
 const editable=canWrite&&enabled&&!photosLoading,valid=validSpaceVisual(value);
 useEffect(()=>{if(!dirty){setValue(fresh());setBaseRevision(post.revision);}},[post.visual,post.revision,dirty,templateId,brand]);
 useEffect(()=>{
  if(!open||dirty||!post.visual||!isPhotoTemplate(post.visual)||hasPhotoPayload(post.visual))return;
  let live=true;setPhotosLoading(true);setError('');
  void workSocialApi.detail(organizationId,post.id).then(result=>{if(!live)return;if(result.post.revision!==post.revision)throw Error('Пост изменился. Обновите контент-план.');if(result.post.visual&&hasPhotoPayload(result.post.visual))setValue(result.post.visual);else throw Error('Фотографии макета не найдены');}).catch(e=>{if(live)setError(e instanceof Error?e.message:'Не удалось загрузить фотографии');}).finally(()=>{if(live)setPhotosLoading(false);});return()=>{live=false;};
 },[open,post.id,post.revision,post.visual,organizationId,dirty]);
 const save=async()=>{
  if(!editable||!valid||!ready||busy||uploads>0||baseRevision!==post.revision)return;
  setBusy(true);setError('');try{const result=await workSocialApi.saveVisual(organizationId,post.id,baseRevision,value);setValue(result.post.visual??value);setDirty(false);setBaseRevision(result.post.revision);onSaved(result.post);setReady(false);setOpen(false);}
  catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить макет');}finally{setBusy(false);}
 };
 return <section className="work-social-visual"><button type="button" aria-expanded={open} onClick={()=>setOpen(true)}><ImageIcon size={16}/> {post.visual?'Визуальный контент':'Создать макет'} <ExternalLink size={15}/></button>
  {open&&<WorkCreateDialog wide title="Визуальный контент" busy={busy||uploads>0} error={error} onClose={()=>{if(dirty&&!window.confirm('Закрыть без сохранения изменений макета?'))return;setDirty(false);setValue(fresh());setError('');setReady(false);setPhotosLoading(false);setOpen(false);}}><div className="work-social-editor work-social-visual-window">{photosLoading?<p role="status">Загружаем фотографии…</p>:<><SocialVisualFields value={value} date={post.postDate} onReady={setReady} onUploadDelta={delta=>setUploads(n=>Math.max(0,n+delta))} disabled={!editable||busy} onChange={next=>{setValue(next);setDirty(true);setError('');}}/>
   {dirty&&baseRevision!==post.revision&&<p role="alert" className="work-company-error">Пост изменился. Обновите макет перед сохранением.</p>}
   <div className="work-social-visual-footer">{editable&&<button type="button" className="work-create-button" disabled={!valid||!ready||busy||uploads>0||!dirty||baseRevision!==post.revision} onClick={()=>void save()}><Save size={16}/> Сохранить</button>}{dirty&&<button type="button" disabled={busy} onClick={()=>{setValue(fresh());setDirty(false);setBaseRevision(post.revision);setError('');}}>Сбросить</button>}</div>
   <small>{dirty?'Изменения макета не сохранены.':post.visual?'Макет сохранён в публикации.':'Заполните поля для создания изображения.'}</small></>}</div></WorkCreateDialog>}
 </section>;
}
