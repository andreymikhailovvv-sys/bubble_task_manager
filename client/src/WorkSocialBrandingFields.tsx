import {useEffect,useRef,useState,type ChangeEvent} from 'react';
import {Upload,Save,Trash2} from 'lucide-react';
import {workSocialApi,type WorkSocialVisual,type WorkSocialBranding} from './lib/api';
import {compressVisualLogo,SPACE_BRAND_SUGGESTION} from './lib/workSocialVisual';

export default function WorkSocialBrandingFields({organizationId,value,onChange,disabled,onUploadDelta}:{organizationId:string;value:WorkSocialVisual;onChange:(v:WorkSocialVisual)=>void;disabled:boolean;onUploadDelta?:(delta:number)=>void}){
 const [saved,setSaved]=useState<WorkSocialBranding|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const current=useRef({value,onChange});current.current={value,onChange};const live=useRef(true);
 useEffect(()=>{let active=true;live.current=true;setSaved(null);setError('');void workSocialApi.branding(organizationId).then(result=>{if(active){setSaved(result);if(result.logo&&!current.current.value.logo)current.current.onChange({...current.current.value,logo:result.logo});}}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Не удалось загрузить сохранённые настройки');});return()=>{active=false;live.current=false;};},[organizationId]);
 const patch=(data:Partial<Pick<WorkSocialVisual,'brand'|'logo'>>)=>current.current.onChange({...current.current.value,...data});
 async function upload(e:ChangeEvent<HTMLInputElement>){
  const file=e.target.files?.[0];e.target.value='';if(!file)return;
  setBusy(true);setError('');setNotice('');onUploadDelta?.(1);
  try{const logo=await compressVisualLogo(file);if(live.current)patch({logo});}catch(e){if(live.current)setError(e instanceof Error?e.message:'Не удалось загрузить логотип');}finally{onUploadDelta?.(-1);if(live.current)setBusy(false);}
 }
 async function remember(data:Partial<Pick<WorkSocialBranding,'brand'|'logo'>>){
  setBusy(true);setError('');setNotice('');onUploadDelta?.(1);
  try{const next=await workSocialApi.saveBranding(organizationId,data);if(live.current){setSaved(next);setNotice('Сохранено для всех макетов организации.');}}catch(e){if(live.current)setError(e instanceof Error?e.message:'Не удалось сохранить настройки');}finally{onUploadDelta?.(-1);if(live.current)setBusy(false);}
 }
 const unavailable=disabled||busy,suggestion=saved?.suggestion||SPACE_BRAND_SUGGESTION;
 return <section className="work-social-branding-fields">
  <strong>Оформление площадки</strong>
  <label>Название площадки<input disabled={unavailable} maxLength={60} value={value.brand} onChange={e=>patch({brand:e.target.value})}/></label>
  <small>Подсказка сервиса</small><button type="button" disabled={unavailable} onClick={()=>patch({brand:suggestion})}>{suggestion}</button>
  {saved?.brand&&saved.brand!==suggestion&&<button type="button" disabled={unavailable} onClick={()=>patch({brand:saved.brand})}>Применить сохранённую подпись: {saved.brand}</button>}
  <button type="button" disabled={unavailable||!value.brand.trim()||saved?.brand===value.brand.trim()} onClick={()=>void remember({brand:value.brand.trim()})}><Save size={15}/> Запомнить подпись</button>
  <label><span>Логотип (правый верхний угол)</span><input type="file" accept="image/png,image/jpeg,image/webp,image/avif" disabled={unavailable} onChange={e=>void upload(e)}/></label>
  {value.logo&&<div className="work-social-brand-logo"><img src={value.logo} alt="Логотип текущего макета"/><button type="button" disabled={unavailable} onClick={()=>patch({logo:undefined})}><Trash2 size={15}/> Убрать из макета</button></div>}
  {saved?.logo&&<div className="work-social-brand-logo"><img src={saved.logo} alt="Сохранённый логотип"/><button type="button" disabled={unavailable||saved.logo===value.logo} onClick={()=>patch({logo:saved.logo})}>Применить сохранённый</button></div>}
  <button type="button" disabled={unavailable||!value.logo||saved?.logo===value.logo} onClick={()=>{if(value.logo)void remember({logo:value.logo});}}><Save size={15}/> Запомнить логотип</button>
  {saved?.logo&&<button type="button" disabled={unavailable} onClick={()=>{if(window.confirm('Удалить сохранённый логотип из общих настроек? Уже созданные макеты не изменятся.'))void remember({logo:''});}}>Удалить сохранённый логотип</button>}
  <small>PNG с прозрачным фоном сохраняет прозрачность. Настройки общие для сотрудников организации.</small>
  {notice&&<small role="status">{notice}</small>}{error&&<small role="alert" className="work-company-error">{error}</small>}
 </section>;
}
