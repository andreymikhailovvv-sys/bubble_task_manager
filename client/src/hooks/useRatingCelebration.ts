import { useEffect,useRef,useState,useSyncExternalStore } from 'react';
import {getRatingNoticeSnapshot,subscribeRatingNotices,observeRating,ratingNoticeClaimsChange} from '../lib/ratingMilestones';
import {isCentralNoticeBusy,useCentralNoticeBusy} from '../lib/centralNoticeState';
export type RatingCelebration={before:number;after:number;sequence:number};
/** Central notices own milestone crossings; Planik handles ordinary increases only. */
export function useRatingCelebration(userId:string|undefined,score:number|undefined,blocked:boolean){
 const last=useRef<{id:string;score:number}|null>(null),sequence=useRef(0);
 const [pending,setPending]=useState<RatingCelebration|null>(null),[active,setActive]=useState<RatingCelebration|null>(null);
 const notices=useSyncExternalStore(subscribeRatingNotices,getRatingNoticeSnapshot,getRatingNoticeSnapshot);
 const centralEnabled=window.parent===window;
 const achievementBusy=useCentralNoticeBusy();
 const centralPriority=centralEnabled&&(achievementBusy||notices.id===userId&&notices.queue.length>0);
 useEffect(()=>{
  if(!userId||score===undefined){last.current=null;setPending(null);setActive(null);return;}
  const claimed=centralEnabled?observeRating({id:userId,score}):[];
  const previous=last.current;last.current={id:userId,score};
  if(!previous||previous.id!==userId){setPending(null);setActive(null);return;}
  const current=getRatingNoticeSnapshot();
  if(centralEnabled&&(isCentralNoticeBusy()||(current.id===userId&&current.queue.length>0)||ratingNoticeClaimsChange(previous.score,score,claimed))){
   setPending(null);setActive(null);return;
  }
  if(score>previous.score+0.00001){const next={before:previous.score,after:score,sequence:++sequence.current};setPending(old=>old?{...next,before:old.before}:next);}
 },[userId,score,centralEnabled]);
 useEffect(()=>{
  if(centralPriority){setPending(null);setActive(null);}
 },[centralPriority]);
 useEffect(()=>{
  if(blocked||centralPriority||active||!pending)return;
  const timer=window.setTimeout(()=>{
   const current=getRatingNoticeSnapshot();
   if(!centralEnabled||(!isCentralNoticeBusy()&&(current.id!==userId||!current.queue.length)))setActive(pending);
   setPending(null);
  },0);
  return()=>window.clearTimeout(timer);
 },[blocked,centralPriority,active,pending,centralEnabled,userId]);
 useEffect(()=>{if(!active||blocked||centralPriority)return;const timer=window.setTimeout(()=>setActive(null),4000);return()=>window.clearTimeout(timer);},[active,blocked,centralPriority]);
 return blocked||centralPriority?undefined:active??undefined;
}
