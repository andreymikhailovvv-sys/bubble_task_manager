import {useEffect,useId,useState,useSyncExternalStore,type CSSProperties} from 'react';
import {createPortal} from 'react-dom';
import {Check,Sparkles,X} from 'lucide-react';
import {api} from '../lib/api';
import {observeRating,getRatingNoticeSnapshot,subscribeRatingNotices,getRatingObservationRevision,dismissRatingNotice} from '../lib/ratingMilestones';
import './RatingCentralNotices.css';

export function RatingCentralNotices(){
 const {id,queue}=useSyncExternalStore(subscribeRatingNotices,getRatingNoticeSnapshot,getRatingNoticeSnapshot);
 const [ready,setReady]=useState(false);
 const active=ready?queue[0]:undefined;
 const gradientId='central-rating-'+useId().replace(/:/g,'');
 useEffect(()=>{
  let alive=true,busy=false;
  const poll=async()=>{
   if(busy||document.visibilityState==='hidden')return;
   busy=true;const revision=getRatingObservationRevision();
   try{
    const {user}=await api.getMe();
    if(alive&&user&&revision===getRatingObservationRevision())observeRating({id:user.id,score:user.efficiencyScore??0});
   }catch{/* not signed in or transient network error */}finally{busy=false;}
  };
  window.addEventListener('focus',poll);
  void poll();const interval=window.setInterval(poll,15000);
  return()=>{alive=false;window.removeEventListener('focus',poll);window.clearInterval(interval);};
 },[]);
 useEffect(()=>{
  if(!queue.length){setReady(false);return;}
  if(ready)return;
  // Respect an existing central achievement, but never wait for the mascot.
  // Once started, the rating queue cannot be interrupted.
  const check=()=>{if(!document.querySelector('.tp-achievement-celebration'))setReady(true);};
  check();const timer=window.setInterval(check,200);return()=>window.clearInterval(timer);
 },[queue.length,ready]);
 useEffect(()=>{if(active===undefined)return;const timeout=window.setTimeout(()=>dismissRatingNotice(id,active),4600);return()=>window.clearTimeout(timeout);},[active,id]);
 useEffect(()=>{if(active===undefined)return;const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();dismissRatingNotice(id,active);}};window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true);},[active,id]);
 if(active===undefined)return null;
 const complete=active===100;
 const close=()=>dismissRatingNotice(id,active);
 return createPortal(<div className="central-notice-backdrop" role="dialog" aria-modal="true" aria-label="Рубеж рейтинга" onClick={close}>
  <section key={id+':'+active} className="central-notice-card" onClick={e=>e.stopPropagation()}>
   <button type="button" className="central-notice-close" aria-label="Закрыть" onClick={close}><X size={19}/></button><Sparkles size={28}/><span className="central-notice-eyebrow">НОВЫЙ РУБЕЖ</span><h2>Рейтинг эффективности</h2>
   <div className="central-notice-rating" data-complete={complete} role="img" aria-label={'Рейтинг '+active+' из 100'} style={{'--rating-offset':100-active} as CSSProperties}>
    <svg viewBox="0 0 128 128" aria-hidden="true">
     <defs><linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stopColor="#a477ed"/><stop offset="100%" stopColor="#d87ebc"/></linearGradient></defs>
     <circle className="central-notice-rating-track" cx="64" cy="64" r="57" fill="none" strokeWidth="9"/>
     <circle className="central-notice-rating-fill" cx="64" cy="64" r="57" fill="none" stroke={complete?'var(--cn-success)':'url(#'+gradientId+')'} strokeWidth="9" strokeLinecap="round" pathLength="100" strokeDasharray="100" strokeDashoffset={100-active} transform="rotate(-90 64 64)"/>
    </svg>
    <strong className="central-notice-rating-value" aria-hidden="true">{active}<small>/100</small></strong>
    {complete&&<span className="central-notice-rating-check" aria-hidden="true"><Check size={55} strokeWidth={3}/></span>}
   </div>
   <b>{complete?'Максимальный рейтинг достигнут!':'Достигнут рейтинг '+active+'!'}</b><p>Результат последовательной работы. Продолжайте в том же темпе.</p>
  </section></div>,document.body);
}
