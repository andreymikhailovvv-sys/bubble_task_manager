import { useEffect,useRef,useState,useSyncExternalStore } from 'react';
import {getRatingNoticeSnapshot,subscribeRatingNotices,observeRating,ratingNoticeClaimsChange,ratingCelebrationRange} from '../lib/ratingMilestones';
import {isCentralNoticeBusy,useCentralNoticeBusy} from '../lib/centralNoticeState';
export type RatingCelebration={before:number;after:number;sequence:number;capped?:boolean};
/** Central notices own milestone crossings; Planik handles ordinary increases only. */
export function useRatingCelebration(userId:string|undefined,score:number|undefined,blocked:boolean,lastActivity?:string|Date|null){
 const last=useRef<{id:string;score:number;activity:number}|null>(null),sequence=useRef(0);
 const [pending,setPending]=useState<RatingCelebration|null>(null),[active,setActive]=useState<RatingCelebration|null>(null);
 const notices=useSyncExternalStore(subscribeRatingNotices,getRatingNoticeSnapshot,getRatingNoticeSnapshot);
 const centralEnabled=window.parent===window;
 const achievementBusy=useCentralNoticeBusy();
 const centralPriority=centralEnabled&&(achievementBusy||notices.id===userId&&notices.queue.length>0);
 useEffect(()=>{
  if(!userId||score===undefined){last.current=null;setPending(null);setActive(null);return;}
  const claimed=centralEnabled?observeRating({id:userId,score}):[];
  const activity=lastActivity?new Date(lastActivity).getTime():0;
  const previous=last.current;last.current={id:userId,score,activity};
  if(!previous||previous.id!==userId){setPending(null);setActive(null);return;}
  const current=getRatingNoticeSnapshot();
  const range=ratingCelebrationRange(previous.score,score,previous.activity,activity);
  const centralClaims=centralEnabled&&(isCentralNoticeBusy()||(current.id===userId&&current.queue.length>0)||ratingNoticeClaimsChange(previous.score,score,claimed));
  if(centralClaims&&!range?.capped){setPending(old=>old?.capped?old:null);setActive(null);return;}
  if(range){const next={...range,sequence:++sequence.current};setPending(old=>old&&!next.capped?{...next,before:old.before,capped:old.capped}:next);}
 },[userId,score,centralEnabled,lastActivity]);
 useEffect(()=>{
  if(centralPriority){setPending(old=>old?.capped?old:active?.capped?active:null);setActive(null);}
 },[centralPriority,active]);
 useEffect(()=>{
  if(blocked||centralPriority||active||!pending)return;
  const timer=window.setTimeout(()=>{
   const current=getRatingNoticeSnapshot();
   if(!centralEnabled||(!isCentralNoticeBusy()&&(current.id!==userId||!current.queue.length))){setActive(pending);setPending(null);}
   else if(!pending.capped)setPending(null);
  },0);
  return()=>window.clearTimeout(timer);
 },[blocked,centralPriority,active,pending,centralEnabled,userId]);
 useEffect(()=>{if(!active||blocked||centralPriority)return;const timer=window.setTimeout(()=>setActive(null),4000);return()=>window.clearTimeout(timer);},[active,blocked,centralPriority]);
 return blocked||centralPriority?undefined:active??undefined;
}
