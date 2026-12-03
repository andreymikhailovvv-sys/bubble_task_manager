import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileSimpleQuickHistory} from './simpleQuickHistory';
import type {ChatMessage} from './types';
const user:ChatMessage={id:'local-user',role:'user',content:'Привет',createdAt:'2026-12-03T10:00:00Z'};
const assistant:ChatMessage={id:'local-answer',role:'assistant',content:'Ответ',createdAt:'2026-12-03T10:00:02Z'};
const checkup:ChatMessage={id:'checkup',role:'assistant',content:'Чекап',createdAt:'2026-12-03T10:00:03Z'};
test('empty or delayed server snapshots never erase visible messages',()=>{
 assert.deepEqual(reconcileSimpleQuickHistory([user,assistant],[],new Set()),[user,assistant]);
 assert.deepEqual(reconcileSimpleQuickHistory([user,assistant],[checkup],new Set()),[user,assistant,checkup]);
});
test('persisted IDs replace provisional IDs without duplicating a turn or checkup',()=>{
 const savedUser={...user,id:'server-user'},savedAssistant={...assistant,id:'server-answer'};
 const local=[user,assistant,checkup];
 const result=reconcileSimpleQuickHistory(local,[savedUser,savedAssistant,checkup],new Set(['local-user','local-answer']));
 assert.deepEqual(result,[savedUser,savedAssistant,checkup]);
 assert.deepEqual(reconcileSimpleQuickHistory(result,[savedUser,savedAssistant,checkup],new Set()),result);
});
test('identical stored questions remain distinct',()=>{
 const second={...user,id:'second',createdAt:'2026-12-03T10:00:05Z'};
 assert.deepEqual(reconcileSimpleQuickHistory([user],[user,second],new Set()),[user,second]);
});
