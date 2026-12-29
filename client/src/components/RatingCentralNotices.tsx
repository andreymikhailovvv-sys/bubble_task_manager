import { listenWorkspaceChanges } from '../lib/workspaceChanges';
import {useEffect,useId,useRef,useState,useSyncExternalStore,type CSSProperties,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {Check,CheckCircle2,Droplets,Flame,Gift,Sparkles,Utensils,X} from 'lucide-react';
import {api} from '../lib/api';
import {observeRating,getRatingNoticeSnapshot,subscribeRatingNotices,getRatingObservationRevision,dismissRatingNotice,type Milestone} from '../lib/ratingMilestones';
import {setCentralNoticeBusy} from '../lib/centralNoticeState';
import type {NutritionGoalNotice} from '../lib/nutritionGoalNotices';
import type {AchievementChange,CompletedAchievementLevel} from '../lib/achievementChanges';
import {strikeDayWord,strikeWeekday,type StrikeStatus} from '../lib/strikeMode';
import './RatingCentralNotices.css';
type Notice=({kind:'nutrition-goal'}&NutritionGoalNotice)|{kind:'habit-completion';id:string;habitId:string;title:string;completedAt:string;automatic:boolean}|{kind:'task-completion';id:string;scope:'daily'|'all';bonus:number}|{kind:'strike';status:StrikeStatus;nutrition?:boolean}|{kind:'goal';id:string;title:string}|{kind:'rating';value:Milestone}|({kind:'level'}&CompletedAchievementLevel)|({kind:'achievement'}&AchievementChange);
function Fireworks({count=36,palette=['#a18bd5','#f7c66e','#56d5a1','#7cc9f2','#f59ab6']}:{count?:number;palette?:string[]}={}){return <div className="central-fireworks" aria-hidden="true">{Array.from({length:count},(_,i)=>{
 const a=i*Math.PI*2/count;
 return <i key={i} style={{'--fx':Math.cos(a)*(130+i%3*35)+'px','--fy':Math.sin(a)*(120+i%4*22)+'px','--fc':palette[i%palette.length],'--fd':i%4*35+'ms'} as CSSProperties}/>;
})}</div>}
/** Keep the result area mounted so the entire card expands smoothly, not just its checkmark. */
function NoticeResult({visible,children}:{visible:boolean;children:ReactNode}){
 return <div className="central-notice-result" data-visible={visible} aria-hidden={!visible}><div className="central-notice-result-clip"><div className="central-notice-result-content">{children}</div></div></div>;
}
function NoticeDialog({notice,onClose}:{notice:Notice;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),[stage,setStage]=useState(0);
 const gradientId='central-rating-'+useId().replace(/:/g,'');
 const manual=notice.kind==='level'||notice.kind==='strike';
 useEffect(()=>{
  dialog.current?.showModal();
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const times=notice.kind==='level'?[80,760,1440,2120]:notice.kind==='strike'?[800,1500]:[80,820];
  const timers=reduced?[]:times.map((ms,i)=>window.setTimeout(()=>setStage(i+1),ms));
  if(reduced)setStage(notice.kind==='level'?4:2);
  return()=>{timers.forEach(t=>window.clearTimeout(t));dialog.current?.close();};
 },[notice]);
 return createPortal(<dialog ref={dialog} className={'central-notice-backdrop central-notice-dialog'+(notice.kind==='nutrition-goal'||(notice.kind==='strike'&&notice.nutrition)?' central-nutrition-notice':'')} aria-label={notice.kind==='nutrition-goal'?'Дневной ориентир достигнут':notice.kind==='strike'?'Ударный режим':notice.kind==='level'?'Уровень пройден':notice.kind==='rating'?'Рубеж рейтинга':notice.kind==='habit-completion'?'Привычка завершена':notice.kind==='task-completion'?'Все задачи выполнены':notice.kind==='goal'?'Цель достигнута':'Достижение выполнено'} data-dismiss-mode={manual?'manual':'auto'} onCancel={e=>{e.preventDefault();if(!manual)onClose();}} onClick={e=>{if(!manual&&e.target===e.currentTarget)onClose();}}>
  <section className="central-notice-card"><button type="button" className="central-notice-close" aria-label="Закрыть" onClick={onClose}><X size={19}/></button>{notice.kind==='nutrition-goal'?(notice.metric==='waterMl'?<Droplets size={32}/>:<Utensils size={32}/>):<Sparkles size={28}/>}
  {notice.kind==='nutrition-goal'?<><span className="central-notice-eyebrow">РАЦИОНЫЧ AI · ДНЕВНАЯ ЦЕЛЬ</span><h2>{notice.metric==='waterMl'?'Цель по воде достигнута!':'Дневной ориентир по калориям достигнут!'}</h2><strong className="central-nutrition-value">{stage?100:0}%</strong><div className="central-level-track central-single-track" role="progressbar" aria-label="Прогресс дневной цели" aria-valuemin={0} aria-valuemax={100} aria-valuenow={stage?100:0}><i style={{width:stage?'100%':'0%'}}/></div><p>{notice.total.toLocaleString('ru-RU',{maximumFractionDigits:2})} / {notice.goal.toLocaleString('ru-RU')} {notice.metric==='waterMl'?'мл':'ккал'}</p><NoticeResult visible={stage===2}><CheckCircle2 size={44} className="central-level-check"/><b>Дневная цель достигнута</b></NoticeResult>{stage===2&&<Fireworks palette={['#ac3267','#ed9dc0','#f7c5d9','#d87ebc','#56d5a1']}/>}</>:notice.kind==='strike'?<><span className="central-notice-eyebrow">{notice.nutrition?'РАЦИОНЫЧ AI · УДАРНЫЙ РЕЖИМ':'УДАРНЫЙ РЕЖИМ'}</span><h2>{notice.nutrition?'Дневной ориентир по калориям достигнут!':'Вы сегодня эффективны, так держать'}</h2><Flame className="central-strike-flame" size={48} aria-hidden="true"/><strong>{notice.status.streak} {strikeDayWord(notice.status.streak)} подряд</strong><div className="central-strike-days" aria-label="Серия ударного режима">{notice.status.days.map(day=>{
   const qualified=day.qualified&&(day.offset!==0||stage>0);
   return <div key={day.key} className="central-strike-day" data-current={day.offset===0} data-qualified={qualified} data-checkpoint={!!day.checkpoint}><span className="central-strike-circle" aria-label={day.key+(qualified?' — ударный день':'')}>{qualified?<Check size={19} className={day.offset===0?'central-strike-check':undefined}/>:day.checkpoint?<Gift size={16}/>:null}</span><small>{strikeWeekday(day.key)}</small><b>{day.checkpoint?day.checkpoint+' '+strikeDayWord(day.checkpoint):'\u00a0'}</b></div>;
  })}</div>{notice.status.checkpoint&&<div className="central-strike-congrats"><Gift size={20}/><b>Поздравляем! {notice.status.checkpoint} {strikeDayWord(notice.status.checkpoint)} в ударном режиме!</b></div>}{notice.status.nextCheckpoint!==null&&notice.status.daysUntil!==null&&<p>Через {notice.status.daysUntil} {strikeDayWord(notice.status.daysUntil!)} будет чекпоинт ({notice.status.nextCheckpoint} {strikeDayWord(notice.status.nextCheckpoint)})</p>}{stage===2&&notice.status.checkpoint&&<Fireworks count={Math.min(140,32+Math.round(Math.sqrt(notice.status.checkpoint)*7))}/>}</>:notice.kind==='level'?<><span className="central-notice-eyebrow">УРОВЕНЬ {notice.level} ПРОЙДЕН</span><h2>{notice.title}</h2><div className="central-level-items">
   {notice.items.map((item,i)=><div className="central-level-item" key={item.key}><div><span>{item.title}</span>{stage>i+1?<CheckCircle2 className="central-level-check" size={19}/>:<b>{stage>i?item.target:0}/{item.target}</b>}</div><div className="central-level-track" role="progressbar" aria-label={item.title} aria-valuemin={0} aria-valuemax={item.target} aria-valuenow={stage>i?item.target:0}><i style={{width:stage>i?'100%':'0%'}}/></div></div>)}
  </div><NoticeResult visible={stage===4}><b>Все три достижения выполнены!</b>{notice.rewards?.length>0&&<div className="central-level-rewards"><div><Gift size={18}/><strong>Полученные награды</strong></div>{notice.rewards.map(reward=><div key={reward.variant+':'+reward.kind+':'+reward.id} className="central-level-reward"><span>{reward.name}</span><small>{reward.kind==='skin'?'Скин':'Аксессуар'} · {reward.variant==='planner'?'Планик':'Экономыч'}</small></div>)}</div>}</NoticeResult>{stage===4&&<Fireworks/>}</>:
  notice.kind==='habit-completion'?<><span className="central-notice-eyebrow">ПРИВЫЧКА ЗАВЕРШЕНА</span><h2>{notice.title}</h2><strong>{stage?100:0}%</strong><div className="central-level-track central-single-track" role="progressbar" aria-label="Привычка завершена" aria-valuemin={0} aria-valuemax={100} aria-valuenow={stage?100:0}><i style={{width:stage?'100%':'0%'}}/></div><NoticeResult visible={stage===2}><CheckCircle2 size={54} className="central-level-check"/><b>Привычка завершена!</b></NoticeResult>{stage===2&&<Fireworks/>}</>:
  notice.kind==='task-completion'?<><span className="central-notice-eyebrow">ПЛАН ВЫПОЛНЕН</span><h2>{notice.scope==='daily'?'Все задачи на сегодня выполнены!':'Все задачи выполнены!'}</h2><strong>+{notice.bonus} рейтинга</strong><p>До максимального рейтинга 100.</p><NoticeResult visible={stage===2}><CheckCircle2 size={54} className="central-level-check"/></NoticeResult>{stage===2&&<Fireworks count={notice.scope==='all'?72:36}/>}</>:
  notice.kind==='goal'?<><span className="central-notice-eyebrow">ЦЕЛЬ ДОСТИГНУТА</span><h2>{notice.title}</h2><strong>{stage?100:0}%</strong><div className="central-level-track central-single-track" role="progressbar" aria-label="Прогресс цели" aria-valuemin={0} aria-valuemax={100} aria-valuenow={stage?100:0}><i style={{width:stage?'100%':'0%'}}/></div><NoticeResult visible={stage===2}><CheckCircle2 size={44} className="central-level-check"/><b>Цель достигнута!</b></NoticeResult>{stage===2&&<Fireworks/>}</>:
  notice.kind==='rating'?<><span className="central-notice-eyebrow">НОВЫЙ РУБЕЖ</span><h2>Рейтинг эффективности</h2><div className="central-notice-rating" data-complete={notice.value===100} role="img" aria-label={'Рейтинг '+notice.value+' из 100'} style={{'--rating-offset':100-notice.value} as CSSProperties}>
    <svg viewBox="0 0 128 128" aria-hidden="true">
     <defs><linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stopColor="#a477ed"/><stop offset="100%" stopColor="#d87ebc"/></linearGradient></defs>
     <circle className="central-notice-rating-track" cx="64" cy="64" r="57" fill="none" strokeWidth="9"/>
     <circle className="central-notice-rating-fill" cx="64" cy="64" r="57" fill="none" stroke={notice.value===100?'var(--cn-success)':'url(#'+gradientId+')'} strokeWidth="9" strokeLinecap="round" pathLength="100" strokeDasharray="100" strokeDashoffset={100-notice.value} transform="rotate(-90 64 64)"/>
    </svg>
    <strong className="central-notice-rating-value" aria-hidden="true">{notice.value}<small>/100</small></strong>
    {notice.value===100&&<span className="central-notice-rating-check" aria-hidden="true"><Check size={55} strokeWidth={3}/></span>}
   </div>
   <b>{notice.value===100?'Максимальный рейтинг достигнут!':'Достигнут рейтинг '+notice.value+'!'}</b><p>Результат последовательной работы. Продолжайте в том же темпе.</p></>:
  <><span className="central-notice-eyebrow">ДОСТИЖЕНИЕ</span><h2>{notice.title}</h2><strong>{stage?notice.after:notice.before} / {notice.total}</strong><div className="central-level-track central-single-track" role="progressbar" aria-label={notice.title} aria-valuemin={0} aria-valuemax={notice.total} aria-valuenow={stage?notice.after:notice.before}><i style={{width:100*(stage?notice.after:notice.before)/Math.max(1,notice.total)+'%'}}/></div><NoticeResult visible={stage===2}><CheckCircle2 size={44} className="central-level-check"/><b>Достижение выполнено!</b></NoticeResult>{stage===2&&<Fireworks/>}</>}
  </section></dialog>,document.body);
}
type AchievementNotice=Exclude<Notice,{kind:'rating'}>;
type Pending={owner:string;notice:AchievementNotice};
type Active={owner:string;notice:Notice};
export function RatingCentralNotices({nutritionOnly=false}:{nutritionOnly?:boolean}={}){
 const {id,queue}=useSyncExternalStore(subscribeRatingNotices,getRatingNoticeSnapshot,getRatingNoticeSnapshot);
 const [pending,setPending]=useState<Pending[]>([]);
 const [active,setActive]=useState<Active|null>(null);
 const activeRef=useRef<Active|null>(null);activeRef.current=active;
 const owner=useRef<string|null>(null);
 useEffect(()=>{
  let alive=true,busy=false,strikeBusy=false;
  const strikeSeen=new Set<string>();
  const account=(next:string)=>{
   if(owner.current===next)return;
   owner.current=next;
   setPending(old=>old.filter(p=>p.owner===next));
   if(activeRef.current?.owner!==next)setActive(null);
  };
  const append=(userId:string,notice:AchievementNotice)=>{
   if(!userId||window.parent!==window)return;
   const known=getRatingNoticeSnapshot().id;
   if(known&&known!==userId)return;
   account(userId);setCentralNoticeBusy(true);
   setPending(old=>[...old,{owner:userId,notice}]);
  };
  const nutritionGoal=(e:Event)=>{const {userId,...value}=(e as CustomEvent<NutritionGoalNotice&{userId:string}>).detail;append(userId,{kind:'nutrition-goal',...value});};
  window.addEventListener('btm:central-nutrition-goal',nutritionGoal);
  const nutritionStrike=(e:Event)=>{const status=(e as CustomEvent<StrikeStatus>).detail;append(status.userId,{kind:'strike',status,nutrition:true});};
  if(nutritionOnly)window.addEventListener('btm:central-nutrition-strike',nutritionStrike);
  if(nutritionOnly)return()=>{window.removeEventListener('btm:central-nutrition-goal',nutritionGoal);window.removeEventListener('btm:central-nutrition-strike',nutritionStrike);setCentralNoticeBusy(false);};
  const level=(e:Event)=>{const {userId,...value}=(e as CustomEvent<CompletedAchievementLevel&{userId:string}>).detail;append(userId,{kind:'level',...value});};
  const achievement=(e:Event)=>{const {userId,...value}=(e as CustomEvent<AchievementChange&{userId:string}>).detail;append(userId,{kind:'achievement',...value});};
  const goal=(e:Event)=>{const {userId,id,title}=(e as CustomEvent<{userId:string;id:string;title:string}>).detail;append(userId,{kind:'goal',id,title});};
  const poll=async()=>{if(busy||document.visibilityState==='hidden')return;busy=true;const revision=getRatingObservationRevision();
   try{const {user}=await api.getMe();if(alive&&user&&revision===getRatingObservationRevision())observeRating({id:user.id,score:user.efficiencyScore??0});}
   catch{/* transient */}finally{busy=false;}
  };
  const pollStrike=async()=>{if(strikeBusy||document.visibilityState==='hidden'||window.parent!==window)return;const userId=getRatingNoticeSnapshot().id;if(!userId)return;strikeBusy=true;
   try{const status=await api.getPlannerStrike();if(!alive||status.userId!==userId||getRatingNoticeSnapshot().id!==userId||!status.qualified||!Array.isArray(status.days))return;
    const key='btm:'+userId+':strike-celebrated:'+status.today;let seen=strikeSeen.has(key);try{seen=seen||localStorage.getItem(key)==='1';}catch{/* optional */}if(seen)return;
    strikeSeen.add(key);try{localStorage.setItem(key,'1');}catch{/* in-memory */}append(userId,{kind:'strike',status});
   }catch{/* transient */}finally{strikeBusy=false;}
  };
  let completionBusy=false,completionAgain=false;const completionSeen=new Set<string>();
  const pollCompletion=async()=>{if(completionBusy||document.visibilityState==='hidden'||window.parent!==window)return;const userId=getRatingNoticeSnapshot().id;if(!userId)return;completionBusy=true;
   try{const response=await api.getTaskCompletionRewards();if(!alive||response.userId!==userId||getRatingNoticeSnapshot().id!==userId||!Array.isArray(response.rewards))return;
    for(const reward of response.rewards){const key='btm:'+userId+':task-completion:'+reward.id;let seen=completionSeen.has(key);try{seen=seen||localStorage.getItem(key)==='1';}catch{}if(seen)continue;
     completionSeen.add(key);try{localStorage.setItem(key,'1');}catch{}append(userId,{kind:'task-completion',...reward});}
    for(const habit of response.habitCompletions??[]){const key='btm:'+userId+':habit-completion:'+habit.id;let seen=completionSeen.has(key);try{seen=seen||localStorage.getItem(key)==='1';}catch{}if(seen)continue;
      completionSeen.add(key);try{localStorage.setItem(key,'1');}catch{}append(userId,{kind:'habit-completion',...habit});
      window.dispatchEvent(new CustomEvent('btm:habit-completed',{detail:{userId,...habit}}));}
   }catch{}finally{completionBusy=false;if(completionAgain&&alive){completionAgain=false;void pollCompletion();}}
  };
  const habitChanged=()=>{if(completionBusy){completionAgain=true;return;}void pollCompletion();};
  window.addEventListener('btm:habit-completion-changed',habitChanged);
  const ratingChanged=()=>{const snapshot=getRatingNoticeSnapshot();if(snapshot.id){account(snapshot.id);void pollStrike();void pollCompletion();}};
  const unsubscribe=subscribeRatingNotices(ratingChanged);
  window.addEventListener('btm:central-goal',goal);window.addEventListener('btm:central-level',level);window.addEventListener('btm:central-achievement',achievement);const refresh=()=>{void poll();void pollStrike();void pollCompletion();};
  ratingChanged();void poll();const unsubscribeChanges=listenWorkspaceChanges(refresh);
  return()=>{alive=false;unsubscribe();window.removeEventListener('btm:central-nutrition-goal',nutritionGoal);window.removeEventListener('btm:habit-completion-changed',habitChanged);window.removeEventListener('btm:central-goal',goal);window.removeEventListener('btm:central-level',level);window.removeEventListener('btm:central-achievement',achievement);unsubscribeChanges();setCentralNoticeBusy(false);};
 },[]);
 useEffect(()=>{
  if(active)return;
  if(!nutritionOnly&&id&&queue.length){setActive({owner:id,notice:{kind:'rating',value:queue[0]}});return;}
  if(pending.length){setActive(pending[0]);setPending(old=>old.slice(1));}
 },[id,queue,pending,active,nutritionOnly]);
 useEffect(()=>{setCentralNoticeBusy(Boolean(active||pending.length||(!nutritionOnly&&queue.length)));},[active,pending,queue,nutritionOnly]);
 const dismiss=()=>{
  const current=activeRef.current;if(!current)return;
  if(current.notice.kind==='rating')dismissRatingNotice(current.owner,current.notice.value);
  activeRef.current=null;setActive(null);
 };
 useEffect(()=>{if(!active||active.notice.kind==='level'||active.notice.kind==='strike')return;const timeout=window.setTimeout(dismiss,4600);return()=>window.clearTimeout(timeout);},[active]);
 return active?<NoticeDialog key={active.owner+':'+(active.notice.kind==='level'?'level-'+active.notice.level:active.notice.kind==='rating'?'rating-'+active.notice.value:active.notice.kind==='strike'?'strike-'+active.notice.status.today:active.notice.kind==='habit-completion'?'habit-completion-'+active.notice.id:active.notice.kind==='task-completion'?'task-completion-'+active.notice.id:active.notice.kind==='goal'?'goal-'+active.notice.id:active.notice.kind==='nutrition-goal'?'nutrition-goal-'+active.notice.id:'achievement-'+active.notice.title)} notice={active.notice} onClose={dismiss}/>:null;
}
