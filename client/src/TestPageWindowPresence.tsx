import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
const ExitContext=createContext(false);
export const useTestPageWindowExiting=()=>useContext(ExitContext);
export const TEST_PAGE_EXIT_MS=180;
function reducedMotion(){return typeof window==='undefined'||window.matchMedia('(prefers-reduced-motion: reduce)').matches;}
/** Keep the last committed element mounted for a short exit. No delayed
 * API operations, no DOM clones, and reopening cancels the pending teardown. */
export function TestPageWindowPresence({children,enabled=true,exitMs=TEST_PAGE_EXIT_MS}:{children:ReactNode;enabled?:boolean;exitMs?:number}){
  const active=!!children;
  const last=useRef<ReactNode>(null);
  const [,refresh]=useState(0);
  const parentExiting=useTestPageWindowExiting();
  useLayoutEffect(()=>{if(active)last.current=children;},[active,children]);
  useLayoutEffect(()=>{
    if(active||!last.current)return;
    if(!enabled||reducedMotion()){last.current=null;refresh(v=>v+1);return;}
    const timer=window.setTimeout(()=>{last.current=null;refresh(v=>v+1);},exitMs);
    return()=>window.clearTimeout(timer);
  },[active,enabled,exitMs]);
  if(!enabled)return <>{children}</>;
  const content=active?children:last.current;
  if(!content)return null;
  const exiting=parentExiting||!active;
  return <ExitContext.Provider value={exiting}><div className="tp-window-presence" data-tp-fast-exit={exitMs<TEST_PAGE_EXIT_MS?'true':undefined} data-tp-exiting={exiting?'true':undefined}
    ref={element=>{if(element)element.toggleAttribute('inert',exiting);}}>{content}</div></ExitContext.Provider>;
}
/** For the permanently mounted general chat: retain visibility, not state snapshots. */
export function useTestPageVisibility(visible:boolean){
  const [present,setPresent]=useState(visible);
  useLayoutEffect(()=>{
    if(visible){setPresent(true);return;}
    if(reducedMotion()){setPresent(false);return;}
    const timer=window.setTimeout(()=>setPresent(false),TEST_PAGE_EXIT_MS);
    return()=>window.clearTimeout(timer);
  },[visible]);
  return {present:visible||present,exiting:!visible&&present};
}
