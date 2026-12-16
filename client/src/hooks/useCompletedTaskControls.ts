import {useLayoutEffect,useState} from 'react';

/** A completed task remains readable and scrollable, but only explicitly
 * marked close/save/reopen actions remain interactive. Native inert also
 * blocks keyboard activation of custom controls and nested links. */
export function useCompletedTaskControls(locked:boolean){
  const [root,setRoot]=useState<HTMLElement|null>(null);
  useLayoutEffect(()=>{
    if(!root||!locked)return;
    const controls='button,input,textarea,select,a[href],[role="button"],[contenteditable="true"],[tabindex="0"],[draggable="true"]';
    const allowed='[data-completed-task-allow]';
    const changed=new Map<HTMLElement,{inert:boolean;aria:string|null}>();
    const scan=()=>{
      for(const node of root.querySelectorAll<HTMLElement>(controls)){
        if(node.closest(allowed)||node.querySelector(allowed)||changed.has(node))continue;
        changed.set(node,{inert:node.inert,aria:node.getAttribute('aria-disabled')});
        node.inert=true;node.setAttribute('aria-disabled','true');node.dataset.completedControlDisabled='true';
      }
    };
    scan();
    const observer=new MutationObserver(scan);
    observer.observe(root,{childList:true,subtree:true});
    const block=(event:Event)=>{
      if(event.target instanceof Element&&event.target.closest(allowed))return;
      // Preserve text selection and ordinary scrolling; block activation,
      // row gestures, drag/drop and context menus that bypass buttons.
      event.preventDefault();event.stopPropagation();
    };
    const events=['click','dblclick','contextmenu','dragstart','dragenter','dragover','drop','submit'] as const;
    for(const name of events)root.addEventListener(name,block,true);
    return()=>{
      observer.disconnect();
      for(const name of events)root.removeEventListener(name,block,true);
      for(const [node,old] of changed){
        node.inert=old.inert;
        if(old.aria===null)node.removeAttribute('aria-disabled');else node.setAttribute('aria-disabled',old.aria);
        delete node.dataset.completedControlDisabled;
      }
    };
  },[root,locked]);
  return setRoot;
}
