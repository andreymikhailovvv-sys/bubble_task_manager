import {useId,useLayoutEffect,useRef,type ReactNode} from 'react';
import {X} from 'lucide-react';

/** One native modal pattern for all Work creation flows. The browser handles
 * focus trapping, inert background and focus restoration. */
export default function WorkCreateDialog({title,children,busy=false,error,onClose}:{title:string;children:ReactNode;busy?:boolean;error?:string;onClose:()=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 const titleId=useId();
 useLayoutEffect(()=>{
   const dialog=ref.current;
   if(dialog&&!dialog.open)dialog.showModal();
   return()=>{if(dialog?.open)dialog.close();};
 },[]);
 return <dialog ref={ref} className="work-create-dialog" aria-labelledby={titleId}
   onCancel={event=>{event.preventDefault();if(!busy)onClose();}}
   onKeyDown={event=>{if(event.key==='Escape')event.stopPropagation();}}>
   <div className="work-create-dialog-head"><h2 id={titleId}>{title}</h2><button type="button" className="work-create-close" disabled={busy} onClick={onClose} aria-label="Закрыть окно"><X size={20}/></button></div>
   {children}
   {error&&<p role="alert" className="work-company-error">{error}</p>}
 </dialog>;
}
