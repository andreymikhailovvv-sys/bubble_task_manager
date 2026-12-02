import type { Task } from './types';

type CompletionTask = Pick<Task, 'id' | 'parentTaskId' | 'taskType' | 'status'>;

// Called only after a successful completion and a fresh server snapshot.
export function parentCompletionCandidate<T extends CompletionTask>(tasks: readonly T[], completedId: string): T | undefined {
  const isTask = (task: T) => !task.taskType || task.taskType === 'TASK';
  const child = tasks.find(task => task.id === completedId && isTask(task));
  if (!child?.parentTaskId || child.status !== 'DONE') return undefined;
  const parent = tasks.find(task => task.id === child.parentTaskId && isTask(task));
  if (!parent || parent.status === 'DONE') return undefined;
  const siblings = tasks.filter(task => task.parentTaskId === parent.id && isTask(task));
  return siblings.length > 0 && siblings.every(task => task.status === 'DONE') ? parent : undefined;
}
