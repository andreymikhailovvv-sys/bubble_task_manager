import {useEffect,useMemo,useRef,useState,type FormEvent,type CSSProperties} from 'react';
import {CalendarDays,ChevronLeft,ChevronRight,Clock,Plus,RefreshCw,Search,Settings2,Table2} from 'lucide-react';
import {api,type WorkConfiguration,type WorkScheduleEvent,type WorkScheduleKind,type WorkScheduleResource,type WorkScheduleStatus,type WorkWorkspace,type WorkShifts} from './lib/api';
import {WorkCustomerDialog,WorkScheduleNoticeDialog} from './WorkScheduleCollaboration';
import {guideChoices,formatGuideInput} from './lib/workGuideDirectory';
import WorkScheduleReport from './WorkScheduleReport';
import WorkScheduleDatePicker,{type ScheduleView} from './WorkScheduleDatePicker';
import WorkScheduleSheet from './WorkScheduleSheet';
import WorkGoogleScheduleDialog from './WorkGoogleScheduleDialog';
import WorkShiftDialog,{shiftState} from './WorkShiftDialog';
import WorkCreateDialog from './WorkCreateDialog';
import WorkScheduleEditor,{dictionaryItems,scheduleLabel,scheduleStatuses} from './WorkScheduleEditor';
import {hasPermission} from './WorkConfigurationPanel';
import {calendarDate,calendarRange,addCalendarDays,dayLabel,eventTime,layoutCalendarDay,minuteLabel} from './lib/workScheduleCalendar';
import './WorkSchedule.css';

type View=ScheduleView;
type Seed={day:string;minute:number;venue:string;kind:WorkScheduleKind};
const errorText=(e:unknown)=>e instanceof Error?e.message:'Не удалось загрузить расписание';
const ACTIVE=['SCHEDULED','HELD'] as const;
const ROW=84;
function ResourceDialog({organizationId,configuration,resource,resources,onClose,onSaved}:{organizationId:string;configuration:WorkConfiguration;resource?:WorkScheduleResource;resources:WorkScheduleResource[];onClose:()=>void;onSaved:()=>void}){
 const [edit,setEdit]=useState<WorkScheduleResource|'new'|null>(resource??null);
 const [name,setName]=useState(resource?.name??''),[venue,setVenue]=useState(resource?.venueItemId??''),[capacity,setCapacity]=useState(resource?.capacity?.toString()??'');
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const venues=dictionaryItems(configuration,'venues');
 const choose=(r:WorkScheduleResource|'new')=>{setEdit(r);setName(r==='new'?'':r.name);setVenue(r==='new'?'':r.venueItemId??'');setCapacity(r==='new'?'':r.capacity?.toString()??'');setError('');};
 const save=async(e:FormEvent)=>{e.preventDefault();if(!edit||busy)return;setBusy(true);setError('');try{
  const value={name,venueItemId:venue||null,capacity:capacity===''?null:Number(capacity)};
  if(edit==='new')await api.createWorkScheduleResource(organizationId,value);
  else await api.updateWorkScheduleResource(organizationId,edit.id,{name,capacity:value.capacity,...(value.venueItemId!==edit.venueItemId?{venueItemId:value.venueItemId}:{})});
  onSaved();onClose();
 }catch(e){setError(errorText(e));}finally{setBusy(false);}};
 return <WorkCreateDialog title={edit?(edit==='new'?'Создать ресурс':'Редактировать ресурс'):'Помещения и ресурсы'} busy={busy} error={error} onClose={onClose}>
  {!edit?<div className="work-schedule-resource-list"><p>Ресурс нельзя назначить двум группам в одно время. Площадка сама по себе может принимать несколько групп.</p>{resources.map(r=><button type="button" className="work-schedule-resource" key={r.id} onClick={()=>choose(r)}><strong>{r.name}</strong><span>{scheduleLabel(venues,r.venueItemId)} · {r.capacity?r.capacity+' чел.':'Без лимита'}</span><ChevronRight size={16}/></button>)}{!resources.length&&<p>Ресурсов пока нет.</p>}<button type="button" className="work-create-button" onClick={()=>choose('new')}><Plus size={16}/> Создать ресурс</button></div>:
  <form className="work-schedule-form" onSubmit={save}><label className="work-schedule-field"><span>Название *</span><input autoFocus required minLength={2} maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>
   <label className="work-schedule-field"><span>Площадка</span><select value={venue} onChange={e=>setVenue(e.target.value)}><option value="">Не указана</option>{venue&&!venues.some(v=>v.id===venue)&&<option value={venue}>Архивная площадка</option>}{venues.map(v=><option key={v.id} value={v.id}>{v.label}</option>)}</select></label>
   <label className="work-schedule-field"><span>Вместимость</span><input type="number" min={1} max={100000} value={capacity} placeholder="Без лимита" onChange={e=>setCapacity(e.target.value)}/></label>
   <div className="work-schedule-editor-actions"><button type="button" className="work-schedule-secondary" disabled={busy} onClick={()=>setEdit(null)}>Назад</button>{edit!=='new'&&<button type="button" className="work-schedule-secondary work-schedule-danger" disabled={busy} onClick={async()=>{if(!window.confirm('Архивировать ресурс? История записей сохранится.'))return;setBusy(true);setError('');try{await api.updateWorkScheduleResource(organizationId,edit.id,{archive:true});onSaved();onClose();}catch(e){setError(errorText(e));}finally{setBusy(false);}}}>В архив</button>}<button type="submit" className="work-create-button" disabled={busy}>Сохранить</button></div>
  </form>}
 </WorkCreateDialog>;
}
export default function WorkScheduleView({organizationId,currentUserId,workspace,configuration,onConfigurationReload}:{organizationId:string;currentUserId:string;workspace:WorkWorkspace;configuration:WorkConfiguration;onConfigurationReload:()=>Promise<unknown>}){
 const [day,setDay]=useState(()=>calendarDate(new Date())),[view,setView]=useState<View>('day');
 const [fullDay,setFullDay]=useState(false),[dateOpen,setDateOpen]=useState(false),[filtersOpen,setFiltersOpen]=useState(false),[actionsOpen,setActionsOpen]=useState(false);
 const [shifts,setShifts]=useState<WorkShifts>({patterns:[],exceptions:[]});
 const [shiftOpen,setShiftOpen]=useState(false),[googleOpen,setGoogleOpen]=useState(false);
 const canGoogle=hasPermission(workspace.organization,'schedule.manage')&&hasPermission(workspace.organization,'catalog.manage');
 const [customersOpen,setCustomersOpen]=useState(false),[noticesOpen,setNoticesOpen]=useState(false),[reportOpen,setReportOpen]=useState(false);
 const [venue,setVenue]=useState(''),[query,setQuery]=useState(''),[status,setStatus]=useState<WorkScheduleStatus|'active'|'all'>('active'),[guide,setGuide]=useState('');
 const [events,setEvents]=useState<WorkScheduleEvent[]>([]),[resources,setResources]=useState<WorkScheduleResource[]>([]);
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[more,setMore]=useState(false),[refresh,setRefresh]=useState(0),[eventRefresh,setEventRefresh]=useState(0);
 const [editor,setEditor]=useState<{event:WorkScheduleEvent}|{seed:Seed}|null>(null),[resourceOpen,setResourceOpen]=useState(false);
 const canManage=hasPermission(workspace.organization,'schedule.manage');
 const venues=dictionaryItems(configuration,'venues'),types=dictionaryItems(configuration,'excursion_types'),payments=dictionaryItems(configuration,'payment_types');
 const range=useMemo(()=>calendarRange(day,view),[day,view]);
 const viewport=useRef<HTMLDivElement>(null);
 const loadedScope=useRef('');
 const requestVenue=venue||undefined;
 const includeDrafts=view==='table';
 useEffect(()=>{
  let live=true;const scope=organizationId+'/'+range.from+'/'+range.to+'/'+(requestVenue??'')+'/'+includeDrafts;const changed=scope!==loadedScope.current;loadedScope.current=scope;setLoading(true);setError('');if(changed){setEvents([]);setMore(false);}
  void api.listWorkScheduleEvents(organizationId,range.from,range.to,requestVenue,includeDrafts).then(r=>{if(live){setEvents(r.events);setMore(r.hasMore);}}).catch(e=>{if(live)setError(errorText(e));}).finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;};
 },[organizationId,range.from,range.to,requestVenue,includeDrafts,refresh,eventRefresh]);
 useEffect(()=>{let live=true;void api.listWorkScheduleResources(organizationId).then(r=>{if(live)setResources(r.resources);}).catch(e=>{if(live)setError(errorText(e));});return()=>{live=false;};},[organizationId,refresh]);
 useEffect(()=>{if(view!=='table'&&viewport.current)viewport.current.scrollTop=0;},[view,range.from]);
 useEffect(()=>{let live=true;void api.listWorkShifts(organizationId,range.days[0],range.days[range.days.length-1]).then(r=>{if(live)setShifts(r);}).catch(e=>{if(live)setError(errorText(e));});return()=>{live=false;};},[organizationId,range.from,range.to,refresh]);
 const allGuideChoices=useMemo(()=>guideChoices(shifts.guides??[],workspace.members),[shifts.guides,workspace.members]);
 const guideNames=(e:WorkScheduleEvent)=>formatGuideInput(e.guideMemberIds,e.sheetText?.guideMemberIds,allGuideChoices);
 const needle=query.trim().toLocaleLowerCase('ru-RU');
 const filtered=useMemo(()=>events.filter(e=>(!venue||e.venueItemId===venue)&&(!e.isDraft||view==='table'&&canManage)&&(status==='all'||(status==='active'?ACTIVE.some(s=>s===e.status):e.status===status))&&(!guide||e.guideMemberIds.includes(guide))&&(!needle||[e.title,e.customerName,e.customerPhone,e.notes,...Object.values(e.sheetText??{}),guideNames(e),scheduleLabel(venues,e.venueItemId),scheduleLabel(types,e.typeItemId)].some(x=>x?.toLocaleLowerCase('ru-RU').includes(needle)))),[events,venue,view,canManage,status,guide,needle,allGuideChoices,configuration]);
 const sheetEvents=useMemo(()=>events.filter(e=>!venue||e.venueItemId===venue),[events,venue]);
 const layouts=useMemo(()=>view==='table'||view==='month'?[]:range.days.map(d=>layoutCalendarDay(filtered,d)),[range.days,filtered,view]);
 const all=layouts.flat();
 const firstHour=fullDay?0:Math.max(0,Math.min(8,...all.map(e=>Math.floor(e.start/60))));
 const lastHour=fullDay?24:Math.min(24,Math.max(21,...all.map(e=>Math.ceil(e.end/60))));
 const hours=Array.from({length:lastHour-firstHour},(_,i)=>firstHour+i);
 const conflicts=useMemo(()=>{const ids=new Set<string>();for(const day of range.days){for(const {event,start,end} of layoutCalendarDay(events,day)){if(!event.isDraft&&event.status==='SCHEDULED'&&event.kind==='excursion'&&event.guideMemberIds.some(id=>{const a=shiftState({...shifts,patterns:shifts.patterns.filter(p=>!p.inferred)},id,day);return a.kind!=='UNKNOWN'&&(a.kind!=='WORK'||start<(a.startMinute??0)||end>(a.endMinute??1440));}))ids.add(event.id);}}return ids.size;},[events,range.days,shifts]);
 const refreshAll=()=>setRefresh(r=>r+1);
 const create=(d=day,minute=660,kind:WorkScheduleKind='excursion')=>setEditor({seed:{day:d,minute,venue,kind}});
 const saved=(targetDay:string)=>{setDay(targetDay);refreshAll();void onConfigurationReload().catch(e=>setError(errorText(e)));};
 const navigate=(step:number)=>setDay(d=>view==='table'||view==='month'?new Date(Date.UTC(Number(d.slice(0,4)),Number(d.slice(5,7))-1+step,1)).toISOString().slice(0,10):addCalendarDays(d,step*(view==='day'?1:7)));
 const label=(range.days.length===1?dayLabel(range.days[0]):dayLabel(range.days[0],true)+' – '+dayLabel(range.days[range.days.length-1],true))+' · '+day.slice(0,4);
 const venueColors=['#5277a8','#8a73b8','#43867f','#b67a46','#b6668a','#568665','#9b802f','#ad7845'];
 const venueColor=(id:string|null)=>{const index=venues.findIndex(v=>v.id===id);const color=venues[index]?.color;return color&&/^#[0-9a-f]{6}$/i.test(color)?color:index>=0?venueColors[index%venueColors.length]:undefined;};
 const colorFor=(e:WorkScheduleEvent)=>venueColor(e.venueItemId)??types.find(t=>t.id===e.typeItemId)?.color??undefined;
 const [colorVenue,setColorVenue]=useState<string|null>(null),[colorBusy,setColorBusy]=useState(false);
 const venueDictionary=configuration.dictionaries.find(d=>d.code==='venues');
 const chooseVenue=(id:string)=>{setVenue(id);if(!id&&view==='table')setView('month');};
 const selectView=(mode:View)=>{if(mode!=='table'||venue)setView(mode);};
 const saveVenueColor=async(color:string)=>{const item=venues.find(v=>v.id===colorVenue);if(!venueDictionary||!colorVenue||!item||colorBusy)return;setColorBusy(true);try{await api.saveWorkConfiguration(organizationId,'dictionaries/'+venueDictionary.id+'/items/'+colorVenue,'PATCH',{label:item.label,sortOrder:item.sortOrder,color});await onConfigurationReload();setColorVenue(null);}catch(e){setError(errorText(e));}finally{setColorBusy(false);}};
 const [shiftDay,setShiftDay]=useState<string|null>(null);
 const open=(event:WorkScheduleEvent)=>setEditor({event});
 return <section className={"work-schedule"+(view==='table'?' work-schedule-table-mode':'')} aria-label="Расписание организации">
  <header className="work-schedule-top"><div><h2><CalendarDays size={22}/> Экскурсионное расписание</h2><p>Московское время · UTC+3</p></div><div className="work-schedule-top-actions"><div className="work-schedule-segment" aria-label="Вид календаря">{([{id:'day',label:'День'},{id:'week',label:'Неделя'},{id:'month',label:'Месяц'},{id:'table',label:'Таблица'}] as const).map(v=><button key={v.id} type="button" aria-pressed={view===v.id} disabled={v.id==='table'&&!venue} title={v.id==='table'&&!venue?'Выберите конкретную площадку':''} onClick={()=>selectView(v.id)}>{v.id==='table'&&<Table2 size={14}/>} {v.label}</button>)}</div>{canManage&&<button type="button" className="work-create-button" onClick={()=>create()}><Plus size={17}/> Запись</button>}<button type="button" className="work-schedule-icon" aria-label="Поиск и фильтры" title="Поиск и фильтры" aria-pressed={filtersOpen} onClick={()=>setFiltersOpen(x=>!x)}><Search size={18}/></button><button type="button" className="work-schedule-icon" aria-label="Дополнительные действия" title="Дополнительные действия" aria-pressed={actionsOpen} onClick={()=>setActionsOpen(x=>!x)}><Settings2 size={18}/></button></div></header>
  {actionsOpen&&<div className="work-schedule-top-actions work-schedule-extra-actions"><button type="button" className="work-schedule-secondary" onClick={()=>{setReportOpen(true);setActionsOpen(false);}}>Отчёты</button><button type="button" className="work-schedule-secondary" onClick={()=>{setCustomersOpen(true);setActionsOpen(false);}}>Заказчики</button><button type="button" className="work-schedule-secondary" onClick={()=>{setNoticesOpen(true);setActionsOpen(false);}}>Уведомления</button>{canManage&&<><button type="button" className="work-schedule-secondary" onClick={()=>{setShiftDay(null);setShiftOpen(true);setActionsOpen(false);}}>Смены</button>{canGoogle&&<button type="button" className="work-schedule-secondary" onClick={()=>{setGoogleOpen(true);setActionsOpen(false);}}>Google Таблицы</button>}<button type="button" className="work-schedule-secondary" onClick={()=>{create(day,660,'service_note');setActionsOpen(false);}}>Служебная запись</button></>}<button type="button" className="work-schedule-icon" aria-label="Обновить расписание" title="Обновить" onClick={refreshAll}><RefreshCw size={17}/></button></div>}
  <div className="work-schedule-toolbar">
   <div className="work-schedule-venues" aria-label="Площадки"><button type="button" aria-pressed={!venue} onClick={()=>chooseVenue('')}>Все площадки</button>{venues.map(v=><span className="work-venue-choice" data-active={venue===v.id} key={v.id}><button type="button" aria-pressed={venue===v.id} onClick={()=>chooseVenue(v.id)}><span className="work-venue-dot" style={{background:venueColor(v.id)}}/>{v.label}</button>{hasPermission(workspace.organization,'catalog.manage')&&<button type="button" className="work-venue-color" title={'Цвет площадки '+v.label} aria-label={'Цвет площадки '+v.label} onClick={()=>setColorVenue(v.id)}><Settings2 size={12}/></button>}</span>)}</div>
   <div className="work-schedule-navigation">
    <div className="work-schedule-date-control"><button className="work-schedule-icon" aria-label="Предыдущий период" type="button" onClick={()=>navigate(-1)}><ChevronLeft size={18}/></button><button className="work-schedule-secondary" type="button" onClick={()=>setDay(calendarDate(new Date()))}>Сегодня</button><button className="work-schedule-icon" aria-label="Следующий период" type="button" onClick={()=>navigate(1)}><ChevronRight size={18}/></button><button type="button" className="work-schedule-secondary" onClick={()=>setDateOpen(true)}><CalendarDays size={16}/> {label}</button></div>

   </div>
   {filtersOpen&&<div className="work-schedule-filters"><label className="work-schedule-search"><Search size={16}/><input aria-label="Поиск по расписанию" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Название, заказчик, экскурсовод…"/></label><select aria-label="Статус записи" value={status} onChange={e=>setStatus(e.target.value as typeof status)}><option value="active">Запланированные и проведённые</option><option value="all">Все записи</option>{Object.entries(scheduleStatuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><select aria-label="Экскурсовод" value={guide} onChange={e=>setGuide(e.target.value)}><option value="">Все экскурсоводы</option>{allGuideChoices.map(g=><option value={g.id} key={g.id}>{g.label}</option>)}</select><button type="button" className="work-schedule-secondary" onClick={()=>{setQuery('');setStatus('active');setGuide('');}}>Сбросить</button></div>}
  </div>
  {error&&<div role="alert" className="work-schedule-error">{error}<button type="button" className="work-schedule-secondary" onClick={refreshAll}>Повторить</button></div>}
  {conflicts>0&&<p className="work-schedule-warning">Записей с конфликтом рабочего графика: {conflicts}. Проверьте назначение экскурсоводов и смены.</p>}
  {more&&<p className="work-schedule-warning">Показано не более 2000 записей. Сузьте период или выберите площадку.</p>}
  {loading&&events.length===0?<div className="work-schedule-empty" role="status">Загружаем расписание…</div>:<>
   <div className="work-schedule-count"><span>{filtered.length} записей</span><span>{filtered.filter(e=>!e.isDraft&&e.kind==='excursion'&&e.status==='SCHEDULED').length} запланировано · {filtered.filter(e=>e.kind==='excursion'&&e.status==='HELD').length} проведено</span>{(view==='day'||view==='week')&&<button type="button" className="work-schedule-text-button" aria-pressed={fullDay} onClick={()=>setFullDay(v=>!v)}>{fullDay?'Рабочие часы':'Все 24 часа'}</button>}</div>
   {view==='table'&&venue?<WorkScheduleSheet organizationId={organizationId} currentUserId={currentUserId} workspace={workspace} configuration={configuration} events={filtered} allEvents={sheetEvents} venue={venue} days={range.days} onMonth={setDay} shifts={shifts} canManage={canManage} onShift={d=>{setShiftDay(d);setShiftOpen(true);}} onOpen={open} onCreate={(d,m)=>create(d,m)} onUpdated={(event,created)=>{void api.listWorkShifts(organizationId,range.days[0],range.days[range.days.length-1]).then(setShifts).catch(()=>{});setEvents(old=>old.some(e=>e.id===event.id)?old.map(e=>e.id===event.id?event:e):[...old,event]);if(created)setEventRefresh(n=>n+1);}}/>:view==='month'?<div className="work-month-calendar">{['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(d=><strong key={d} className="work-month-weekday">{d}</strong>)}{Array.from({length:(new Date(range.days[0]+'T00:00Z').getUTCDay()+6)%7},(_,i)=><div key={'blank'+i}/>)}{range.days.map(d=>{const entries=layoutCalendarDay(filtered,d).map(x=>x.event);return <section className="work-month-day" key={d} onClick={()=>{setDay(d);setView('day');}}><button type="button" onClick={()=>{setDay(d);setView('day');}}>{Number(d.slice(8))}</button>{entries.slice(0,4).map(e=><button type="button" className="work-month-event" key={e.id} style={{'--schedule-event-color':colorFor(e)} as CSSProperties} onClick={event=>{event.stopPropagation();open(e);}} title={[e.title,eventTime(e),scheduleLabel(venues,e.venueItemId),guideNames(e)].filter(Boolean).join(' · ')}>{eventTime(e)} · {e.title}</button>)}{entries.length>4&&<button type="button" onClick={()=>{setDay(d);setView('day');}}>Ещё {entries.length-4}</button>}</section>;})}</div>:
    <div className="work-schedule-viewport" ref={viewport}>
     <div className={'work-schedule-grid '+(view==='week'?'is-week':'is-day')} style={{gridTemplateColumns:'56px '+layouts.map(l=>'minmax('+Math.max(view==='week'?180:270,Math.max(1,...l.map(e=>e.lanes))*110)+'px,1fr)').join(' ')}}>
      <div className="work-schedule-time-heading">МСК</div>{range.days.map(d=><div className={'work-schedule-day-heading '+(d===calendarDate(new Date())?'is-today':'')} key={d}>{dayLabel(d,view==='week')}</div>)}
      <div className="work-schedule-times">{hours.map(h=><div key={h} style={{height:ROW}}>{minuteLabel(h*60)}</div>)}</div>
      {range.days.map((d,i)=><div className="work-schedule-day-column" key={d} style={{height:hours.length*ROW}}>
       {hours.flatMap(h=>[h*60,h*60+30]).map(m=><button type="button" className="work-schedule-slot" key={m} disabled={!canManage} aria-label={'Создать запись '+dayLabel(d)+' '+minuteLabel(m)} onClick={()=>create(d,m)} style={{height:ROW/2}}>{canManage&&<Plus size={14}/>}</button>)}
       {layouts[i].map(({event,start,end,lane,lanes})=><button key={event.id} type="button" className={'work-schedule-event '+event.status.toLowerCase()+' '+event.kind+((end-start)/60*ROW<48?' is-compact':'')+((end-start)/60*ROW<30?' is-tiny':'')} onClick={()=>open(event)} title={[event.title,eventTime(event),scheduleLabel(venues,event.venueItemId),event.customerName,guideNames(event)].filter(Boolean).join(' · ')} style={{top:(start/60-firstHour)*ROW+1,height:Math.max(8,(end-start)/60*ROW-2),left:'calc('+lane/lanes*100+'% + 3px)',width:'calc('+100/lanes+'% - 6px)',...(colorFor(event)?{'--schedule-event-color':colorFor(event)}:{})} as CSSProperties}>
         <span className="work-schedule-event-time"><Clock size={12}/>{eventTime(event)}{event.status!=='SCHEDULED'&&<span> · {scheduleStatuses[event.status]}</span>}</span><strong>{event.title}</strong><span className="work-schedule-event-meta">{event.kind==='service_note'?'Служебная запись':[scheduleLabel(venues,event.venueItemId),event.plannedParticipants!==null?event.plannedParticipants+' чел.':'',guideNames(event),event.customerName,event.sheetText?.paymentItemId??scheduleLabel(payments,event.paymentItemId)].filter(x=>x&&x!=='—').join(' · ')}</span>
       </button>)}
      </div>)}
     </div>
    </div>}
  </>}
  {dateOpen&&<WorkScheduleDatePicker day={day} view={view} tableAvailable={!!venue} onClose={()=>setDateOpen(false)} onSelect={(d,mode)=>{setDay(d);selectView(mode);setDateOpen(false);}}/>}
  {colorVenue&&<WorkCreateDialog title="Цвет площадки" busy={colorBusy} onClose={()=>setColorVenue(null)}><div className="work-sheet-swatches">{venueColors.map(c=><button type="button" key={c} className="work-sheet-swatch" style={{background:c,color:'#fff'}} title={c} aria-label={c} disabled={colorBusy} onClick={()=>void saveVenueColor(c)}>{venueColor(colorVenue)===c?'✓':''}</button>)}</div></WorkCreateDialog>}
  {editor&&<WorkScheduleEditor organizationId={organizationId} guides={shifts.guides??[]} workspace={workspace} configuration={configuration} resources={resources} event={'event'in editor?editor.event:undefined} seed={'seed'in editor?editor.seed:undefined} canManage={canManage} onClose={()=>setEditor(null)} onSaved={saved}/>}
  {reportOpen&&<WorkScheduleReport organizationId={organizationId} guides={shifts.guides??[]} workspace={workspace} configuration={configuration} initialDay={day} initialVenue={venue} onClose={()=>setReportOpen(false)}/>}
  {customersOpen&&<WorkCustomerDialog organizationId={organizationId} canManage={canManage} onClose={()=>setCustomersOpen(false)}/>}
  {noticesOpen&&<WorkScheduleNoticeDialog organizationId={organizationId} onClose={()=>setNoticesOpen(false)} onOpen={open}/>}
  {googleOpen&&canGoogle&&<WorkGoogleScheduleDialog organizationId={organizationId} configuration={configuration} selectedVenue={venue} month={day.slice(0,7)} onClose={()=>{setGoogleOpen(false);refreshAll();}} onChanged={refreshAll}/>}
  {shiftOpen&&canManage&&<WorkShiftDialog organizationId={organizationId} workspace={workspace} configuration={configuration} selectedVenue={venue} shifts={shifts} day={shiftDay??day} onClose={()=>{setShiftOpen(false);setShiftDay(null);}} onSaved={refreshAll}/>}
  {resourceOpen&&canManage&&<ResourceDialog organizationId={organizationId} configuration={configuration} resources={resources} onClose={()=>setResourceOpen(false)} onSaved={refreshAll}/>}
 </section>;
}
