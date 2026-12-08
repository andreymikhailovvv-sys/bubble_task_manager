import {useEffect,useRef,useState} from 'react';
import {Image as ImageIcon,Download,Save,ChevronDown,ChevronUp} from 'lucide-react';
import {workSocialApi,type WorkSocialPost,type WorkSocialVisual} from './lib/api';
import {emptySpaceVisual,renderSpaceVisual,validSpaceVisual,spaceTemplate} from './lib/workSocialVisual';
export default function WorkSocialVisualEditor({post,organizationId,enabled,canWrite,onSaved}:{post:WorkSocialPost;organizationId:string;enabled:boolean;canWrite:boolean;onSaved:(post:WorkSocialPost)=>void}){
 const [open,setOpen]=useState(false),[value,setValue]=useState<WorkSocialVisual>(()=>post.visual??emptySpaceVisual()),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [baseRevision,setBaseRevision]=useState(post.revision),[dirty,setDirty]=useState(false);
 const canvas=useRef<HTMLCanvasElement>(null);
 const editable=canWrite&&enabled,valid=validSpaceVisual(value);
 useEffect(()=>{if(!dirty){setValue(post.visual??emptySpaceVisual());setBaseRevision(post.revision);}},[post.visual,post.revision,dirty]);
 useEffect(()=>{if(open&&canvas.current){try{renderSpaceVisual(canvas.current,value);}catch(e){setError(e instanceof Error?e.message:'Ошибка предпросмотра');}}},[open,value]);
 const patch=(key:'value'|'unit'|'caption'|'brand',text:string)=>{setDirty(true);setValue(old=>({...old,[key]:text}));setError('');};
 const save=async()=>{
  if(!editable||!valid||busy||baseRevision!==post.revision)return;
  setBusy(true);setError('');try{const result=await workSocialApi.saveVisual(organizationId,post.id,baseRevision,value);setDirty(false);setBaseRevision(result.post.revision);onSaved(result.post);}
  catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить макет');}finally{setBusy(false);}
 };
 const download=()=>{
  if(!valid||!canvas.current)return;
  canvas.current.toBlob(blob=>{if(!blob){setError('Не удалось экспортировать PNG');return;}const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='cosmos-number-'+post.postDate+'.png';link.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);},'image/png');
 };
 const toggle=()=>setOpen(v=>!v);
 return <section className="work-social-visual"><button type="button" aria-expanded={open} onClick={toggle}><ImageIcon size={16}/> {post.visual?'Визуальный контент':'Создать макет'} {open?<ChevronUp size={15}/>:<ChevronDown size={15}/>}</button>
  {open&&<><div><strong>{spaceTemplate.rubric}</strong><small> · квадрат 1080 × 1080 · PNG</small></div>
  <div className="work-social-visual-grid"><canvas ref={canvas} width={1080} height={1080} aria-label="Предпросмотр макета Космос в цифрах"/>
  <div className="work-social-visual-controls">
   <label>Цифра<input disabled={!editable||busy} maxLength={14} placeholder="7,9" value={value.value} onChange={e=>patch('value',e.target.value)}/></label>
   <label>Единица измерения<input disabled={!editable||busy} maxLength={24} placeholder="км/с" value={value.unit} onChange={e=>patch('unit',e.target.value)}/></label>
   <label>Пояснение<input disabled={!editable||busy} maxLength={160} placeholder="Первая космическая скорость" value={value.caption} onChange={e=>patch('caption',e.target.value)}/><small>{value.caption.length}/160</small></label>
   <label>Подпись / название площадки<input disabled={!editable||busy} maxLength={60} placeholder="Космос" value={value.brand} onChange={e=>patch('brand',e.target.value)}/></label>
   {dirty&&baseRevision!==post.revision&&<p role="alert" className="work-company-error">Пост изменился. Обновите макет перед сохранением.</p>}
   <div className="work-social-inline">{editable&&<button type="button" className="work-create-button" disabled={!valid||busy||!dirty||baseRevision!==post.revision} onClick={()=>void save()}><Save size={16}/> Сохранить</button>}{dirty&&<button type="button" disabled={busy} onClick={()=>{setValue(post.visual??emptySpaceVisual());setDirty(false);setBaseRevision(post.revision);setError('');}}>Сбросить</button>}<button type="button" disabled={!valid||busy} onClick={download}><Download size={16}/> Скачать PNG</button></div>
   <small>{dirty?'Изменения макета не сохранены.':post.visual?'Макет сохранён в публикации.':'Заполните поля для создания изображения.'}</small>
  </div></div></>}
  {error&&<p role="alert" className="work-company-error">{error}</p>}
 </section>;
}
