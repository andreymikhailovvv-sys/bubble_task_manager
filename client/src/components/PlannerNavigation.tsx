import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ChevronDown, CircleDollarSign, LayoutDashboard, ListTodo } from 'lucide-react';
import { api } from '../lib/api';
import type { PlannerWorkspaceMode } from '../lib/plannerWorkspaceMode';
import './PlannerNavigation.css';

export function PlannerModeSwitch({mode,className=''}:{mode:PlannerWorkspaceMode;className?:string}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[open,setOpen]=useState(false);
  const root=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!open)return;
    const outside=(event:PointerEvent)=>{if(event.target instanceof Node&&!root.current?.contains(event.target))setOpen(false);};
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){setOpen(false);trigger.current?.focus();}};
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',key);
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key);};
  },[open]);
  const switchMode=async(target:PlannerWorkspaceMode)=>{
    if(busy||target===mode)return;
    setBusy(true);setError('');
    try{
      await api.updateUserSettings({plannerWorkspaceMode:target});
      window.location.assign(target==='professional'?'/professional':'/test-page');
    }catch(cause){setError(cause instanceof Error?cause.message:'Не удалось переключить режим.');setBusy(false);}
  };
  return <div ref={root} className={'planner-mode-switch '+className} onPointerEnter={event=>{if(event.pointerType==='mouse')setOpen(true);}} onPointerLeave={event=>{if(event.pointerType==='mouse'&&!busy)setOpen(false);}}>
    <button ref={trigger} type="button" className="planner-mode-switch-button" disabled={busy} title="Режим интерфейса" aria-label="Режим" aria-expanded={open} onClick={()=>setOpen(true)}><span>{busy?'…':'Режим'}</span><ChevronDown size={13}/></button>
    {open&&<div className="planner-mode-menu" aria-label="Режим интерфейса">
      {(['simple','professional'] as const).map(value=>{const Icon=value==='simple'?ListTodo:LayoutDashboard;return <button key={value} type="button" disabled={busy||value===mode} aria-current={value===mode?'true':undefined} onClick={()=>void switchMode(value)}><Icon size={16}/>{value==='simple'?'Упрощённый режим':'Профессиональный режим'}{value===mode&&<span aria-hidden="true">✓</span>}</button>;})}
      {error&&<small role="alert">{error}</small>}
    </div>}
  </div>;
}

export function ModuleSwitcher({active}:{active:'planner'|'economic'}) {
  const [open,setOpen]=useState(false);
  const root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!open)return;
    const outside=(event:PointerEvent)=>{if(event.target instanceof Node&&!root.current?.contains(event.target))setOpen(false);};
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){setOpen(false);trigger.current?.focus();}};
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',key);
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key);};
  },[open]);
  return <div className="planner-module-switcher" ref={root}>
    <button type="button" ref={trigger} aria-expanded={open} aria-label="Выбрать модуль" className="planner-module-trigger" onClick={()=>setOpen(value=>!value)}>
      {active==='planner'?'ПЛАНИРОВЫЧ AI':'ЭКОНОМЫЧ AI'}<ChevronDown size={13} aria-hidden="true"/>
    </button>
    {open&&<div className="planner-module-menu" aria-label="Модули">
      <a href="/" target="_blank" rel="noopener noreferrer" onClick={()=>setOpen(false)} aria-current={active==='planner'?'page':undefined}><ListTodo size={16}/>Планировыч AI<ArrowUpRight size={13}/></a>
      <a href="/economic" target="_blank" rel="noopener noreferrer" onClick={()=>setOpen(false)} aria-current={active==='economic'?'page':undefined}><CircleDollarSign size={16}/>Экономыч AI<ArrowUpRight size={13}/></a>
    </div>}
  </div>;
}
