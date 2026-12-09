import { SharedTaskIcon } from './TestPageCollaboration';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Bell, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Repeat } from 'lucide-react';
import type { Sphere, Task } from './lib/types';
import { calendarDays, calendarInstant, calendarKey, calendarLocalValue, calendarMove, type CalendarMode } from './lib/testPageCalendar';
import { overdueLabel } from './lib/testPageDeadlines';
import { TestPageCalendarAdd } from './TestPageCalendarAdd';
export type CalendarCreateKind='TASK'|'EVENT'|'REMINDER';
export function TestPageCalendar({items,spheres,timeZone,onOpen,onCreate,onMove,compact=false}:{
  items:Task[];spheres:Sphere[];timeZone:string;onOpen:(task:Task)=>void;onCreate:(day:string,kind:CalendarCreateKind)=>void;
  onMove:(task:Task,dueDate:string)=>Promise<void>;compact?:boolean;
}){
  const today=calendarKey(new Date(),timeZone);
  const [anchor,setAnchor]=useState(today),[mode,setMode]=useState<CalendarMode>(compact?'week':'month');
  const [dragging,setDragging]=useState<string|null>(null),[error,setError]=useState(''),[moving,setMoving]=useState(false);
  const [dropTarget,setDropTarget]=useState<string|null>(null);
  const [arrival,setArrival]=useState<string|null>(null);
  const calendarRef=useRef<HTMLDivElement>(null);
  const dragOrigin=useRef<DOMRect|null>(null);
  const days=calendarDays(anchor,mode);
  const clearDrag=()=>{setDragging(null);setDropTarget(null);};
  useLayoutEffect(()=>{
    if(!arrival||!dragOrigin.current||!calendarRef.current)return;
    const node=Array.from(calendarRef.current.querySelectorAll<HTMLElement>('[data-tp-calendar-task]')).find(el=>el.dataset.tpCalendarTask===arrival);
    if(!node)return;
    const from=dragOrigin.current,to=node.getBoundingClientRect();
    dragOrigin.current=null;
    if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches&&typeof node.animate==='function'){
      node.animate([{translate:(from.left-to.left)+'px '+(from.top-to.top)+'px',opacity:.65},{translate:'0px 0px',opacity:1}],{duration:280,easing:'cubic-bezier(.2,.8,.2,1)'});
    }
  },[arrival,items]);
  const slotTimes=Array.from({length:mode==='day'?96:24},(_,i)=>String(Math.floor(i/(mode==='day'?4:1))).padStart(2,'0')+':'+String(mode==='day'?(i%4)*15:0).padStart(2,'0'));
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
  const drop=async(day:string,time?:string)=>{
    const task=items.find(item=>item.id===dragging);
    clearDrag();
    if(!task?.dueDate||task.aiMonitoringEnabled||task.isCollaborative||task.status==='DONE'||moving)return;
    setMoving(true);setError('');
    try{
      const due=calendarInstant(day+(time?'T'+time:calendarLocalValue(task.dueDate,timeZone).slice(10)),timeZone);
      if(Date.parse(due)===Date.parse(task.dueDate))return;
      await onMove(task,due);
      setArrival(task.id);
    }
    catch(cause){setError(cause instanceof Error?cause.message:'Не удалось перенести');}
    finally{setMoving(false);}
  };
  return <div ref={calendarRef} className={'tp-calendar'+(compact?' tp-calendar-compact':'')+(dragging?' is-dragging':'')} aria-label="Календарь задач и событий">
    <div className="tp-calendar-toolbar">
      <div className="tp-calendar-navigation"><button type="button" aria-label="Предыдущий период" onClick={()=>setAnchor(k=>calendarMove(k,mode,-1))}><ChevronLeft size={17}/></button><strong>{title}</strong><button type="button" aria-label="Следующий период" onClick={()=>setAnchor(k=>calendarMove(k,mode,1))}><ChevronRight size={17}/></button></div>
      <div className="tp-calendar-modes" role="group" aria-label="Масштаб календаря">{(['day','week','month'] as const).map((value,index)=><button type="button" key={value} aria-pressed={mode===value} onClick={()=>setMode(value)}>{['День','Неделя','Месяц'][index]}</button>)}</div>
      <button type="button" className="tp-calendar-today" onClick={()=>setAnchor(today)}>Сегодня</button>
    </div>
    {error&&<p role="alert" className="tp-alert">{error}</p>}
    <div className={'tp-calendar-grid tp-calendar-'+mode}>
      {days.map(day=><section key={day} className={'tp-calendar-cell'+(day===today?' is-today':'')+(mode==='month'&&day.slice(0,7)!==anchor.slice(0,7)?' is-outside':'')+(dragging?' is-drop-ready':'')+(dropTarget===day?' is-drop-active':'')}
        onClick={event=>{if(mode==='month'&&!(event.target instanceof Element&&event.target.closest('button,.tp-calendar-add')))openDay(day);}} onDragOver={event=>{if(dragging){event.preventDefault();event.dataTransfer.dropEffect='move';setDropTarget(day);}}} onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setDropTarget(current=>current===day||current?.startsWith(day+'T')?null:current);}} onDrop={event=>{if(!dragging)return;event.preventDefault();void drop(day);}}>
        <div className="tp-calendar-date"><button type="button" onClick={()=>openDay(day)} aria-label={'Открыть '+dateLabel(day,{day:'numeric',month:'long'})}><span>{dateLabel(day,{weekday:'short'})}</span><b>{Number(day.slice(8))}</b></button>
          <TestPageCalendarAdd onCreate={kind=>onCreate(day,kind)}/></div>
        {dragging&&mode!=='month'&&<div className="tp-calendar-drop-slots" aria-label="Временные слоты">{slotTimes.map(time=><div key={time} className={'tp-calendar-drop-slot'+(dropTarget===day+'T'+time?' is-drop-active':'')} data-calendar-drop-time={time}
          onDragOver={event=>{event.stopPropagation();event.preventDefault();event.dataTransfer.dropEffect='move';setDropTarget(day+'T'+time);}}
          onDrop={event=>{event.stopPropagation();event.preventDefault();void drop(day,time);}}>{time}</div>)}</div>}
        {(mode==='month'?(groups.get(day)||[]).slice(0,3):(groups.get(day)||[])).map(task=>{
          const color=spheres.find(s=>s.id===task.sphereId)?.color||'var(--tp-accent)';
          const Icon=task.taskType==='EVENT'?CalendarDays:task.taskType==='REMINDER'?Bell:CheckCircle2;
          const movable=!task.aiMonitoringEnabled&&!task.isCollaborative&&task.status!=='DONE'&&!moving;
          return <button type="button" key={task.id} className={'tp-calendar-entry'+(mode==='month'?' tp-calendar-month-entry':'')+(task.status==='DONE'?' is-done':'')+(dragging===task.id?' is-being-dragged':'')+(arrival===task.id?' is-arrived':'')} data-tp-calendar-task={task.id} title={task.title} onClick={()=>onOpen(task)}
            draggable={movable} onDragStart={event=>{dragOrigin.current=event.currentTarget.getBoundingClientRect();setArrival(null);event.dataTransfer.setData('text/plain',task.id);event.dataTransfer.effectAllowed='move';setDragging(task.id);}} onDragEnd={clearDrag}>
            <span className="tp-calendar-entry-mark" style={{background:color}}/><Icon size={13}/><span><small>{task.status!=='DONE'&&Date.parse(task.dueDate!)<Date.now()&&(!task.taskType||task.taskType==='TASK')?overdueLabel(task.dueDate!):calendarLocalValue(task.dueDate!,timeZone).slice(11)}{task.parentTaskId?' · Подзадача':''}</small><strong>{task.title}</strong></span><SharedTaskIcon task={task}/>{task.isRecurring&&<Repeat className="tp-calendar-repeat" size={12} aria-label="Повторяющаяся задача"/>}
          </button>;
        })}
        {mode==='month'&&(groups.get(day)?.length||0)>3&&<button type="button" className="tp-calendar-more" onClick={()=>openDay(day)}>Ещё {groups.get(day)!.length-3} задач</button>}
        {mode==='day'&&!groups.get(day)?.length&&<p className="tp-empty">На этот день ничего не запланировано.</p>}
      </section>)}
    </div>
  </div>;
}
