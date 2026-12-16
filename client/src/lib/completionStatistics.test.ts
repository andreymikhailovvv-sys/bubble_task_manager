import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { completionItems, completionProgress } from './completionStatistics';
import type { Task } from './types';

const task = (id: string, fields: Partial<Task> = {}): Task => ({ id, title: id, status: 'TODO', ...fields } as Task);
const now = new Date('2026-11-26T22:30:00Z');
const tz = 'Europe/Moscow';
const today = task('today', { dueDate: '2026-11-27T12:00:00Z' });
const subToday = task('subToday', { parentTaskId: 'today', dueDate: '2026-11-27T13:00:00Z', status: 'DONE' });
const root = task('root');
const sub = task('sub', { parentTaskId: 'root' });
const event = task('event', { taskType: 'EVENT', dueDate: today.dueDate });
const tasks = [today, subToday, root, sub, event];

describe('completion spotlight', () => {
  it('uses the user timezone and combines dated tasks and subtasks', () => {
    assert.deepEqual(completionItems(tasks, 'today', tz, now).map(t => t.id), ['today', 'subToday']);
    assert.deepEqual(completionProgress(tasks, today, tz, now, 1), { scope: 'today', before: 1, after: 2, total: 2, sequence: 1 });
  });
  it('uses independent counts for other dates and undated items', () => {
    assert.deepEqual(completionProgress(tasks, root, tz, now, 2), { scope: 'tasks', before: 0, after: 1, total: 2, sequence: 2 });
    assert.deepEqual(completionProgress(tasks, sub, tz, now, 3), { scope: 'subtasks', before: 1, after: 2, total: 2, sequence: 3 });
  });
  it('does not celebrate already completed items or events', () => {
    assert.equal(completionProgress(tasks, subToday, tz, now, 4), null);
    assert.equal(completionProgress(tasks, event, tz, now, 5), null);
  });
});

describe('recurring slots in daily statistics',()=>{
 it('keeps 3/10 after a daily task advances to tomorrow and after refresh',()=>{
  const due='2026-11-27T12:00:00Z';
  const base=Array.from({length:9},(_,i)=>task('t'+i,{dueDate:due,status:i<2?'DONE':'TODO'}));
  const recurring=task('repeat',{isRecurring:true,dueDate:due});
  assert.equal(completionItems([...base,recurring],'today',tz,now).length,10);
  const updated=task('repeat',{isRecurring:true,dueDate:'2026-11-28T12:00:00Z',completedRecurringDueDates:[due,due]});
  const rows=completionItems([...base,updated],'today',tz,now);
  assert.equal(rows.length,10);
  assert.equal(rows.filter(t=>t.status==='DONE').length,3);
  assert.equal(rows.filter(t=>t.completedOccurrence).length,1);
  assert.equal(updated.status,'TODO');
  assert.equal(completionItems([...base,updated],'tasks',tz,now).filter(t=>t.status==='DONE').length,2);
 });
 it('keeps completed slots distinct when the next slot is still today',()=>{
  const repeated=task('repeat',{isRecurring:true,dueDate:'2026-11-27T18:00:00Z',completedRecurringDueDates:['2026-11-27T07:00:00Z','2026-11-27T12:00:00Z','2026-11-26T12:00:00Z']});
  const rows=completionItems([repeated],'today',tz,now);
  assert.equal(rows.length,3);assert.equal(rows.filter(t=>t.status==='DONE').length,2);
  assert.equal(new Set(rows.map(t=>t.id)).size,3);
  assert.equal(completionProgress([repeated],repeated,tz,now,1)?.before,2);
 });
});
