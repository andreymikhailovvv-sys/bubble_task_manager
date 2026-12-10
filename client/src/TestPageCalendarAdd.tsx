import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Bell, CalendarDays, ChevronDown, ListTodo, Plus } from 'lucide-react';
import type { CalendarCreateKind } from './TestPageCalendar';
import { TestPageWindowPresence, useTestPageWindowExiting } from './TestPageWindowPresence';
const options=[{kind:'TASK',title:'Задачу',Icon:ListTodo},{kind:'EVENT',title:'Событие',Icon:CalendarDays},{kind:'REMINDER',title:'Напоминание',Icon:Bell}] as const;
function Menu({id,style,onCreate,onClose,menuRef,onEnter,onLeave}:{id:string;style:CSSProperties;onCreate:(kind:CalendarCreateKind)=>void;onClose:()=>void;menuRef:{current:HTMLDivElement|null};onEnter:()=>void;onLeave:()=>void}){
  const exiting=useTestPageWindowExiting();
  return <div id={id} role="group" aria-label="Что добавить" ref={element=>{menuRef.current=element;if(element)element.toggleAttribute('inert',exiting);}} data-tp-exiting={exiting?'true':undefined}
    className="tp-calendar-floating-menu" style={style} onPointerEnter={onEnter} onPointerLeave={onLeave} onClick={event=>event.stopPropagation()}>
      <div className="tp-calendar-floating-label">Что добавить</div>
      {options.map(({kind,title,Icon})=><button key={kind} type="button" onClick={()=>{onClose();onCreate(kind);}}><Icon size={16}/>{title}</button>)}
    </div>;
}
export function TestPageCalendarAdd({onCreate,global=false}:{onCreate:(kind:CalendarCreateKind)=>void;global?:boolean}){
  const id=useId(),button=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement|null>(null);
  const [open,setOpen]=useState(false),[style,setStyle]=useState<CSSProperties>({});
  const hoverTimer=useRef<number|undefined>(undefined);
  const clearHover=()=>window.clearTimeout(hoverTimer.current);
  const leave=()=>{clearHover();hoverTimer.current=window.setTimeout(()=>setOpen(false),220);};
  useEffect(()=>()=>window.clearTimeout(hoverTimer.current),[]);
  useLayoutEffect(()=>{
    if(!open)return;
    const position=()=>{
      const element=button.current;if(!element)return;
      const rect=element.getBoundingClientRect(),theme=getComputedStyle(element);
      const width=global?208:176,height=global?176:142;
      const left=Math.max(8,Math.min(rect.right-width,window.innerWidth-width-8));
      const top=rect.bottom+height+8<=window.innerHeight?rect.bottom+5:Math.max(8,rect.top-height-5);
      const vars=Object.fromEntries(['--tp-panel','--tp-panel2','--tp-text','--tp-muted','--tp-border','--tp-accent'].map(k=>[k,theme.getPropertyValue(k)]));
      setStyle({left,top,width,...vars} as CSSProperties);
    };
    const closeOutside=(event:PointerEvent)=>{if(event.target instanceof Node&&!button.current?.contains(event.target)&&!menu.current?.contains(event.target))setOpen(false);};
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.stopPropagation();setOpen(false);button.current?.focus();}};
    position();
    window.addEventListener('resize',position);document.addEventListener('scroll',position,true);
    document.addEventListener('pointerdown',closeOutside);document.addEventListener('keydown',key);
    return()=>{window.removeEventListener('resize',position);document.removeEventListener('scroll',position,true);document.removeEventListener('pointerdown',closeOutside);document.removeEventListener('keydown',key);};
  },[open,global]);
  return <span className="tp-calendar-add"><button type="button" ref={button} className={global?'tp-primary tp-global-add-button':'tp-calendar-add-button'} aria-label="Что добавить" aria-expanded={open} aria-controls={id} onPointerEnter={event=>{if(global&&event.pointerType==='mouse'){clearHover();setOpen(true);}}} onPointerLeave={event=>{if(global&&event.pointerType==='mouse')leave();}} onClick={()=>setOpen(v=>global?true:!v)}><Plus size={global?18:15}/>{global&&<><span>Добавить</span><ChevronDown size={14}/></>}</button>
    <TestPageWindowPresence>{open&&createPortal(<Menu id={id} style={style} menuRef={menu} onEnter={clearHover} onLeave={()=>{if(global)leave();}} onCreate={onCreate} onClose={()=>setOpen(false)}/>,document.body)}</TestPageWindowPresence>
  </span>;
}

/** One shared menu for the selected time slot, rather than a menu/listener
 * for each of the 96 or 168 rendered slots. */
export function TestPageCalendarSlotMenu({anchor,onCreate,onClose}:{anchor:HTMLElement;onCreate:(kind:CalendarCreateKind)=>void;onClose:()=>void}){
  const id=useId(),menu=useRef<HTMLDivElement|null>(null);
  const [style,setStyle]=useState<CSSProperties>({visibility:'hidden'});
  const closeRef=useRef(onClose);closeRef.current=onClose;
  useLayoutEffect(()=>{
    const position=()=>{
      if(!anchor.isConnected){closeRef.current();return;}
      const rect=anchor.getBoundingClientRect(),theme=getComputedStyle(anchor);
      const width=208,height=176;
      const left=Math.max(8,Math.min(rect.left,window.innerWidth-width-8));
      const top=rect.bottom+height+8<=window.innerHeight?rect.bottom+5:Math.max(8,rect.top-height-5);
      const vars=Object.fromEntries(['--tp-panel','--tp-panel2','--tp-text','--tp-muted','--tp-border','--tp-accent'].map(k=>[k,theme.getPropertyValue(k)]));
      setStyle({left,top,width,...vars} as CSSProperties);
    };
    const closeOutside=(event:PointerEvent)=>{if(event.target instanceof Node&&!anchor.contains(event.target)&&!menu.current?.contains(event.target))closeRef.current();};
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.stopPropagation();closeRef.current();anchor.querySelector<HTMLButtonElement>('.tp-calendar-slot-label')?.focus();}};
    position();
    window.addEventListener('resize',position);document.addEventListener('scroll',position,true);
    document.addEventListener('pointerdown',closeOutside);document.addEventListener('keydown',key);
    return()=>{window.removeEventListener('resize',position);document.removeEventListener('scroll',position,true);document.removeEventListener('pointerdown',closeOutside);document.removeEventListener('keydown',key);};
  },[anchor]);
  return createPortal(<Menu id={id} style={style} menuRef={menu} onEnter={()=>{}} onLeave={()=>{}} onCreate={onCreate} onClose={onClose}/>,document.body);
}
