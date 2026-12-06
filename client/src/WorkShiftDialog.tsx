import {useState,useEffect,type FormEvent} from 'react';
import {api,type WorkWorkspace,type WorkShifts,type WorkShiftPattern,type WorkConfiguration,type WorkShiftException} from './lib/api';
import WorkCreateDialog from './WorkCreateDialog';
import {dictionaryItems,scheduleMemberName} from './WorkScheduleEditor';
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

export default function WorkShiftDialog({organizationId,workspace,configuration,selectedVenue,shifts,day,onClose,onSaved}:{organizationId:string;workspace:WorkWorkspace;configuration:WorkConfiguration;selectedVenue:string;shifts:WorkShifts;day:string;onClose:()=>void;onSaved:()=>void}){
 const venues=dictionaryItems(configuration,'venues');
 const [venue,setVenue]=useState(selectedVenue),[data,setData]=useState(shifts),[team,setTeam]=useState('1 смена'),[mode,setMode]=useState<'pattern'|'exception'>('pattern');
 const [selected,setSelected]=useState<string[]>([]),[member,setMember]=useState(''),[name,setName]=useState(''),[link,setLink]=useState('');
 const [date,setDate]=useState(day),[work,setWork]=useState(2),[off,setOff]=useState(2),[start,setStart]=useState('11:00'),[end,setEnd]=useState('21:00'),[kind,setKind]=useState<WorkShiftException['kind']>('OFF');
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const roster=(data.guides??[]).filter(g=>g.venueItemId===venue);
 const key=(g:typeof roster[number])=>g.memberId??'guide:'+g.id;
 useEffect(()=>{const ps=data.patterns.filter(p=>p.venueItemId===venue&&p.teamName===team);const p=ps[0];setSelected(ps.map(p=>p.memberId));setDate(p?.anchorDay??(team==='2 смена'?addCalendarDays(day,2):day));setWork(p?.workDays??2);setOff(p?.offDays||2);setStart(time(p?.startMinute??660));setEnd(time(p?.endMinute??1260));setMember('');},[venue,team,data,day]);
 const reload=async()=>{setData(await api.listWorkShifts(organizationId,day,addCalendarDays(day,6)));onSaved();};
 const add=async()=>{if(!venue||!name.trim()||busy)return;setBusy(true);setError('');try{await api.addWorkScheduleGuide(organizationId,{venueItemId:venue,name,memberId:link||undefined});setName('');setLink('');await reload();}catch(e){setError(e instanceof Error?e.message:'Ошибка');}finally{setBusy(false);}};
 const run=async(clear=false)=>{if(!venue||busy)return;setBusy(true);setError('');try{if(mode==='pattern'){const value:Omit<WorkShiftPattern,'memberId'>&{venueItemId:string;memberIds:string[]}={venueItemId:venue,memberIds:clear?[]:selected,teamName:team,anchorDay:date,workDays:work,offDays:off,startMinute:parseTime(start),endMinute:parseTime(end)};await api.saveWorkShiftTeam(organizationId,value);}else{if(!member)return;await api.saveWorkShiftException(organizationId,clear?{memberId:member,day:date,clear:true}:{memberId:member,day:date,kind,startMinute:kind==='WORK'?parseTime(start):null,endMinute:kind==='WORK'?parseTime(end):null});}await reload();onClose();}catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить график');}finally{setBusy(false);}};
 return <WorkCreateDialog title="Смены по площадкам" busy={busy} error={error} onClose={onClose}>
 <div className="work-schedule-form"><label className="work-schedule-field"><span>Площадка *</span><select required value={venue} onChange={e=>setVenue(e.target.value)}><option value="">Выберите площадку</option>{venues.map(v=><option key={v.id} value={v.id}>{v.label}</option>)}</select></label>
 {!venue?<p>Сначала выберите площадку.</p>:<><h3>Экскурсоводы площадки</h3><div className="work-schedule-fields-2"><input aria-label="Имя нового экскурсовода" value={name} onChange={e=>setName(e.target.value)} placeholder="Имя экскурсовода"/><select aria-label="Связать с сотрудником" value={link} onChange={e=>{setLink(e.target.value);const m=workspace.members.find(m=>m.id===e.target.value);if(m)setName(scheduleMemberName(m));}}><option value="">Без аккаунта</option>{workspace.members.map(m=><option value={m.id} key={m.id}>{scheduleMemberName(m)}</option>)}</select></div><button type="button" className="work-schedule-secondary" disabled={!name.trim()||busy} onClick={()=>void add()}>+ Добавить экскурсовода</button>
 <div className="work-schedule-segment"><button type="button" aria-pressed={mode==='pattern'} onClick={()=>setMode('pattern')}>Смены</button><button type="button" aria-pressed={mode==='exception'} onClick={()=>{setMode('exception');setDate(day);}}>Исключения</button></div>
 <form className="work-schedule-form" onSubmit={(e:FormEvent)=>{e.preventDefault();void run();}}>
 {mode==='pattern'?<><div className="work-schedule-segment">{['1 смена','2 смена'].map(t=><button type="button" key={t} aria-pressed={team===t} onClick={()=>setTeam(t)}>{t}</button>)}</div><div className="work-schedule-segment">{[[2,2],[5,2]].map(([w,o])=><button type="button" key={w} aria-pressed={work===w&&off===o} onClick={()=>{setWork(w);setOff(o);}}>{w}/{o}</button>)}</div><strong>Состав смены</strong>{roster.map(g=>{const id=key(g),p=data.patterns.find(p=>p.memberId===id);return <label key={g.id}><input type="checkbox" checked={selected.includes(id)} onChange={e=>setSelected(old=>e.target.checked?[...new Set([...old,id])]:old.filter(x=>x!==id))}/> {g.name}{p&&p.teamName!==team?' · '+p.teamName:''}</label>;})}{!roster.length&&<p>Добавьте экскурсоводов или внесите их в таблицу.</p>}</>:<><label className="work-schedule-field"><span>Экскурсовод</span><select value={member} required onChange={e=>setMember(e.target.value)}><option value="">Выберите</option>{roster.map(g=><option value={key(g)} key={g.id}>{g.name}</option>)}</select></label><label className="work-schedule-field"><span>Статус</span><select value={kind} onChange={e=>setKind(e.target.value as typeof kind)}>{(['WORK','OFF','LEAVE','SICK'] as const).map(k=><option key={k} value={k}>{shiftLabels[k]}</option>)}</select></label></>}
 <label className="work-schedule-field"><span>{mode==='pattern'?'Первый рабочий день цикла':'Дата исключения'}</span><input type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label>
 {(mode==='pattern'||kind==='WORK')&&<div className="work-schedule-fields-2"><label className="work-schedule-field"><span>Начало · МСК</span><input type="time" required value={start} onChange={e=>setStart(e.target.value)}/></label><label className="work-schedule-field"><span>Окончание · МСК</span><input type="time" required value={end} onChange={e=>setEnd(e.target.value)}/></label></div>}
 {mode==='pattern'&&<div className="work-sheet-shift-preview">{Array.from({length:date?8:0},(_,i)=>addCalendarDays(date,i)).map((d,i)=><div key={d}><strong>{dayLabel(d,true)}</strong><span>{i%(work+off)<work?'Работа':'Выходной'}</span></div>)}</div>}
 <p>Для второй смены выберите её первый рабочий день и состав. Исключения имеют приоритет.</p><div className="work-schedule-editor-actions"><button type="button" className="work-schedule-secondary" disabled={busy||(mode==='exception'&&!member)} onClick={()=>void run(true)}>Сбросить</button><button type="submit" className="work-create-button" disabled={busy||(mode==='exception'&&!member)}>Сохранить</button></div>
 </form></>}</div></WorkCreateDialog>;
}
