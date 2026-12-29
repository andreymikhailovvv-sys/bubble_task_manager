// Same press-origin rule as NotesEditor. Capture only the accidental click
// targeting a form modal's backdrop after a pointer press inside its contents.
// Direct backdrop clicks, keyboard activation and normal control clicks remain intact.
const fields='input:not([type="hidden"]),textarea,select,[contenteditable="true"],[role="textbox"]';
export function isFormBackdrop(element:Element):boolean{
 const classes=typeof element.className==='string'?element.className:'';
 const candidate=element.matches('dialog,[role="dialog"],[aria-modal="true"]')||/(?:backdrop|overlay|modal)/i.test(classes);
 return candidate&&!!element.querySelector(fields);
}
export function installFormBackdropGuard(doc:Document=document){
 let pressedInside=new Set<Element>();
 const down=(event:PointerEvent)=>{
  pressedInside=new Set();
  if(!event.isPrimary||event.button!==0||!(event.target instanceof Element))return;
  for(let parent=event.target.parentElement;parent;parent=parent.parentElement){
   if(isFormBackdrop(parent))pressedInside.add(parent);
  }
 };
 const cancel=()=>{pressedInside.clear();};
 const click=(event:MouseEvent)=>{
  const accidental=event.detail!==0&&event.target instanceof Element&&pressedInside.has(event.target);
  cancel();
  if(accidental){event.preventDefault();event.stopImmediatePropagation();}
 };
 doc.addEventListener('pointerdown',down,true);
 doc.addEventListener('pointercancel',cancel,true);
 doc.addEventListener('click',click,true);
 return()=>{doc.removeEventListener('pointerdown',down,true);doc.removeEventListener('pointercancel',cancel,true);doc.removeEventListener('click',click,true);cancel();};
}
