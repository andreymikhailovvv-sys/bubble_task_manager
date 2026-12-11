import {useState} from 'react';
import {CheckCircle2,ChevronDown,HelpCircle,LockKeyhole,Sparkles} from 'lucide-react';
import {achievementItems,type AchievementItem,type AchievementProgress,type AchievementLevel} from '../lib/achievementChanges';
import './AchievementRoadmap.css';
function AchievementRow({item,help}:{item:AchievementItem;help:boolean}){
 const [show,setShow]=useState(false);
 const done=Math.max(0,Math.min(item.target,item.value)),complete=done>=item.target;
 return <div className={'achievement-roadmap-item'+(complete?' is-done':'')}>
  <div className="achievement-roadmap-label"><span>{item.title}</span>
   {help&&item.key==='focusMinutes'&&<button type="button" className="achievement-help" aria-label="Как включить режим фокуса" aria-expanded={show} onClick={()=>setShow(v=>!v)}><HelpCircle size={16}/></button>}
   <b>{done}/{item.target}</b>{complete&&<CheckCircle2 size={15}/>}
  </div>
  {show&&<div className="achievement-help-copy" role="status"><strong>Как включить режим фокуса</strong><p>Упрощённый режим: откройте задачу и нажмите значок таймера в нижней панели. Профессиональный режим: нажмите «Фокус» в верхнем меню и выберите задачи. Затем задайте длительность и запустите таймер. Паузы не учитываются.</p></div>}
  <div className="achievement-roadmap-track" role="progressbar" aria-label={item.title} aria-valuemin={0} aria-valuemax={item.target} aria-valuenow={done}><i style={{width:100*done/Math.max(1,item.target)+'%'}}/></div>
 </div>;
}
export function AchievementSummary({progress,error,onOpen}:{progress:AchievementProgress|null;error?:boolean;onOpen:()=>void}){
 return <div className="achievement-summary">
  <button type="button" className="achievement-summary-title" onClick={onOpen}><Sparkles size={16}/><span>{progress?.finished?'Все достижения выполнены':progress?'Уровень '+progress.level+(progress.levelTitle?' · '+progress.levelTitle:''):'Загрузка…'}</span><ChevronDown size={16}/></button>
  {progress&&achievementItems(progress).map(i=><AchievementRow key={i.key} item={i} help={false}/>)}
  {error&&<small role="status">Не удалось обновить прогресс.</small>}
 </div>;
}
export function AchievementRoadmap({progress}:{progress:AchievementProgress|null}){
 if(!progress)return <section className="achievement-roadmap"><h3>Уровни и достижения</h3><p>Загружаем достижения…</p></section>;
 const levels:AchievementLevel[]=progress.levels??[{level:progress.level,title:progress.levelTitle??'',status:progress.finished?'completed':'active',items:achievementItems(progress)}];
 return <section className="achievement-roadmap" aria-label="Все уровни достижений">
  <header><h3>Уровни и достижения</h3><small>{levels.filter(l=>l.status==='completed').length} из {levels.length}</small></header>
  {levels.map(l=><details key={l.level} className={'achievement-roadmap-level '+l.status} open={l.status==='active'||undefined}>
   <summary>{l.status==='completed'?<CheckCircle2 size={17}/>:l.status==='locked'?<LockKeyhole size={16}/>:<Sparkles size={17}/>}
    <span><b>Уровень {l.level}</b>{l.title&&<small>{l.title}</small>}</span><em>{l.status==='completed'?'Пройден':l.status==='active'?'Текущий':'Впереди'}</em><ChevronDown size={16}/>
   </summary>
   <div className="achievement-roadmap-body">{l.grandfathered&&<p>Уровень пройден до обновления системы.</p>}{l.items.map(i=><AchievementRow key={i.key} item={i} help/>)}</div>
  </details>)}
 </section>;
}
