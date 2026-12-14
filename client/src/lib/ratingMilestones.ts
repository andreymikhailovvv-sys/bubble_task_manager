export const MILESTONES=[30,50,100] as const;
export type Milestone=typeof MILESTONES[number];
export function crossedRatingMilestones(before:number,after:number){
 return MILESTONES.filter(n=>before<n&&after>=n);
}

type Observation={id:string;score:number};
type RatingState=Observation&{claimed:Milestone[]};
type NoticeSnapshot={id:string|null;queue:readonly Milestone[]};
let state:RatingState|null=null;
let snapshot:NoticeSnapshot={id:null,queue:[]};
let revision=0;
const listeners=new Set<()=>void>();
export const getRatingNoticeSnapshot=()=>snapshot;
export const getRatingObservationRevision=()=>revision;
export function subscribeRatingNotices(listener:()=>void){
 listeners.add(listener);return()=>{listeners.delete(listener);};
}
function publish(id:string|null,queue:readonly Milestone[]){
 snapshot={id,queue};listeners.forEach(listener=>listener());
}
export function ratingNoticeClaimsChange(before:number,after:number,claimed:readonly Milestone[]){
 return claimed.some(n=>before<n&&after>=n);
}
export function observeRating(value:Observation):readonly Milestone[]{
 if(!value.id||!Number.isFinite(value.score))return [];
 revision++;
 const key='btm:'+value.id+':rating-milestones-v1';
 const previous=state?.id===value.id?state:null;
 if(previous&&previous.score===value.score)return previous.claimed;
 let saved:{score:number}|null=null;
 if(!previous){
  try{const parsed=JSON.parse(localStorage.getItem(key)||'null');if(parsed&&Number.isFinite(parsed.score))saved=parsed;}catch{/* Storage optional */}
 }
 const baseline=previous??saved;
 const reached=baseline?crossedRatingMilestones(baseline.score,value.score):[];
 const claimed=[...new Set([...(previous?.claimed.filter(n=>n<=value.score)??[]),...reached])];
 state={...value,claimed};
 try{localStorage.setItem(key,JSON.stringify({id:value.id,score:value.score}));}catch{/* Storage optional */}
 if(!previous||reached.length)publish(value.id,[...(previous?snapshot.queue:[]),...reached]);
 return claimed;
}
export function dismissRatingNotice(id:string|null,milestone:Milestone){
 if(snapshot.id===id&&snapshot.queue[0]===milestone)publish(id,snapshot.queue.slice(1));
}

/** A capped reward changes the activity timestamp even when the score cannot rise. */
export function ratingCelebrationRange(before:number,after:number,previousActivity:number,activity:number){
 if(after>before+0.00001)return {before,after,capped:false};
 if(before===100&&after===100&&previousActivity>0&&activity>previousActivity)return {before:0,after:100,capped:true};
 return null;
}
