import {useState} from 'react';
import {CheckCircle2,ChevronDown,HelpCircle,LockKeyhole,Sparkles} from 'lucide-react';
import {achievementItems,type AchievementItem,type AchievementProgress,type AchievementLevel,type AchievementReward} from '../lib/achievementChanges';
import {PlanikMascot} from './PlanikMascot';
import {accessorySkin} from './MascotAccessories';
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
function RewardCards({level,onReward}:{level:AchievementLevel;onReward?:(reward:AchievementReward)=>void}){
 if(!level.rewards?.length)return null;
 return <section className="achievement-rewards" aria-label="Награды за уровень"><b>{level.status==='completed'?'Награды получены':'Награды за уровень'}</b>
 {level.rewards.map(reward=><div className="achievement-reward" key={reward.variant+':'+reward.id}>
  <div className="achievement-reward-art" aria-hidden="true"><PlanikMascot variant={reward.variant} skinId={reward.kind==='skin'?reward.id:accessorySkin('classic',[reward.id])} previewMode="idle"/></div>
  <div className="achievement-reward-copy"><strong>{reward.name}</strong><small>{reward.variant==='planner'?'Планик':'Экономыч'} · {reward.kind==='skin'?'Скин':'Аксессуар'}</small>
   {onReward&&<button type="button" onClick={()=>onReward(reward)}>Посмотреть награду</button>}
  </div>
 </div>)}</section>;
}
export function AchievementRoadmap({progress,onReward}:{progress:AchievementProgress|null;onReward?:(reward:AchievementReward)=>void}){
 if(!progress)return <section className="achievement-roadmap"><h3>Уровни и достижения</h3><p>Загружаем достижения…</p></section>;
 const levels:AchievementLevel[]=progress.levels??[{level:progress.level,title:progress.levelTitle??'',status:progress.finished?'completed':'active',items:achievementItems(progress)}];
 return <section className="achievement-roadmap" aria-label="Все уровни достижений">
  <header><h3>Уровни и достижения</h3><small>{levels.filter(l=>l.status==='completed').length} из {levels.length}</small></header>
  {levels.map(l=><details key={l.level} className={'achievement-roadmap-level '+l.status} open={l.status==='active'||undefined}>
   <summary>{l.status==='completed'?<CheckCircle2 size={17}/>:l.status==='locked'?<LockKeyhole size={16}/>:<Sparkles size={17}/>}
    <span><b>Уровень {l.level}</b>{l.title&&<small>{l.title}</small>}</span><em>{l.status==='completed'?'Пройден':l.status==='active'?'Текущий':'Впереди'}</em><ChevronDown size={16}/>
   </summary>
   <div className="achievement-roadmap-body">{l.grandfathered&&<p>Уровень пройден до обновления системы.</p>}{l.items.map(i=><AchievementRow key={i.key} item={i} help/>)}<RewardCards level={l} onReward={onReward}/></div>
  </details>)}
 </section>;
}
