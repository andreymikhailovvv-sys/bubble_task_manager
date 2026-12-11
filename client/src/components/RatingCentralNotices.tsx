import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {createPortal} from 'react-dom';
import {CheckCircle2,Sparkles,X} from 'lucide-react';
import {api} from '../lib/api';
import {MILESTONES,crossedRatingMilestones,type Milestone} from '../lib/ratingMilestones';
import {setCentralNoticeBusy} from '../lib/centralNoticeState';
import type {AchievementChange,CompletedAchievementLevel} from '../lib/achievementChanges';
import './RatingCentralNotices.css';
type Observation={id:string;score:number};
type Notice={kind:'rating';value:Milestone}|({kind:'level'}&CompletedAchievementLevel)|({kind:'achievement'}&AchievementChange);
function Fireworks(){return <div className="central-fireworks" aria-hidden="true">{Array.from({length:36},(_,i)=>{
 const a=i*Math.PI*2/36;
 return <i key={i} style={{'--fx':Math.cos(a)*(130+i%3*35)+'px','--fy':Math.sin(a)*(120+i%4*22)+'px','--fc':['#a18bd5','#f7c66e','#56d5a1','#7cc9f2','#f59ab6'][i%5],'--fd':i%4*35+'ms'} as CSSProperties}/>;
})}</div>}
function NoticeDialog({notice,onClose}:{notice:Notice;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),[stage,setStage]=useState(0);
 useEffect(()=>{
  dialog.current?.showModal();
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const times=notice.kind==='level'?[80,760,1440,2120]:[80,820];
  const timers=reduced?[]:times.map((ms,i)=>window.setTimeout(()=>setStage(i+1),ms));
  if(reduced)setStage(notice.kind==='level'?4:2);
  return()=>{timers.forEach(t=>window.clearTimeout(t));dialog.current?.close();};
 },[notice]);
 return createPortal(<dialog ref={dialog} className="central-notice-backdrop central-notice-dialog" aria-label={notice.kind==='level'?'Уровень пройден':notice.kind==='rating'?'Рубеж рейтинга':'Достижение выполнено'} onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
  <section className="central-notice-card"><button type="button" className="central-notice-close" aria-label="Закрыть" onClick={onClose}><X size={19}/></button><Sparkles size={28}/>
  {notice.kind==='level'?<><span className="central-notice-eyebrow">УРОВЕНЬ {notice.level} ПРОЙДЕН</span><h2>{notice.title}</h2><div className="central-level-items">
   {notice.items.map((item,i)=><div className="central-level-item" key={item.key}><div><span>{item.title}</span>{stage>i+1?<CheckCircle2 className="central-level-check" size={19}/>:<b>{stage>i?item.target:0}/{item.target}</b>}</div><div className="central-level-track" role="progressbar" aria-label={item.title} aria-valuemin={0} aria-valuemax={item.target} aria-valuenow={stage>i?item.target:0}><i style={{width:stage>i?'100%':'0%'}}/></div></div>)}
  </div>{stage===4?<><b>Все три достижения выполнены!</b><Fireworks/></>:<p>Завершаем испытания…</p>}</>:
  notice.kind==='rating'?<><span className="central-notice-eyebrow">НОВЫЙ РУБЕЖ</span><h2>Рейтинг эффективности</h2><div className="central-notice-ring"><svg viewBox="0 0 128 128" aria-hidden="true"><circle className="central-ring-track" cx="64" cy="64" r="55"/><circle className={'central-ring-fill'+(notice.value===100?' is-max':'')} cx="64" cy="64" r="55" pathLength="100" strokeDasharray={(stage?notice.value:0)+' 100'} transform="rotate(-90 64 64)"/></svg><strong>{notice.value}<small>/100</small></strong></div>{notice.value===100&&stage===2&&<CheckCircle2 size={30} className="central-level-check"/>}<b>{notice.value===100?'Максимальный рейтинг достигнут!':'Достигнут рейтинг '+notice.value+'!'}</b><p>Результат последовательной работы.</p></>:
  <><span className="central-notice-eyebrow">ДОСТИЖЕНИЕ</span><h2>{notice.title}</h2><strong>{stage?notice.after:notice.before} / {notice.total}</strong><div className="central-level-track central-single-track" role="progressbar" aria-label={notice.title} aria-valuemin={0} aria-valuemax={notice.total} aria-valuenow={stage?notice.after:notice.before}><i style={{width:100*(stage?notice.after:notice.before)/Math.max(1,notice.total)+'%'}}/></div>{stage===2&&<><CheckCircle2 size={44} className="central-level-check"/><b>Достижение выполнено!</b><Fireworks/></>}</>}
  </section></dialog>,document.body);
}
export function RatingCentralNotices(){
 const state=useRef<{id:string;score:number;seen:number[]}|null>(null),owner=useRef<string|null>(null),queueRef=useRef<Notice[]>([]);
 const [queue,setQueue]=useState<Notice[]>([]);
 const active=queue[0];
 const publish=(next:Notice[])=>{queueRef.current=next;setCentralNoticeBusy(next.length>0);setQueue(next);};
 const dismiss=()=>publish(queueRef.current.slice(1));
 useEffect(()=>{
  let alive=true,busy=false;
  const account=(id:string)=>{if(owner.current!==id){owner.current=id;publish([]);}};
  const append=(notice:Notice)=>publish([...queueRef.current,notice]);
  const observe=(value:Observation)=>{
   if(!alive||!value.id||!Number.isFinite(value.score))return;
   account(value.id);
   const key='btm:'+value.id+':rating-milestones-v1',old=state.current;
   if(!old||old.id!==value.id){
    let saved:{score:number;seen:number[]}|null=null;
    try{const parsed=JSON.parse(localStorage.getItem(key)||'null');if(parsed&&Number.isFinite(parsed.score)&&Array.isArray(parsed.seen))saved=parsed;}catch{/* Storage optional */}
    const seen=saved?.seen??MILESTONES.filter(n=>n<=value.score);
    const reached=saved?crossedRatingMilestones(saved.score,value.score,seen):[];
    state.current={...value,seen:[...new Set([...seen,...reached])]};
    for(const n of reached)append({kind:'rating',value:n});
   }else{
    const reached=crossedRatingMilestones(old.score,value.score,old.seen);
    state.current={...value,seen:[...new Set([...old.seen,...reached])]};
    for(const n of reached)append({kind:'rating',value:n});
   }
   try{localStorage.setItem(key,JSON.stringify(state.current));}catch{/* Storage optional */}
  };
  const rating=(e:Event)=>observe((e as CustomEvent<Observation>).detail);
  const level=(e:Event)=>{const {userId,...value}=(e as CustomEvent<CompletedAchievementLevel&{userId:string}>).detail;if(userId){account(userId);append({kind:'level',...value});}};
  const achievement=(e:Event)=>{const {userId,...value}=(e as CustomEvent<AchievementChange&{userId:string}>).detail;if(userId){account(userId);append({kind:'achievement',...value});}};
  const poll=async()=>{if(busy||document.visibilityState==='hidden')return;busy=true;try{const {user}=await api.getMe();if(user)observe({id:user.id,score:user.efficiencyScore??0});}catch{/* transient */}finally{busy=false;}};
  window.addEventListener('btm:rating-observed',rating);window.addEventListener('btm:central-level',level);window.addEventListener('btm:central-achievement',achievement);window.addEventListener('focus',poll);
  void poll();const interval=window.setInterval(poll,15000);
  return()=>{alive=false;window.removeEventListener('btm:rating-observed',rating);window.removeEventListener('btm:central-level',level);window.removeEventListener('btm:central-achievement',achievement);window.removeEventListener('focus',poll);window.clearInterval(interval);setCentralNoticeBusy(false);};
 },[]);
 useEffect(()=>{if(!active)return;const timeout=window.setTimeout(dismiss,active.kind==='level'?5400:4600);return()=>window.clearTimeout(timeout);},[active]);
 return active?<NoticeDialog key={active.kind==='level'?'level-'+active.level:active.kind==='rating'?'rating-'+active.value:'achievement-'+active.title} notice={active} onClose={dismiss}/>:null;
}
