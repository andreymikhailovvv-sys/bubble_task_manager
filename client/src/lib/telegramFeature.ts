import { useSyncExternalStore } from 'react';
// Fail closed; capability is public and fetched once per loaded document.
let enabled=false, pending:Promise<boolean>|undefined;
const listeners=new Set<()=>void>();
export function loadTelegramFeature():Promise<boolean>{
  if(!pending)pending=fetch('/api/features',{credentials:'omit',cache:'no-store'}).then(async response=>{
    if(response.ok)enabled=(await response.json()).telegramIntegrations===true;
    return enabled;
  }).catch(()=>false).finally(()=>{for(const listener of listeners)listener();});
  return pending;
}
const subscribe=(listener:()=>void)=>{listeners.add(listener);void loadTelegramFeature();return()=>{listeners.delete(listener);};};
export const useTelegramIntegrationsEnabled=()=>useSyncExternalStore(subscribe,()=>enabled,()=>false);
