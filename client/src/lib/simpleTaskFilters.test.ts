import test from 'node:test';
import assert from 'node:assert/strict';
import type {Task} from './types';
import {defaultTaskFilters,effectiveTaskDue,inheritedOverdueByParent,inheritedOverdueLabel,matchesTaskFilters,taskFilterCount} from './simpleTaskFilters';
const now=new Date('2026-12-09T12:00:00Z');
const task=(id:string,data:Partial<Task>={}):Task=>({id,title:id,importance:3,urgency:3,priorityScore:9,status:'TODO',...data});
test('oldest unfinished overdue child determines displayed parent deadline without mutating tasks',()=>{
 const parent=task('parent',{dueDate:'2026-12-10T12:00:00Z'});
 const children=[task('first',{parentTaskId:'parent',dueDate:'2026-12-09T10:00:00Z'}),task('second',{parentTaskId:'parent',dueDate:'2026-12-09T11:00:00Z'}),task('done',{parentTaskId:'parent',status:'DONE',dueDate:'2026-12-08T10:00:00Z'}),task('future',{parentTaskId:'parent',dueDate:'2026-12-09T14:00:00Z'})];
 const map=inheritedOverdueByParent(children,now);
 assert.deepEqual(map.get(parent.id),{count:2,due:'2026-12-09T10:00:00Z'});
 assert.equal(effectiveTaskDue(parent,map),'2026-12-09T10:00:00Z');
 assert.equal(parent.dueDate,'2026-12-10T12:00:00Z');
 assert.equal(effectiveTaskDue({...parent,status:'DONE'},map),parent.dueDate);
 assert.equal(effectiveTaskDue({...parent,dueDate:'2026-12-08T10:00:00Z'},map),'2026-12-08T10:00:00Z');
 assert.match(inheritedOverdueLabel(map.get(parent.id)!,now),/2 подзадачи просрочены/);
 assert.equal(inheritedOverdueLabel({count:1,due:children[0].dueDate!},now),'1 подзадача просрочена на 2 часа');
});
test('filters count only explicit choices and match effective due plus importance and status',()=>{
 const parent=task('parent',{sphereId:'s',importance:5});
 const defaultFilters=defaultTaskFilters();
 assert.equal(taskFilterCount(defaultFilters),0);
 const filters={...defaultFilters,sphere:'s',deadline:'overdue' as const,importance:'5'};
 assert.equal(taskFilterCount(filters),3);
 assert.equal(matchesTaskFilters(parent,filters,'2026-12-09T10:00:00Z',now,'Europe/Riga'),true);
 assert.equal(matchesTaskFilters({...parent,importance:2},filters,'2026-12-09T10:00:00Z',now,'Europe/Riga'),false);
 assert.equal(matchesTaskFilters({...parent,status:'DONE'},filters,'2026-12-09T10:00:00Z',now,'Europe/Riga'),false);
});
