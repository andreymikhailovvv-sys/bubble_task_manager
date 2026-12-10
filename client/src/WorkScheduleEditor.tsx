import {useMemo,useState,type FormEvent,type ReactNode} from 'react';
import {CalendarDays,ChevronDown,Check,Plus,UsersRound} from 'lucide-react';
import {api,type WorkConfiguration,type WorkScheduleEvent,type WorkScheduleKind,type WorkScheduleResource,type WorkScheduleValues,type WorkScheduleRecurrence,type WorkWorkspace,type WorkFieldDefinition,type WorkDictionaryItem,type WorkScheduleGuide} from './lib/api';
import {guideChoices,parseGuideInput,formatGuideInput,guideSuggestions,pickGuide} from './lib/workGuideDirectory';
import {WorkCustomerDialog,WorkScheduleLinks} from './WorkScheduleCollaboration';
import {hasPermission} from './WorkConfigurationPanel';
import {isWorkModuleEnabled} from './WorkModuleSettings';
import WorkCreateDialog from './WorkCreateDialog';
import {WORK_CALENDAR_ZONE,calendarLocal,localToInstant,dayLabel,calendarDate,eventTime,addCalendarDays} from './lib/workScheduleCalendar';

export const scheduleStatuses={SCHEDULED:'Запланирована',HELD:'Проведена',MOVED:'Перенесена',CANCELLED:'Отменена'} as const;
export const scheduleMemberName=(member:WorkWorkspace['members'][number])=>member.name||member.username||'Сотрудник';
export const dictionaryItems=(config:WorkConfiguration,code:string)=>config.dictionaries.find(d=>d.code===code)?.items??[];
export function scheduleLabel(items:readonly WorkDictionaryItem[],id:string|null){return id?items.find(item=>item.id===id)?.label??'Архивное значение':'—';}
type Seed={day:string;minute:number;venue:string;kind:WorkScheduleKind};
type Props={organizationId:string;workspace:WorkWorkspace;configuration:WorkConfiguration;resources:WorkScheduleResource[];guides?:WorkScheduleGuide[];event?:WorkScheduleEvent;seed?:Seed;canManage:boolean;onClose:()=>void;onSaved:(day:string)=>void};
type Draft={title:string;kind:WorkScheduleKind;start:string;end:string;venue:string;resource:string;type:string;payment:string;source:string;customer:string;phone:string;planned:string;actual:string;participantDetails:string;paymentComment:string;transport:string;recorder:string;guides:string[];notes:string;custom:Record<string,string>};
function seedTime(day:string,minute:number){
 const adjusted=addCalendarDays(day,Math.floor(minute/1440)),m=minute%1440;
 return adjusted+'T'+String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
}
function initialDraft(event:WorkScheduleEvent|undefined,seed:Seed|undefined):Draft{
 const day=seed?.day??calendarDate(new Date()),minute=seed?.minute??660;
 return {title:event?.title??'',kind:event?.kind??seed?.kind??'excursion',start:event?calendarLocal(event.startsAt).slice(0,16):seedTime(day,minute),end:event?calendarLocal(event.endsAt).slice(0,16):seedTime(day,minute+60),venue:event?.venueItemId??seed?.venue??'',resource:event?.resourceId??'',type:event?.typeItemId??'',payment:event?.paymentItemId??'',source:event?.sourceItemId??'',customer:event?.customerName??'',phone:event?.customerPhone??'',planned:event?.plannedParticipants?.toString()??'',actual:event?.actualParticipants?.toString()??'',participantDetails:event?.participantDetails??'',paymentComment:event?.paymentComment??'',transport:event?.transport??'',recorder:event?.recordedByMemberId??'',guides:event?.guideMemberIds??[],notes:event?.notes??'',custom:Object.fromEntries(Object.entries(event?.customValues??{}).map(([k,v])=>[k,v===null?'':String(v)]))};
}
function Field({label,children}:{label:string;children:ReactNode}){return <label className="work-schedule-field"><span>{label}</span>{children}</label>;}
function Options({items,value}:{items:readonly WorkDictionaryItem[];value:string}){
 return <><option value="">Не выбрано</option>{value&&!items.some(item=>item.id===value)&&<option value={value}>Архивное значение</option>}{items.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}</>;
}
const errorText=(e:unknown)=>e instanceof Error?e.message:'Не удалось сохранить запись';
export default function WorkScheduleEditor({organizationId,workspace,configuration,resources,guides=[],event,seed,canManage,onClose,onSaved}:Props){
 const [initial]=useState(()=>initialDraft(event,seed));
 const [draft,setDraft]=useState(initial);
 const [addedTypes,setAddedTypes]=useState<WorkDictionaryItem[]>([]),[newType,setNewType]=useState<string|null>(null);
 const canAddType=hasPermission(workspace.organization,'catalog.manage');
 const choices=useMemo(()=>guideChoices(guides,workspace.members),[guides,workspace.members]);
 const initialGuideText=formatGuideInput(event?.guideMemberIds??[],event?.sheetText?.guideMemberIds,choices);
 const [guideInput,setGuideInput]=useState<string|null>(null),[guideFocused,setGuideFocused]=useState(false);
 const guideText=guideInput??initialGuideText;
 const parsedGuides=parseGuideInput(guideText,choices);
 const [customerId,setCustomerId]=useState(event?.customerId??null),[customerPicker,setCustomerPicker]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const [frequency,setFrequency]=useState<''|'daily'|'weekly'>('');
 const [repeatCount,setRepeatCount]=useState(2),[interval,setInterval]=useState(1);
 const [cancelScope,setCancelScope]=useState<'single'|'future'|'series'>('single');
 const [cancelOpen,setCancelOpen]=useState(false);
 const [mode,setMode]=useState<'edit'|'move'>('edit');
 const fields=configuration.fields.filter(f=>f.scope==='excursion'&&f.visible).sort((a,b)=>a.sortOrder-b.sortOrder);
 const readonly=!canManage||event?.status==='CANCELLED'||event?.status==='MOVED';
 const venues=dictionaryItems(configuration,'venues'),types=[...dictionaryItems(configuration,'excursion_types'),...addedTypes],payments=dictionaryItems(configuration,'payment_types'),sources=dictionaryItems(configuration,'booking_sources');

 const set=<K extends keyof Draft>(key:K,value:Draft[K])=>setDraft(old=>({...old,[key]:value}));
 const save=async(e:FormEvent,held=false)=>{
  e.preventDefault();if(busy||readonly)return;setError('');
  // Preserve exact seconds and original zone for unchanged historical timestamps.
  const startsAt=event&&draft.start===initial.start?event.startsAt:localToInstant(draft.start);
  const endsAt=event&&draft.end===initial.end?event.endsAt:localToInstant(draft.end);
  if(!startsAt||!endsAt||Date.parse(endsAt)<=Date.parse(startsAt)){setError('Окончание должно быть позже начала. Проверьте дату и время.');return;}
  if(event&&mode==='move'&&draft.start===initial.start&&draft.end===initial.end){setError('Укажите новое время записи.');return;}

  const values:WorkScheduleValues={title:draft.title,kind:draft.kind,startsAt,endsAt,timeZone:event?.timeZone??WORK_CALENDAR_ZONE,venueItemId:draft.venue||null,resourceId:draft.resource||null,typeItemId:draft.type||null,paymentItemId:draft.payment||null,sourceItemId:draft.source||null,customerName:draft.customer||null,customerPhone:draft.phone||null,customerId,plannedParticipants:draft.planned===''?null:Number(draft.planned),actualParticipants:draft.actual===''?null:Number(draft.actual),guideMemberIds:guideInput===null&&event?event.guideMemberIds:parsedGuides.ids,notes:draft.notes||null,participantDetails:draft.participantDetails||null,paymentComment:draft.paymentComment||null,transport:draft.transport||null,recordedByMemberId:draft.recorder||null,customValues:{}};
  for(const field of fields){
   if(draft.kind!=='excursion')continue;
   const val=draft.custom[field.id]??'';
   if(field.required&&!val.trim()&&!event?.sheetText?.['custom:'+field.id]){setError('Заполните поле «'+field.name+'».');return;}
   if(field.kind==='number'&&val!==''&&!Number.isFinite(Number(val))){setError('Проверьте число в поле «'+field.name+'».');return;}
   if(!event||val!==(initial.custom[field.id]??''))values.customValues[field.id]=val===''?null:field.kind==='number'?Number(val):val;
  }
  setBusy(true);
  try{
   if(event){
    // Send only changed fields; archived dictionary and member references remain untouched.
    const delta:Partial<WorkScheduleValues>={};
    for(const key of Object.keys(values) as (keyof WorkScheduleValues)[]){
     if(key==='customValues')continue;
     if(JSON.stringify(values[key])!==JSON.stringify(event[key]))Object.assign(delta,{[key]:values[key]});
    }
    if(Object.keys(values.customValues).length)delta.customValues=values.customValues;
    if(event.sheetText){const cleared:Record<string,null>={};for(const key of Object.keys(event.sheetText)){if(key==='time'&&(delta.startsAt||delta.endsAt||mode==='move'))cleared[key]=null;else if(key.startsWith('custom:')&&Object.prototype.hasOwnProperty.call(values.customValues,key.slice(7)))cleared[key]=null;else if(Object.prototype.hasOwnProperty.call(delta,key))cleared[key]=null;}if(Object.keys(cleared).length)delta.sheetText=cleared;}
    if(guideInput!==null){delta.guideMemberIds=parsedGuides.ids;delta.sheetText={...delta.sheetText,guideMemberIds:parsedGuides.freeText};}
    if(mode==='move')await api.moveWorkScheduleEvent(organizationId,event.id,{...delta,startsAt,endsAt,revision:event.revision});
    else await api.updateWorkScheduleEvent(organizationId,event.id,{...delta,revision:event.revision,...(held?{status:'HELD' as const}:{})});
   }else{
    const recurrence:WorkScheduleRecurrence|undefined=frequency?{frequency,count:repeatCount,interval}:undefined;
    await api.createWorkScheduleEvent(organizationId,{...values,sheetText:{guideMemberIds:parsedGuides.freeText},recordedByMemberId:values.recordedByMemberId??undefined,recurrence});
   }
   onSaved(calendarDate(startsAt));onClose();
  }catch(e){setError(errorText(e));}finally{setBusy(false);}
 };
 const cancel=async()=>{
  if(!event||busy||readonly)return;setBusy(true);setError('');
  try{await api.cancelWorkScheduleEvent(organizationId,event.id,event.revision,cancelScope);onSaved(calendarDate(event.startsAt));onClose();}
  catch(e){setError(errorText(e));}finally{setBusy(false);}
 };
 const renderCustom=(field:WorkFieldDefinition)=>{
  const value=draft.custom[field.id]??'',change=(v:string)=>setDraft(old=>({...old,custom:{...old.custom,[field.id]:v}}));
  const remembered=configuration.dictionaries.find(d=>d.code==='remembered_'+field.id);
  const options=field.kind==='list'?configuration.dictionaries.find(d=>d.id===field.dictionaryId)?.items??[]:[];
  return <Field key={field.id} label={field.name+(field.required?' *':'')}>
   {field.kind==='list'?<select value={value} required={field.required&&!event?.sheetText?.['custom:'+field.id]} onChange={e=>change(e.target.value)}><Options items={options} value={value}/></select>:
    field.kind==='employee'?<select value={value} required={field.required&&!event?.sheetText?.['custom:'+field.id]} onChange={e=>change(e.target.value)}><option value="">Не выбран</option>{value&&!workspace.members.some(m=>m.id===value)&&<option value={value}>Бывший сотрудник</option>}{workspace.members.map(m=><option key={m.id} value={m.id}>{scheduleMemberName(m)}</option>)}</select>:
    <><input list={remembered?'work-remembered-'+field.id:undefined} type={field.kind==='number'?'number':'text'} step={field.kind==='number'?'any':undefined} maxLength={4000} value={value} required={field.required&&!event?.sheetText?.['custom:'+field.id]} onChange={e=>change(e.target.value)}/>{remembered&&<datalist id={'work-remembered-'+field.id}>{remembered.items.map(item=><option key={item.id} value={item.label}/>)}</datalist>}</>}
  </Field>;
 };
 return <WorkCreateDialog title={event?(mode==='move'?'Перенести запись':draft.kind==='service_note'?'Служебная запись':'Экскурсия'):'Новая запись'} busy={busy} error={error} onClose={onClose}>
  {event&&<div className="work-schedule-detail-meta"><span className={'work-schedule-status '+event.status.toLowerCase()}>{scheduleStatuses[event.status]}</span><span>{dayLabel(calendarDate(event.startsAt))} · {eventTime(event)}</span>{event.seriesId&&<span>Серия · №{event.occurrence}</span>}</div>}
  {event?.sheetText&&Object.entries(event.sheetText).some(([,v])=>v)&&<section className="work-schedule-details"><h3>Свободный текст из таблицы</h3><p>Значения сохранены без привязки к справочникам. Выберите значение в карточке или исправьте ячейку, чтобы связать его с учётными данными.</p>{Object.entries(event.sheetText).filter(([,v])=>v).map(([k,v])=><p key={k} style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}><strong>{({guideMemberIds:'Экскурсоводы',paymentItemId:'Оплата',typeItemId:'Вид',sourceItemId:'Источник',recordedByMemberId:'Кто записал',time:'Время',title:'Название',customerPhone:'Контакт',customerName:'Заказчик',participantDetails:'Количество',paymentComment:'Служебная отметка',transport:'Транспорт',notes:'Примечания'} as Record<string,string>)[k]??configuration.fields.find(f=>'custom:'+f.id===k)?.name??'Дополнительное поле'}: </strong>{v}</p>)}</section>}
  <form className="work-schedule-form" onSubmit={event=>void save(event)}>
   <fieldset disabled={busy||readonly}>
    {!event&&<div className="work-schedule-segment" aria-label="Вид записи"><button type="button" aria-pressed={draft.kind==='excursion'} onClick={()=>set('kind','excursion')}>Экскурсия</button><button type="button" aria-pressed={draft.kind==='service_note'} onClick={()=>set('kind','service_note')}>Служебная запись</button></div>}
    <Field label="Название *"><input autoFocus={!event} required minLength={2} maxLength={240} value={draft.title} placeholder={draft.kind==='excursion'?'Например, обзорная экскурсия':'Например, инструктаж'} onChange={e=>set('title',e.target.value)}/></Field>
    <div className="work-schedule-fields-2">
     <Field label="Начало · МСК"><input type="datetime-local" required value={draft.start}  onChange={e=>set('start',e.target.value)}/></Field>
     <Field label="Окончание · МСК"><input type="datetime-local" required value={draft.end} onChange={e=>set('end',e.target.value)}/></Field>
     <Field label="Площадка"><select value={draft.venue} onChange={e=>setDraft(old=>({...old,venue:e.target.value,resource:resources.some(r=>r.id===old.resource&&(!r.venueItemId||!e.target.value||r.venueItemId===e.target.value))?old.resource:''}))}><Options items={venues} value={draft.venue}/></select></Field>
    </div>
    {draft.kind==='excursion'&&<>
     <div className="work-schedule-fields-2">
      <Field label="Вид экскурсии"><select value={draft.type} onChange={e=>{if(e.target.value==='__create__')setNewType('');else set('type',e.target.value);}}><Options items={types} value={draft.type}/>{canAddType&&<option value="__create__">+ Создать новый</option>}</select></Field>{newType!==null&&<div className="work-schedule-field"><label>Новый вид экскурсии<input maxLength={80} value={newType} onChange={e=>setNewType(e.target.value)} autoFocus/></label><div className="work-schedule-editor-actions"><button type="button" className="work-schedule-secondary" onClick={()=>setNewType(null)}>Отмена</button><button type="button" className="work-create-button" disabled={busy||newType.trim().length<2} onClick={async()=>{setBusy(true);setError('');try{const {item}=await api.createWorkExcursionType(organizationId,newType);setAddedTypes(old=>old.some(t=>t.id===item.id)||types.some(t=>t.id===item.id)?old:[...old,item]);set('type',item.id);setNewType(null);}catch(e){setError(errorText(e));}finally{setBusy(false);}}}>Создать</button></div></div>}
      <Field label="Способ оплаты"><select value={draft.payment} onChange={e=>set('payment',e.target.value)}><Options items={payments} value={draft.payment}/></select></Field>
      <Field label="Участников (план)"><input type="number" min={0} max={100000} step={1} value={draft.planned} onChange={e=>set('planned',e.target.value)} placeholder="Неизвестно"/></Field>
      <Field label="Участников (факт)"><input type="number" min={0} max={100000} step={1} value={draft.actual} onChange={e=>set('actual',e.target.value)} placeholder="Неизвестно"/></Field>
     </div>
     <Field label="Кол-во человек, класс, возраст (текст)"><input value={draft.participantDetails} maxLength={500} onChange={e=>set('participantDetails',e.target.value)}/></Field>
     <Field label="Комментарий к оплате"><textarea rows={2} maxLength={4000} value={draft.paymentComment} onChange={e=>set('paymentComment',e.target.value)}/></Field>
     <Field label="Транспорт"><input value={draft.transport} maxLength={2000} onChange={e=>set('transport',e.target.value)}/></Field>
     <Field label="Кто записал группу"><select value={draft.recorder} onChange={e=>set('recorder',e.target.value)}><option value="">Не указан</option>{draft.recorder&&!workspace.members.some(m=>m.id===draft.recorder)&&<option value={draft.recorder}>Бывший сотрудник</option>}{workspace.members.map(m=><option key={m.id} value={m.id}>{scheduleMemberName(m)}</option>)}</select></Field>
     <details className="work-schedule-details" open={event?true:undefined}><summary><UsersRound size={15}/> Экскурсоводы <span>{parsedGuides.ids.length+(parsedGuides.freeText?.split(';').length??0)||'Не назначены'}</span><ChevronDown size={15}/></summary><div className="work-schedule-form"><label className="work-schedule-field"><span>Имя экскурсовода</span><input value={guideText} placeholder="Введите имя или выберите из списка" onFocus={()=>setGuideFocused(true)} onBlur={()=>setGuideFocused(false)} onChange={e=>{setGuideInput(e.target.value);setGuideFocused(true);}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();setGuideFocused(false);}}}/></label>{guideFocused&&!readonly&&<div className="work-guide-suggestions">{guideSuggestions(guideText,choices).map(g=><button type="button" className="work-schedule-secondary" key={g.id} onMouseDown={e=>e.preventDefault()} onClick={()=>setGuideInput(pickGuide(guideText,g.label))}>{g.label}</button>)}</div>}<small>Новые имена добавляются в общий справочник организации при сохранении. Для нескольких экскурсоводов используйте точку с запятой.</small></div></details>
     <details className="work-schedule-details" open={event?true:undefined}><summary>Заказчик и источник <ChevronDown size={15}/></summary><div className="work-schedule-editor-actions">{!readonly&&<button type="button" className="work-schedule-secondary" onClick={()=>setCustomerPicker(true)}>Выбрать из базы</button>}{customerId&&<span>Связан с базой заказчиков</span>}{customerId&&!readonly&&<button type="button" className="work-schedule-text-button" onClick={()=>setCustomerId(null)}>Отвязать</button>}</div><div className="work-schedule-fields-2"><Field label="Организация / ФИО"><input value={draft.customer} maxLength={240} onChange={e=>set('customer',e.target.value)}/></Field><Field label="Контактный телефон"><input type="tel" value={draft.phone} maxLength={80} onChange={e=>set('phone',e.target.value)}/></Field><Field label="Источник записи"><select value={draft.source} onChange={e=>set('source',e.target.value)}><Options items={sources} value={draft.source}/></select></Field></div></details>
     {fields.length>0&&<div className="work-schedule-custom"><h3>Дополнительные поля</h3><div className="work-schedule-fields-2">{fields.map(renderCustom)}</div></div>}
    </>}
    <Field label="Примечание"><textarea rows={3} maxLength={20000} value={draft.notes} onChange={e=>set('notes',e.target.value)} placeholder="Пожелания группы, служебная информация…"/></Field>
    {!event&&<section className="work-schedule-details work-schedule-recurrence"><h3><CalendarDays size={15}/> Повторение</h3><Field label="Периодичность"><select value={frequency} onChange={e=>setFrequency(e.target.value as typeof frequency)}><option value="">Не повторять</option><option value="daily">Ежедневно</option><option value="weekly">Еженедельно</option></select></Field>{frequency&&<div className="work-schedule-fields-2"><Field label="Количество записей"><input type="number" required min={2} max={60} value={repeatCount} onChange={e=>setRepeatCount(Number(e.target.value))}/></Field><Field label={frequency==='daily'?'Интервал (дней)':'Интервал (недель)'}><input type="number" required min={1} max={4} value={interval} onChange={e=>setInterval(Number(e.target.value))}/></Field></div>}</section>}
   </fieldset>
   {!readonly&&<div className="work-schedule-editor-actions">
    {event?.isDraft&&<button type="button" className="work-schedule-secondary work-schedule-danger" disabled={busy} onClick={async()=>{if(!window.confirm('Удалить черновик?'))return;setBusy(true);try{await api.discardWorkSheetRecord(organizationId,event.id,event.revision);onSaved(calendarDate(event.startsAt));onClose();}catch(e){setError(errorText(e));}finally{setBusy(false);}}}>Удалить черновик</button>}{event?.status==='SCHEDULED'&&!event.isDraft&&mode==='edit'&&<><button type="button" className="work-schedule-secondary" disabled={busy} onClick={()=>{setMode('move');setCancelOpen(false);}}>Перенести</button><button type="button" className="work-schedule-secondary work-schedule-danger" disabled={busy} onClick={()=>setCancelOpen(v=>!v)}>Отменить запись</button><button type="button" className="work-schedule-secondary" disabled={busy} onClick={e=>{if(e.currentTarget.form?.reportValidity())void save(e,true);}}><Check size={16}/> Проведена</button></>}
    {mode==='move'&&<button type="button" className="work-schedule-secondary" disabled={busy} onClick={()=>{setMode('edit');setDraft(old=>({...old,start:initial.start,end:initial.end}));}}>Назад</button>}
    <button className="work-create-button" disabled={busy} type="submit">{busy?'Сохраняем…':mode==='move'?'Подтвердить перенос':event?'Сохранить':<><Plus size={16}/> Создать запись</>}</button>
   </div>}
   {cancelOpen&&!readonly&&<div className="work-schedule-cancel"><p>Отмена сохраняет запись в истории.</p>{event?.seriesId&&<Field label="Что отменить"><select value={cancelScope} onChange={e=>setCancelScope(e.target.value as typeof cancelScope)}><option value="single">Только эту запись</option><option value="future">Эту и следующие</option><option value="series">Всю серию</option></select></Field>}<button type="button" className="work-schedule-secondary work-schedule-danger" disabled={busy} onClick={()=>void cancel()}>Подтвердить отмену</button></div>}
  </form>
  {event&&!event.isDraft&&isWorkModuleEnabled(workspace.organization,'projects')&&hasPermission(workspace.organization,'projects.read')&&<WorkScheduleLinks organizationId={organizationId} event={event} canLink={!readonly&&hasPermission(workspace.organization,'projects.manage')}/>}
  {customerPicker&&<WorkCustomerDialog organizationId={organizationId} canManage={canManage} onClose={()=>setCustomerPicker(false)} onSelect={c=>{setCustomerId(c.id);setDraft(old=>({...old,customer:c.name,phone:c.phone??''}));setCustomerPicker(false);}}/>}
 </WorkCreateDialog>;
}
