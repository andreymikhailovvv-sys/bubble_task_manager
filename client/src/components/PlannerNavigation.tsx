import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ChevronDown, CircleDollarSign, LayoutDashboard, ListTodo, Check, CalendarDays, Layers, Sparkles, Utensils } from 'lucide-react';
import { api } from '../lib/api';
import { plannerModuleHref, type PlannerWorkspaceMode } from '../lib/plannerWorkspaceMode';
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
  if(className.split(/\s+/).includes('planner-mode-switch-setting'))return <div className="planner-mode-switch planner-mode-switch-setting planner-mode-cards" aria-label="Режим интерфейса">
    <div className="planner-mode-segments" role="group" aria-label="Выбор интерфейса">
      {(['simple','professional'] as const).map(value=>{const Icon=value==='simple'?ListTodo:LayoutDashboard;return <button key={value} type="button" aria-pressed={mode===value} disabled={busy||mode===value} onClick={()=>void switchMode(value)}><Icon size={16}/><span>{value==='simple'?'Упрощённый режим':'Профессиональный режим'}</span>{mode===value&&<Check size={15}/>}</button>;})}
    </div>
    <div className="planner-mode-comparison">
      {(['simple','professional'] as const).map(value=><section key={value} className={'planner-mode-info '+(mode===value?'is-current':'')} role="button" tabIndex={busy||mode===value?-1:0} aria-pressed={mode===value} aria-disabled={busy||mode===value} aria-label={value==='simple'?'Выбрать упрощённый режим':'Выбрать профессиональный режим'} onClick={()=>void switchMode(value)} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();void switchMode(value);}}}>
        <div className={'planner-mode-illustration '+value} aria-hidden="true"><div className="planner-mode-mini-sidebar"><i/><i/><i/><i/></div><div className="planner-mode-mini-main">{value==='simple'?<><div className="planner-mode-mini-stats"><i/><i/></div><div className="planner-mode-mini-list"><i/><i/><i/></div></>:<><div className="planner-mode-mini-bubbles"><i/><i/><i/><i/><i/></div><div className="planner-mode-mini-timeline"><i/><i/><i/></div></>}</div></div>
        <div className="planner-mode-info-title"><strong>{value==='simple'?'Упрощённый':'Профессиональный'}</strong>{mode===value&&<span>Активен</span>}</div>
        <p>{value==='simple'?'Спокойный обзор дел и быстрый доступ к основным функциям.':'Гибкое рабочее пространство для сложных проектов и подробного планирования.'}</p>
        <ul>{(value==='simple'?[[ListTodo,'Задачи, подзадачи и прогресс'],[CalendarDays,'Календарь, привычки и заметки'],[Sparkles,'ИИ-помощник и чекапы']]:[[Layers,'Пузыри, списки и таймлайн'],[LayoutDashboard,'Несколько рабочих окон и фильтры'],[Sparkles,'ИИ, концентрация и интеграции']]).map(([Feature,label])=>{const Icon=Feature as typeof ListTodo;return <li key={String(label)}><Icon size={15}/><span>{String(label)}</span></li>;})}</ul>
      </section>)}
    </div>
    <small className="planner-mode-sync"><Check size={14}/> Задачи и данные аккаунта общие для обоих режимов.</small>
    {busy&&<small role="status">Сохраняем режим…</small>}{error&&<small role="alert">{error}</small>}
  </div>;
  return <div ref={root} className={'planner-mode-switch '+className} onPointerEnter={event=>{if(event.pointerType==='mouse')setOpen(true);}} onPointerLeave={event=>{if(event.pointerType==='mouse'&&!busy)setOpen(false);}}>
    <button ref={trigger} type="button" className="planner-mode-switch-button" disabled={busy} title="Режим интерфейса" aria-label="Режим" aria-expanded={open} onClick={()=>setOpen(true)}><span>{busy?'…':'Режим'}</span><ChevronDown size={13}/></button>
    {open&&<div className="planner-mode-menu" aria-label="Режим интерфейса">
      {(['simple','professional'] as const).map(value=>{const Icon=value==='simple'?ListTodo:LayoutDashboard;return <button key={value} type="button" disabled={busy||value===mode} aria-current={value===mode?'true':undefined} onClick={()=>void switchMode(value)}><Icon size={16}/>{value==='simple'?'Упрощённый режим':'Профессиональный режим'}{value===mode&&<span aria-hidden="true">✓</span>}</button>;})}
      {error&&<small role="alert">{error}</small>}
    </div>}
  </div>;
}

export function ModuleSwitcher({active}:{active:'planner'|'economic'|'nutrition'}) {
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
      {active==='planner'?'ПЛАНИРОВЫЧ AI':active==='economic'?'ЭКОНОМЫЧ AI':'РАЦИОНЫЧ AI'}<ChevronDown size={13} aria-hidden="true"/>
    </button>
    {open&&<div className="planner-module-menu" aria-label="Модули">
      <a href={plannerModuleHref} onClick={()=>setOpen(false)} aria-current={active==='planner'?'page':undefined}><ListTodo size={16}/>Планировыч AI<ArrowUpRight size={13}/></a>
      <a href="/economic" onClick={()=>setOpen(false)} aria-current={active==='economic'?'page':undefined}><CircleDollarSign size={16}/>Экономыч AI<ArrowUpRight size={13}/></a>
      <a href="/nutrition" onClick={()=>setOpen(false)} aria-current={active==='nutrition'?'page':undefined}><Utensils size={16}/>Рационыч AI<span className="module-beta" aria-label="Бета">Бета</span><ArrowUpRight size={13}/></a>
    </div>}
  </div>;
}
