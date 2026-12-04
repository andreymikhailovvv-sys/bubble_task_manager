import { useMemo, useState } from 'react';
import { PanelsTopLeft } from 'lucide-react';
import { DateTimePickerWithApply } from './components/DateTimePickerWithApply';
import { calendarInstant, calendarLocalValue } from './lib/testPageCalendar';
import type { Task, Sphere } from './lib/types';
export function TestPageTimelinePick({value,timeZone,tasks=[],spheres=[],excludeId,disabled,onPick}:{value:string;timeZone:string;tasks?:Task[];spheres?:Sphere[];excludeId?:string;disabled?:boolean;onPick:(local:string)=>void}){
 const [open,setOpen]=useState(false);
 const preview=useMemo(()=>tasks.filter(task=>task.id!==excludeId&&task.status!=='DONE'&&task.dueDate).map(task=>({id:task.id,title:task.title,dueDate:task.dueDate,isSubtask:!!task.parentTaskId,taskType:task.taskType,sphereColor:spheres.find(sphere=>sphere.id===task.sphereId)?.color||null})),[tasks,spheres,excludeId]);
 let initial:string|null=null;
 try{if(value)initial=calendarInstant(value,timeZone);}catch{/* Allow selecting a valid slot even when the draft is invalid. */}
 return <><button type="button" className="tp-secondary tp-timeline-pick tp-action-feature" disabled={disabled} onClick={()=>setOpen(true)}><PanelsTopLeft size={15}/> Выбрать в таймлайне</button>
 {open&&<DateTimePickerWithApply timelinePreviewOnly openTimelinePreviewSignal={1} timelineTimeZone={timeZone} timelineTasks={preview} value={initial} onTimelinePreviewClose={()=>setOpen(false)} onChange={next=>{if(next)onPick(calendarLocalValue(next,timeZone));setOpen(false);}}/>}</>;
}
