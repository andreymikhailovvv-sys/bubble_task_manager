import {useLayoutEffect} from 'react';
const selector='.tp-overlay,.tp-chat-modal-backdrop,.tp-capabilities-overlay,.focused-task-modal-backdrop,.notes-editor-backdrop:not(.notes-editor-inline),.modal-backdrop,.standalone-group-manager-backdrop,.mascot-wardrobe-dialog[open],.telegram-quick-share,.tp-achievement-celebration,.tp-timeline-preview-overlay';
/** Keep the document's scrollbar gutter and position through nested modal exits. */
export function useTestPageModalScroll(){
 useLayoutEffect(()=>{
   const root=document.documentElement;
   let locked=false,position={x:window.scrollX,y:window.scrollY};
   let restore=0,restoring=false,pendingSync=0;
   const remember=()=>{if(!locked&&!restoring&&!document.querySelector(selector))position={x:window.scrollX,y:window.scrollY};};
   const sync=()=>{
     const next=!!document.querySelector(selector);
     if(next===locked)return;
     cancelAnimationFrame(restore);
     if(next){
       restoring=false;locked=true;root.dataset.tpScrollLocked='true';
       window.scrollTo({left:position.x,top:position.y,behavior:'instant'});
     }else{
       locked=false;restoring=true;delete root.dataset.tpScrollLocked;
       window.scrollTo({left:position.x,top:position.y,behavior:'instant'});
       restore=requestAnimationFrame(()=>{window.scrollTo({left:position.x,top:position.y,behavior:'instant'});restoring=false;});
     }
   };
   const observer=new MutationObserver(()=>{if(!pendingSync)pendingSync=requestAnimationFrame(()=>{pendingSync=0;sync();});});
   observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open','hidden','class']});
   window.addEventListener('scroll',remember,{passive:true});document.addEventListener('pointerdown',remember,true);document.addEventListener('keydown',remember,true);
   sync();
   return()=>{observer.disconnect();cancelAnimationFrame(pendingSync);cancelAnimationFrame(restore);delete root.dataset.tpScrollLocked;window.removeEventListener('scroll',remember);document.removeEventListener('pointerdown',remember,true);document.removeEventListener('keydown',remember,true);};
 },[]);
}
