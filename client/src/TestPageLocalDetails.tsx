import { TestPageWindowPresence } from './TestPageWindowPresence';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';

/** Nonmodal disclosure: anchored to its own card, dismissible with Escape/outside press. */
export function TestPageLocalDetails({label,trigger,children,className='',buttonClassName='',dismissOnAction=false}:{
  label:string;trigger:ReactNode;children:ReactNode;className?:string;buttonClassName?:string;dismissOnAction?:boolean;
}) {
  const [open,setOpen]=useState(false);
  const root=useRef<HTMLDivElement>(null), button=useRef<HTMLButtonElement>(null);
  const id=useId();
  useEffect(()=>{
    if(!open)return;
    const outside=(e:PointerEvent)=>{if(e.target instanceof Node&&!root.current?.contains(e.target))setOpen(false);};
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();setOpen(false);button.current?.focus();}};
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',key);
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key);};
  },[open]);
  return <div ref={root} className={'tp-local-details '+className} data-open={open}>
    <button ref={button} type="button" className={buttonClassName} aria-label={label} aria-expanded={open} aria-controls={id} onClick={()=>setOpen(v=>!v)}>{trigger}</button>
    <TestPageWindowPresence>{open&&<section id={id} className="tp-local-popover" role="region" aria-label={label} onClick={event=>{if(dismissOnAction&&event.target instanceof Element&&event.target.closest('button'))setOpen(false);}}>
      <header><strong>{label}</strong><button type="button" aria-label="Закрыть" onClick={()=>{setOpen(false);button.current?.focus();}}><X size={15}/></button></header>
      {children}
    </section>}</TestPageWindowPresence>
  </div>;
}
