import {TestPageWindowPresence} from './TestPageWindowPresence';
import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {createPortal} from 'react-dom';
import {CheckCircle2,ChevronRight,Flame,ListChecks,Sparkles,X} from 'lucide-react';
import {api} from './lib/api';
import type {Task} from './lib/types';
import type {CompletionProgress} from './lib/completionStatistics';
type Progress=Awaited<ReturnType<typeof api.getPlannerAchievements>>;
const achievementDefinitions=[
 {key:'tasks',title:'Выполнить 5 задач',target:5},
 {key:'subtasks',title:'Выполнить 10 подзадач',target:10},
 {key:'habitStreak',title:'Выполнить серию из 10 дней в любой привычке',target:10}
] as const;
export type AchievementChange={title:string;before:number;after:number;total:number};
export function achievementChanges(previous:Progress|null,next:Progress):AchievementChange[]{
 if(!previous||previous.level!==next.level||previous.activatedAt!==next.activatedAt)return [];
 return achievementDefinitions.flatMap(({key,title,target})=>{
   const before=Math.max(0,Math.min(previous[key],target)),after=Math.max(0,Math.min(next[key],target));
   return after>before?[{title,before,after,total:target}]:[];
 });
}
export function usePlannerAchievementProgress(userId:string|undefined,revision:number,tasks:Task[],onChange:(changes:AchievementChange[])=>void){
 const [progress,setProgress]=useState<Progress|null>(null),[error,setError]=useState(false);
 const previous=useRef<{userId:string;progress:Progress}|null>(null);
 const handler=useRef(onChange);handler.current=onChange;
 useEffect(()=>{previous.current=null;setProgress(null);setError(false);},[userId]);
 useEffect(()=>{
   if(!userId)return;
   let alive=true,pending=false;
   const load=async()=>{if(pending)return;pending=true;
     try{const value=await api.getPlannerAchievements();if(!alive)return;
       const old=previous.current?.userId===userId?previous.current.progress:null;
       const changes=achievementChanges(old,value);
       previous.current={userId,progress:value};setProgress(value);setError(false);
       if(changes.length)handler.current(changes);
     }catch{if(alive)setError(true);}finally{pending=false;}
   };
   void load();const timer=window.setInterval(load,30000);window.addEventListener('focus',load);
   return()=>{alive=false;window.clearInterval(timer);window.removeEventListener('focus',load);};
 },[userId,revision,tasks]);
 return {progress,error};
}
export function AchievementCelebration({progress,theme,onClose}:{progress:CompletionProgress;theme:'light'|'dark';onClose:()=>void}){
 const [filled,setFilled]=useState(false);
 useEffect(()=>{const timer=window.setTimeout(()=>setFilled(true),100);return()=>window.clearTimeout(timer);},[]);
 return createPortal(<div className={'tp-root tp-achievement-celebration tp-'+theme} role="dialog" aria-modal="true" aria-label="Достижение выполнено" onClick={onClose}>
   <section className="tp-achievement-celebration-card" onClick={event=>event.stopPropagation()}>
     <button type="button" className="tp-achievement-close" aria-label="Закрыть" onClick={onClose}><X size={20}/></button>
     <Sparkles size={26}/><span className="tp-eyebrow">ДОСТИЖЕНИЕ</span><h2>{progress.title}</h2>
     <div className="tp-achievement-final-value" key={filled?'after':'before'}>{filled?progress.after:progress.before} / {progress.total}</div>
     <div className="tp-progress-track" role="progressbar" aria-label={progress.title} aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={filled?progress.after:progress.before}><span style={{width:100*(filled?progress.after:progress.before)/progress.total+'%'}}/></div>
     <div className="tp-achievement-unlocked"><CheckCircle2 size={54}/><strong>Достижение «{progress.title}» выполнено!</strong></div>
     <div aria-hidden="true" className="tp-achievement-confetti">{Array.from({length:28},(_,index)=>{const a=index*Math.PI*2/28;return <i key={index} style={{'--confetti-x':Math.cos(a)*(170+index%4*32)+'px','--confetti-y':Math.sin(a)*(130+index%3*35)+'px','--confetti-color':['#55ce9a','#f7c967','#b9a2ff','#64c7f5','#f59ab6'][index%5],'--confetti-spin':(index%2?1:-1)*220+'deg'} as CSSProperties}/>;})}</div>
   </section>
 </div>,document.body);
}
export function TestPageAchievements({progress,error}:{progress:Progress|null;error:boolean}){
 const [open,setOpen]=useState(false);
 const entries=[{title:'Выполнить 5 задач',value:progress?.tasks,target:5,Icon:CheckCircle2},{title:'Выполнить 10 подзадач',value:progress?.subtasks,target:10,Icon:ListChecks},{title:'Выполнить серию из 10 дней в любой привычке',value:progress?.habitStreak,target:10,Icon:Flame}];
 const progressBars=<>
 {error&&<small role="status">Не удалось обновить прогресс.</small>}
 {entries.map(({title,value,target,Icon})=>{const done=Math.min(value??0,target);return <div className={'tp-achievement'+(value!==undefined&&done===target?' is-complete':'')} key={title}><div className="tp-achievement-label"><Icon size={15}/><span>{title}</span><b>{value===undefined?'…':done+'/'+target}</b></div><div className="tp-progress-track" role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={target} aria-valuenow={value===undefined?undefined:done}><span style={{width:100*done/target+'%'}}/></div></div>;})}
 </>;
 return <>
 <button type="button" className="tp-card tp-achievements-card tp-achievements-trigger" aria-haspopup="dialog" onClick={()=>setOpen(true)}><div className="tp-achievements-header"><span className="tp-card-eyebrow"><Sparkles size={17}/> Достижения</span><span className="tp-achievements-level">Уровень 1 <ChevronRight size={14}/></span></div>{progressBars}</button>
 <TestPageWindowPresence>{open&&<div className="tp-overlay tp-achievements-overlay" onMouseDown={event=>{if(event.target===event.currentTarget)setOpen(false);}}>
 <section className="tp-dialog tp-achievements-dialog" role="dialog" aria-modal="true" aria-label="Достижения"><header><div><span className="tp-eyebrow">УРОВЕНЬ 1</span><h2>Достижения</h2></div><button type="button" aria-label="Закрыть" onClick={()=>setOpen(false)}><X size={19}/></button></header>
 <div className="tp-dialog-content">{progressBars}<div className="tp-achievements-instructions"><p>Учитываются только новые выполнения после запуска уровня.</p><h3>Как повысить прогресс</h3><p><strong>Задачи:</strong> отметьте выполненными пять основных задач.</p><p><strong>Подзадачи:</strong> завершите десять отдельных подзадач.</p><p><strong>Привычки:</strong> выполните план привычки десять запланированных дней подряд.</p></div></div></section></div>}</TestPageWindowPresence>
 </>;
}
