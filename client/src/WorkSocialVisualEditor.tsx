import {socialPngZip} from './lib/socialPngZip';
import {useEffect,useRef,useState,type PointerEvent,type SyntheticEvent} from 'react';
import {Image as ImageIcon,Download,Save,ExternalLink,Sun,Snowflake,Trash2,Settings2,Plus} from 'lucide-react';
import {workSocialApi,type WorkSocialCard,type WorkSocialPost,type WorkSocialVisual,type WorkSocialFonts,type WorkSocialBranding} from './lib/api';
import {visualSources,visualImagesReady,visualPageCount,patchVisualCard,emptyVisual,clearVisualDraft,renderSpaceVisual,validSpaceVisual,allVisualTemplates,ensurePassportRows,hasPhotoPayload,loadTemplateImages,detailsPhotoFrame,coveredPhotoRect,photoCoordinates,pointInPhotoFrame,detailMarkerPositions,addVisualDetail,archiveCalloutGeometry,archiveDragCoordinates,visualRegionAt,applyVisualBranding,type VisualRegion} from './lib/workSocialVisual';

import {installVisualFonts,sameVisualFonts} from './lib/workSocialFonts';
import WorkSocialBrandingFields from './WorkSocialBrandingFields';
import WorkCreateDialog from './WorkCreateDialog';
import {PhotoUpload,DetailsPhotoFields,ThenNowPhotoFields,PhotoCropFields,ArchivePhotoFields,PassportPhotoFields,GuessPhotoFields} from './WorkSocialPhotoFields';

export function SocialVisualFields({organizationId,value,onChange,disabled=false,date,showDownload=true,onUploadDelta,onReady,settingsOpen=false,onSettingsOpen,onBrandingDefaults}:{organizationId:string;value:WorkSocialVisual;onChange:(value:WorkSocialVisual)=>void;disabled?:boolean;date:string;showDownload?:boolean;onUploadDelta?:(delta:number)=>void;onReady?:(ready:boolean)=>void;settingsOpen?:boolean;onSettingsOpen?:(open:boolean)=>void;onBrandingDefaults:(branding:WorkSocialBranding,apply:boolean)=>void}){
 const canvas=useRef<HTMLCanvasElement>(null),controls=useRef<HTMLDivElement>(null);
 const [regions,setRegions]=useState<VisualRegion[]>([]),[activeRegion,setActiveRegion]=useState<string|null>(null),[focusField,setFocusField]=useState<string|null>(null);
 const [fonts,setFonts]=useState<WorkSocialFonts|null>(null),[installedFonts,setInstalledFonts]=useState<WorkSocialFonts|null>(null),[fontFamily,setFontFamily]=useState<string>(),[fontLoading,setFontLoading]=useState(true),[fontError,setFontError]=useState(''),[settingsError,setSettingsError]=useState('');
 const updateFonts=(next:WorkSocialFonts)=>setFonts(old=>sameVisualFonts(old,next)?old:next);
 useEffect(()=>{if(!fonts)return;let live=true;let release:(()=>void)|undefined;setFontLoading(true);setFontError('');void installVisualFonts(fonts).then(installed=>{if(!live){installed.dispose();return;}release=installed.dispose;setFontFamily(installed.family);setInstalledFonts(fonts);}).catch(e=>{if(live){setFontFamily(undefined);setFontError(e instanceof Error?e.message:'Не удалось загрузить шрифт');}}).finally(()=>{if(live)setFontLoading(false);});return()=>{live=false;release?.();};},[fonts]);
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
 function regionFromField(e:SyntheticEvent){const target=e.target;if(target instanceof Element){const field=target.closest<HTMLElement>('[data-region]')?.dataset.region;if(field)setActiveRegion(field);}}
 function focusRegion(field:string){if(field==='title'&&value.template==='space-birthday-v1'&&page>0)setPage(0);setActiveRegion(field);if(field==='brand'||field==='logo')onSettingsOpen?.(true);else onSettingsOpen?.(false);setFocusField(field);}
 function pointerDown(e:PointerEvent<HTMLCanvasElement>){
  if(disabled||imageLoading||pending||exporting||e.button!==0)return;
  const p=canvasPoint(e),h=images.photo?hit(p):null,area=visualRegionAt(regions,p.x,p.y);
  if(h){e.preventDefault();if(h.kind==='box')focusRegion('callout.'+h.index);else if(h.kind==='marker'||h.kind==='detail-target')focusRegion('detail.'+h.index+'.name');setSelected(h.index);setMoving(null);drag.current={pointerId:e.pointerId,...h};e.currentTarget.setPointerCapture(e.pointerId);setCursor('grabbing');return;}
  if(area&&(area.field!=='photo'||value.template!=='space-details-v1'||!images.photo)){e.preventDefault();focusRegion(area.field);return;}
  if(!images.photo){setActiveRegion(null);return;}
  if(value.template==='space-details-v1'){
   const f=detailsPhotoFrame(value.details.length);if(!pointInPhotoFrame(f,p.x,p.y)){setSelected(null);return;}
   e.preventDefault();if(moving!==null){moveMarker(moving,p.x,p.y,true);setSelected(moving);setMoving(null);return;}
   if(value.details.length<5){const rect=coveredPhotoRect(images.photo.naturalWidth,images.photo.naturalHeight,f,value.crop),coords=photoCoordinates(rect,Math.max(f.x+25,Math.min(f.x+f.width-25,p.x)),Math.max(f.y+25,Math.min(f.y+f.height-25,p.y)));setSelected(value.details.length);onChange({...value,details:addVisualDetail(value.details,coords.x,coords.y)});}
   else setSelected(null);
  }else if(value.template==='space-archive-v1'){setSelected(null);}
 }
 function pointerMove(e:PointerEvent<HTMLCanvasElement>){
  if(disabled)return;const p=canvasPoint(e),d=drag.current;
  if(!d||d.pointerId!==e.pointerId){setCursor(hit(p)?'grab':visualRegionAt(regions,p.x,p.y)&&!(value.template==='space-details-v1'&&visualRegionAt(regions,p.x,p.y)?.field==='photo')?'pointer':value.template==='space-details-v1'?'crosshair':'default');return;}
  if(d.kind==='marker'||d.kind==='detail-target')moveMarker(d.index,p.x-d.dx,p.y-d.dy,d.kind==='detail-target');
  else if(value.template==='space-archive-v1')onChange({...value,callouts:value.callouts.map((c,i)=>i===d.index?{...c,...archiveDragCoordinates(d.kind as 'box'|'target',p.x-d.dx,p.y-d.dy,d.height)}:c)});
 }
 function pointerEnd(e:PointerEvent<HTMLCanvasElement>){if(drag.current?.pointerId!==e.pointerId)return;drag.current=null;setCursor('grab');if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}
 function removeSelected(){if(selected===null||disabled)return;if(value.template==='space-details-v1')onChange({...value,details:value.details.filter((_,i)=>i!==selected)});else if(value.template==='space-archive-v1')onChange({...value,callouts:value.callouts.filter((_,i)=>i!==selected)});setSelected(null);setMoving(null);}
 const [selectedPage,setPage]=useState(0),[exporting,setExporting]=useState(false);
 const pages=visualPageCount(value);
 const [pending,setPending]=useState(0);
 const uploadDelta=(delta:number)=>{setPending(n=>Math.max(0,n+delta));onUploadDelta?.(delta);};
 const cards='cards' in value?value.cards??[]:[];
 const sources=visualSources(value);
 const cardSources=cards.map((_,i)=>sources['card'+i]??'').join('|');
 const page=Math.min(selectedPage,pages-1);
 const changePage=(index:number)=>{setActiveRegion(null);setFocusField(null);onSettingsOpen?.(false);setPage(index);};
 useEffect(()=>changePage(0),[value.template]);
 useEffect(()=>{if(!focusField)return;const field=focusField;const timer=window.requestAnimationFrame(()=>{const candidates=Array.from(controls.current?.querySelectorAll<HTMLElement>('[data-region]')??[]).filter(el=>el.dataset.region===field&&el.getClientRects().length>0);const inputs=candidates.flatMap(el=>Array.from(el.querySelectorAll<HTMLElement>('textarea:not(:disabled),input:not(:disabled),button:not(:disabled),select:not(:disabled)')));const target=inputs.find(el=>el instanceof HTMLTextAreaElement||el instanceof HTMLInputElement&&el.type!=='file')??inputs.find(el=>el instanceof HTMLButtonElement)??inputs[0];target?.focus({preventScroll:true});target?.scrollIntoView({block:'nearest',behavior:'smooth'});setFocusField(null);});return()=>window.cancelAnimationFrame(timer);},[focusField,settingsOpen,page]);
 const saveReady=!pending&&valid;
 const ready=saveReady&&visualImagesReady(sources,images)&&!imageLoading&&!hidden.length&&fonts!==null&&installedFonts===fonts&&!fontLoading&&!fontError&&!settingsError;
 useEffect(()=>{onReady?.(saveReady);},[saveReady,onReady]);
 useEffect(()=>{let live=true;setImages({});setImageLoading(true);setError('');void loadTemplateImages(value).then(result=>{if(live)setImages(result);}).catch(e=>{if(live)setError(e instanceof Error?e.message:'Ошибка фотографии');}).finally(()=>{if(live)setImageLoading(false);});return()=>{live=false;};},[value.template,sources.photo,sources.thenPhoto,sources.nowPhoto,cardSources,value.logo]);
 useEffect(()=>{if(canvas.current){try{const nextRegions:VisualRegion[]=[];renderSpaceVisual(canvas.current,value,images,page,{fontFamily,regions:nextRegions});setRegions(nextRegions);}catch(e){setError(e instanceof Error?e.message:'Ошибка предпросмотра');}}},[value,images,page,fontFamily]);
 const download=async(all=false)=>{
  if(!ready||exporting)return;
  setExporting(true);
  try{
   const loaded=images,target=document.createElement('canvas');
   const render=(index:number)=>new Promise<Blob>((resolve,reject)=>{
    renderSpaceVisual(target,value,loaded,index,{fontFamily});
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
   {/* Keep a full series under the storage object's 10 MiB limit. */}
   <PhotoUpload maxLength={index?480000:undefined} label={index?'Фото карточки (необязательно)':'Фото обложки (необязательно)'} photo={item.photo??''} disabled={disabled}
    onUploadDelta={uploadDelta}
    onChange={photo=>{setPage(index);patch({photo,crop:undefined});}}/>
   {item.photo&&<>
    <PhotoCropFields crop={item.crop} disabled={disabled} onChange={crop=>{setPage(index);patch({crop});}}/>
    {!disabled&&<button type="button" disabled={!!pending} onClick={()=>patch({photo:undefined,crop:undefined})}>Убрать фото</button>}
   </>}
  </div>;
 }
 const series=value.template==='space-birthday-v1'||value.template==='space-universal-v1'||value.template==='space-number-v1'||value.template==='space-question-v1';
 const addCard=()=>{
  if(disabled||pending||pages>=20)return;
  if(value.template==='space-question-v1')onChange({...value,slides:[...value.slides,{icon:'none',text:''}]});
  else if(value.template==='space-birthday-v1'||value.template==='space-universal-v1'||value.template==='space-number-v1')onChange({...value,cards:[...cards,{caption:''}]});
  else return;
  changePage(pages);
 };
 const removeCard=()=>{
  if(disabled||pending||page===0)return;
  if(value.template==='space-question-v1'&&value.slides.length>1)onChange({...value,slides:value.slides.filter((_,i)=>i!==page-1)});
  else if(value.template==='space-birthday-v1'||value.template==='space-universal-v1'||value.template==='space-number-v1')onChange({...value,cards:cards.filter((_,i)=>i!==page-1)});
  else return;
  changePage(Math.min(page,pages-2));
 };
 const currentCard=page>0&&(value.template==='space-universal-v1'||value.template==='space-birthday-v1'||value.template==='space-number-v1')?cards[page-1]:undefined;
 const patchCard=(change:Partial<WorkSocialCard>)=>{const next=patchVisualCard(value,page,change);if(next!==value)onChange(next);};
 const highlight=regions.find(r=>r.field===activeRegion);

 return <div className="work-social-visual-fields">
  <div className="work-social-visual-grid"><div className="work-social-visual-preview"><div className="work-social-visual-stage"><div className="work-social-canvas-wrap"><canvas ref={canvas} width={1080} height={1080} className={(value.template==='space-details-v1'||value.template==='space-archive-v1')&&!disabled?'markable':undefined} style={{cursor:disabled?'default':cursor}} aria-label={'Предпросмотр макета '+template.rubric} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerEnd} onPointerCancel={pointerEnd} onLostPointerCapture={()=>{drag.current=null;setCursor('grab');}}/>{highlight&&!disabled&&<div aria-hidden="true" className="work-social-region-highlight" style={{left:highlight.x/10.8+'%',top:highlight.y/10.8+'%',width:highlight.width/10.8+'%',height:highlight.height/10.8+'%'}}/>}{selectedPoint&&!disabled&&<button type="button" className="work-social-marker-delete" style={{left:Math.min(96,Math.max(4,selectedPoint.x/10.8))+'%',top:Math.min(96,Math.max(4,selectedPoint.y/10.8))+'%'}} title="Удалить выбранную отметку" aria-label="Удалить выбранную отметку" onClick={removeSelected}><Trash2 size={16}/></button>}</div></div>{(pages>1||series&&!disabled)&&<div className="work-social-series-navigation">
   {pages>1&&<div className="work-social-page-navigation">
    <button type="button" disabled={!page||!!pending} onClick={()=>changePage(page-1)}>← Назад</button>
    <strong aria-live="polite">{page+1}/{pages}</strong>
    <button type="button" disabled={page===pages-1||!!pending} onClick={()=>changePage(page+1)}>Далее →</button>
   </div>}
   <div className="work-social-series-actions">
    {series&&!disabled&&<button type="button" disabled={!!pending||exporting||pages>=20} onClick={addCard}><Plus size={16}/> Добавить карточку</button>}
    {series&&!disabled&&<button type="button" disabled={!!pending||exporting||page===0||(value.template==='space-question-v1'&&value.slides.length<=1)} onClick={removeCard} aria-label="Удалить карточку"><Trash2 size={16}/></button>}
    {pages>1&&showDownload&&<button type="button" className="work-social-series-export" disabled={!ready||exporting} onClick={()=>void download(true)}>{exporting?'Экспорт…':'Вся серия ZIP'}</button>}
   </div>
  </div>}<div className="work-social-inline"><small>1080 × 1080 · PNG</small>{showDownload&&<button type="button" disabled={!ready||exporting} onClick={()=>void download()}><Download size={16}/> Скачать PNG</button>}</div>{hidden.length>0&&<p role="alert" className="work-company-error">Метки за пределами кадра: {hidden.join(', ')}. Измените кадрирование или перенесите метки.</p>}</div>
  <div className="work-social-visual-controls" ref={controls} onFocusCapture={regionFromField} onPointerDownCapture={regionFromField}><div hidden={settingsOpen} className="work-social-page-fields" key={page}><strong>{template.rubric}{pages>1?' · '+(page+1)+'/'+pages:''}</strong><div className="work-social-inline work-social-visual-season"><button type="button" disabled={disabled} aria-pressed={(value.season??'normal')==='normal'} onClick={()=>onChange({...value,season:'normal'})}><Sun size={16}/> Обычный</button><button type="button" disabled={disabled} aria-pressed={value.season==='winter'} onClick={()=>onChange({...value,season:'winter'})}><Snowflake size={16}/> Зимний</button></div>
  {value.template==='space-details-v1'&&<><div className="work-social-inline work-social-visual-season" data-region="photo"><strong>Цвет меток</strong><button type="button" disabled={disabled} aria-pressed={(value.markerStyle??'dark')==='dark'} onClick={()=>onChange({...value,markerStyle:'dark'})}><span className="work-social-marker-sample dark">1</span> Тёмные</button><button type="button" disabled={disabled} aria-pressed={value.markerStyle==='light'} onClick={()=>onChange({...value,markerStyle:'light'})}><span className="work-social-marker-sample light">1</span> Светлые</button></div>{value.photo&&<PhotoCropFields crop={value.crop} disabled={disabled} onChange={crop=>onChange({...value,crop})}/>}</>}
   {currentCard?<>
    {optionalPhoto(currentCard,page,patchCard)}
    <label data-region="caption">Текст<textarea disabled={disabled} rows={4} maxLength={300} value={currentCard.caption} onChange={e=>patchCard({caption:e.target.value.replace(/[\r\n\t]/g,' ')})}/><small>{currentCard.caption.length}/300</small></label>
   </>:value.template==='space-question-v1'?page===0?<>
    <label data-region="question">Вопрос на обложке<input disabled={disabled} maxLength={180} value={value.question} onChange={e=>onChange({...value,question:e.target.value})}/><small>{(value.question).length}/180</small></label>
    {optionalPhoto(value,0,patch=>onChange({...value,...patch}))}
   </>:<>{(()=>{const slide=value.slides[page-1];const update=(patch:Partial<typeof slide>)=>onChange({...value,slides:value.slides.map((s,i)=>i===page-1?{...s,...patch}:s)});return <>
    <label data-region="caption">Подпись<textarea rows={4} disabled={disabled} maxLength={300} value={slide.text} onChange={e=>update({text:e.target.value.replace(/[\r\n\t]/g,' ')})}/><small>{slide.text.length}/300</small></label>
   </>;})()}</>:value.template==='space-universal-v1'?<>
    <label data-region="title">Название рубрики<input disabled={disabled} placeholder="Универсальная" maxLength={65} value={value.title} onChange={e=>onChange({...value,title:e.target.value.replace(/[\r\n\t]/g,' ')})}/><small>{value.title.length}/65</small></label>
    {optionalPhoto(value,0,patch=>onChange({...value,...patch}))}
    <label data-region="caption">Заголовок под фото<textarea disabled={disabled} rows={3} maxLength={120} value={value.caption} onChange={e=>onChange({...value,caption:e.target.value.replace(/[\r\n\t]/g,' ')})}/><small>{value.caption.length}/120</small></label>
   </>:value.template==='space-number-v1'?<>
    <label data-region="value">Цифра<input disabled={disabled} maxLength={14} placeholder="7,9 или 1 000" value={value.value} onChange={e=>onChange({...value,value:e.target.value})}/><small>{(value.value).length}/14</small></label>
    <label data-region="unit">Подпись<input disabled={disabled} maxLength={48} placeholder="км/с" value={value.unit} onChange={e=>onChange({...value,unit:e.target.value})}/><small>{(value.unit).length}/48</small></label>
    <label data-region="caption">Дополнительная информация (необязательно)<input disabled={disabled} maxLength={160} placeholder="Первая космическая скорость" value={value.caption} onChange={e=>onChange({...value,caption:e.target.value})}/><small>{value.caption.length}/160</small></label>
   </>:value.template==='space-details-v1'?<DetailsPhotoFields value={value} onChange={onChange} disabled={disabled} onUploadDelta={uploadDelta} moving={moving} onMoving={setMoving} onSelected={setSelected}/>:value.template==='space-then-now-v1'?<ThenNowPhotoFields page={page} value={value} onChange={onChange} disabled={disabled} onUploadDelta={uploadDelta}/>:value.template==='space-archive-v1'?<ArchivePhotoFields value={value} onChange={onChange} disabled={disabled} onUploadDelta={uploadDelta} selected={selected} onSelected={setSelected}/>:value.template==='space-guess-v1'?<GuessPhotoFields value={value} onChange={onChange} disabled={disabled} onUploadDelta={uploadDelta}/>:(value.template==='space-passport-v1'||value.template==='space-birthday-v1')?<PassportPhotoFields value={value} onChange={onChange} disabled={disabled} onUploadDelta={uploadDelta}/>:<>
    <label data-region="title">Название экспоната / темы<input disabled={disabled} maxLength={90} value={value.title} onChange={e=>onChange({...value,title:e.target.value})}/><small>{(value.title).length}/90</small></label>
    {(['detail1','detail2','detail3'] as const).map((key,i)=><label key={key} data-region={key}>Деталь {i+1}<input disabled={disabled} maxLength={130} value={value[key]} onChange={e=>onChange({...value,[key]:e.target.value})}/><small>{value[key].length}/130</small></label>)}
   </>}
   {!valid&&!disabled&&<small role="status" className="work-company-error">{value.template==='space-number-v1'?'Укажите число на обложке (до 14 знаков); заполните текстом или фото каждую дополнительную карточку.':'Заполните обязательные поля и текст или фото каждой дополнительной карточки.'}</small>}
   </div><div hidden={!settingsOpen} className="work-social-settings-panel"><WorkSocialBrandingFields organizationId={organizationId} value={value} onChange={onChange} disabled={disabled||exporting} onUploadDelta={uploadDelta} onFontsChange={updateFonts} onSettingsError={setSettingsError} onDefaults={onBrandingDefaults}/></div>
  {(settingsError||fontError)&&<p role="alert" className="work-company-error">{settingsError||fontError}</p>}{fontLoading&&!settingsError&&<small role="status">Загрузка шрифтов…</small>}
  {error&&<p role="alert" className="work-company-error">{error}</p>}</div></div>
 </div>;
}
export function SocialVisualDraftDialog({organizationId,initial,date,onApply,onClose}:{organizationId:string;initial:WorkSocialVisual;date:string;onApply:(v:WorkSocialVisual)=>void;onClose:()=>void}){
 const [settingsOpen,setSettingsOpen]=useState(false),defaults=useRef<WorkSocialBranding|null>(null);
 const [value,setValue]=useState(()=>ensurePassportRows(initial)),[uploads,setUploads]=useState(0),[dirty,setDirty]=useState(false),[ready,setReady]=useState(false);
 const [preset,setPreset]=useState(false),[presetBusy,setPresetBusy]=useState(false),[presetError,setPresetError]=useState('');
 const rubric=allVisualTemplates.find(t=>t.id===initial.template)?.rubric??'';
 const acceptDefaults=(branding:WorkSocialBranding,apply:boolean)=>{defaults.current=branding;if(apply)setValue(v=>applyVisualBranding(v,branding));};
 useEffect(()=>{if(!dirty)setValue(applyVisualBranding(ensurePassportRows(initial),defaults.current));},[initial,dirty]);
 useEffect(()=>{let active=true;void workSocialApi.template(organizationId,rubric).then(result=>{if(active)setPreset(Boolean(result.visual));}).catch(e=>{if(active)setPresetError(e instanceof Error?e.message:'Не удалось загрузить шаблон');});return()=>{active=false;};},[organizationId,rubric]);
 const togglePreset=async()=>{if(presetBusy||uploads)return;setPresetBusy(true);setPresetError('');try{if(preset){if(!window.confirm('Удалить сохранённый шаблон этой рубрики?'))return;await workSocialApi.deleteTemplate(organizationId,rubric);setPreset(false);}else{if(!validSpaceVisual(value))throw Error('Для шаблона сначала заполните все поля');await workSocialApi.saveTemplate(organizationId,rubric,value);setPreset(true);}}catch(e){setPresetError(e instanceof Error?e.message:'Не удалось сохранить шаблон');}finally{setPresetBusy(false);}};
 const [clearRevision,setClearRevision]=useState(0);
 const clear=()=>{setValue(v=>clearVisualDraft(v,defaults.current));setDirty(true);setReady(false);setSettingsOpen(false);setPresetError('');setClearRevision(n=>n+1);};
 const close=()=>{if(!dirty||window.confirm('Закрыть без сохранения изменений макета?'))onClose();};
 return <WorkCreateDialog wide title="Визуальный контент" busy={uploads>0} headerActions={<><button type="button" className="work-social-clear-button" disabled={uploads>0||presetBusy} onClick={clear}>Очистить</button><button type="button" className="work-create-close work-social-settings-button" aria-label="Настройки макетов" title="Настройки макетов" aria-pressed={settingsOpen} disabled={uploads>0} onClick={()=>setSettingsOpen(open=>!open)}><Settings2 size={20}/></button></>} onClose={close}><div className="work-social-editor work-social-visual-window"><SocialVisualFields key={clearRevision} organizationId={organizationId} value={value} date={date} settingsOpen={settingsOpen} onSettingsOpen={setSettingsOpen} onBrandingDefaults={acceptDefaults} onReady={setReady} onUploadDelta={delta=>setUploads(n=>Math.max(0,n+delta))} onChange={next=>{setValue(next);setDirty(true);}}/><div className="work-social-visual-footer">{presetError&&<small role="alert" className="work-company-error">{presetError}</small>}<button type="button" disabled={uploads>0||presetBusy||(!preset&&!ready)} onClick={()=>void togglePreset()} title={preset?'Удалить общий шаблон рубрики, не публикацию':'Сохранить общий шаблон рубрики, не публикацию'}>{preset?'Удалить шаблон':'Сохранить шаблон'}</button><button type="button" disabled={uploads>0} onClick={close}>Отмена</button><button type="button" className="work-create-button" disabled={uploads>0||!ready||!validSpaceVisual(value)} onClick={()=>{onApply(value);onClose();}}><Save size={16}/> Применить к публикации</button></div></div></WorkCreateDialog>;
}
export default function WorkSocialVisualEditor({post,organizationId,enabled,canWrite,onSaved,templateId,brand=''}:{post:WorkSocialPost;organizationId:string;enabled:boolean;canWrite:boolean;onSaved:(post:WorkSocialPost)=>void;templateId:WorkSocialVisual['template'];brand?:string}){
 const defaults=useRef<WorkSocialBranding|null>(null);
 const fresh=()=>applyVisualBranding(post.visual?.template===templateId?(canWrite&&enabled?ensurePassportRows(post.visual):post.visual):emptyVisual(templateId,brand),defaults.current);
 const [settingsOpen,setSettingsOpen]=useState(false),[clearRevision,setClearRevision]=useState(0);
 const [open,setOpen]=useState(false),[value,setValue]=useState<WorkSocialVisual>(fresh),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const acceptDefaults=(branding:WorkSocialBranding,apply:boolean)=>{defaults.current=branding;if(apply)setValue(v=>applyVisualBranding(v,branding));};
 const [baseRevision,setBaseRevision]=useState(post.revision),[dirty,setDirty]=useState(false);
 const [preset,setPreset]=useState(false),[presetBusy,setPresetBusy]=useState(false);
 const rubric=allVisualTemplates.find(t=>t.id===templateId)?.rubric??'';
 useEffect(()=>{let active=true;void workSocialApi.template(organizationId,rubric).then(result=>{if(active)setPreset(Boolean(result.visual));}).catch(()=>{});return()=>{active=false;};},[organizationId,rubric]);
 const togglePreset=async()=>{setPresetBusy(true);setError('');try{if(preset){if(!window.confirm('Удалить шаблон этой рубрики?'))return;await workSocialApi.deleteTemplate(organizationId,rubric);setPreset(false);}else{if(!validSpaceVisual(value))throw Error('Заполните все поля макета');await workSocialApi.saveTemplate(organizationId,rubric,value);setPreset(true);}}catch(e){setError(e instanceof Error?e.message:'Ошибка сохранения шаблона');}finally{setPresetBusy(false);}};
 const [photosLoading,setPhotosLoading]=useState(false);
 const [uploads,setUploads]=useState(0),[ready,setReady]=useState(false);
 const editable=canWrite&&enabled&&!photosLoading,valid=validSpaceVisual(value);
 const clear=()=>{setValue(v=>clearVisualDraft(v,defaults.current));setDirty(true);setReady(false);setSettingsOpen(false);setError('');setClearRevision(n=>n+1);};
 // Load a reusable template once for a fresh post, without resetting a just uploaded image.
 useEffect(()=>{if(!open||post.visual||dirty||!enabled)return;let active=true;void workSocialApi.template(organizationId,rubric).then(({visual})=>{if(active&&visual?.template===templateId)setValue(applyVisualBranding(ensurePassportRows(visual),defaults.current));}).catch(()=>{});return()=>{active=false;};},[open,organizationId,post.id,post.visual,dirty,enabled,rubric,templateId]);
 useEffect(()=>{if(!dirty&&(!open||post.visual)){setValue(fresh());setBaseRevision(post.revision);}},[post.visual,post.revision,dirty,templateId,brand,open]);
 useEffect(()=>{
  if(!open||dirty||!post.visual||hasPhotoPayload(post.visual))return;
  let live=true;setPhotosLoading(true);setError('');
  void workSocialApi.detail(organizationId,post.id).then(result=>{if(!live)return;if(result.post.revision!==post.revision)throw Error('Пост изменился. Обновите контент-план.');if(result.post.visual&&hasPhotoPayload(result.post.visual))setValue(applyVisualBranding(canWrite&&enabled?ensurePassportRows(result.post.visual):result.post.visual,defaults.current));else throw Error('Фотографии макета не найдены');}).catch(e=>{if(live)setError(e instanceof Error?e.message:'Не удалось загрузить фотографии');}).finally(()=>{if(live)setPhotosLoading(false);});return()=>{live=false;};
 },[open,post.id,post.revision,post.visual,organizationId,dirty,canWrite,enabled]);
 const save=async()=>{
  if(!editable||!valid||!ready||busy||uploads>0||baseRevision!==post.revision)return;
  setBusy(true);setError('');try{const result=await workSocialApi.saveVisual(organizationId,post.id,baseRevision,value);setValue(result.post.visual??value);setDirty(false);setBaseRevision(result.post.revision);onSaved(result.post);setReady(false);setOpen(false);}
  catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить макет');}finally{setBusy(false);}
 };
 return <section className="work-social-visual"><button type="button" aria-expanded={open} onClick={()=>{setSettingsOpen(false);setOpen(true);}}><ImageIcon size={16}/> {post.visual?'Визуальный контент':'Создать макет'} <ExternalLink size={15}/></button>
  {open&&<WorkCreateDialog wide title="Визуальный контент" busy={busy||uploads>0} headerActions={<>{editable&&<button type="button" className="work-social-clear-button" disabled={busy||uploads>0||presetBusy} onClick={clear}>Очистить</button>}<button type="button" className="work-create-close work-social-settings-button" aria-label="Настройки макетов" title="Настройки макетов" aria-pressed={settingsOpen} disabled={busy||uploads>0||photosLoading} onClick={()=>setSettingsOpen(open=>!open)}><Settings2 size={20}/></button></>} onClose={()=>{if(dirty&&!window.confirm('Закрыть без сохранения изменений макета?'))return;setDirty(false);setValue(fresh());setError('');setReady(false);setPhotosLoading(false);setOpen(false);}}><div className="work-social-editor work-social-visual-window">{photosLoading?<p role="status">Загружаем фотографии…</p>:<SocialVisualFields key={clearRevision} organizationId={organizationId} value={value} date={post.postDate} settingsOpen={settingsOpen} onSettingsOpen={setSettingsOpen} onBrandingDefaults={acceptDefaults} onReady={setReady} onUploadDelta={delta=>setUploads(n=>Math.max(0,n+delta))} disabled={!editable||busy} onChange={next=>{setValue(next);setDirty(true);setError('');}}/>}
   <div className="work-social-visual-footer">{error&&<small role="alert" className="work-company-error">{error}</small>}{editable&&<button type="button" disabled={busy||uploads>0||presetBusy||(!preset&&!ready)} onClick={()=>void togglePreset()} title={preset?'Удалить общий шаблон рубрики, не публикацию':'Сохранить общий шаблон рубрики, не публикацию'}>{preset?'Удалить шаблон':'Сохранить шаблон'}</button>}{dirty&&baseRevision!==post.revision&&<small role="alert">Пост изменился. Обновите контент-план.</small>}{editable&&<button type="button" className="work-create-button" disabled={!valid||!ready||busy||uploads>0||!dirty||baseRevision!==post.revision} onClick={()=>void save()}><Save size={16}/> Сохранить</button>}{editable&&<button type="button" disabled={busy||uploads>0||!dirty} onClick={()=>{setValue(fresh());setDirty(false);setBaseRevision(post.revision);setError('');}}>Сбросить</button>}</div>
   </div></WorkCreateDialog>}
 </section>;
}
