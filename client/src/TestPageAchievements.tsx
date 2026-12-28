import { listenWorkspaceChanges } from './lib/workspaceChanges';
import {TestPageWindowPresence} from './TestPageWindowPresence';
import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {createPortal} from 'react-dom';
import {CheckCircle2,ChevronRight,Flame,ListChecks,Sparkles,X} from 'lucide-react';
import {api} from './lib/api';
import type {Task} from './lib/types';
import type {CompletionProgress} from './lib/completionStatistics';
type Progress=Awaited<ReturnType<typeof api.getPlannerAchievements>>;
import {achievementChanges,achievementItems,completedAchievementLevel,type AchievementChange,type AchievementReward} from './lib/achievementChanges';
import {AchievementRoadmap} from './components/AchievementRoadmap';
export function usePlannerAchievementProgress(userId:string|undefined,revision:number,tasks:Task[],onChange:(changes:AchievementChange[])=>void){
 const [progress,setProgress]=useState<Progress|null>(null),[error,setError]=useState(false);
 const previous=useRef<{userId:string;progress:Progress}|null>(null);
 const handler=useRef(onChange);handler.current=onChange;
 useEffect(()=>{previous.current=null;setProgress(null);setError(false);},[userId]);
 useEffect(()=>{
   if(!userId)return;
   let alive=true,pending=false,again=false;
   const load=async()=>{if(pending){again=true;return;}pending=true;
     try{const value=await api.getPlannerAchievements();if(!alive)return;
       const old=previous.current?.userId===userId?previous.current.progress:null;
       let changes=achievementChanges(old,value);
       const entry=value.level===1?value.items?.find(i=>i.key==='workspaceEntry'):value.previousCompleted?.level===1?value.previousCompleted.items.find(i=>i.key==='workspaceEntry'):undefined;
       const entryKey='btm:'+userId+':intro-entry-celebrated';
       if(entry&&entry.value>=entry.target){
         let seen=false;
         try{seen=localStorage.getItem(entryKey)==='1';}catch{/* in-memory previous snapshot still deduplicates */}
         if(!old&&!seen)changes=[{title:entry.title,before:0,after:1,total:1},...changes];
         try{localStorage.setItem(entryKey,'1');}catch{/* storage can be disabled */}
       }
       previous.current={userId,progress:value};setProgress(value);setError(false);
       const completed=completedAchievementLevel(old,value);
       if(completed){
         const key='btm:'+userId+':level-celebrated:'+completed.level;
         let seen=false;try{seen=localStorage.getItem(key)==='1';localStorage.setItem(key,'1');}catch{/* memory deduplicates */}
         if(!seen)window.dispatchEvent(new CustomEvent('btm:central-level',{detail:{userId,...completed}}));
       }else{
         for(const change of changes.filter(c=>c.after===c.total))window.dispatchEvent(new CustomEvent('btm:central-achievement',{detail:{userId,...change}}));
         const partial=changes.filter(c=>c.after<c.total);if(partial.length)handler.current(partial);
       }
     }catch{if(alive)setError(true);}finally{pending=false;if(again&&alive){again=false;void load();}}
   };
   void load();const unsubscribe=listenWorkspaceChanges(()=>void load());
   return()=>{alive=false;unsubscribe();};
 },[userId,revision,JSON.stringify(tasks.map(task=>[task.id,task.status]))]);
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
export function TestPageAchievements({progress,error,onReward}:{progress:Progress|null;error:boolean;onReward?:(reward:AchievementReward)=>void}){
 const [open,setOpen]=useState(false);
 const entries=achievementItems(progress).map(item=>({...item,value:progress?item.value:undefined,Icon:item.key==='habitStreak'||item.key==='habitDays'||item.key==='strikeStreak'?Flame:item.key==='subtasks'||item.key==='combined'?ListChecks:item.key==='aiProposals'||item.key==='rating'?Sparkles:CheckCircle2}));
 const level=progress?.level??1;
 const levelTitle=progress?.finished?'Все достижения выполнены':'Уровень '+level+(progress?.levelTitle?' · '+progress.levelTitle:'');
 const progressBars=<>
 {error&&<small role="status">Не удалось обновить прогресс.</small>}
 {entries.map(({title,value,target,Icon})=>{const done=Math.min(value??0,target);return <div className={'tp-achievement'+(value!==undefined&&done===target?' is-complete':'')} key={title}><div className="tp-achievement-label"><Icon size={15}/><span>{title}</span><b>{value===undefined?'…':done+'/'+target}</b></div><div className="tp-progress-track" role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={target} aria-valuenow={value===undefined?undefined:done}><span style={{width:100*done/target+'%'}}/></div></div>;})}
 </>;
 return <>
 <button type="button" className="tp-card tp-achievements-card tp-achievements-trigger" aria-haspopup="dialog" onClick={()=>setOpen(true)}><div className="tp-achievements-header"><span className="tp-card-eyebrow"><Sparkles size={17}/> Достижения</span><span className="tp-achievements-level">{levelTitle} <ChevronRight size={14}/></span></div>{progressBars}</button>
 <TestPageWindowPresence>{open&&<div className="tp-overlay tp-achievements-overlay" onMouseDown={event=>{if(event.target===event.currentTarget)setOpen(false);}}>
 <section className="tp-dialog tp-achievements-dialog" role="dialog" aria-modal="true" aria-label="Достижения"><header><div><span className="tp-eyebrow">{levelTitle.toUpperCase()}</span><h2>Достижения</h2></div><button type="button" aria-label="Закрыть" onClick={()=>setOpen(false)}><X size={19}/></button></header>
 <div className="tp-dialog-content"><AchievementRoadmap progress={progress} onReward={onReward?reward=>{setOpen(false);onReward(reward);}:undefined}/><div className="tp-achievements-instructions"><p>{progress?.finished?'Вы прошли все десять уровней.':'На первом уровне учитываются первые действия. На следующих — новые выполнения после открытия уровня. Для серии привычки учитывается максимальная серия действующей привычки за всё время; ударный режим также учитывает накопленную серию.'}</p><p>За каждое достижение начисляется рейтинг один раз. После трёх достижений автоматически открывается следующий уровень.</p></div></div></section></div>}</TestPageWindowPresence>
 </>;
}
