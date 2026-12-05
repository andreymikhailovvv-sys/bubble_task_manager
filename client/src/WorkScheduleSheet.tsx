import {useMemo,useState,type FormEvent} from 'react';
import {api,type WorkScheduleEvent,type WorkScheduleValues,type WorkWorkspace,type WorkConfiguration,type WorkShifts} from './lib/api';
import WorkCreateDialog from './WorkCreateDialog';
import {dictionaryItems,scheduleMemberName,scheduleLabel,scheduleStatuses} from './WorkScheduleEditor';
import {dayLabel,minuteLabel,eventTime} from './lib/workScheduleCalendar';
import {SHEET_ROWS,defaultSheetSettings,normalizeSheetSettings,sheetSlot,sheetSlots,type SheetSettings} from './lib/workScheduleSheet';
import {shiftState,shiftLabels} from './WorkShiftDialog';
type Props={organizationId:string;workspace:WorkWorkspace;configuration:WorkConfiguration;events:WorkScheduleEvent[];days:string[];shifts:WorkShifts;canManage:boolean;onOpen:(event:WorkScheduleEvent)=>void;onCreate:(day:string,minute:number)=>void;onUpdated:()=>void};
type Row={key:string;label:string};
export default function WorkScheduleSheet({organizationId,workspace,configuration,events,days,shifts,canManage,onOpen,onCreate,onUpdated}:Props){
 const storageKey='work.schedule.sheet.v1.'+organizationId;
 const [settings,setSettings]=useState<SheetSettings>(()=>{try{return normalizeSheetSettings(JSON.parse(localStorage.getItem(storageKey)||'null'));}catch{return defaultSheetSettings;}});
 const [draft,setDraft]=useState<SheetSettings|null>(null);
 const [cell,setCell]=useState<{event:WorkScheduleEvent;row:Row;value:string}|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const payments=dictionaryItems(configuration,'payment_types'),types=dictionaryItems(configuration,'excursion_types');
 const rows:Row[]=[...SHEET_ROWS.map(([key,label])=>({key,label})),...configuration.fields.filter(f=>f.visible).map(f=>({key:'custom:'+f.id,label:f.name}))];
 const selected=rows.filter(r=>settings.rows.includes(r.key)),visibleRows=settings.rows.flatMap(key=>selected.filter(r=>r.key===key));
 const buckets=useMemo(()=>{const map=new Map<string,WorkScheduleEvent[]>();for(const e of events){const {day,minute}=sheetSlot(e),key=(day<days[0]?days[0]:day)+'/'+(day<days[0]?0:minute);const list=map.get(key)??[];list.push(e);map.set(key,list);}return map;},[events,days]);
 const slots=[...new Set([...sheetSlots(events.filter(e=>days.includes(sheetSlot(e).day)),settings),...(events.some(e=>sheetSlot(e).day<days[0])?[0]:[])])].sort((a,b)=>a-b),columns=days.map(day=>({day,count:Math.max(settings.columns,...slots.map(m=>buckets.get(day+'/'+m)?.length??0))}));
 const memberName=(id:string)=>{const m=workspace.members.find(m=>m.id===id);return m?scheduleMemberName(m):'Бывший сотрудник';};
 const raw=(e:WorkScheduleEvent,key:string):string=>key.startsWith('custom:')?String(e.customValues[key.slice(7)]??''):key==='guideMemberIds'?e.guideMemberIds.join(','):key==='participantDetails'?e.participantDetails??String(e.plannedParticipants??''):String(e[key as keyof WorkScheduleEvent]??'');
 const display=(e:WorkScheduleEvent,key:string)=>{
  const v=raw(e,key);
  if(key==='paymentItemId')return v?scheduleLabel(payments,v):'';
  if(key==='guideMemberIds')return e.guideMemberIds.map(memberName).join(', ');
  if(key==='recordedByMemberId')return v?memberName(v):'';
  if(key==='title')return e.title+(e.status==='SCHEDULED'?'':' · '+scheduleStatuses[e.status])+' · '+eventTime(e);
  if(key.startsWith('custom:')){const f=configuration.fields.find(f=>f.id===key.slice(7));if(f?.kind==='employee')return v?memberName(v):'';if(f?.kind==='list')return v?scheduleLabel(configuration.dictionaries.find(d=>d.id===f.dictionaryId)?.items??[],v):'';}
  return v;
 };
 const save=async(e:FormEvent)=>{e.preventDefault();if(!cell||busy||!canManage)return;setBusy(true);setError('');
  try{
   const {row,event,value}=cell;const delta:Partial<WorkScheduleValues>={};
   if(row.key.startsWith('custom:')){const id=row.key.slice(7),f=configuration.fields.find(f=>f.id===id);delta.customValues={[id]:value===''?null:f?.kind==='number'?Number(value):value};}
   else if(row.key==='guideMemberIds')delta.guideMemberIds=value?value.split(','):[];
   else if(row.key==='participantDetails')delta.participantDetails=value||null;
   else Object.assign(delta,{[row.key]:value||null});
   await api.updateWorkScheduleEvent(organizationId,event.id,{...delta,revision:event.revision});setCell(null);onUpdated();
  }catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить ячейку');}finally{setBusy(false);}
 };
 const edit=(event:WorkScheduleEvent,row:Row)=>{if(!canManage||event.status==='MOVED'||event.status==='CANCELLED'){onOpen(event);return;}setError('');setCell({event,row,value:raw(event,row.key)});};
 const cellField=cell?.row.key.startsWith('custom:')?configuration.fields.find(f=>f.id===cell.row.key.slice(7)):undefined;
 const options=cell?.row.key==='paymentItemId'?payments:cellField?.kind==='list'?configuration.dictionaries.find(d=>d.id===cellField.dictionaryId)?.items:undefined;
 const memberSelect=cell?.row.key==='recordedByMemberId'||cellField?.kind==='employee';
 const apply=()=>{if(!draft)return;const next=normalizeSheetSettings(draft);setSettings(next);try{localStorage.setItem(storageKey,JSON.stringify(next));}catch{/* browser storage unavailable */}setDraft(null);};
 return <div className="work-sheet">
 <div className="work-sheet-tools"><span>Месяц · {columns.length} дней · {settings.columns} колонок на день (расширяются при необходимости)</span><button type="button" className="work-schedule-secondary" onClick={()=>setDraft({...settings,rows:[...settings.rows]})}>Настроить таблицу</button></div>
 <div className="work-sheet-scroll"><table className="work-sheet-grid" style={{minWidth:230+columns.reduce((n,c)=>n+c.count*settings.width,0)}}>
 <colgroup><col style={{width:68}}/><col style={{width:162}}/>{columns.flatMap(c=>Array.from({length:c.count},(_,i)=><col key={c.day+i} style={{width:settings.width}}/>))}</colgroup>
 <thead><tr><th className="work-sheet-time" rowSpan={3}>МСК</th><th className="work-sheet-label" rowSpan={3}>Параметры</th>{columns.map(c=><th key={c.day} colSpan={c.count} className="work-sheet-date">{dayLabel(c.day)}</th>)}</tr>
 <tr>{columns.map(c=><th key={c.day} colSpan={c.count} className="work-sheet-weekday">{new Intl.DateTimeFormat('ru-RU',{weekday:'short',timeZone:'UTC'}).format(new Date(c.day+'T12:00Z'))}</th>)}</tr>
 <tr>{columns.map(c=>{const states=workspace.members.map(m=>({name:scheduleMemberName(m),...shiftState(shifts,m.id,c.day)}));const working=states.filter(s=>s.kind==='WORK'),absent=states.filter(s=>s.kind==='LEAVE'||s.kind==='SICK');return <th key={c.day} colSpan={c.count} className="work-sheet-shifts"><span>{working.length?[...new Set(working.map(s=>s.teamName).filter(Boolean))].join(', ')+' · '+working.map(s=>s.name).join(', '):'Смена не задана / нет сотрудников'}</span>{absent.length>0&&<small>Отсутствуют: {absent.map(s=>s.name+' ('+shiftLabels[s.kind]+')').join(', ')}</small>}</th>;})}</tr></thead>
 <tbody>{settings.notice&&<tr><th className="work-sheet-time"/><th className="work-sheet-label">Объявление</th><td colSpan={columns.reduce((n,c)=>n+c.count,0)}>{settings.notice}</td></tr>}
 {slots.map(minute=>{const publicRow=minute%60===30&&settings.publicRows,hasEvents=columns.some(c=>buckets.get(c.day+'/'+minute)?.length);const compact=publicRow&&!hasEvents;const block=compact?[visibleRows[0]]:visibleRows;
 return block.map((row,index)=><tr key={minute+'/'+row.key} className={(index===0?'work-sheet-block-start ':'')+(publicRow?'work-sheet-public':'')}>
 {index===0&&<th className="work-sheet-time" rowSpan={block.length}>{minuteLabel(minute)}</th>}<th className="work-sheet-label">{compact?'СБОРНАЯ экскурсия'+([990,1110].includes(minute)?' (только в выходной)':''):row.label}</th>
 {columns.flatMap(c=>Array.from({length:c.count},(_,i)=>{const event=buckets.get(c.day+'/'+minute)?.[i];const color=event&&row.key==='title'?types.find(t=>t.id===event.typeItemId)?.color:null;return <td key={c.day+i} className={(i===0?'work-sheet-day-start ':'')+(event?'has-record':'')} style={color?{boxShadow:'inset 4px 0 '+color}:undefined}>{event?<button type="button" title={display(event,row.key)} onClick={()=>edit(event,row)}>{display(event,row.key)||'·'}</button>:index===0&&canManage?<button type="button" className="work-sheet-add" aria-label={'Добавить запись '+c.day+' '+minuteLabel(minute)} onClick={()=>onCreate(c.day,minute)}>+</button>:null}</td>;}))}
 </tr>);})}</tbody></table></div>
 {draft&&<WorkCreateDialog title="Настройка таблицы" onClose={()=>setDraft(null)}><form className="work-schedule-form" onSubmit={e=>{e.preventDefault();apply();}}><div className="work-schedule-fields-2">{([['columns','Колонок на день',1,12],['width','Ширина колонки',100,320],['start','Начальный час',0,23],['end','Последний час',0,23]] as const).map(([key,label,min,max])=><label className="work-schedule-field" key={key}><span>{label}</span><input type="number" min={min} max={max} value={draft[key]} onChange={e=>setDraft(old=>old?{...old,[key]:Number(e.target.value)}:old)}/></label>)}</div><label><input type="checkbox" checked={draft.publicRows} onChange={e=>setDraft({...draft,publicRows:e.target.checked})}/> Строки сборных экскурсий</label><label className="work-schedule-field"><span>Объявление над таблицей</span><textarea maxLength={1000} value={draft.notice} onChange={e=>setDraft({...draft,notice:e.target.value})}/></label>{rows.map(r=><label key={r.key}><input type="checkbox" disabled={r.key==='title'} checked={draft.rows.includes(r.key)} onChange={e=>setDraft({...draft,rows:e.target.checked?[...draft.rows,r.key]:draft.rows.filter(k=>k!==r.key)})}/> {r.label}</label>)}<div className="work-schedule-editor-actions"><button type="button" className="work-schedule-secondary" onClick={()=>setDraft(defaultSheetSettings)}>По умолчанию</button><button type="submit" className="work-create-button">Сохранить</button></div></form></WorkCreateDialog>}
 {cell&&<WorkCreateDialog title={cell.row.label} busy={busy} error={error} onClose={()=>setCell(null)}><form className="work-schedule-form" onSubmit={save}><p>{cell.event.title} · {eventTime(cell.event)}</p>{options?<select value={cell.value} onChange={e=>setCell({...cell,value:e.target.value})}><option value="">Не выбрано</option>{options.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select>:memberSelect?<select value={cell.value} onChange={e=>setCell({...cell,value:e.target.value})}><option value="">Не выбран</option>{workspace.members.map(m=><option key={m.id} value={m.id}>{scheduleMemberName(m)}</option>)}</select>:cell.row.key==='guideMemberIds'?<div className="work-schedule-guide-list">{workspace.members.map(m=><label key={m.id}><input type="checkbox" checked={cell.value.split(',').includes(m.id)} onChange={e=>setCell({...cell,value:(e.target.checked?[...cell.value.split(',').filter(Boolean),m.id]:cell.value.split(',').filter(id=>id!==m.id)).join(',')})}/>{scheduleMemberName(m)}</label>)}</div>:<textarea autoFocus required={cell.row.key==='title'||cellField?.required} rows={3} value={cell.value} onChange={e=>setCell({...cell,value:e.target.value})}/>}<div className="work-schedule-editor-actions"><button type="button" disabled={busy} className="work-schedule-secondary" onClick={()=>{const event=cell.event;setCell(null);onOpen(event);}}>Карточка записи</button><button type="submit" disabled={busy} className="work-create-button">Сохранить</button></div></form></WorkCreateDialog>}
 </div>;
}
