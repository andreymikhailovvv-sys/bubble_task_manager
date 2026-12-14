import {useEffect,useId,useRef,useState,useSyncExternalStore,type CSSProperties} from 'react';
import {createPortal} from 'react-dom';
import {Check,CheckCircle2,Gift,Sparkles,X} from 'lucide-react';
import {api} from '../lib/api';
import {observeRating,getRatingNoticeSnapshot,subscribeRatingNotices,getRatingObservationRevision,dismissRatingNotice,type Milestone} from '../lib/ratingMilestones';
import {setCentralNoticeBusy} from '../lib/centralNoticeState';
import type {AchievementChange,CompletedAchievementLevel} from '../lib/achievementChanges';
import './RatingCentralNotices.css';
type Notice={kind:'goal';id:string;title:string}|{kind:'rating';value:Milestone}|({kind:'level'}&CompletedAchievementLevel)|({kind:'achievement'}&AchievementChange);
function Fireworks(){return <div className="central-fireworks" aria-hidden="true">{Array.from({length:36},(_,i)=>{
 const a=i*Math.PI*2/36;
 return <i key={i} style={{'--fx':Math.cos(a)*(130+i%3*35)+'px','--fy':Math.sin(a)*(120+i%4*22)+'px','--fc':['#a18bd5','#f7c66e','#56d5a1','#7cc9f2','#f59ab6'][i%5],'--fd':i%4*35+'ms'} as CSSProperties}/>;
})}</div>}
function NoticeDialog({notice,onClose}:{notice:Notice;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),[stage,setStage]=useState(0);
 const gradientId='central-rating-'+useId().replace(/:/g,'');
 useEffect(()=>{
  dialog.current?.showModal();
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const times=notice.kind==='level'?[80,760,1440,2120]:[80,820];
  const timers=reduced?[]:times.map((ms,i)=>window.setTimeout(()=>setStage(i+1),ms));
  if(reduced)setStage(notice.kind==='level'?4:2);
  return()=>{timers.forEach(t=>window.clearTimeout(t));dialog.current?.close();};
 },[notice]);
 return createPortal(<dialog ref={dialog} className="central-notice-backdrop central-notice-dialog" aria-label={notice.kind==='level'?'Уровень пройден':notice.kind==='rating'?'Рубеж рейтинга':notice.kind==='goal'?'Цель достигнута':'Достижение выполнено'} data-dismiss-mode={notice.kind==='level'?'manual':'auto'} onCancel={e=>{e.preventDefault();if(notice.kind!=='level')onClose();}} onClick={e=>{if(notice.kind!=='level'&&e.target===e.currentTarget)onClose();}}>
  <section className="central-notice-card"><button type="button" className="central-notice-close" aria-label="Закрыть" onClick={onClose}><X size={19}/></button><Sparkles size={28}/>
  {notice.kind==='level'?<><span className="central-notice-eyebrow">УРОВЕНЬ {notice.level} ПРОЙДЕН</span><h2>{notice.title}</h2><div className="central-level-items">
   {notice.items.map((item,i)=><div className="central-level-item" key={item.key}><div><span>{item.title}</span>{stage>i+1?<CheckCircle2 className="central-level-check" size={19}/>:<b>{stage>i?item.target:0}/{item.target}</b>}</div><div className="central-level-track" role="progressbar" aria-label={item.title} aria-valuemin={0} aria-valuemax={item.target} aria-valuenow={stage>i?item.target:0}><i style={{width:stage>i?'100%':'0%'}}/></div></div>)}
  </div>{stage===4?<><b>Все три достижения выполнены!</b>{notice.rewards?.length>0&&<div className="central-level-rewards"><div><Gift size={18}/><strong>Полученные награды</strong></div>{notice.rewards.map(reward=><div key={reward.variant+':'+reward.kind+':'+reward.id} className="central-level-reward"><span>{reward.name}</span><small>{reward.kind==='skin'?'Скин':'Аксессуар'} · {reward.variant==='planner'?'Планик':'Экономыч'}</small></div>)}</div>}<Fireworks/></>:<p>Завершаем испытания…</p>}</>:
  notice.kind==='goal'?<><span className="central-notice-eyebrow">ЦЕЛЬ ДОСТИГНУТА</span><h2>{notice.title}</h2><strong>{stage?100:0}%</strong><div className="central-level-track central-single-track" role="progressbar" aria-label="Прогресс цели" aria-valuemin={0} aria-valuemax={100} aria-valuenow={stage?100:0}><i style={{width:stage?'100%':'0%'}}/></div>{stage===2&&<><CheckCircle2 size={44} className="central-level-check"/><b>Цель достигнута!</b><Fireworks/></>}</>:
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
  <><span className="central-notice-eyebrow">ДОСТИЖЕНИЕ</span><h2>{notice.title}</h2><strong>{stage?notice.after:notice.before} / {notice.total}</strong><div className="central-level-track central-single-track" role="progressbar" aria-label={notice.title} aria-valuemin={0} aria-valuemax={notice.total} aria-valuenow={stage?notice.after:notice.before}><i style={{width:100*(stage?notice.after:notice.before)/Math.max(1,notice.total)+'%'}}/></div>{stage===2&&<><CheckCircle2 size={44} className="central-level-check"/><b>Достижение выполнено!</b><Fireworks/></>}</>}
  </section></dialog>,document.body);
}
type AchievementNotice=Exclude<Notice,{kind:'rating'}>;
type Pending={owner:string;notice:AchievementNotice};
type Active={owner:string;notice:Notice};
export function RatingCentralNotices(){
 const {id,queue}=useSyncExternalStore(subscribeRatingNotices,getRatingNoticeSnapshot,getRatingNoticeSnapshot);
 const [pending,setPending]=useState<Pending[]>([]);
 const [active,setActive]=useState<Active|null>(null);
 const activeRef=useRef<Active|null>(null);activeRef.current=active;
 const owner=useRef<string|null>(null);
 useEffect(()=>{
  let alive=true,busy=false;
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
  const level=(e:Event)=>{const {userId,...value}=(e as CustomEvent<CompletedAchievementLevel&{userId:string}>).detail;append(userId,{kind:'level',...value});};
  const achievement=(e:Event)=>{const {userId,...value}=(e as CustomEvent<AchievementChange&{userId:string}>).detail;append(userId,{kind:'achievement',...value});};
  const goal=(e:Event)=>{const {userId,id,title}=(e as CustomEvent<{userId:string;id:string;title:string}>).detail;append(userId,{kind:'goal',id,title});};
  const poll=async()=>{if(busy||document.visibilityState==='hidden')return;busy=true;const revision=getRatingObservationRevision();
   try{const {user}=await api.getMe();if(alive&&user&&revision===getRatingObservationRevision())observeRating({id:user.id,score:user.efficiencyScore??0});}
   catch{/* transient */}finally{busy=false;}
  };
  const ratingChanged=()=>{const snapshot=getRatingNoticeSnapshot();if(snapshot.id)account(snapshot.id);};
  const unsubscribe=subscribeRatingNotices(ratingChanged);
  window.addEventListener('btm:central-goal',goal);window.addEventListener('btm:central-level',level);window.addEventListener('btm:central-achievement',achievement);window.addEventListener('focus',poll);
  ratingChanged();void poll();const interval=window.setInterval(poll,15000);
  return()=>{alive=false;unsubscribe();window.removeEventListener('btm:central-goal',goal);window.removeEventListener('btm:central-level',level);window.removeEventListener('btm:central-achievement',achievement);window.removeEventListener('focus',poll);window.clearInterval(interval);setCentralNoticeBusy(false);};
 },[]);
 useEffect(()=>{
  if(active)return;
  if(id&&queue.length){setActive({owner:id,notice:{kind:'rating',value:queue[0]}});return;}
  if(pending.length){setActive(pending[0]);setPending(old=>old.slice(1));}
 },[id,queue,pending,active]);
 useEffect(()=>{setCentralNoticeBusy(Boolean(active||pending.length||queue.length));},[active,pending,queue]);
 const dismiss=()=>{
  const current=activeRef.current;if(!current)return;
  if(current.notice.kind==='rating')dismissRatingNotice(current.owner,current.notice.value);
  activeRef.current=null;setActive(null);
 };
 useEffect(()=>{if(!active||active.notice.kind==='level')return;const timeout=window.setTimeout(dismiss,4600);return()=>window.clearTimeout(timeout);},[active]);
 return active?<NoticeDialog key={active.owner+':'+(active.notice.kind==='level'?'level-'+active.notice.level:active.notice.kind==='rating'?'rating-'+active.notice.value:active.notice.kind==='goal'?'goal-'+active.notice.id:'achievement-'+active.notice.title)} notice={active.notice} onClose={dismiss}/>:null;
}
