import {useEffect,useState} from 'react';
import {CheckCircle2,Flame,ListChecks,Sparkles} from 'lucide-react';
import {api} from './lib/api';
import type {Task} from './lib/types';
type Progress=Awaited<ReturnType<typeof api.getPlannerAchievements>>;
export function TestPageAchievements({revision,tasks}:{revision:number;tasks:Task[]}){
 const [progress,setProgress]=useState<Progress|null>(null),[error,setError]=useState(false);
 useEffect(()=>{let alive=true;const load=()=>void api.getPlannerAchievements().then(value=>{if(alive){setProgress(value);setError(false);}}).catch(()=>{if(alive)setError(true);});load();const timer=window.setInterval(load,30000);window.addEventListener('focus',load);return()=>{alive=false;window.clearInterval(timer);window.removeEventListener('focus',load);};},[revision,tasks]);
 const entries=[{title:'Выполнить 5 задач',value:progress?.tasks,target:5,Icon:CheckCircle2},{title:'Выполнить 10 подзадач',value:progress?.subtasks,target:10,Icon:ListChecks},{title:'Выполнить серию из 10 дней в любой привычке',value:progress?.habitStreak,target:10,Icon:Flame}];
 return <article className="tp-card tp-achievements-card"><div className="tp-achievements-header"><span className="tp-card-eyebrow"><Sparkles size={17}/> Достижения</span><span className="tp-achievements-level">Уровень 1</span></div>
 {error&&<small role="status">Не удалось обновить прогресс.</small>}
 {entries.map(({title,value,target,Icon})=>{const done=Math.min(value??0,target);return <div className={'tp-achievement'+(value!==undefined&&done===target?' is-complete':'')} key={title}><div className="tp-achievement-label"><Icon size={15}/><span>{title}</span><b>{value===undefined?'…':done+'/'+target}</b></div><div className="tp-progress-track" role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={target} aria-valuenow={value===undefined?undefined:done}><span style={{width:100*done/target+'%'}}/></div></div>;})}
 <small>Учитываются только новые выполнения после запуска уровня.</small></article>;
}
