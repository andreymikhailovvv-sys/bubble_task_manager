import { SharedTaskIcon } from './TestPageCollaboration';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent } from 'react';
import { Bell, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, ListTree, Repeat } from 'lucide-react';
import type { Sphere, Task } from './lib/types';
import { calendarDays, calendarInstant, calendarKey, calendarLocalValue, calendarMove, calendarNowPosition, calendarEntryColor, type CalendarMode } from './lib/testPageCalendar';
import { overdueLabel } from './lib/testPageDeadlines';
import { TestPageCalendarAdd, TestPageCalendarSlotMenu } from './TestPageCalendarAdd';
export type CalendarCreateKind='TASK'|'EVENT'|'REMINDER';
export function TestPageCalendar({items,spheres,timeZone,onOpen,onCreate,onMove,compact=false,initialMode}:{
  items:Task[];spheres:Sphere[];timeZone:string;onOpen:(task:Task)=>void;onCreate:(day:string,kind:CalendarCreateKind,time?:string)=>void;
  onMove:(task:Task,dueDate:string)=>Promise<void>;compact?:boolean;initialMode?:CalendarMode;
}){
  const [now,setNow]=useState(()=>new Date());
  const today=calendarKey(now,timeZone);
  useEffect(()=>{const timer=window.setInterval(()=>setNow(new Date()),15000);return ()=>window.clearInterval(timer);},[]);
  const [anchor,setAnchor]=useState(today),[mode,setMode]=useState<CalendarMode>(initialMode??(compact?'week':'month'));
  const [dragging,setDragging]=useState<string|null>(null),[error,setError]=useState(''),[moving,setMoving]=useState(false);
  const [dropTarget,setDropTarget]=useState<string|null>(null);
  const [arrival,setArrival]=useState<string|null>(null);
  const calendarRef=useRef<HTMLDivElement>(null);
  const gridRef=useRef<HTMLDivElement>(null);
  const [todayRequest,setTodayRequest]=useState(0);
  const [slotMenu,setSlotMenu]=useState<{day:string;time:string;anchor:HTMLElement}|null>(null);
  useEffect(()=>setSlotMenu(null),[mode,anchor]);
  const nowPosition=calendarNowPosition(now,timeZone,mode);
  // Only scroll when entering a view or explicitly returning to today, never on a clock tick.
  useLayoutEffect(()=>{
    if(mode==='month')return;
    const frame=requestAnimationFrame(()=>{
      const grid=gridRef.current;
      const marker=grid?.querySelector<HTMLElement>('[data-tp-calendar-now]');
      if(!grid||!marker)return;
      const top=grid.scrollTop+marker.getBoundingClientRect().top-grid.getBoundingClientRect().top;
      grid.scrollTop=Math.max(0,top-grid.clientHeight/2);
    });
    return ()=>cancelAnimationFrame(frame);
  },[mode,anchor,timeZone,todayRequest]);
  const dragOrigin=useRef<DOMRect|null>(null);
  const draggingId=useRef<string|null>(null);
  const days=calendarDays(anchor,mode);
  const taskById=useMemo(()=>new Map(items.map(item=>[item.id,item])),[items]);
  const sphereColors=useMemo(()=>new Map(spheres.map(sphere=>[sphere.id,sphere.color])),[spheres]);
  const clearDrag=()=>{draggingId.current=null;setDragging(null);setDropTarget(null);};
  const canDrop=(event:DragEvent<HTMLElement>)=>!!draggingId.current&&event.dataTransfer.types.includes('text/task-id');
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
  // Calculate the timezone-local bucket once per task, not for each
  // of the 168 week or 96 day slots on every dragover.
  const slotGroups=useMemo(()=>{
    const map=new Map<string,Task[]>();
    if(mode==='month')return map;
    for(const [day,list] of groups)for(const task of list){
      const local=calendarLocalValue(task.dueDate!,timeZone).slice(11);
      const minute=mode==='week'?0:Math.floor(Number(local.slice(3))/15)*15;
      const key=day+'T'+local.slice(0,2)+':'+String(minute).padStart(2,'0');
      const bucket=map.get(key);if(bucket)bucket.push(task);else map.set(key,[task]);
    }
    return map;
  },[groups,mode,timeZone]);
  const dateLabel=(key:string,options:Intl.DateTimeFormatOptions)=>new Date(key+'T12:00:00Z').toLocaleDateString('ru-RU',{...options,timeZone:'UTC'});
  const title=mode==='month'?dateLabel(anchor,{month:'long',year:'numeric'}):mode==='day'?dateLabel(anchor,{weekday:'long',day:'numeric',month:'long',year:'numeric'}):dateLabel(days[0],{day:'numeric',month:'short'})+' – '+dateLabel(days[6],{day:'numeric',month:'short'});
  const drop=async(day:string,time?:string)=>{
    const task=items.find(item=>item.id===draggingId.current);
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
  const renderEntry=(task:Task)=>{
          const kind=task.taskType==='EVENT'?'event':task.taskType==='REMINDER'?'reminder':task.parentTaskId?'subtask':'task';
          const late=task.status!=='DONE'&&Date.parse(task.dueDate!)<now.getTime()&&(kind==='task'||kind==='subtask');
          const color=calendarEntryColor(task,taskById,sphereColors);
          const Icon=kind==='event'?CalendarDays:kind==='reminder'?Bell:kind==='subtask'?ListTree:CheckCircle2;
          const movable=!task.aiMonitoringEnabled&&!task.isCollaborative&&task.status!=='DONE'&&!moving;
          return <button type="button" key={task.id} className={'tp-calendar-entry'+(mode==='month'?' tp-calendar-month-entry':'')+(task.status==='DONE'?' is-done':'')+(dragging===task.id?' is-being-dragged':'')+(arrival===task.id?' is-arrived':'')} data-tp-calendar-task={task.id} data-calendar-kind={kind} data-calendar-overdue={late||undefined} style={{'--tp-calendar-task-color':color} as CSSProperties} title={task.title} onClick={()=>onOpen(task)}
            draggable={movable} onDragStart={event=>{dragOrigin.current=event.currentTarget.getBoundingClientRect();setArrival(null);draggingId.current=task.id;event.dataTransfer.setData('text/task-id',task.id);event.dataTransfer.setData('text/plain',task.id);event.dataTransfer.effectAllowed='move';setDragging(task.id);}} onDragEnd={clearDrag}>
            {kind==='subtask'&&<span className="tp-calendar-entry-mark" style={{background:color}}/>}<Icon className="tp-calendar-kind-icon" size={13}/><span className="tp-calendar-entry-copy"><small>{mode==='day'?'('+calendarLocalValue(task.dueDate!,timeZone).slice(11)+')':late?overdueLabel(task.dueDate!,now):calendarLocalValue(task.dueDate!,timeZone).slice(11)}{mode!=='day'&&task.parentTaskId?' · Подзадача':''}</small><strong>{task.title}</strong></span><SharedTaskIcon task={task}/>{task.isRecurring&&<Repeat className="tp-calendar-repeat" size={12} aria-label="Повторяющаяся задача"/>}
          </button>;
  };
  return <div ref={calendarRef} className={'tp-calendar'+(compact?' tp-calendar-compact':'')+(dragging?' is-dragging':'')} aria-label="Календарь задач и событий">
    <div className="tp-calendar-toolbar">
      <div className="tp-calendar-navigation"><button type="button" aria-label="Предыдущий период" onClick={()=>setAnchor(k=>calendarMove(k,mode,-1))}><ChevronLeft size={17}/></button><strong>{title}</strong><button type="button" aria-label="Следующий период" onClick={()=>setAnchor(k=>calendarMove(k,mode,1))}><ChevronRight size={17}/></button></div>
      <div className="tp-calendar-modes" role="group" aria-label="Масштаб календаря">{(['day','week','month'] as const).map((value,index)=><button type="button" key={value} aria-pressed={mode===value} onClick={()=>setMode(value)}>{['День','Неделя','Месяц'][index]}</button>)}</div>
      <button type="button" className="tp-calendar-today" onClick={()=>{setAnchor(today);setTodayRequest(value=>value+1);}}>Сегодня</button>
    </div>
    {error&&<p role="alert" className="tp-alert">{error}</p>}
    <div ref={gridRef} className={'tp-calendar-grid tp-calendar-'+mode}>
      {mode==='week'&&<><div className="tp-week-time-header" style={{gridColumn:1,gridRow:1}}>Время</div>{slotTimes.map((time,i)=><div key={time} className="tp-week-hour" style={{gridColumn:1,gridRow:i+2}}>{time}</div>)}</>}
      {days.map((day,dayIndex)=><section key={day} data-calendar-day={day} className={'tp-calendar-cell'+(day===today?' is-today':'')+(mode==='month'&&day.slice(0,7)!==anchor.slice(0,7)?' is-outside':'')+(dragging?' is-drop-ready':'')+(dropTarget===day?' is-drop-active':'')}
        onClick={event=>{if(mode==='month'&&!(event.target instanceof Element&&event.target.closest('button,.tp-calendar-add')))openDay(day);}} onDragOver={event=>{if(canDrop(event)){event.preventDefault();event.dataTransfer.dropEffect='move';setDropTarget(day);}}} onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setDropTarget(current=>current===day||current?.startsWith(day+'T')?null:current);}} onDrop={event=>{if(!canDrop(event))return;event.preventDefault();void drop(day);}}>
        <div className="tp-calendar-date" style={mode==='week'?{gridColumn:dayIndex+2,gridRow:1}:undefined}><button type="button" onClick={()=>openDay(day)} aria-label={'Открыть '+dateLabel(day,{day:'numeric',month:'long'})}><span>{dateLabel(day,{weekday:'short'})}</span><b>{Number(day.slice(8))}</b></button>
          <TestPageCalendarAdd onCreate={kind=>onCreate(day,kind)}/></div>
        {mode==='month'?(groups.get(day)||[]).slice(0,3).map(renderEntry):<div className="tp-calendar-time-slots">{slotTimes.map((time,slotIndex)=><div key={time} style={mode==='week'?{gridColumn:dayIndex+2,gridRow:slotIndex+2}:undefined} className={'tp-calendar-drop-slot'+(dropTarget===day+'T'+time?' is-drop-active':'')} data-calendar-drop-time={time} data-calendar-hour={mode==='day'?time.slice(0,2):undefined} data-calendar-quarter={mode==='day'?time.slice(3):undefined}
          onClick={event=>{if(draggingId.current||moving||!(event.target instanceof Element)||event.target.closest('button'))return;setSlotMenu({day,time,anchor:event.currentTarget});}}
          onDragOver={event=>{if(!canDrop(event))return;event.stopPropagation();event.preventDefault();event.dataTransfer.dropEffect='move';setDropTarget(day+'T'+time);}}
          onDrop={event=>{if(!canDrop(event))return;event.stopPropagation();event.preventDefault();void drop(day,time);}}>
          <button type="button" className="tp-calendar-slot-label" aria-label={'Добавить на '+dateLabel(day,{day:'numeric',month:'long'})+' '+time} aria-haspopup="true" aria-expanded={slotMenu?.day===day&&slotMenu?.time===time} onClick={event=>{if(!draggingId.current&&!moving)setSlotMenu({day,time,anchor:event.currentTarget.parentElement!});}}>{mode==='week'?<span aria-hidden="true">+</span>:mode==='day'&&!time.endsWith(':00')?time.slice(3):time}</button>
          {day===nowPosition.day&&time===nowPosition.slot&&<span className="tp-calendar-now" data-tp-calendar-now style={{top:nowPosition.percent+'%'}} aria-label={'Текущее время '+nowPosition.time}><span>{nowPosition.time}</span></span>}
          {(slotGroups.get(day+'T'+time)||[]).map(renderEntry)}
        </div>)}</div>}
        {mode==='month'&&(groups.get(day)?.length||0)>3&&<button type="button" className="tp-calendar-more" title={'Ещё '+(groups.get(day)!.length-3)+' задач'} aria-label={'Ещё '+(groups.get(day)!.length-3)+' задач'} onClick={()=>openDay(day)}>Ещё {groups.get(day)!.length-3} задач</button>}
        {mode==='day'&&!groups.get(day)?.length&&<p className="tp-empty">На этот день ничего не запланировано.</p>}
      </section>)}
    </div>
    {slotMenu&&<TestPageCalendarSlotMenu anchor={slotMenu.anchor} onClose={()=>setSlotMenu(null)} onCreate={kind=>onCreate(slotMenu.day,kind,slotMenu.time)}/>}
  </div>;
}
