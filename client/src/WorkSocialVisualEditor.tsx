import {useEffect,useRef,useState} from 'react';
import {Image as ImageIcon,Download,Save,ChevronDown,ChevronUp,Sun,Snowflake} from 'lucide-react';
import {workSocialApi,type WorkSocialPost,type WorkSocialVisual} from './lib/api';
import {emptyVisual,renderSpaceVisual,validSpaceVisual,allVisualTemplates,isPhotoTemplate,hasPhotoPayload,loadTemplateImages} from './lib/workSocialVisual';

import {DetailsPhotoFields,ThenNowPhotoFields} from './WorkSocialPhotoFields';

export function SocialVisualFields({value,onChange,disabled=false,date,showDownload=true,onUploadDelta}:{value:WorkSocialVisual;onChange:(value:WorkSocialVisual)=>void;disabled?:boolean;date:string;showDownload?:boolean;onUploadDelta?:(delta:number)=>void}){
 const canvas=useRef<HTMLCanvasElement>(null);
 const [error,setError]=useState('');
 const template=allVisualTemplates.find(t=>t.id===value.template)!;
 const valid=validSpaceVisual(value);
 const [images,setImages]=useState<Awaited<ReturnType<typeof loadTemplateImages>>>({});
 const [imageLoading,setImageLoading]=useState(false);
 const source1=value.template==='space-details-v1'?value.photo:value.template==='space-then-now-v1'?value.thenPhoto:'';
 const source2=value.template==='space-then-now-v1'?value.nowPhoto:'';
 useEffect(()=>{let live=true;setImages({});setImageLoading(true);setError('');void loadTemplateImages(value).then(result=>{if(live)setImages(result);}).catch(e=>{if(live)setError(e instanceof Error?e.message:'Ошибка фотографии');}).finally(()=>{if(live)setImageLoading(false);});return()=>{live=false;};},[value.template,source1,source2]);
 useEffect(()=>{if(canvas.current){try{renderSpaceVisual(canvas.current,value,images);}catch(e){setError(e instanceof Error?e.message:'Ошибка предпросмотра');}}},[value,images]);
 const download=async()=>{
  if(!valid||!canvas.current)return;
  // Render the exact latest values before export, even if React has not painted yet.
  try{const loaded=await loadTemplateImages(value);const target=document.createElement('canvas');renderSpaceVisual(target,value,loaded);target.toBlob(blob=>{if(!blob){setError('Не удалось экспортировать PNG');return;}const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=template.id+'-'+date+'-'+(value.season??'normal')+'.png';link.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);},'image/png');}catch(e){setError(e instanceof Error?e.message:'Ошибка экспорта');}
 };
 return <div className="work-social-visual-fields">
  <div className="work-social-inline"><strong>{template.rubric}</strong><small>1080 × 1080 · PNG</small></div>
  <div className="work-social-inline work-social-visual-season"><button type="button" disabled={disabled} aria-pressed={(value.season??'normal')==='normal'} onClick={()=>onChange({...value,season:'normal'})}><Sun size={16}/> Обычный</button><button type="button" disabled={disabled} aria-pressed={value.season==='winter'} onClick={()=>onChange({...value,season:'winter'})}><Snowflake size={16}/> Зимний</button></div>
  <div className="work-social-visual-grid"><canvas ref={canvas} width={1080} height={1080} aria-label={'Предпросмотр макета '+template.rubric}/>
  <div className="work-social-visual-controls">
   {value.template==='space-number-v1'?<>
    <label>Цифра<input disabled={disabled} maxLength={14} placeholder="7,9" value={value.value} onChange={e=>onChange({...value,value:e.target.value})}/></label>
    <label>Подпись<input disabled={disabled} maxLength={48} placeholder="км/с" value={value.unit} onChange={e=>onChange({...value,unit:e.target.value})}/></label>
    <label>Дополнительная информация<input disabled={disabled} maxLength={160} placeholder="Первая космическая скорость" value={value.caption} onChange={e=>onChange({...value,caption:e.target.value})}/><small>{value.caption.length}/160</small></label>
   </>:value.template==='space-details-v1'?<DetailsPhotoFields value={value} onChange={onChange} disabled={disabled} onUploadDelta={onUploadDelta}/>:value.template==='space-then-now-v1'?<ThenNowPhotoFields value={value} onChange={onChange} disabled={disabled} onUploadDelta={onUploadDelta}/>:<>
    <label>Название экспоната / темы<input disabled={disabled} maxLength={90} value={value.title} onChange={e=>onChange({...value,title:e.target.value})}/></label>
    {(['detail1','detail2','detail3'] as const).map((key,i)=><label key={key}>Деталь {i+1}<input disabled={disabled} maxLength={130} value={value[key]} onChange={e=>onChange({...value,[key]:e.target.value})}/><small>{value[key].length}/130</small></label>)}
   </>}
   <label>Название площадки<input disabled={disabled} maxLength={60} value={value.brand} onChange={e=>onChange({...value,brand:e.target.value})}/></label>
   {showDownload&&<button type="button" disabled={!valid||imageLoading} onClick={()=>void download()}><Download size={16}/> Скачать PNG</button>}
  </div></div>{error&&<p role="alert" className="work-company-error">{error}</p>}
 </div>;
}
export default function WorkSocialVisualEditor({post,organizationId,enabled,canWrite,onSaved,templateId,brand=''}:{post:WorkSocialPost;organizationId:string;enabled:boolean;canWrite:boolean;onSaved:(post:WorkSocialPost)=>void;templateId:WorkSocialVisual['template'];brand?:string}){
 const fresh=()=>post.visual?.template===templateId?post.visual:emptyVisual(templateId,brand);
 const [open,setOpen]=useState(false),[value,setValue]=useState<WorkSocialVisual>(fresh),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [baseRevision,setBaseRevision]=useState(post.revision),[dirty,setDirty]=useState(false);
 const [photosLoading,setPhotosLoading]=useState(false);
 const [uploads,setUploads]=useState(0);
 const editable=canWrite&&enabled&&!photosLoading,valid=validSpaceVisual(value);
 useEffect(()=>{if(!dirty){setValue(fresh());setBaseRevision(post.revision);}},[post.visual,post.revision,dirty,templateId,brand]);
 useEffect(()=>{
  if(!open||dirty||!post.visual||!isPhotoTemplate(post.visual)||hasPhotoPayload(post.visual))return;
  let live=true;setPhotosLoading(true);setError('');
  void workSocialApi.detail(organizationId,post.id).then(result=>{if(!live)return;if(result.post.revision!==post.revision)throw Error('Пост изменился. Обновите контент-план.');if(result.post.visual&&hasPhotoPayload(result.post.visual))setValue(result.post.visual);else throw Error('Фотографии макета не найдены');}).catch(e=>{if(live)setError(e instanceof Error?e.message:'Не удалось загрузить фотографии');}).finally(()=>{if(live)setPhotosLoading(false);});return()=>{live=false;};
 },[open,post.id,post.revision,post.visual,organizationId,dirty]);
 const save=async()=>{
  if(!editable||!valid||busy||uploads>0||baseRevision!==post.revision)return;
  setBusy(true);setError('');try{const result=await workSocialApi.saveVisual(organizationId,post.id,baseRevision,value);setValue(result.post.visual??value);setDirty(false);setBaseRevision(result.post.revision);onSaved(result.post);}
  catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить макет');}finally{setBusy(false);}
 };
 return <section className="work-social-visual"><button type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><ImageIcon size={16}/> {post.visual?'Визуальный контент':'Создать макет'} {open?<ChevronUp size={15}/>:<ChevronDown size={15}/>}</button>
  {open&&(photosLoading?<p role="status">Загружаем фотографии…</p>:<><SocialVisualFields value={value} date={post.postDate} onUploadDelta={delta=>setUploads(n=>Math.max(0,n+delta))} disabled={!editable||busy} onChange={next=>{setValue(next);setDirty(true);setError('');}}/>
   {dirty&&baseRevision!==post.revision&&<p role="alert" className="work-company-error">Пост изменился. Обновите макет перед сохранением.</p>}
   <div className="work-social-inline">{editable&&<button type="button" className="work-create-button" disabled={!valid||busy||uploads>0||!dirty||baseRevision!==post.revision} onClick={()=>void save()}><Save size={16}/> Сохранить</button>}{dirty&&<button type="button" disabled={busy} onClick={()=>{setValue(fresh());setDirty(false);setBaseRevision(post.revision);setError('');}}>Сбросить</button>}</div>
   <small>{dirty?'Изменения макета не сохранены.':post.visual?'Макет сохранён в публикации.':'Заполните поля для создания изображения.'}</small></>)}
  {error&&<p role="alert" className="work-company-error">{error}</p>}
 </section>;
}
