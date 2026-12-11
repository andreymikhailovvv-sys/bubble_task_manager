import { useEffect,useRef,useState } from 'react';
import {isCentralNoticeBusy,useCentralNoticeBusy} from '../lib/centralNoticeState';
export type RatingCelebration={before:number;after:number;sequence:number};
/** A single coalesced rating animation waits behind task and achievement celebrations. */
export function useRatingCelebration(userId:string|undefined,score:number|undefined,blocked:boolean){
 const centralBusy=useCentralNoticeBusy();
 const last=useRef<{id:string;score:number}|null>(null),sequence=useRef(0);
 const [pending,setPending]=useState<RatingCelebration|null>(null),[active,setActive]=useState<RatingCelebration|null>(null);
 useEffect(()=>{
  if(!userId||score===undefined){last.current=null;setPending(null);setActive(null);return;}
  if(window.parent===window)window.dispatchEvent(new CustomEvent('btm:rating-observed',{detail:{id:userId,score}}));
  const previous=last.current;last.current={id:userId,score};
  if(!previous||previous.id!==userId){setPending(null);setActive(null);return;}
  if(isCentralNoticeBusy()){setPending(null);setActive(null);return;}
  if(score>previous.score+0.00001){const next={before:previous.score,after:score,sequence:++sequence.current};setPending(old=>old?{...next,before:old.before}:next);}
 },[userId,score]);
 useEffect(()=>{if(centralBusy){setPending(null);setActive(null);}},[centralBusy]);
 useEffect(()=>{
  if(blocked||centralBusy||active||!pending)return;
  const timer=window.setTimeout(()=>{setActive(pending);setPending(null);},0);
  return()=>window.clearTimeout(timer);
 },[blocked,centralBusy,active,pending]);
 useEffect(()=>{if(!active||blocked)return;const timer=window.setTimeout(()=>setActive(null),4000);return()=>window.clearTimeout(timer);},[active,blocked]);
 return blocked||centralBusy?undefined:active??undefined;
}
