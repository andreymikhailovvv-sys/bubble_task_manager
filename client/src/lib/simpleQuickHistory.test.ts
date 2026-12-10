import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileSimpleQuickHistory,SIMPLE_CHAT_LIMIT} from './simpleQuickHistory';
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

test('new devices display the same server history, including earlier messages, capped at 50',()=>{
 assert.deepEqual(reconcileSimpleQuickHistory([], [user,assistant,checkup],new Set()),[user,assistant,checkup]);
 const history=Array.from({length:80},(_,i)=>({...user,id:String(i),createdAt:new Date(Date.parse(user.createdAt!)+i*1000).toISOString()}));
 const result=reconcileSimpleQuickHistory([],history,new Set());
 assert.equal(result.length,SIMPLE_CHAT_LIMIT);assert.equal(result[0].id,'30');assert.equal(result.at(-1)?.id,'79');
});
