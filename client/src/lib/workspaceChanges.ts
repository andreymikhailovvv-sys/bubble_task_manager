// One account-scoped connection per document. No data is sent on the stream:
// after an invalidation, existing authenticated API reads remain authoritative.
const EVENT='btm:workspace-data-changed';
let source:EventSource|null=null, owner:string|undefined, users=0;
let fallbackTimer:number|undefined;
function stopFallback(){if(fallbackTimer!==undefined){window.clearInterval(fallbackTimer);fallbackTimer=undefined;}}
function startFallback(){if(fallbackTimer===undefined)fallbackTimer=window.setInterval(signalWorkspaceChange,300_000);}
let changeTimer:number|undefined, closeTimer:number|undefined, boundaryTimer:number|undefined;
export function signalWorkspaceChange(){
  if(changeTimer!==undefined)window.clearTimeout(changeTimer);
  changeTimer=window.setTimeout(()=>{changeTimer=undefined;if(document.visibilityState!=='hidden')window.dispatchEvent(new Event(EVENT));},350);
}
export function connectWorkspaceChanges(userId:string){
  if(closeTimer!==undefined){window.clearTimeout(closeTimer);closeTimer=undefined;}
  if(owner!==userId){source?.close();stopFallback();source=null;owner=userId;users=0;}
  users++;
  if(!source&&typeof EventSource!=='undefined'){
    source=new EventSource('/api/workspace/events',{withCredentials:true});
    source.addEventListener('change',signalWorkspaceChange);
    source.addEventListener('open',stopFallback);
    source.addEventListener('error',startFallback);
  }
  return ()=>{
    if(owner!==userId)return;
    users=Math.max(0,users-1);
    if(!users)closeTimer=window.setTimeout(()=>{if(!users&&owner===userId){source?.close();stopFallback();source=null;owner=undefined;if(boundaryTimer!==undefined)window.clearTimeout(boundaryTimer);}},0);
  };
}
export function listenWorkspaceChanges(refresh:()=>void){
  const onChange=()=>{if(document.visibilityState!=='hidden')refresh();};
  const onVisible=()=>{if(document.visibilityState==='visible')signalWorkspaceChange();};
  window.addEventListener(EVENT,onChange);
  window.addEventListener('focus',onVisible);
  document.addEventListener('visibilitychange',onVisible);
  window.addEventListener('online',onVisible);
  const fallback=typeof EventSource==='undefined'?window.setInterval(onVisible,300_000):undefined;
  return ()=>{window.removeEventListener(EVENT,onChange);window.removeEventListener('focus',onVisible);document.removeEventListener('visibilitychange',onVisible);window.removeEventListener('online',onVisible);if(fallback!==undefined)window.clearInterval(fallback);};
}
type AccountClock={id:string;efficiencyScore?:number;efficiencyLastActivityAt?:string|Date|null;subscriptionExpiresAt?:string|null;subscriptionLimit?:{weekly?:{resetsAt:string};daily?:{resetsAt:string}}|null};
export function scheduleWorkspaceBoundary(profile:AccountClock){
  if(typeof window==='undefined'||(owner&&owner!==profile.id))return;
  if(boundaryTimer!==undefined)window.clearTimeout(boundaryTimer);
  const now=Date.now(), date=new Date(now), hour=3_600_000;
  // Calendar day, free monthly allowance, inactivity decay and paid windows
  // are legitimate time-based changes even without a user action.
  const dates=[new Date(date.getFullYear(),date.getMonth(),date.getDate()+1).getTime(),
    Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,1)];
  for(const raw of [profile.subscriptionExpiresAt,profile.subscriptionLimit?.weekly?.resetsAt,profile.subscriptionLimit?.daily?.resetsAt])if(raw)dates.push(new Date(raw).getTime());
  const last=profile.efficiencyLastActivityAt?new Date(profile.efficiencyLastActivityAt).getTime():NaN;
  if((profile.efficiencyScore??0)>0&&Number.isFinite(last))dates.push(last+Math.max(4,Math.floor((now-last)/hour)+1)*hour);
  const next=Math.min(...dates.filter(value=>Number.isFinite(value)&&value>now));
  if(Number.isFinite(next))boundaryTimer=window.setTimeout(signalWorkspaceChange,Math.min(2_147_000_000,next-now+1000));
}
