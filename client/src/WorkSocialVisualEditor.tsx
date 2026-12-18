import WorkSocialIconPicker from './WorkSocialIconPicker';
import {socialPngZip} from './lib/socialPngZip';
import {useEffect,useRef,useState,type PointerEvent} from 'react';
import {Image as ImageIcon,Download,Save,ExternalLink,Sun,Snowflake,Trash2} from 'lucide-react';
import {workSocialApi,type WorkSocialCard,type WorkSocialPost,type WorkSocialVisual} from './lib/api';
import {visualPageCount,emptyVisual,renderSpaceVisual,validSpaceVisual,allVisualTemplates,ensurePassportRows,hasPhotoPayload,loadTemplateImages,detailsPhotoFrame,coveredPhotoRect,photoCoordinates,pointInPhotoFrame,detailMarkerPositions,addVisualDetail,archiveCalloutGeometry,archiveDragCoordinates} from './lib/workSocialVisual';

import WorkSocialBrandingFields from './WorkSocialBrandingFields';
import WorkCreateDialog from './WorkCreateDialog';
import {PhotoUpload,DetailsPhotoFields,ThenNowPhotoFields,PhotoCropFields,ArchivePhotoFields,PassportPhotoFields,GuessPhotoFields} from './WorkSocialPhotoFields';

export function SocialVisualFields({organizationId,value,onChange,disabled=false,date,showDownload=true,onUploadDelta,onReady}:{organizationId:string;value:WorkSocialVisual;onChange:(value:WorkSocialVisual)=>void;disabled?:boolean;date:string;showDownload?:boolean;onUploadDelta?:(delta:number)=>void;onReady?:(ready:boolean)=>void}){
 const canvas=useRef<HTMLCanvasElement>(null);
 const [error,setError]=useState('');
 const template=allVisualTemplates.find(t=>t.id===value.template)!;
 const valid=validSpaceVisual(value,disabled);
 const [images,setImages]=useState<Awaited<ReturnType<typeof loadTemplateImages>>>({});
 const [imageLoading,setImageLoading]=useState(false);

 const [moving,setMoving]=useState<number|null>(null),[selected,setSelected]=useState<number|null>(null),[cursor,setCursor]=useState('crosshair');
 const drag=useRef<{pointerId:number;index:number;kind:'marker'|'detail-target'|'box'|'target';dx:number;dy:number;height?:number}|null>(null);
 const hidden=value.template==='space-details-v1'&&images.photo?detailMarkerPositions(value,images.photo).map((p,i)=>p.visible?null:i+1).filter(n=>n!==null):[];
 const canvasPoint=(e:PointerEvent<HTMLCanvasElement>)=>{const r=e.currentTarget.getBoundingClientRect();return {x:(e.clientX-r.left)*1080/r.width,y:(e.clientY-r.top)*1080/r.height};};
 const detailHits=value.template==='space-details-v1'&&images.photo?detailMarkerPositions(value,images.photo):[];
 const archiveHits=value.template==='space-archive-v1'?value.callouts.map(c=>archiveCalloutGeometry(c,canvas.current?.getContext('2d'))):[];
 const selectedPoint=selected!==null?value.template==='space-details-v1'?detailHits[selected]?.visible?detailHits[selected]:null:value.template==='space-archive-v1'&&archiveHits[selected]?{x:archiveHits[selected].box.x+archiveHits[selected].box.width,y:archiveHits[selected].box.y}:null:null;
 function moveMarker(index:number,x:number,y:number,target=false){if(value.template!=='space-details-v1'||!images.photo)return;const frame=detailsPhotoFrame(value.details.length),rect=coveredPhotoRect(images.photo.naturalWidth,images.photo.naturalHeight,frame,value.crop);const point=photoCoordinates(rect,Math.max(frame.x+25,Math.min(frame.x+frame.width-25,x)),Math.max(frame.y+25,Math.min(frame.y+frame.height-25,y)));onChange({...value,details:value.details.map((d,i)=>i===index?target?{...d,...point}:{...d,markerX:point.x,markerY:point.y}:d)});}
 function hit(p:{x:number;y:number}){
  if(value.template==='space-details-v1'){const index=detailHits.findIndex(h=>h.visible&&Math.hypot(h.x-p.x,h.y-p.y)<=33);if(index>=0)return {index,kind:'marker' as const,dx:p.x-detailHits[index].x,dy:p.y-detailHits[index].y};const target=detailHits.findIndex(h=>h.visible&&Math.hypot(h.target.x-p.x,h.target.y-p.y)<=20);return target>=0?{index:target,kind:'detail-target' as const,dx:p.x-detailHits[target].target.x,dy:p.y-detailHits[target].target.y}:null;}
  if(value.template==='space-archive-v1'){
   for(let i=archiveHits.length-1;i>=0;i--){const g=archiveHits[i];if(pointInPhotoFrame(g.box,p.x,p.y))return {index:i,kind:'box' as const,dx:p.x-g.box.x-g.box.width/2,dy:p.y-g.box.y-g.box.height/2,height:g.box.height};}
   for(let i=archiveHits.length-1;i>=0;i--){const g=archiveHits[i];if(Math.hypot(g.target.x-p.x,g.target.y-p.y)<=26)return {index:i,kind:'target' as const,dx:p.x-g.target.x,dy:p.y-g.target.y};}
  }
  return null;
 }
 function pointerDown(e:PointerEvent<HTMLCanvasElement>){
  if(disabled||imageLoading||e.button!==0||!images.photo)return;
  const p=canvasPoint(e),h=hit(p);
  if(h){e.preventDefault();setSelected(h.index);setMoving(null);drag.current={pointerId:e.pointerId,...h};e.currentTarget.setPointerCapture(e.pointerId);setCursor('grabbing');return;}
  if(value.template==='space-details-v1'){
   const f=detailsPhotoFrame(value.details.length);if(!pointInPhotoFrame(f,p.x,p.y)){setSelected(null);return;}
   e.preventDefault();if(moving!==null){moveMarker(moving,p.x,p.y,true);setSelected(moving);setMoving(null);return;}
   if(value.details.length<5){const rect=coveredPhotoRect(images.photo.naturalWidth,images.photo.naturalHeight,f,value.crop),coords=photoCoordinates(rect,Math.max(f.x+25,Math.min(f.x+f.width-25,p.x)),Math.max(f.y+25,Math.min(f.y+f.height-25,p.y)));setSelected(value.details.length);onChange({...value,details:addVisualDetail(value.details,coords.x,coords.y)});}
   else setSelected(null);
  }else if(value.template==='space-archive-v1'){setSelected(null);}
 }
 function pointerMove(e:PointerEvent<HTMLCanvasElement>){
  if(disabled)return;const p=canvasPoint(e),d=drag.current;
  if(!d||d.pointerId!==e.pointerId){setCursor(hit(p)?'grab':value.template==='space-details-v1'?'crosshair':'default');return;}
  if(d.kind==='marker'||d.kind==='detail-target')moveMarker(d.index,p.x-d.dx,p.y-d.dy,d.kind==='detail-target');
  else if(value.template==='space-archive-v1')onChange({...value,callouts:value.callouts.map((c,i)=>i===d.index?{...c,...archiveDragCoordinates(d.kind as 'box'|'target',p.x-d.dx,p.y-d.dy,d.height)}:c)});
 }
 function pointerEnd(e:PointerEvent<HTMLCanvasElement>){if(drag.current?.pointerId!==e.pointerId)return;drag.current=null;setCursor('grab');if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}
 function removeSelected(){if(selected===null||disabled)return;if(value.template==='space-details-v1')onChange({...value,details:value.details.filter((_,i)=>i!==selected)});else if(value.template==='space-archive-v1')onChange({...value,callouts:value.callouts.filter((_,i)=>i!==selected)});setSelected(null);setMoving(null);}
 const [selectedPage,setPage]=useState(0),[exporting,setExporting]=useState(false);
 const pages=visualPageCount(value);
 const [pending,setPending]=useState(0);
 const cards='cards' in value?value.cards??[]:[];
 const cardSources=cards.map(c=>c.photo??'').join('|');
 const page=Math.min(selectedPage,pages-1);
 useEffect(()=>setPage(0),[value.template]);
 const source1='photo' in value?value.photo??'':value.template==='space-then-now-v1'?value.thenPhoto:'';
 const source2=value.template==='space-then-now-v1'?value.nowPhoto:'';
 const imagesReady=cards.every((c,i)=>!c.photo||images['card'+i]?.src===c.photo)&&
  (value.template==='space-then-now-v1'?Boolean(images.thenPhoto&&images.nowPhoto&&images.thenPhoto.src===source1&&images.nowPhoto.src===source2):!source1||images.photo?.src===source1);
 const ready=!pending&&valid&&imagesReady&&(!value.logo||images.logo?.src===value.logo)&&!imageLoading&&!hidden.length;
 useEffect(()=>{onReady?.(ready);},[ready,onReady]);
 useEffect(()=>{let live=true;setImages({});setImageLoading(true);setError('');void loadTemplateImages(value).then(result=>{if(live)setImages(result);}).catch(e=>{if(live)setError(e instanceof Error?e.message:'Ошибка фотографии');}).finally(()=>{if(live)setImageLoading(false);});return()=>{live=false;};},[value.template,source1,source2,cardSources,value.logo]);
 useEffect(()=>{if(canvas.current){try{renderSpaceVisual(canvas.current,value,images,page);}catch(e){setError(e instanceof Error?e.message:'Ошибка предпросмотра');}}},[value,images,page]);
 const download=async(all=false)=>{
  if(!ready||exporting)return;
  setExporting(true);
  try{
   const loaded=images,target=document.createElement('canvas');
   const render=(index:number)=>new Promise<Blob>((resolve,reject)=>{
    renderSpaceVisual(target,value,loaded,index);
    target.toBlob(blob=>blob?resolve(blob):reject(Error('Не удалось экспортировать PNG')),'image/png');
   });
   const blob=all?await socialPngZip(pages,render):await render(page);
   const url=URL.createObjectURL(blob),link=document.createElement('a');
   link.href=url;
   link.download=template.id+'-'+date+'-'+(value.season??'normal')+(all?'.zip':(pages>1?'-'+(page+1):'')+'.png');
   link.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(e){setError(e instanceof Error?e.message:'Ошибка экспорта');}
  finally{setExporting(false);}
 };
 function optionalPhoto(item:Omit<WorkSocialCard,'caption'>,index:number,patch:(change:Partial<WorkSocialCard>)=>void){
  return <div onFocus={()=>setPage(index)}>
   <PhotoUpload label={index?'Фото карточки (необязательно)':'Фото обложки (необязательно)'} photo={item.photo??''} disabled={disabled}
    onUploadDelta={delta=>{setPending(n=>n+delta);onUploadDelta?.(delta);}}
    onChange={photo=>{setPage(index);patch({photo,crop:undefined});}}/>
   {item.photo&&<>
    <PhotoCropFields crop={item.crop} disabled={disabled} onChange={crop=>{setPage(index);patch({crop});}}/>
    {!disabled&&<button type="button" disabled={!!pending} onClick={()=>patch({photo:undefined,crop:undefined})}>Убрать фото</button>}
   </>}
  </div>;
 }
 const extraCards=(value.template==='space-birthday-v1'||value.template==='space-universal-v1')&&<>
  {cards.map((item,i)=>{
   const patch=(change:Partial<WorkSocialCard>)=>{
    setPage(i+1);
    onChange({...value,cards:cards.map((c,j)=>i===j?{...c,...change}:c)});
   };
   return <div className="work-social-photo-detail" key={i}>
    <div className="work-social-inline">
     <button type="button" aria-pressed={page===i+1} onClick={()=>setPage(i+1)}>Карточка {i+2}/{pages}</button>
     {!disabled&&<button type="button" disabled={!!pending} aria-label={'Удалить карточку '+(i+2)} onClick={()=>{setPage(Math.min(i+1,pages-2));onChange({...value,cards:cards.filter((_,j)=>i!==j)});}}><Trash2 size={16}/></button>}
    </div>
    {optionalPhoto(item,i+1,patch)}
    <label>Подпись<textarea disabled={disabled} rows={3} maxLength={300} onFocus={()=>setPage(i+1)} value={item.caption} onChange={e=>patch({caption:e.target.value.replace(/[\r\n\t]/g,' ')})}/><small>{item.caption.length}/300</small></label>
   </div>;
  })}
  {!disabled&&pages<20&&<button type="button" onClick={()=>{setPage(pages);onChange({...value,cards:[...cards,{caption:''}]});}}>+ Добавить карточку</button>}
 </>;
 return <div className="work-social-visual-fields">
  <div className="work-social-visual-grid"><div className="work-social-visual-preview"><div className="work-social-visual-stage"><div className="work-social-canvas-wrap"><canvas ref={canvas} width={1080} height={1080} className={(value.template==='space-details-v1'||value.template==='space-archive-v1')&&!disabled?'markable':undefined} style={{cursor:disabled||value.template!=='space-details-v1'&&value.template!=='space-archive-v1'?'default':cursor}} aria-label={'Предпросмотр макета '+template.rubric} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerEnd} onPointerCancel={pointerEnd} onLostPointerCapture={()=>{drag.current=null;setCursor('grab');}}/>{selectedPoint&&!disabled&&<button type="button" className="work-social-marker-delete" style={{left:Math.min(96,Math.max(4,selectedPoint.x/10.8))+'%',top:Math.min(96,Math.max(4,selectedPoint.y/10.8))+'%'}} title="Удалить выбранную отметку" aria-label="Удалить выбранную отметку" onClick={removeSelected}><Trash2 size={16}/></button>}</div></div>{pages>1&&<div className="work-social-inline">
   <button type="button" disabled={!page} onClick={()=>setPage(page-1)}>← Назад</button>
   <strong aria-live="polite">{page+1}/{pages}</strong>
   <button type="button" disabled={page===pages-1} onClick={()=>setPage(page+1)}>Далее →</button>
   {showDownload&&<button type="button" disabled={!ready||exporting} onClick={()=>void download(true)}>{exporting?'Экспорт…':'Вся серия ZIP'}</button>}
  </div>}<div className="work-social-inline"><small>1080 × 1080 · PNG</small>{showDownload&&<button type="button" disabled={!ready||exporting} onClick={()=>void download()}><Download size={16}/> Скачать PNG</button>}</div>{hidden.length>0&&<p role="alert" className="work-company-error">Метки за пределами кадра: {hidden.join(', ')}. Измените кадрирование или перенесите метки.</p>}</div>
  <div className="work-social-visual-controls"><strong>{template.rubric}</strong><div className="work-social-inline work-social-visual-season"><button type="button" disabled={disabled} aria-pressed={(value.season??'normal')==='normal'} onClick={()=>onChange({...value,season:'normal'})}><Sun size={16}/> Обычный</button><button type="button" disabled={disabled} aria-pressed={value.season==='winter'} onClick={()=>onChange({...value,season:'winter'})}><Snowflake size={16}/> Зимний</button></div>
  {value.template==='space-details-v1'&&<><div className="work-social-inline work-social-visual-season"><strong>Цвет меток</strong><button type="button" disabled={disabled} aria-pressed={(value.markerStyle??'dark')==='dark'} onClick={()=>onChange({...value,markerStyle:'dark'})}><span className="work-social-marker-sample dark">1</span> Тёмные</button><button type="button" disabled={disabled} aria-pressed={value.markerStyle==='light'} onClick={()=>onChange({...value,markerStyle:'light'})}><span className="work-social-marker-sample light">1</span> Светлые</button></div>{value.photo&&<PhotoCropFields crop={value.crop} disabled={disabled} onChange={crop=>onChange({...value,crop})}/>}</>}
   {value.template==='space-question-v1'?<>
    <label>Вопрос на обложке<input disabled={disabled} maxLength={180} value={value.question} onFocus={()=>setPage(0)} onChange={e=>onChange({...value,question:e.target.value})}/></label>
    {optionalPhoto(value,0,patch=>onChange({...value,...patch}))}
    {value.slides.map((slide,i)=>{
     const update=(patch:Partial<typeof slide>)=>{
      setPage(i+1);
      onChange({...value,slides:value.slides.map((s,j)=>i===j?{...s,...patch}:s)});
     };
     return <div key={i} onFocus={()=>setPage(i+1)}>
      <div className="work-social-inline">
       <button type="button" aria-pressed={page===i+1} onClick={()=>setPage(i+1)}>Карточка {i+2}/{pages}</button>
       <WorkSocialIconPicker kind="guess" disabled={disabled} value={slide.icon} onChange={icon=>update({icon:icon as typeof slide.icon})}/>
       {!disabled&&value.slides.length>1&&<button type="button" aria-label={'Удалить карточку '+(i+2)} onClick={()=>{setPage(Math.min(i+1,pages-2));onChange({...value,slides:value.slides.filter((_,j)=>i!==j)});}}><Trash2 size={16}/></button>}
      </div>
      <label>Подпись<textarea rows={3} disabled={disabled} maxLength={300} value={slide.text} onChange={e=>update({text:e.target.value.replace(/[\r\n\t]/g,' ')})}/><small>{slide.text.length}/300</small></label>
     </div>;
    })}
    {!disabled&&pages<20&&<button type="button" onClick={()=>{setPage(pages);onChange({...value,slides:[...value.slides,{icon:'none',text:''}]});}}>+ Добавить карточку</button>}
   </>:value.template==='space-universal-v1'?<>
    <div onFocus={()=>setPage(0)}>
    <label>Заголовок (необязательно)<input disabled={disabled} maxLength={90} value={value.title} onChange={e=>onChange({...value,title:e.target.value})}/></label>
    {optionalPhoto(value,0,patch=>onChange({...value,...patch}))}
    <label>Текст<textarea disabled={disabled} rows={4} maxLength={300} value={value.caption} onChange={e=>onChange({...value,caption:e.target.value.replace(/[\r\n\t]/g,' ')})}/><small>{value.caption.length}/300</small></label>
    </div>
    {extraCards}
   </>:value.template==='space-number-v1'?<>
    <label>Цифра<input disabled={disabled} maxLength={14} placeholder="7,9" value={value.value} onChange={e=>onChange({...value,value:e.target.value})}/></label>
    <label>Подпись<input disabled={disabled} maxLength={48} placeholder="км/с" value={value.unit} onChange={e=>onChange({...value,unit:e.target.value})}/></label>
    <label>Дополнительная информация<input disabled={disabled} maxLength={160} placeholder="Первая космическая скорость" value={value.caption} onChange={e=>onChange({...value,caption:e.target.value})}/><small>{value.caption.length}/160</small></label>
   </>:value.template==='space-details-v1'?<DetailsPhotoFields value={value} onChange={onChange} disabled={disabled} onUploadDelta={onUploadDelta} moving={moving} onMoving={setMoving} onSelected={setSelected}/>:value.template==='space-then-now-v1'?<ThenNowPhotoFields onPage={setPage} value={value} onChange={onChange} disabled={disabled} onUploadDelta={onUploadDelta}/>:value.template==='space-archive-v1'?<ArchivePhotoFields value={value} onChange={onChange} disabled={disabled} onUploadDelta={onUploadDelta} selected={selected} onSelected={setSelected}/>:value.template==='space-guess-v1'?<GuessPhotoFields value={value} onChange={onChange} disabled={disabled} onUploadDelta={onUploadDelta}/>:(value.template==='space-passport-v1'||value.template==='space-birthday-v1')?<><div onFocus={()=>setPage(0)}><PassportPhotoFields value={value} onChange={onChange} disabled={disabled} onUploadDelta={onUploadDelta}/></div>{extraCards}</>:<>
    <label>Название экспоната / темы<input disabled={disabled} maxLength={90} value={value.title} onChange={e=>onChange({...value,title:e.target.value})}/></label>
    {(['detail1','detail2','detail3'] as const).map((key,i)=><label key={key}>Деталь {i+1}<input disabled={disabled} maxLength={130} value={value[key]} onChange={e=>onChange({...value,[key]:e.target.value})}/><small>{value[key].length}/130</small></label>)}
   </>}
   <WorkSocialBrandingFields organizationId={organizationId} value={value} onChange={onChange} disabled={disabled} onUploadDelta={onUploadDelta}/>
  {error&&<p role="alert" className="work-company-error">{error}</p>}</div></div>
 </div>;
}
export function SocialVisualDraftDialog({organizationId,initial,date,onApply,onClose}:{organizationId:string;initial:WorkSocialVisual;date:string;onApply:(v:WorkSocialVisual)=>void;onClose:()=>void}){
 const [value,setValue]=useState(()=>ensurePassportRows(initial)),[uploads,setUploads]=useState(0),[dirty,setDirty]=useState(false),[ready,setReady]=useState(false);
 const [preset,setPreset]=useState(false),[presetBusy,setPresetBusy]=useState(false),[presetError,setPresetError]=useState('');
 const rubric=allVisualTemplates.find(t=>t.id===initial.template)?.rubric??'';
 useEffect(()=>{if(!dirty)setValue(ensurePassportRows(initial));},[initial,dirty]);
 useEffect(()=>{let active=true;void workSocialApi.template(organizationId,rubric).then(result=>{if(active)setPreset(Boolean(result.visual));}).catch(e=>{if(active)setPresetError(e instanceof Error?e.message:'Не удалось загрузить шаблон');});return()=>{active=false;};},[organizationId,rubric]);
 const togglePreset=async()=>{if(presetBusy||uploads)return;setPresetBusy(true);setPresetError('');try{if(preset){if(!window.confirm('Удалить сохранённый шаблон этой рубрики?'))return;await workSocialApi.deleteTemplate(organizationId,rubric);setPreset(false);}else{if(!validSpaceVisual(value))throw Error('Для шаблона сначала заполните все поля');await workSocialApi.saveTemplate(organizationId,rubric,value);setPreset(true);}}catch(e){setPresetError(e instanceof Error?e.message:'Не удалось сохранить шаблон');}finally{setPresetBusy(false);}};
 const close=()=>{if(!dirty||window.confirm('Закрыть без сохранения изменений макета?'))onClose();};
 return <WorkCreateDialog wide title="Визуальный контент" busy={uploads>0} onClose={close}><div className="work-social-editor work-social-visual-window"><SocialVisualFields organizationId={organizationId} value={value} date={date} onReady={setReady} onUploadDelta={delta=>setUploads(n=>Math.max(0,n+delta))} onChange={next=>{setValue(next);setDirty(true);}}/><div className="work-social-visual-footer">{presetError&&<small role="alert" className="work-company-error">{presetError}</small>}<button type="button" disabled={uploads>0||presetBusy||(!preset&&!ready)} onClick={()=>void togglePreset()}>{preset?'Удалить шаблон':'Сохранить шаблон'}</button><button type="button" disabled={uploads>0} onClick={close}>Отмена</button><button type="button" className="work-create-button" disabled={uploads>0||!ready||!validSpaceVisual(value)} onClick={()=>{onApply(value);onClose();}}><Save size={16}/> Применить макет</button></div></div></WorkCreateDialog>;
}
export default function WorkSocialVisualEditor({post,organizationId,enabled,canWrite,onSaved,templateId,brand=''}:{post:WorkSocialPost;organizationId:string;enabled:boolean;canWrite:boolean;onSaved:(post:WorkSocialPost)=>void;templateId:WorkSocialVisual['template'];brand?:string}){
 const fresh=()=>post.visual?.template===templateId?(canWrite&&enabled?ensurePassportRows(post.visual):post.visual):emptyVisual(templateId,brand);
 const [open,setOpen]=useState(false),[value,setValue]=useState<WorkSocialVisual>(fresh),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [baseRevision,setBaseRevision]=useState(post.revision),[dirty,setDirty]=useState(false);
 const [preset,setPreset]=useState(false),[presetBusy,setPresetBusy]=useState(false);
 const rubric=allVisualTemplates.find(t=>t.id===templateId)?.rubric??'';
 useEffect(()=>{let active=true;void workSocialApi.template(organizationId,rubric).then(result=>{if(active)setPreset(Boolean(result.visual));}).catch(()=>{});return()=>{active=false;};},[organizationId,rubric]);
 const togglePreset=async()=>{setPresetBusy(true);setError('');try{if(preset){if(!window.confirm('Удалить шаблон этой рубрики?'))return;await workSocialApi.deleteTemplate(organizationId,rubric);setPreset(false);}else{if(!validSpaceVisual(value))throw Error('Заполните все поля макета');await workSocialApi.saveTemplate(organizationId,rubric,value);setPreset(true);}}catch(e){setError(e instanceof Error?e.message:'Ошибка сохранения шаблона');}finally{setPresetBusy(false);}};
 const [photosLoading,setPhotosLoading]=useState(false);
 const [uploads,setUploads]=useState(0),[ready,setReady]=useState(false);
 const editable=canWrite&&enabled&&!photosLoading,valid=validSpaceVisual(value);
 // Load a reusable template once for a fresh post, without resetting a just uploaded image.
 useEffect(()=>{if(!open||post.visual||dirty||!enabled)return;let active=true;void workSocialApi.template(organizationId,rubric).then(({visual})=>{if(active&&visual?.template===templateId)setValue(ensurePassportRows(visual));}).catch(()=>{});return()=>{active=false;};},[open,organizationId,post.id,post.visual,dirty,enabled,rubric,templateId]);
 useEffect(()=>{if(!dirty&&(!open||post.visual)){setValue(fresh());setBaseRevision(post.revision);}},[post.visual,post.revision,dirty,templateId,brand,open]);
 useEffect(()=>{
  if(!open||dirty||!post.visual||hasPhotoPayload(post.visual))return;
  let live=true;setPhotosLoading(true);setError('');
  void workSocialApi.detail(organizationId,post.id).then(result=>{if(!live)return;if(result.post.revision!==post.revision)throw Error('Пост изменился. Обновите контент-план.');if(result.post.visual&&hasPhotoPayload(result.post.visual))setValue(canWrite&&enabled?ensurePassportRows(result.post.visual):result.post.visual);else throw Error('Фотографии макета не найдены');}).catch(e=>{if(live)setError(e instanceof Error?e.message:'Не удалось загрузить фотографии');}).finally(()=>{if(live)setPhotosLoading(false);});return()=>{live=false;};
 },[open,post.id,post.revision,post.visual,organizationId,dirty,canWrite,enabled]);
 const save=async()=>{
  if(!editable||!valid||!ready||busy||uploads>0||baseRevision!==post.revision)return;
  setBusy(true);setError('');try{const result=await workSocialApi.saveVisual(organizationId,post.id,baseRevision,value);setValue(result.post.visual??value);setDirty(false);setBaseRevision(result.post.revision);onSaved(result.post);setReady(false);setOpen(false);}
  catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить макет');}finally{setBusy(false);}
 };
 return <section className="work-social-visual"><button type="button" aria-expanded={open} onClick={()=>setOpen(true)}><ImageIcon size={16}/> {post.visual?'Визуальный контент':'Создать макет'} <ExternalLink size={15}/></button>
  {open&&<WorkCreateDialog wide title="Визуальный контент" busy={busy||uploads>0} onClose={()=>{if(dirty&&!window.confirm('Закрыть без сохранения изменений макета?'))return;setDirty(false);setValue(fresh());setError('');setReady(false);setPhotosLoading(false);setOpen(false);}}><div className="work-social-editor work-social-visual-window">{photosLoading?<p role="status">Загружаем фотографии…</p>:<SocialVisualFields organizationId={organizationId} value={value} date={post.postDate} onReady={setReady} onUploadDelta={delta=>setUploads(n=>Math.max(0,n+delta))} disabled={!editable||busy} onChange={next=>{setValue(next);setDirty(true);setError('');}}/>}
   <div className="work-social-visual-footer">{error&&<small role="alert" className="work-company-error">{error}</small>}{editable&&<button type="button" disabled={busy||uploads>0||presetBusy||(!preset&&!ready)} onClick={()=>void togglePreset()}>{preset?'Удалить шаблон':'Сохранить шаблон'}</button>}{dirty&&baseRevision!==post.revision&&<small role="alert">Пост изменился. Обновите контент-план.</small>}{editable&&<button type="button" className="work-create-button" disabled={!valid||!ready||busy||uploads>0||!dirty||baseRevision!==post.revision} onClick={()=>void save()}><Save size={16}/> Сохранить</button>}{editable&&<button type="button" disabled={busy||uploads>0||!dirty} onClick={()=>{setValue(fresh());setDirty(false);setBaseRevision(post.revision);setError('');}}>Сбросить</button>}</div>
   </div></WorkCreateDialog>}
 </section>;
}
