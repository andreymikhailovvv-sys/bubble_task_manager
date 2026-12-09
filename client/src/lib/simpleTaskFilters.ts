import type { Task } from './types';
import { matchesDeadline, overdueLabel, type DeadlineFilter } from './testPageDeadlines';
export type InheritedOverdue={count:number;due:string};
export type TaskFilterState={sphere:string;status:string;deadline:DeadlineFilter;importance:string};
export const defaultTaskFilters=():TaskFilterState=>({sphere:'all',status:'active',deadline:'all',importance:'all'});
export function taskFilterCount(f:TaskFilterState){return Number(f.sphere!=='all')+Number(f.status!=='active')+Number(f.deadline!=='all')+Number(f.importance!=='all');}
export function inheritedOverdueByParent(subtasks:Task[],now:Date){
 const result=new Map<string,InheritedOverdue>();
 for(const t of subtasks){
   if(!t.parentTaskId||t.status==='DONE'||!t.dueDate||!(Date.parse(t.dueDate)<now.getTime()))continue;
   const old=result.get(t.parentTaskId);
   result.set(t.parentTaskId,{count:(old?.count||0)+1,due:old&&Date.parse(old.due)<=Date.parse(t.dueDate)?old.due:t.dueDate});
 }
 return result;
}
export function effectiveTaskDue(task:Task,overdue:ReadonlyMap<string,InheritedOverdue>){
 const child=task.status!=='DONE'&&!task.parentTaskId?overdue.get(task.id):undefined;
 return child&&(!task.dueDate||!Number.isFinite(Date.parse(task.dueDate))||Date.parse(child.due)<Date.parse(task.dueDate))?child.due:task.dueDate;
}
export function inheritedOverdueLabel(info:InheritedOverdue,now:Date){
 if(info.count===1)return '1 подзадача '+overdueLabel(info.due,now).replace('Просрочено','просрочена');
 const n=info.count,word=n%100>=11&&n%100<=14?'подзадач':n%10===1?'подзадача':n%10>=2&&n%10<=4?'подзадачи':'подзадач';
 return n+' '+word+(word==='подзадача'?' просрочена':word==='подзадачи'?' просрочены':' просрочено')+' · '+overdueLabel(info.due,now).toLowerCase();
}
export function matchesTaskFilters(task:Task,f:TaskFilterState,due:string|null|undefined,now:Date,timeZone:string){
 if(f.sphere!=='all'&&(task.sphereId||'none')!==f.sphere)return false;
 if(f.status==='active'&&task.status==='DONE'||f.status==='done'&&task.status!=='DONE')return false;
 return matchesDeadline(due,task.status==='DONE',f.deadline,now,timeZone);
}

/** Sort without dropping any importance levels. Preserve the existing deadline order for ties. */
export function compareTaskImportance(a:Task,b:Task,order:string){
 const difference=(a.importance??3)-(b.importance??3);
 return order==='desc'?-difference:order==='asc'?difference:0;
}
