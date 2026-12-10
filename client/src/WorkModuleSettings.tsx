import {useEffect,useState} from 'react';
import {type WorkModulePolicy,type WorkModuleKey,type WorkOptionalTab} from './lib/api';

export const workTabs=[{key:'projects',name:'Поручения'},{key:'team',name:'Команда'},{key:'schedule',name:'Экскурсионное расписание'},{key:'storage',name:'Файлы'},{key:'data',name:'Данные'},{key:'social',name:'Социальные сети'},{key:'ai',name:'Общий чат с ИИ'}] as const;
export const defaultWorkPolicy:WorkModulePolicy={enabledModules:['projects'],hiddenTabs:['ai']};
export function getWorkPolicy(value:Partial<WorkModulePolicy>):WorkModulePolicy{
 return {enabledModules:value.enabledModules??defaultWorkPolicy.enabledModules,hiddenTabs:value.hiddenTabs??['ai']};
}
export function isWorkModuleEnabled(value:Partial<WorkModulePolicy>,key:WorkModuleKey){
 const {enabledModules}=getWorkPolicy(value);
 return enabledModules.includes(key);
}
export function isWorkTabVisible(value:Partial<WorkModulePolicy>&{permissions?:readonly string[];socialRole?:string},key:string){
 if(key==='overview'||key==='settings')return true;
 if(key==='data')return isWorkModuleEnabled(value,'schedule')&&!getWorkPolicy(value).hiddenTabs.includes('data')&&(!value.permissions||value.permissions.includes('schedule.read'));
 if(value.permissions?.includes('tabs.hide.'+key))return false;
 if(key==='projects'&&value.permissions&&!value.permissions.includes('projects.read'))return false;
 if(key==='schedule'&&value.permissions&&!value.permissions.includes('schedule.read'))return false;
 if(key==='storage'&&value.permissions&&!value.permissions.includes('storage.read'))return false;
 if(key==='social'&&value.socialRole!=='author'&&value.socialRole!=='editor'&&value.permissions&&!value.permissions.includes('social.read'))return false;
 if(key!=='team'&&key!=='projects'&&key!=='schedule'&&key!=='storage'&&key!=='social')return false;
 return !getWorkPolicy(value).hiddenTabs.includes(key)&&(key==='team'||isWorkModuleEnabled(value,key));
}
export function isWorkChatEnabled(value:Partial<WorkModulePolicy>&{role?:string;permissions?:readonly string[]}){
 return !value.permissions?.includes('tabs.hide.ai')&&isWorkModuleEnabled(value,'ai')&&!getWorkPolicy(value).hiddenTabs.includes('ai')&&(value.permissions?.includes('ai.use')??value.role!=='VIEWER');
}
export default function WorkModuleSettings({policy,platform=false,onSave}:{policy:Partial<WorkModulePolicy>;platform?:boolean;onSave:(policy:WorkModulePolicy)=>Promise<Partial<WorkModulePolicy>>}){
 const initial=getWorkPolicy(policy);
 const [draft,setDraft]=useState<WorkModulePolicy>(initial);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const enabledKey=initial.enabledModules.join(',');
 const hiddenKey=initial.hiddenTabs.join(',');
 useEffect(()=>{setDraft(getWorkPolicy(policy));setMessage('');},[enabledKey,hiddenKey]);
 const toggleModule=(key:WorkModuleKey,checked:boolean)=>setDraft(previous=>{
   let enabled=checked?[...new Set([...previous.enabledModules,key])]:previous.enabledModules.filter(m=>m!==key);
   return {...previous,enabledModules:enabled,hiddenTabs:key==='ai'&&!checked?[...new Set([...previous.hiddenTabs,'ai' as const])]:previous.hiddenTabs};
 });
 const toggleTab=(key:WorkOptionalTab,checked:boolean)=>setDraft(previous=>({...previous,hiddenTabs:checked?previous.hiddenTabs.filter(t=>t!==key):[...new Set([...previous.hiddenTabs,key])]}));
 const save=async()=>{
   if(busy)return;
   setBusy(true);setMessage('');
   try{setDraft(getWorkPolicy(await onSave(draft)));setMessage('Настройки сохранены');}
   catch(e){setMessage(e instanceof Error?e.message:'Не удалось сохранить настройки');}
   finally{setBusy(false);}
 };
 return <section className={platform?'mt-6 border-t border-slate-700 pt-4':'work-company-panel'}>
   <h2 className="font-semibold">Модули и вкладки</h2>
   <p className="mt-2 text-sm">Обзор и настройки всегда доступны. Скрытие вкладки не удаляет данные.</p>
   {platform&&<p className="mt-2 text-xs">Отключение модуля запрещает серверный доступ. Общий чат включается отдельно от проектов.</p>}
   <div className="mt-3 grid gap-2">
     {workTabs.map(tab=>{
       const available=tab.key==='team'||(tab.key==='data'?isWorkModuleEnabled(draft,'schedule'):isWorkModuleEnabled(draft,tab.key));
       if(!platform&&!available)return null;
       return <div key={tab.key} className="work-module-row flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
         <strong className="text-sm">{tab.name}</strong>
         <div className="flex flex-wrap gap-3 text-xs">
         {platform&&tab.key!=='team'&&tab.key!=='data'&&<label className="flex items-center gap-2"><input type="checkbox" checked={available} disabled={busy} onChange={e=>toggleModule(tab.key as WorkModuleKey,e.target.checked)}/> Модуль доступен</label>}
         <label className="flex items-center gap-2"><input type="checkbox" checked={available&&!draft.hiddenTabs.includes(tab.key)} disabled={busy||!available} onChange={e=>toggleTab(tab.key,e.target.checked)}/> {tab.key==='ai'?'Показывать чат':'В меню'}</label>

         </div>
       </div>;
     })}
   </div>
   <button type="button" className={platform?'mt-3 rounded-lg bg-cyan-700 px-4 py-2 text-sm text-white':'work-create-button'} disabled={busy} onClick={()=>void save()}>{busy?'Сохраняем…':'Сохранить настройки'}</button>
   {message&&<p role="status" className="mt-2 text-sm">{message}</p>}
 </section>;
}
