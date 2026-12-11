import {projectEfficiencyScores} from './efficiency-rating.service.js';

type RatingState={score:number;activity:Date|null;zone:string};
type RatingEvent={occurredAt:Date;data:unknown};
const DAY=86400000;
function object(value:unknown):Record<string,unknown>{return value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};}
export function readEventNumber(value:unknown,key:string){const n=object(value)[key];return typeof n==='number'&&Number.isFinite(n)?Math.max(0,n):0;}
function date(value:unknown){if(typeof value!=='string')return null;const normalized=/(Z|[+-]\d{2}:?\d{2})$/i.test(value)?value:value+'Z';const d=new Date(normalized);return Number.isFinite(d.getTime())?d:null;}
function readState(value:unknown,prefix:'before'|'after'):RatingState{
 const row=object(value),zone=row[prefix+'Zone'];
 return {score:readEventNumber(value,prefix),activity:date(row[prefix+'Activity']),zone:typeof zone==='string'&&zone?zone:'Europe/Moscow'};
}
function scoreAt(state:RatingState,at:number){
 // Penalties drain the buckets sequentially; total loss is independent of
 // their composition, so a single synthetic bucket preserves the exact total.
 return projectEfficiencyScores({task:state.score,habit:0,ai:0,focus:0},state.activity,new Date(at),state.zone).task;
}
export function ratingStreakDays(events:readonly RatingEvent[],current:RatingState,start:Date,now:Date){
 const from=start.getTime(),to=now.getTime();
 if(from>to)return 0;
 const sorted=[...events].filter(e=>e.occurredAt.getTime()>=from&&e.occurredAt.getTime()<=to).sort((a,b)=>a.occurredAt.getTime()-b.occurredAt.getTime());
 let state=sorted.length?readState(sorted[0].data,'before'):current;
 let cursor=from,since:number|null=scoreAt(state,from)>=60?from:null,best=0;
 const advance=(end:number)=>{
   if(since!==null){
     if(scoreAt(state,end)>=60)best=Math.max(best,end-since);
     else{
       let lo=cursor,hi=end;
       while(hi-lo>1){const mid=Math.floor((hi+lo)/2);if(scoreAt(state,mid)>=60)lo=mid;else hi=mid;}
       best=Math.max(best,hi-since);since=null;
     }
   }
   cursor=end;
 };
 for(const event of sorted){
   const at=event.occurredAt.getTime();advance(at);
   state=readState(event.data,'after');
   if(scoreAt(state,at)<60)since=null;
   else if(since===null)since=at;
 }
 advance(to);
 return Math.min(3,Math.max(0,Math.floor(best/DAY)));
}
