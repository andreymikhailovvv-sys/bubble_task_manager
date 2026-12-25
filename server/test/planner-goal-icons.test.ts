import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeGoalInput} from '../src/services/planner-goals.service.js';

const input={title:'Выучить язык',description:null,sphereId:null,dueDate:'2027-01-01T10:00:00+03:00',kind:'quantity',actionLabel:'уроки',target:100};

test('new and legacy goals use a stable default icon',()=>{
 assert.equal(normalizeGoalInput(input).icon,'target');
 assert.equal(normalizeGoalInput({...input,icon:null}).icon,'target');
});
test('goal icons are restricted to the supported visual catalog',()=>{
 assert.equal(normalizeGoalInput({...input,icon:'rocket'}).icon,'rocket');
 assert.equal(normalizeGoalInput({...input,icon:'graduation-cap'}).icon,'graduation-cap');
 assert.throws(()=>normalizeGoalInput({...input,icon:'script'}),/допустимую иконку/);
 assert.throws(()=>normalizeGoalInput({...input,icon:123}),/допустимую иконку/);
});
