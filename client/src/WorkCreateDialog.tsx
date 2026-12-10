import {useId,useLayoutEffect,useRef,type ReactNode} from 'react';
import {X} from 'lucide-react';

/** One native modal pattern for all Work creation flows. The browser handles
 * focus trapping, inert background and focus restoration. */
export default function WorkCreateDialog({title,children,busy=false,error,onClose,admin=false,wide=false,headerActions}:{title:string;children:ReactNode;busy?:boolean;error?:string;onClose:()=>void;admin?:boolean;wide?:boolean;headerActions?:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 const titleId=useId();
 useLayoutEffect(()=>{
   const dialog=ref.current;
   if(dialog&&!dialog.open)dialog.showModal();
   const wheel=(event:WheelEvent)=>{
    if(!wide||!dialog?.open||event.ctrlKey)return;
    const target=event.target;
    if(!(target instanceof Element)||!dialog.contains(target)||!target.closest('.work-social-visual-controls'))event.preventDefault();
   };
   if(wide)document.addEventListener('wheel',wheel,{capture:true,passive:false});
   return()=>{if(wide)document.removeEventListener('wheel',wheel,true);if(dialog?.open)dialog.close();};
 },[wide]);
 return <dialog ref={ref} className={admin?"fixed inset-0 m-auto max-h-[90dvh] w-[min(540px,calc(100vw-32px))] overflow-auto rounded-2xl border border-slate-600 bg-slate-900 p-5 text-white shadow-2xl backdrop:bg-black/60":"work-create-dialog"+(wide?" work-social-visual-dialog":"")} aria-labelledby={titleId}
   onCancel={event=>{event.preventDefault();event.stopPropagation();if(!busy)onClose();}}
   onKeyDown={event=>{if(event.key==='Escape')event.stopPropagation();}}>
   <div className={admin?"mb-4 flex items-center justify-between gap-3 text-lg font-semibold":"work-create-dialog-head"}><h2 id={titleId}>{title}</h2><div className="work-dialog-header-actions">{headerActions}<button type="button" className={admin?"rounded-lg border border-slate-600 p-2":"work-create-close"} disabled={busy} onClick={onClose} aria-label="Закрыть окно"><X size={20}/></button></div></div>
   {children}
   {error&&<p role="alert" className={admin?"mt-3 text-sm text-rose-300":"work-company-error"}>{error}</p>}
 </dialog>;
}
