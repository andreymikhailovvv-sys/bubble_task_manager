import { useMemo, useState } from 'react';
import { Bell, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Plus, Repeat, ListTodo } from 'lucide-react';
import type { Sphere, Task } from './lib/types';
import { calendarDays, calendarInstant, calendarKey, calendarLocalValue, calendarMove, type CalendarMode } from './lib/testPageCalendar';
import { TestPageLocalDetails } from './TestPageLocalDetails';
export type CalendarCreateKind='TASK'|'EVENT'|'REMINDER';
export function TestPageCalendar({items,spheres,timeZone,onOpen,onCreate,onMove,compact=false}:{
  items:Task[];spheres:Sphere[];timeZone:string;onOpen:(task:Task)=>void;onCreate:(day:string,kind:CalendarCreateKind)=>void;
  onMove:(task:Task,dueDate:string)=>Promise<void>;compact?:boolean;
}){
  const today=calendarKey(new Date(),timeZone);
  const [anchor,setAnchor]=useState(today),[mode,setMode]=useState<CalendarMode>(compact?'week':'month');
  const [dragging,setDragging]=useState<string|null>(null),[error,setError]=useState(''),[moving,setMoving]=useState(false);
  const days=calendarDays(anchor,mode);
  const openDay=(day:string)=>{setAnchor(day);setMode('day');};
  const groups=useMemo(()=>{
    const map=new Map<string,Task[]>();
    for(const task of items){
      if(!task.dueDate||!Number.isFinite(Date.parse(task.dueDate)))continue;
      const key=calendarKey(task.dueDate,timeZone);
      map.set(key,[...(map.get(key)||[]),task]);
    }
    for(const list of map.values())list.sort((a,b)=>Date.parse(a.dueDate!)-Date.parse(b.dueDate!));
    return map;
  },[items,timeZone]);
  const dateLabel=(key:string,options:Intl.DateTimeFormatOptions)=>new Date(key+'T12:00:00Z').toLocaleDateString('ru-RU',{...options,timeZone:'UTC'});
  const title=mode==='month'?dateLabel(anchor,{month:'long',year:'numeric'}):mode==='day'?dateLabel(anchor,{day:'numeric',month:'long',year:'numeric'}):dateLabel(days[0],{day:'numeric',month:'short'})+' – '+dateLabel(days[6],{day:'numeric',month:'short'});
  const drop=async(day:string)=>{
    const task=items.find(item=>item.id===dragging);
    setDragging(null);
    if(!task?.dueDate||task.aiMonitoringEnabled||task.isCollaborative||task.status==='DONE'||moving||calendarKey(task.dueDate,timeZone)===day)return;
    setMoving(true);setError('');
    try{await onMove(task,calendarInstant(day+calendarLocalValue(task.dueDate,timeZone).slice(10),timeZone));}
    catch(cause){setError(cause instanceof Error?cause.message:'Не удалось перенести');}
    finally{setMoving(false);}
  };
  return <div className={'tp-calendar'+(compact?' tp-calendar-compact':'')} aria-label="Календарь задач и событий">
    <div className="tp-calendar-toolbar">
      <div className="tp-calendar-navigation"><button type="button" aria-label="Предыдущий период" onClick={()=>setAnchor(k=>calendarMove(k,mode,-1))}><ChevronLeft size={17}/></button><strong>{title}</strong><button type="button" aria-label="Следующий период" onClick={()=>setAnchor(k=>calendarMove(k,mode,1))}><ChevronRight size={17}/></button></div>
      <div className="tp-calendar-modes" role="group" aria-label="Масштаб календаря">{(['day','week','month'] as const).map((value,index)=><button type="button" key={value} aria-pressed={mode===value} onClick={()=>setMode(value)}>{['День','Неделя','Месяц'][index]}</button>)}</div>
      <button type="button" className="tp-calendar-today" onClick={()=>setAnchor(today)}>Сегодня</button>
    </div>
    {error&&<p role="alert" className="tp-alert">{error}</p>}
    <div className={'tp-calendar-grid tp-calendar-'+mode}>
      {days.map(day=><section key={day} className={'tp-calendar-cell'+(day===today?' is-today':'')+(mode==='month'&&day.slice(0,7)!==anchor.slice(0,7)?' is-outside':'')}
        onClick={event=>{if(mode==='month'&&!(event.target instanceof Element&&event.target.closest('button,.tp-local-details')))openDay(day);}} onDragOver={event=>{if(dragging)event.preventDefault();}} onDrop={event=>{event.preventDefault();void drop(day);}}>
        <div className="tp-calendar-date"><button type="button" onClick={()=>openDay(day)} aria-label={'Открыть '+dateLabel(day,{day:'numeric',month:'long'})}><span>{dateLabel(day,{weekday:'short'})}</span><b>{Number(day.slice(8))}</b></button>
          <TestPageLocalDetails label="Что добавить" dismissOnAction className="tp-calendar-add" buttonClassName="tp-calendar-add-button" trigger={<Plus size={15}/>}>
            {([{kind:'TASK',title:'Задачу',Icon:ListTodo},{kind:'EVENT',title:'Событие',Icon:CalendarDays},{kind:'REMINDER',title:'Напоминание',Icon:Bell}] as const).map(({kind,title,Icon})=><button type="button" key={kind} className="tp-calendar-add-option" onClick={()=>onCreate(day,kind)}><Icon size={15}/>{title}</button>)}
          </TestPageLocalDetails></div>
        {mode==='month'?<button className="tp-calendar-month-count" type="button" onClick={()=>openDay(day)} aria-label={'Открыть расписание '+day+', задач: '+(groups.get(day)||[]).filter(task=>!task.taskType||task.taskType==='TASK').length}>
          <span>{(groups.get(day)||[]).filter(task=>!task.taskType||task.taskType==='TASK').length}</span><small>задач</small>
          {(groups.get(day)||[]).some(task=>task.taskType==='EVENT'||task.taskType==='REMINDER')&&<small className="tp-calendar-event-count">{(groups.get(day)||[]).filter(task=>task.taskType==='EVENT'||task.taskType==='REMINDER').length} событий / нап.</small>}
        </button>:(groups.get(day)||[]).map(task=>{
          const color=spheres.find(s=>s.id===task.sphereId)?.color||'var(--tp-accent)';
          const Icon=task.taskType==='EVENT'?CalendarDays:task.taskType==='REMINDER'?Bell:CheckCircle2;
          const movable=!task.aiMonitoringEnabled&&!task.isCollaborative&&task.status!=='DONE'&&!moving;
          return <button type="button" key={task.id} className={'tp-calendar-entry'+(task.status==='DONE'?' is-done':'')} onClick={()=>onOpen(task)}
            draggable={movable} onDragStart={event=>{event.dataTransfer.setData('text/plain',task.id);event.dataTransfer.effectAllowed='move';setDragging(task.id);}} onDragEnd={()=>setDragging(null)}>
            <span className="tp-calendar-entry-mark" style={{background:color}}/><Icon size={13}/><span><small>{calendarLocalValue(task.dueDate!,timeZone).slice(11)}{task.parentTaskId?' · Подзадача':''}</small><strong>{task.title}</strong></span>{task.isRecurring&&<Repeat className="tp-calendar-repeat" size={12} aria-label="Повторяющаяся задача"/>}
          </button>;
        })}
        {mode==='day'&&!groups.get(day)?.length&&<p className="tp-empty">На этот день ничего не запланировано.</p>}
      </section>)}
    </div>
  </div>;
}
