import {useEffect,useRef,useState} from 'react';
import {Image as ImageIcon,Download,Save,ChevronDown,ChevronUp,Sun,Snowflake} from 'lucide-react';
import {workSocialApi,type WorkSocialPost,type WorkSocialVisual} from './lib/api';
import {emptyVisual,renderSpaceVisual,validSpaceVisual,visualTemplates} from './lib/workSocialVisual';

export function SocialVisualFields({value,onChange,disabled=false,date,showDownload=true}:{value:WorkSocialVisual;onChange:(value:WorkSocialVisual)=>void;disabled?:boolean;date:string;showDownload?:boolean}){
 const canvas=useRef<HTMLCanvasElement>(null);
 const [error,setError]=useState('');
 const template=visualTemplates.find(t=>t.id===value.template)!;
 const valid=validSpaceVisual(value);
 useEffect(()=>{if(canvas.current){try{renderSpaceVisual(canvas.current,value);setError('');}catch(e){setError(e instanceof Error?e.message:'Ошибка предпросмотра');}}},[value]);
 const download=()=>{
  if(!valid||!canvas.current)return;
  // Render the exact latest values before export, even if React has not painted yet.
  try{renderSpaceVisual(canvas.current,value);canvas.current.toBlob(blob=>{if(!blob){setError('Не удалось экспортировать PNG');return;}const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=template.id+'-'+date+'-'+(value.season??'normal')+'.png';link.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);},'image/png');}catch(e){setError(e instanceof Error?e.message:'Ошибка экспорта');}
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
   </>:<>
    <label>Название экспоната / темы<input disabled={disabled} maxLength={90} value={value.title} onChange={e=>onChange({...value,title:e.target.value})}/></label>
    {(['detail1','detail2','detail3'] as const).map((key,i)=><label key={key}>Деталь {i+1}<input disabled={disabled} maxLength={130} value={value[key]} onChange={e=>onChange({...value,[key]:e.target.value})}/><small>{value[key].length}/130</small></label>)}
   </>}
   <label>Название площадки<input disabled={disabled} maxLength={60} value={value.brand} onChange={e=>onChange({...value,brand:e.target.value})}/></label>
   {showDownload&&<button type="button" disabled={!valid} onClick={download}><Download size={16}/> Скачать PNG</button>}
  </div></div>{error&&<p role="alert" className="work-company-error">{error}</p>}
 </div>;
}
export default function WorkSocialVisualEditor({post,organizationId,enabled,canWrite,onSaved,templateId,brand=''}:{post:WorkSocialPost;organizationId:string;enabled:boolean;canWrite:boolean;onSaved:(post:WorkSocialPost)=>void;templateId:WorkSocialVisual['template'];brand?:string}){
 const fresh=()=>post.visual?.template===templateId?post.visual:emptyVisual(templateId,brand);
 const [open,setOpen]=useState(false),[value,setValue]=useState<WorkSocialVisual>(fresh),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [baseRevision,setBaseRevision]=useState(post.revision),[dirty,setDirty]=useState(false);
 const editable=canWrite&&enabled,valid=validSpaceVisual(value);
 useEffect(()=>{if(!dirty){setValue(fresh());setBaseRevision(post.revision);}},[post.visual,post.revision,dirty,templateId,brand]);
 const save=async()=>{
  if(!editable||!valid||busy||baseRevision!==post.revision)return;
  setBusy(true);setError('');try{const result=await workSocialApi.saveVisual(organizationId,post.id,baseRevision,value);setValue(result.post.visual??value);setDirty(false);setBaseRevision(result.post.revision);onSaved(result.post);}
  catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить макет');}finally{setBusy(false);}
 };
 return <section className="work-social-visual"><button type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><ImageIcon size={16}/> {post.visual?'Визуальный контент':'Создать макет'} {open?<ChevronUp size={15}/>:<ChevronDown size={15}/>}</button>
  {open&&<><SocialVisualFields value={value} date={post.postDate} disabled={!editable||busy} onChange={next=>{setValue(next);setDirty(true);setError('');}}/>
   {dirty&&baseRevision!==post.revision&&<p role="alert" className="work-company-error">Пост изменился. Обновите макет перед сохранением.</p>}
   <div className="work-social-inline">{editable&&<button type="button" className="work-create-button" disabled={!valid||busy||!dirty||baseRevision!==post.revision} onClick={()=>void save()}><Save size={16}/> Сохранить</button>}{dirty&&<button type="button" disabled={busy} onClick={()=>{setValue(fresh());setDirty(false);setBaseRevision(post.revision);setError('');}}>Сбросить</button>}</div>
   <small>{dirty?'Изменения макета не сохранены.':post.visual?'Макет сохранён в публикации.':'Заполните поля для создания изображения.'}</small></>}
  {error&&<p role="alert" className="work-company-error">{error}</p>}
 </section>;
}
