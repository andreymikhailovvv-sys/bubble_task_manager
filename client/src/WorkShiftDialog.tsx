import {useState,type FormEvent} from 'react';
import {api,type WorkWorkspace,type WorkShifts,type WorkShiftPattern,type WorkShiftException} from './lib/api';
import WorkCreateDialog from './WorkCreateDialog';
import {scheduleMemberName} from './WorkScheduleEditor';
import {addCalendarDays,dayLabel,minuteLabel} from './lib/workScheduleCalendar';
export function shiftState(shifts:WorkShifts,memberId:string,day:string){
 const p=shifts.patterns.find(p=>p.memberId===memberId),e=shifts.exceptions.find(e=>e.memberId===memberId&&e.day===day);
 if(e)return {...e,teamName:p?.teamName??''};
 if(!p||day<p.anchorDay)return {kind:'UNKNOWN',teamName:p?.teamName??'',startMinute:null,endMinute:null};
 const diff=Math.round((Date.parse(day+'T00:00Z')-Date.parse(p.anchorDay+'T00:00Z'))/86400000);
 return {...p,kind:diff%(p.workDays+p.offDays)<p.workDays?'WORK':'OFF'};
}
export const shiftLabels:Record<string,string>={WORK:'На смене',OFF:'Выходной',LEAVE:'Отпуск',SICK:'Отсутствует',UNKNOWN:'Не задан'};
const parseTime=(s:string)=>{const [h,m]=s.split(':').map(Number);return h*60+m;};
const time=(n:number|null)=>n===1440?'23:59':minuteLabel(n??660);
export default function WorkShiftDialog({organizationId,workspace,shifts,day,onClose,onSaved}:{organizationId:string;workspace:WorkWorkspace;shifts:WorkShifts;day:string;onClose:()=>void;onSaved:()=>void}){
 const first=shifts.patterns.find(p=>p.memberId===workspace.members[0]?.id);
 const [member,setMember]=useState(workspace.members[0]?.id??''),[mode,setMode]=useState<'pattern'|'exception'>('pattern');
 const [date,setDate]=useState(first?.anchorDay??day),[team,setTeam]=useState(first?.teamName??'1 смена'),[work,setWork]=useState(first?.workDays??2),[off,setOff]=useState(first?.offDays??2),[start,setStart]=useState(time(first?.startMinute??660)),[end,setEnd]=useState(time(first?.endMinute??1260)),[kind,setKind]=useState<WorkShiftException['kind']>('OFF');
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const choose=(id:string)=>{setMember(id);const p=shifts.patterns.find(p=>p.memberId===id);setTeam(p?.teamName??'1 смена');setDate(p?.anchorDay??day);setWork(p?.workDays??2);setOff(p?.offDays??2);setStart(time(p?.startMinute??660));setEnd(time(p?.endMinute??1260));};
 const switchMode=(next:typeof mode)=>{setMode(next);if(next==='pattern')choose(member);else{setDate(day);const e=shifts.exceptions.find(e=>e.memberId===member&&e.day===day);setKind(e?.kind??'OFF');setStart(time(e?.startMinute??660));setEnd(time(e?.endMinute??1260));}};
 const run=async(clear=false)=>{
  if(!member||busy)return;setBusy(true);setError('');
  try{
   if(mode==='pattern'){const value:WorkShiftPattern={memberId:member,teamName:team,anchorDay:date,workDays:work,offDays:off,startMinute:parseTime(start),endMinute:parseTime(end)};await api.saveWorkShiftPattern(organizationId,clear?{memberId:member,clear:true}:value);}
   else await api.saveWorkShiftException(organizationId,clear?{memberId:member,day:date,clear:true}:{memberId:member,day:date,kind,startMinute:kind==='WORK'?parseTime(start):null,endMinute:kind==='WORK'?parseTime(end):null});
   onSaved();onClose();
  }catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить график');}finally{setBusy(false);}
 };
 const days=Array.from({length:7},(_,i)=>addCalendarDays(day,i));
 return <WorkCreateDialog title="Рабочие смены" busy={busy} error={error} onClose={onClose}>
 <div className="work-sheet-shift-preview">{days.map(d=><div key={d}><strong>{dayLabel(d,true)}</strong><span>{shiftLabels[shiftState(shifts,member,d).kind]}</span></div>)}</div>
 <form className="work-schedule-form" onSubmit={(e:FormEvent)=>{e.preventDefault();void run();}}>
 <label className="work-schedule-field"><span>Сотрудник</span><select required value={member} onChange={e=>{choose(e.target.value);if(mode==='exception'){setDate(day);const ex=shifts.exceptions.find(x=>x.memberId===e.target.value&&x.day===day);setKind(ex?.kind??'OFF');setStart(time(ex?.startMinute??660));setEnd(time(ex?.endMinute??1260));}}}>{workspace.members.map(m=><option key={m.id} value={m.id}>{scheduleMemberName(m)}</option>)}</select></label>
 <div className="work-schedule-segment"><button type="button" aria-pressed={mode==='pattern'} onClick={()=>switchMode('pattern')}>Постоянный график</button><button type="button" aria-pressed={mode==='exception'} onClick={()=>switchMode('exception')}>Исключение / замена</button></div>
 {mode==='pattern'?<><label className="work-schedule-field"><span>Название смены</span><input maxLength={80} value={team} onChange={e=>setTeam(e.target.value)}/></label><div className="work-schedule-segment">{[[2,2],[5,2],[1,0]].map(([w,o])=><button type="button" key={w} aria-pressed={work===w&&off===o} onClick={()=>{setWork(w);setOff(o);}}>{w}/{o}</button>)}</div><div className="work-schedule-fields-2"><label className="work-schedule-field"><span>Рабочих дней</span><input type="number" min={1} max={31} value={work} onChange={e=>setWork(Number(e.target.value))}/></label><label className="work-schedule-field"><span>Выходных дней</span><input type="number" min={0} max={31} value={off} onChange={e=>setOff(Number(e.target.value))}/></label></div></>:<label className="work-schedule-field"><span>Статус</span><select value={kind} onChange={e=>setKind(e.target.value as typeof kind)}>{(['WORK','OFF','LEAVE','SICK'] as const).map(k=><option key={k} value={k}>{shiftLabels[k]}</option>)}</select></label>}
 <label className="work-schedule-field"><span>{mode==='pattern'?'Первый рабочий день цикла':'Дата исключения'}</span><input type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label>
 {(mode==='pattern'||kind==='WORK')&&<div className="work-schedule-fields-2"><label className="work-schedule-field"><span>Начало · МСК</span><input required type="time" value={start} onChange={e=>setStart(e.target.value)}/></label><label className="work-schedule-field"><span>Окончание · МСК</span><input required type="time" value={end} onChange={e=>setEnd(e.target.value)}/></label></div>}
 <p className="work-config-help">Исключение имеет приоритет над циклом. Уже записанные экскурсии не отменяются автоматически; проверьте предупреждения расписания.</p>
 <div className="work-schedule-editor-actions"><button type="button" className="work-schedule-secondary" disabled={busy||!member} onClick={()=>void run(true)}>Сбросить {mode==='pattern'?'график':'исключение'}</button><button type="submit" className="work-create-button" disabled={busy||!member}>Сохранить</button></div>
 </form></WorkCreateDialog>;
}
