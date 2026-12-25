import {useEffect,useRef,useState,type ChangeEvent} from 'react';
import {Upload,Save,Trash2} from 'lucide-react';
import {workSocialApi,type WorkSocialVisual,type WorkSocialBranding,type WorkSocialFonts} from './lib/api';
import {compressVisualLogo,SPACE_BRAND_SUGGESTION,DEFAULT_VISUAL_LOGO_SCALE,MIN_VISUAL_LOGO_SCALE,MAX_VISUAL_LOGO_SCALE} from './lib/workSocialVisual';

import {readVisualFont} from './lib/workSocialFonts';

export default function WorkSocialBrandingFields({organizationId,value,onChange,disabled,onUploadDelta,onFontsChange,onSettingsError,onDefaults}:{organizationId:string;value:WorkSocialVisual;onChange:(v:WorkSocialVisual)=>void;disabled:boolean;onUploadDelta?:(delta:number)=>void;onFontsChange:(fonts:WorkSocialFonts)=>void;onSettingsError:(message:string)=>void;onDefaults:(branding:WorkSocialBranding,apply:boolean)=>void}){
 const [reload,setReload]=useState(0);
 const [saved,setSaved]=useState<WorkSocialBranding|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const current=useRef({value,onChange,onFontsChange,onSettingsError,onDefaults});current.current={value,onChange,onFontsChange,onSettingsError,onDefaults};const live=useRef(true);
 useEffect(()=>{let active=true;live.current=true;setSaved(null);setError('');void workSocialApi.branding(organizationId).then(result=>{if(active){setSaved(result);current.current.onFontsChange(result.fonts??{});current.current.onSettingsError('');current.current.onDefaults(result,true);}}).catch(e=>{if(active){const message=e instanceof Error?e.message:'Не удалось загрузить сохранённые настройки';setError(message);current.current.onSettingsError(message);}});return()=>{active=false;live.current=false;};},[organizationId,reload]);
 const patch=(data:Partial<Pick<WorkSocialVisual,'brand'|'logo'|'logoScale'>>)=>current.current.onChange({...current.current.value,...data});
 async function upload(e:ChangeEvent<HTMLInputElement>){
  const file=e.target.files?.[0];e.target.value='';if(!file)return;
  setBusy(true);setError('');setNotice('');onUploadDelta?.(1);
  try{const logo=await compressVisualLogo(file);if(live.current)patch({logo});}catch(e){if(live.current)setError(e instanceof Error?e.message:'Не удалось загрузить логотип');}finally{onUploadDelta?.(-1);if(live.current)setBusy(false);}
 }
 async function remember(data:Partial<Pick<WorkSocialBranding,'brand'|'logo'|'logoScale'|'fonts'>>){
  setBusy(true);setError('');setNotice('');onUploadDelta?.(1);
  try{const next=await workSocialApi.saveBranding(organizationId,data);if(live.current){setSaved(next);current.current.onDefaults(next,false);current.current.onFontsChange(next.fonts??{});current.current.onSettingsError('');if(data.logo==='')patch({logo:undefined});setNotice('Сохранено для всех макетов организации.');}}catch(e){if(live.current)setError(e instanceof Error?e.message:'Не удалось сохранить настройки');}finally{onUploadDelta?.(-1);if(live.current)setBusy(false);}
 }
 async function uploadFont(e:ChangeEvent<HTMLInputElement>,role:'regular'|'bold'){
  const file=e.target.files?.[0];e.target.value='';if(!file||!saved)return;
  setBusy(true);setError('');setNotice('');onUploadDelta?.(1);
  try{
   const font=await readVisualFont(file);
   const next=await workSocialApi.saveBranding(organizationId,{fonts:{...saved.fonts,[role]:font}});
   if(live.current){setSaved(next);current.current.onDefaults(next,false);current.current.onFontsChange(next.fonts??{});current.current.onSettingsError('');setNotice('Шрифт сохранён для всех макетов организации.');}
  }catch(e){if(live.current)setError(e instanceof Error?e.message:'Не удалось загрузить шрифт');}
  finally{onUploadDelta?.(-1);if(live.current)setBusy(false);}
 }
 function removeFont(role:'regular'|'bold'){const fonts={...saved?.fonts};delete fonts[role];void remember({fonts});}
 const unavailable=disabled||busy||!saved,suggestion=saved?.suggestion||SPACE_BRAND_SUGGESTION,logoScale=value.logoScale??DEFAULT_VISUAL_LOGO_SCALE;
 return <section className="work-social-branding-fields">
  <strong>Оформление площадки</strong>
  <label data-region="brand">Название площадки<input disabled={unavailable} maxLength={60} value={value.brand} onChange={e=>patch({brand:e.target.value})}/></label>
  <small>Подсказка сервиса</small><button type="button" disabled={unavailable} onClick={()=>patch({brand:suggestion})}>{suggestion}</button>
  {saved?.brand&&saved.brand!==suggestion&&<button type="button" disabled={unavailable} onClick={()=>patch({brand:saved.brand})}>Применить сохранённую подпись: {saved.brand}</button>}
  <button type="button" disabled={unavailable||!value.brand.trim()||saved?.brand===value.brand.trim()} onClick={()=>void remember({brand:value.brand.trim()})}><Save size={15}/> Запомнить подпись</button>
  <label data-region="logo"><span>Логотип (правый верхний угол)</span><input type="file" accept="image/png,image/jpeg,image/webp,image/avif" disabled={unavailable} onChange={e=>void upload(e)}/></label>
  {value.logo&&<div className="work-social-brand-logo"><img src={value.logo} alt="Логотип текущего макета"/><button type="button" disabled={unavailable} onClick={()=>patch({logo:undefined})}><Trash2 size={15}/> Убрать из макета</button></div>}
  {value.logo&&<><label data-region="logo">Размер логотипа · {logoScale}%<input type="range" min={MIN_VISUAL_LOGO_SCALE} max={MAX_VISUAL_LOGO_SCALE} step={1} value={logoScale} disabled={unavailable} onChange={e=>patch({logoScale:Number(e.target.value)})}/></label><button type="button" disabled={unavailable||saved?.logoScale===logoScale} onClick={()=>void remember({logoScale})}><Save size={15}/> Запомнить размер</button></>}
  {saved?.logo&&<div className="work-social-brand-logo"><img src={saved.logo} alt="Сохранённый логотип"/><button type="button" disabled={unavailable||(saved.logo===value.logo&&(saved.logoScale??DEFAULT_VISUAL_LOGO_SCALE)===logoScale)} onClick={()=>patch({logo:saved.logo,logoScale:saved.logoScale??DEFAULT_VISUAL_LOGO_SCALE})}>Применить сохранённый</button></div>}
  <button type="button" disabled={unavailable||!value.logo||saved?.logo===value.logo} onClick={()=>{if(value.logo)void remember({logo:value.logo,logoScale});}}><Save size={15}/> Запомнить логотип</button>
  {saved?.logo&&<button type="button" disabled={unavailable} onClick={()=>{if(window.confirm('Удалить логотип из общих настроек организации? При следующем открытии макетов он не будет показываться.'))void remember({logo:''});}}>Удалить сохранённый логотип</button>}
  <div className="work-social-font-settings"><strong>Шрифты всех макетов</strong><small>TTF, OTF, WOFF или WOFF2 · до 2 МБ на файл. Если полужирный не загружен, используется обычный шрифт с полужирным начертанием.</small>
   {(['regular','bold'] as const).map(role=><div key={role} className="work-social-font-row">
    <label>{role==='regular'?'Основной шрифт':'Полужирный шрифт'}<input type="file" accept=".ttf,.otf,.woff,.woff2" disabled={unavailable} onChange={e=>void uploadFont(e,role)}/></label>
    {saved?.fonts?.[role]&&<div className="work-social-inline"><small>{saved.fonts[role]?.name}</small><button type="button" aria-label="Удалить шрифт" disabled={unavailable} onClick={()=>removeFont(role)}><Trash2 size={15}/></button></div>}
   </div>)}
   {!saved?.fonts?.regular&&!saved?.fonts?.bold&&<small>Текущий шрифт: Arial</small>}
  </div>
  <small>PNG с прозрачным фоном сохраняет прозрачность. Настройки общие для сотрудников организации.</small>
  {!saved&&error&&<button type="button" disabled={busy} onClick={()=>setReload(n=>n+1)}>Повторить загрузку настроек</button>}
  {notice&&<small role="status">{notice}</small>}{error&&<small role="alert" className="work-company-error">{error}</small>}
 </section>;
}
