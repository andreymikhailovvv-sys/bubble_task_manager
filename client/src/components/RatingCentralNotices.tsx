import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {createPortal} from 'react-dom';
import {Sparkles,X} from 'lucide-react';
import {api} from '../lib/api';
import './RatingCentralNotices.css';

const MILESTONES=[30,50,80,100] as const;
type Milestone=typeof MILESTONES[number];
type Observation={id:string;score:number};
export function crossedRatingMilestones(before:number,after:number,seen:readonly number[]){
 return MILESTONES.filter(n=>before<n&&after>=n&&!seen.includes(n));
}
export function RatingCentralNotices(){
 const state=useRef<{id:string;score:number;seen:number[]}|null>(null);
 const [queue,setQueue]=useState<Milestone[]>([]);
 const [ready,setReady]=useState(false);
 const active=ready?queue[0]:undefined;
 useEffect(()=>{
  let alive=true,busy=false;
  const observe=(value:Observation)=>{
   if(!alive||!value.id||!Number.isFinite(value.score))return;
   const key='btm:'+value.id+':rating-milestones-v1';
   const old=state.current;
   if(!old||old.id!==value.id){
    let saved:{score:number;seen:number[]}|null=null;
    try{const parsed=JSON.parse(localStorage.getItem(key)||'null');if(parsed&&Number.isFinite(parsed.score)&&Array.isArray(parsed.seen))saved=parsed;}catch{/* Storage optional */}
    const seen=saved?.seen??MILESTONES.filter(n=>n<=value.score);
    const reached=saved?crossedRatingMilestones(saved.score,value.score,seen):[];
    state.current={...value,seen:[...new Set([...seen,...reached])]};
    setQueue(reached);
   }else{
    const reached=crossedRatingMilestones(old.score,value.score,old.seen);
    state.current={...value,seen:[...new Set([...old.seen,...reached])]};
    if(reached.length)setQueue(q=>[...q,...reached]);
   }
   try{localStorage.setItem(key,JSON.stringify(state.current));}catch{/* Storage optional */}
  };
  const event=(e:Event)=>observe((e as CustomEvent<Observation>).detail);
  const poll=async()=>{if(busy||document.visibilityState==='hidden')return;busy=true;try{const {user}=await api.getMe();if(user)observe({id:user.id,score:user.efficiencyScore??0});}catch{/* not signed in or transient network error */}finally{busy=false;}};
  window.addEventListener('btm:rating-observed',event);window.addEventListener('focus',poll);
  void poll();const interval=window.setInterval(poll,15000);
  return()=>{alive=false;window.removeEventListener('btm:rating-observed',event);window.removeEventListener('focus',poll);window.clearInterval(interval);};
 },[]);
 useEffect(()=>{
  if(!queue.length){setReady(false);return;}
  const check=()=>setReady(!document.querySelector('.tp-achievement-celebration')&&!document.querySelector('.planik-mascot[data-completion="true"]:not([data-rating-celebration="true"])'));
  check();const timer=window.setInterval(check,200);return()=>window.clearInterval(timer);
 },[queue.length]);
 useEffect(()=>{if(active===undefined)return;const timeout=window.setTimeout(()=>setQueue(q=>q.slice(1)),4600);return()=>window.clearTimeout(timeout);},[active]);
 useEffect(()=>{if(active===undefined)return;const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setQueue(q=>q.slice(1));}};window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true);},[active]);
 if(active===undefined)return null;
 return createPortal(<div className="central-notice-backdrop" role="dialog" aria-modal="true" aria-label="Рубеж рейтинга" onClick={()=>setQueue(q=>q.slice(1))}><section key={active} className="central-notice-card" onClick={e=>e.stopPropagation()}><button type="button" className="central-notice-close" aria-label="Закрыть" onClick={()=>setQueue(q=>q.slice(1))}><X size={19}/></button><Sparkles size={28}/><span className="central-notice-eyebrow">НОВЫЙ РУБЕЖ</span><h2>Рейтинг эффективности</h2><div className="central-notice-rating" style={{'--rating':active+'%'} as CSSProperties}><strong>{active}<small>/100</small></strong></div><b>{active===100?'Максимальный рейтинг достигнут!':'Достигнут рейтинг '+active+'!'}</b><p>Результат последовательной работы. Продолжайте в том же темпе.</p></section></div>,document.body);
}
