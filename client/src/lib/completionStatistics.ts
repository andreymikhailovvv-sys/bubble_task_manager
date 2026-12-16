import type { Task } from './types';

export type CompletionScope = 'today' | 'tasks' | 'subtasks';
export type CompletionProgress = { scope: CompletionScope; before: number; after: number; total: number; sequence: number; title?: string };

export function completionDateKey(date: Date, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
    const value = (type: string) => parts.find(part => part.type === type)?.value || '';
    return value('year') + '-' + value('month') + '-' + value('day');
  } catch {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
  }
}

function isTaskDueOn(task: Task, timeZone: string, dateKey: string): boolean {
  return (task.taskType ?? 'TASK') === 'TASK' && !!task.dueDate
    && Number.isFinite(new Date(task.dueDate).getTime())
    && completionDateKey(new Date(task.dueDate), timeZone) === dateKey;
}

export function isTodayTask(task: Task, timeZone: string, now: Date): boolean {
  return isTaskDueOn(task, timeZone, completionDateKey(now, timeZone));
}

export type CompletionItem = Task & { completedOccurrence?: true };
/** Historical rows are read-only view data: never use their IDs for mutations. */
export function completedRecurringItems(tasks:readonly Task[],timeZone:string,now:Date):CompletionItem[]{
  const day=completionDateKey(now,timeZone);
  return tasks.flatMap(task=>{
    if((task.taskType??'TASK')!=='TASK')return [];
    return [...new Set(task.completedRecurringDueDates??[])].flatMap(dueDate=>{
      const date=new Date(dueDate);
      if(!Number.isFinite(date.getTime())||completionDateKey(date,timeZone)!==day)return [];
      if(task.status==='DONE'&&task.dueDate&&Date.parse(task.dueDate)===date.getTime())return [];
      return [{...task,id:'completed-occurrence:'+task.id+':'+dueDate,dueDate,status:'DONE' as const,completedOccurrence:true as const}];
    });
  });
}
export function completionItems(tasks: readonly Task[], scope: CompletionScope, timeZone: string, now: Date): CompletionItem[] {
  const todayKey = scope === 'today' ? completionDateKey(now, timeZone) : '';
  const live=tasks.filter(task => (task.taskType ?? 'TASK') === 'TASK' &&
    (scope === 'today' ? isTaskDueOn(task, timeZone, todayKey) : scope === 'subtasks' ? !!task.parentTaskId : !task.parentTaskId));
  return scope==='today'?[...live,...completedRecurringItems(tasks,timeZone,now)]:live;
}

export function completionProgress(tasks: readonly Task[], target: Task, timeZone: string, now: Date, sequence: number): CompletionProgress | null {
  const current = tasks.find(task => task.id === target.id);
  if (!current || current.status === 'DONE' || (current.taskType ?? 'TASK') !== 'TASK') return null;
  const scope = isTodayTask(current, timeZone, now) ? 'today' : current.parentTaskId ? 'subtasks' : 'tasks';
  const items = completionItems(tasks, scope, timeZone, now);
  const before = items.filter(task => task.status === 'DONE').length;
  return { scope, before, after: before + 1, total: items.length, sequence };
}
