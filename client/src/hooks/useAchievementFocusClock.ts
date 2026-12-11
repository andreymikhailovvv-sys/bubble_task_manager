import {useEffect,useRef} from 'react';
import {api} from '../lib/api';
export function useAchievementFocusClock(userId:string|undefined,running:boolean){
 const queue=useRef(Promise.resolve());
 useEffect(()=>{
   if(!userId||!running)return;
   const sessionId=crypto.randomUUID();
   let started=false,closed=false,owned=true,busy=false;
   const beat=()=>{
     if(closed||busy||!owned)return;
     busy=true;
     queue.current=queue.current.then(async()=>{
       if(closed)return;
       const result=await api.recordAchievementFocus(sessionId,started?'tick':'start');
       if(started&&!result.accepted)owned=false; // Superseded by another device.
       else started=result.accepted;
     }).catch(()=>{/* Retry the next heartbeat; missing time is never invented. */}).finally(()=>{busy=false;});
   };
   beat();const interval=window.setInterval(beat,15000);
   return ()=>{
     closed=true;window.clearInterval(interval);
     queue.current=queue.current.then(async()=>{if(started&&owned)await api.recordAchievementFocus(sessionId,'stop');}).catch(()=>{});
   };
 },[userId,running]);
}
