import {useSyncExternalStore} from 'react';
let busy=false;
const listeners=new Set<()=>void>();
export const isCentralNoticeBusy=()=>busy;
export function setCentralNoticeBusy(next:boolean){if(busy===next)return;busy=next;listeners.forEach(l=>l());}
function subscribe(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener);};}
export function useCentralNoticeBusy(){return useSyncExternalStore(subscribe,isCentralNoticeBusy,isCentralNoticeBusy);}
