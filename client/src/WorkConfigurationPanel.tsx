import {useState,type FormEvent} from 'react';
import {Plus,Pencil,Archive,ShieldCheck,BookOpen,SlidersHorizontal} from 'lucide-react';
import {api,type WorkAccess,type WorkOrganization,type WorkRole,type WorkPermission,type WorkCustomRole,type WorkConfiguration,type WorkDictionary,type WorkDictionaryItem,type WorkFieldDefinition,type WorkFieldKind} from './lib/api';
import WorkCreateDialog from './WorkCreateDialog';

const permissions:[WorkPermission,string][]=[
 ['projects.read','Просмотр доступных проектов и поручений'],
 ['projects.own.write','Выполнение своих поручений и работа с подзадачами'],
 ['projects.manage','Управление всеми проектами и поручениями'],
 ['ai.use','Общий чат с ИИ'],
 ['schedule.read','Просмотр расписания'],
 ['schedule.manage','Создание и изменение записей расписания'],
 ['storage.read','Просмотр и скачивание файлов'],
 ['storage.manage','Загрузка, изменение и удаление файлов и папок'],
 ['social.read','Просмотр контент-планов'],
 ['social.write','Подготовка публикаций и комментарии'],
 ['social.review','Редакторская проверка и согласование'],
 ['catalog.manage','Настройка справочников и полей'],
 ['tabs.manage','Настройка вкладок организации']
];
const roleTabs=[['projects','Проекты'],['team','Команда'],['schedule','Экскурсионное расписание'],['storage','Файлы'],['social','Социальные сети'],['ai','Общий чат с ИИ']] as const;
const standard:WorkRole[]=['OWNER','ADMIN','MANAGER','MEMBER','VIEWER'];
export function canManageRoles(subject:WorkAccess&{role:WorkRole}){return !subject.customRoleId&&['OWNER','ADMIN','MANAGER'].includes(subject.role);}
export function hasPermission(subject:WorkAccess&{role:WorkRole},permission:WorkPermission){
 if(subject.permissions)return subject.permissions.includes(permission);
 if(subject.customRoleId)return false;
 return ['OWNER','ADMIN','MANAGER'].includes(subject.role)||permission==='projects.read'||permission==='schedule.read'||permission==='social.read'||subject.role==='MEMBER'&&['projects.own.write','ai.use','social.write'].includes(permission);
}
export function roleValue(subject:WorkAccess&{role:WorkRole}){return subject.customRoleId?'custom:'+subject.customRoleId:subject.role;}
export function rolePayload(value:string):{role:WorkRole;customRoleId:string|null}{
 return value.startsWith('custom:')?{role:'VIEWER',customRoleId:value.slice(7)}:{role:standard.includes(value as WorkRole)?value as WorkRole:'VIEWER',customRoleId:null};
}
function errorText(error:unknown){return error instanceof Error?error.message:'Не удалось сохранить изменения';}
function normalizePermissions(keys:WorkPermission[],key:WorkPermission,checked:boolean):WorkPermission[]{
 const next=new Set(keys);
 if(checked){
   next.add(key);
   if(['projects.own.write','projects.manage'].includes(key))next.add('projects.read');
   if(key==='schedule.manage')next.add('schedule.read');
   if(key==='storage.manage')next.add('storage.read');
   if(key==='social.write'||key==='social.review')next.add('social.read');
   if(key==='social.review')next.add('social.write');
 }else{
   next.delete(key);
   if(key==='projects.read')for(const k of ['projects.own.write','projects.manage'] as const)next.delete(k);
   if(key==='schedule.read')next.delete('schedule.manage');
   if(key==='storage.read')next.delete('storage.manage');
   if(key==='social.read'){next.delete('social.write');next.delete('social.review');}
   if(key==='social.write')next.delete('social.review');
 }
 return [...next];
}
export function WorkRoleEditor({organizationId,role,onClose,onSaved}:{organizationId:string;role?:WorkCustomRole;onClose:()=>void;onSaved:(role:WorkCustomRole)=>Promise<unknown>}){
 const [name,setName]=useState(role?.name??'');
 const [keys,setKeys]=useState<WorkPermission[]>(role?.permissions??[]);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const submit=async(e:FormEvent)=>{e.preventDefault();if(busy)return;setBusy(true);setError('');
   try{
    const result=await api.saveWorkConfiguration(organizationId,role?'roles/'+encodeURIComponent(role.id):'roles',role?'PATCH':'POST',{name,permissions:keys});
    if(!result.role)throw Error('Роль не сохранена');
    await onSaved(result.role);
   }catch(e){setError(errorText(e));}finally{setBusy(false);}
 };
 return <WorkCreateDialog title={role?'Изменить роль':'Создать роль'} busy={busy} error={error} onClose={onClose}>
  <form className="work-config-form" onSubmit={submit}>
   <label>Название<input autoFocus required minLength={2} maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label>
   <div className="work-config-help">Права владельца и управление сотрудниками не передаются пользовательским ролям. Роли социальных сетей владелец назначает отдельно в самом модуле.</div>
   <strong>Вкладки сотрудника</strong><div className="work-config-checks">{roleTabs.map(([key,label])=>{const permission=('tabs.hide.'+key) as WorkPermission;return <label key={key}><input type="checkbox" checked={!keys.includes(permission)} onChange={e=>setKeys(old=>normalizePermissions(old,permission,!e.target.checked))}/><span>{label}</span></label>;})}</div><p className="work-config-help">Выключенная вкладка скрывается для всех сотрудников с этой ролью. Включение вкладки не выдаёт дополнительные права. Обзор и настройки остаются доступны.</p><strong>Права доступа</strong><div className="work-config-checks">{permissions.filter(([key])=>!key.startsWith('social.')).map(([key,label])=><label key={key}><input type="checkbox" checked={keys.includes(key)} onChange={e=>setKeys(old=>normalizePermissions(old,key,e.target.checked))}/><span>{label}</span></label>)}</div>
   {role&&<p className="work-config-help">Изменения применятся ко всем сотрудникам с этой ролью. Неиспользованные приглашения на неё будут отозваны.</p>}
   <button className="work-create-button" disabled={busy||name.trim().length<2} type="submit">{busy?'Сохраняем…':'Сохранить роль'}</button>
  </form>
 </WorkCreateDialog>;
}
type Editor={type:'dictionary';dictionary?:WorkDictionary}|{type:'item';dictionary:WorkDictionary;item?:WorkDictionaryItem}|{type:'field';field?:WorkFieldDefinition};
const fieldNames:Record<WorkFieldKind,string>={text:'Текст',number:'Число',list:'Список',employee:'Сотрудник'};
function ConfigurationEditor({id,editor,configuration,onClose,onSaved}:{id:string;editor:Editor;configuration:WorkConfiguration;onClose:()=>void;onSaved:()=>Promise<unknown>}){
 const existing=editor.type==='dictionary'?editor.dictionary:editor.type==='item'?editor.item:editor.field;
 const [name,setName]=useState(editor.type==='item'?editor.item?.label??'':editor.type==='dictionary'?editor.dictionary?.name??'':editor.field?.name??'');
 const [kind,setKind]=useState<WorkFieldKind>(editor.type==='field'?editor.field?.kind??'text':'text');
 const [dictionaryId,setDictionaryId]=useState(editor.type==='field'?editor.field?.dictionaryId??'':'');
 const [sortOrder,setSortOrder]=useState(editor.type==='item'?editor.item?.sortOrder??0:editor.type==='field'?editor.field?.sortOrder??0:0);
 const [required,setRequired]=useState(editor.type==='field'?editor.field?.required??false:false);
 const [remember,setRemember]=useState(editor.type==='field'&&!!configuration.dictionaries.find(d=>d.code==='remembered_'+editor.field?.id));
 const [visible,setVisible]=useState(editor.type==='field'?editor.field?.visible??true:true);
 const [color,setColor]=useState(editor.type==='item'?editor.item?.color??'':'');
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const submit=async(e:FormEvent)=>{e.preventDefault();if(busy)return;setBusy(true);setError('');
  try{
   const base=editor.type==='dictionary'?'dictionaries':editor.type==='item'?'dictionaries/'+encodeURIComponent(editor.dictionary.id)+'/items':'fields';
   const path=existing?base+'/'+encodeURIComponent(existing.id):base;
   const body=editor.type==='dictionary'?{name}:editor.type==='item'?{label:name,sortOrder,color:color||null}:{scope:'excursion',name,kind,dictionaryId:kind==='list'?dictionaryId:null,sortOrder,required,visible,remember:kind==='text'&&remember};
   await api.saveWorkConfiguration(id,path,existing?'PATCH':'POST',body);
   await onSaved();onClose();
  }catch(e){setError(errorText(e));}finally{setBusy(false);}
 };
 const title=(existing?'Изменить ':'Создать ')+(editor.type==='dictionary'?'справочник':editor.type==='item'?'значение':'поле');
 return <WorkCreateDialog title={title} busy={busy} error={error} onClose={onClose}><form className="work-config-form" onSubmit={submit}>
  <label>Название<input autoFocus required minLength={2} maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label>
  {editor.type==='field'&&<>
   <label>Тип поля<select disabled={!!existing} value={kind} onChange={e=>setKind(e.target.value as WorkFieldKind)}>{Object.entries(fieldNames).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
   {kind==='list'&&<label>Справочник<select required disabled={!!existing} value={dictionaryId} onChange={e=>setDictionaryId(e.target.value)}><option value="">Выберите справочник</option>{configuration.dictionaries.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}
   <div className="work-config-checks"><label><input type="checkbox" checked={visible} onChange={e=>{setVisible(e.target.checked);if(!e.target.checked)setRequired(false);}}/> Показывать поле</label><label><input type="checkbox" disabled={!visible} checked={required} onChange={e=>setRequired(e.target.checked)}/> Обязательное поле</label>{kind==='text'&&<label><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/> Запоминать введённые значения в разделе «Данные»</label>}</div>
  </>}
  {editor.type!=='dictionary'&&<label>Порядок отображения<input type="number" min={0} max={10000} required value={sortOrder} onChange={e=>setSortOrder(Number(e.target.value))}/></label>}
  {editor.type==='item'&&<label>Цвет (необязательно)<div className="work-panel-actions"><input type="color" value={color||'#8a73b8'} onChange={e=>setColor(e.target.value)}/><button type="button" className="secondary-button" onClick={()=>setColor('')}>Без цвета</button>{color||'Не выбран'}</div></label>}
  <button className="work-create-button" disabled={busy||name.trim().length<2} type="submit">{busy?'Сохраняем…':'Сохранить'}</button>
 </form></WorkCreateDialog>;
}
export default function WorkConfigurationPanel({organization,configuration,mode,onReload}:{organization:WorkOrganization;configuration:WorkConfiguration;mode:'roles'|'catalog';onReload:()=>Promise<unknown>}){
 const [roleEditor,setRoleEditor]=useState<WorkCustomRole|'new'|null>(null);
 const [editor,setEditor]=useState<Editor|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const [expanded,setExpanded]=useState<string|null>(null);
 const act=async(path:string,method:'POST'|'DELETE',message?:string)=>{
  if(busy||message&&!window.confirm(message))return;setBusy(true);setError('');
  try{await api.saveWorkConfiguration(organization.id,path,method);await onReload();}catch(e){setError(errorText(e));}finally{setBusy(false);}
 };
 const archive=(path:string)=>void act(path,'DELETE','Архивировать запись?');
 const actions=(edit:()=>void,path:string)=><div className="work-panel-actions"><button className="work-config-icon" type="button" onClick={edit} title="Изменить" aria-label="Изменить"><Pencil size={15}/></button><button className="work-config-icon" type="button" disabled={busy} onClick={()=>archive(path)} title="Архивировать" aria-label="Архивировать"><Archive size={15}/></button></div>;
 if(mode==='roles')return <section className="work-company-panel">
  <div className="work-company-panel-title"><div><h2><ShieldCheck size={18}/> Роли и права</h2><p>Системные роли остаются неизменными. Собственные роли можно назначать сотрудникам и приглашениям.</p></div><button className="work-create-button" type="button" onClick={()=>setRoleEditor('new')}><Plus size={16}/> Создать роль</button></div>
  {configuration.roles.map(role=><div className="work-config-row" key={role.id}><div><strong>{role.name}</strong><p>{role.permissions.map(key=>permissions.find(([k])=>k===key)?.[1]).filter(Boolean).join(' · ')||'Нет дополнительных прав'}</p><p>Скрытые вкладки: {roleTabs.filter(([key])=>role.permissions.includes(('tabs.hide.'+key) as WorkPermission)).map(([,label])=>label).join(', ')||'нет'}</p></div>{actions(()=>setRoleEditor(role),'roles/'+encodeURIComponent(role.id))}</div>)}
  {!configuration.roles.length&&<p>Собственных ролей пока нет.</p>}{error&&<p role="alert">{error}</p>}
  {roleEditor&&<WorkRoleEditor organizationId={organization.id} role={roleEditor==='new'?undefined:roleEditor} onClose={()=>setRoleEditor(null)} onSaved={async()=>{await onReload();setRoleEditor(null);}}/>}
 </section>;
 return <>
  <section className="work-company-panel">
   <div className="work-company-panel-title"><div><h2><BookOpen size={18}/> Справочники</h2><p>Единые списки значений организации.</p></div><button className="work-create-button" type="button" onClick={()=>setEditor({type:'dictionary'})}><Plus size={16}/> Создать справочник</button></div>
   <button className="work-create-button" disabled={busy} type="button" onClick={()=>void act('catalog-template','POST','Добавить стартовые справочники экскурсионного отдела? Существующие записи не будут изменены.')}>Добавить экскурсионный шаблон</button>
   {configuration.dictionaries.filter(d=>d.code!=='resources'&&!d.code.startsWith('remembered_')).map(d=><div className="work-config-group" key={d.id}><div className="work-config-row"><button type="button" className="work-config-open" onClick={()=>setExpanded(old=>old===d.id?null:d.id)}><strong>{d.name}</strong><small>{d.items.length} значений</small></button>{actions(()=>setEditor({type:'dictionary',dictionary:d}),'dictionaries/'+encodeURIComponent(d.id))}</div>
    {expanded===d.id&&<div className="work-config-items">{d.items.map(item=><div className="work-config-row" key={item.id}><div>{item.color&&<i className="work-config-dot" style={{background:item.color}}/>}{item.label}</div>{actions(()=>setEditor({type:'item',dictionary:d,item}),'dictionaries/'+encodeURIComponent(d.id)+'/items/'+encodeURIComponent(item.id))}</div>)}<button className="work-create-button" type="button" onClick={()=>setEditor({type:'item',dictionary:d})}><Plus size={16}/> Добавить значение</button></div>}
   </div>)}
   {!configuration.dictionaries.length&&<p>Справочники пока не созданы.</p>}
  </section>
  <section className="work-company-panel">
   <div className="work-company-panel-title"><div><h2><SlidersHorizontal size={18}/> Конструктор полей</h2><p>Поля будущей карточки экскурсии, их типы, обязательность и порядок.</p></div><button className="work-create-button" type="button" onClick={()=>setEditor({type:'field'})}><Plus size={16}/> Создать поле</button></div>
   {configuration.fields.map(field=><div className="work-config-row" key={field.id}><div><strong>{field.name}</strong><p>{fieldNames[field.kind]}{field.dictionaryId?' · '+(configuration.dictionaries.find(d=>d.id===field.dictionaryId)?.name||'Справочник'):''} · {field.required?'Обязательное':'Необязательное'} · {field.visible?'Видимое':'Скрытое'} · №{field.sortOrder}</p></div>{actions(()=>setEditor({type:'field',field}),'fields/'+encodeURIComponent(field.id))}</div>)}
   {!configuration.fields.length&&<p>Дополнительных полей пока нет.</p>}
   {error&&<p role="alert">{error}</p>}
  </section>
  {editor&&<ConfigurationEditor id={organization.id} editor={editor} configuration={configuration} onClose={()=>setEditor(null)} onSaved={onReload}/>}
 </>;
}
