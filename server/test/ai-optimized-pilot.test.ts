import test from 'node:test';
import assert from 'node:assert/strict';
import { optimizedPilotAccess, selectPilotTools, pilotDateFilters, pilotBulkActions, pilotToolSelection, expandPilotTools } from '../src/services/ai-optimized-pilot.service.js';
test('pilot fails closed and only admits exact single configured owner',()=>{
 assert.equal(optimizedPilotAccess('owner','true','owner'),true);
 for(const id of ['other','own','owner2',''])assert.equal(optimizedPilotAccess(id,'true','owner'),false);
 assert.equal(optimizedPilotAccess('owner','false','owner'),false);
 assert.equal(optimizedPilotAccess('owner','true','owner,other'),false);
 assert.equal(optimizedPilotAccess('owner','true','*'),false);
});
test('pilot routing retains required lookups and avoids ambiguous/integration paths',()=>{
 assert.ok(selectPilotTools('Какие задачи на завтра?','search_workspace')?.has('search_workspace'));
 assert.equal(selectPilotTools('А теперь перенеси их на пятницу'),null);
 assert.equal(selectPilotTools('Создай Word с задачами'),null);
 assert.equal(selectPilotTools('Проверь почту и создай задачу'),null);
 assert.ok(selectPilotTools('Перенеси все просроченные задачи на завтра. Сохрани время.')?.has('bulk_reschedule_tasks'));
 assert.ok(!selectPilotTools('Перенеси все просроченные задачи проекта А на завтра')?.has('bulk_reschedule_tasks'));
 assert.ok(!selectPilotTools('Добавь подзадачу к Планировычу')?.has('get_task'));
});
test('calendar normalization and bulk dates preserve local clock',()=>{
 const now=new Date('2026-11-30T21:15:00Z');
 assert.deepEqual(pilotDateFilters({dueFrom:'today',dueTo:'today'},'Europe/Moscow',now),{dueFrom:'2026-11-30T21:00:00.000Z',dueTo:'2026-12-01T20:59:59.999Z'});
 assert.equal(pilotBulkActions([{id:'a',dueDate:'2026-11-27T14:00:00Z'}],{date:'tomorrow',preserveTime:true,time:null},'Europe/Moscow',now).actions[0].dueDate,'2026-12-02T14:00:00.000Z');
});
test('discovery expands the same request without replaying prior operations',()=>{
 const all=[{type:'function',name:'a',description:'read'},{type:'function',name:'b',description:'write'}];
 const selected=new Set(['a']);
 assert.deepEqual(pilotToolSelection(all,selected).map(t=>t.name),['a','expand_tools']);
 assert.equal(expandPilotTools(all,selected,{names:['b']}).ok,true);
 assert.deepEqual(pilotToolSelection(all,selected).map(t=>t.name),['a','b']);
});
