import { useId,useLayoutEffect,useRef,useState,type CSSProperties } from 'react';
import {createPortal} from 'react-dom';
import {ChevronDown,Clock3} from 'lucide-react';
import {POSTPONE_OPTIONS,type PostponeOption} from './lib/testPageDeadlines';
import {TestPageWindowPresence,useTestPageWindowExiting} from './TestPageWindowPresence';
function Options({id,style,disabled,menuRef,onSelect}:{id:string;style:CSSProperties;disabled:boolean;menuRef:{current:HTMLDivElement|null};onSelect:(option:PostponeOption)=>void}){
 const exiting=useTestPageWindowExiting();
 return <div id={id} role="group" aria-label="На сколько отложить" className="tp-calendar-floating-menu tp-postpone-floating-menu" data-tp-exiting={exiting?'true':undefined} style={style} ref={node=>{menuRef.current=node;if(node)node.toggleAttribute('inert',exiting);}}><div className="tp-calendar-floating-label">Отложить задачу</div>{POSTPONE_OPTIONS.map(option=><button type="button" key={option.value} disabled={disabled} onClick={()=>onSelect(option.value)}>{option.label}</button>)}</div>;
}
export function TestPagePostponeMenu({disabled,onSelect}:{disabled:boolean;onSelect:(option:PostponeOption)=>void}){
 const id=useId(),trigger=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement|null>(null);
 const [open,setOpen]=useState(false),[style,setStyle]=useState<CSSProperties>({});
 useLayoutEffect(()=>{
   if(!open)return;
   const position=()=>{
     if(!trigger.current)return;
     const rect=trigger.current.getBoundingClientRect(),theme=getComputedStyle(trigger.current);
     const width=Math.min(210,window.innerWidth-16),height=206;
     const left=Math.max(8,Math.min(rect.right-width,window.innerWidth-width-8));
     const top=rect.bottom+height+8<=window.innerHeight?rect.bottom+5:Math.max(8,rect.top-height-5);
     const vars=Object.fromEntries(['--tp-panel','--tp-panel2','--tp-text','--tp-muted','--tp-border','--tp-accent'].map(k=>[k,theme.getPropertyValue(k)]));
     setStyle({left,top,width,...vars} as CSSProperties);
   };
   const outside=(event:PointerEvent)=>{if(event.target instanceof Node&&!trigger.current?.contains(event.target)&&!menu.current?.contains(event.target))setOpen(false);};
   const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.stopPropagation();setOpen(false);trigger.current?.focus({preventScroll:true});}};
   position();window.addEventListener('resize',position);document.addEventListener('scroll',position,true);document.addEventListener('pointerdown',outside);document.addEventListener('keydown',key);
   return()=>{window.removeEventListener('resize',position);document.removeEventListener('scroll',position,true);document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key);};
 },[open]);
 return <><button type="button" ref={trigger} className="tp-postpone-button" disabled={disabled} aria-expanded={open} aria-controls={id} onClick={()=>setOpen(v=>!v)}><Clock3 size={13}/>Отложить <ChevronDown size={12}/></button><TestPageWindowPresence>{open&&createPortal(<Options id={id} style={style} disabled={disabled} menuRef={menu} onSelect={option=>{setOpen(false);onSelect(option);}}/>,document.body)}</TestPageWindowPresence></>;
}
