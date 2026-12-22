import test from 'node:test';
import assert from 'node:assert/strict';
import {ACHIEVEMENT_LEVELS_V2} from '../src/config/planner-achievements-v2.js';

test('v2 catalog has ten named levels and exactly the requested challenges',()=>{
 assert.deepEqual(ACHIEVEMENT_LEVELS_V2.map(l=>l.level),[1,2,3,4,5,6,7,8,9,10]);
 assert.equal(new Set(ACHIEVEMENT_LEVELS_V2.map(l=>l.title)).size,10);
 assert.deepEqual(ACHIEVEMENT_LEVELS_V2.map(l=>l.items.map(i=>[i.key,i.target])),[
  [['workspaceEntry',1],['firstTask',1],['firstHabit',1]],
  [['tasks',3],['subtasks',5],['habitStreak',2]],
  [['tasks',5],['notes',3],['goalCreated',1]],
  [['aiTaskCreated',1],['focusMinutes',15],['habitStreak',3]],
  [['notes',10],['rating',60],['habitStreak',5]],
  [['rating',80],['tasks',10],['goalCreated',1]],
  [['habitStreak',7],['goalProgress',1],['rating',100]],
  [['strikeStreak',3],['focusMinutes',30],['subtasks',30]],
  [['goalProgress',2],['tasks',15],['strikeStreak',5]],
  [['tasks',30],['habitStreak',14],['strikeStreak',7]]
 ]);
 for(const level of ACHIEVEMENT_LEVELS_V2){
  assert.equal(new Set(level.items.map(i=>i.key)).size,3);
  assert.ok(level.items.every(i=>i.bonus>0));
 }
 assert.ok(ACHIEVEMENT_LEVELS_V2[3].items[1].help);
 assert.ok(ACHIEVEMENT_LEVELS_V2[7].items[1].help);
});

test('reduced habit challenges keep the reward amounts and use the correct labels',()=>{
 for(const [level,target,bonus,title] of [
  [4,3,7,'Серия привычки: 3 дня по расписанию'],
  [5,5,8,'Серия привычки: 5 дней по расписанию'],
  [7,7,9,'Серия привычки: 7 дней по расписанию']
 ] as const){
  const item=ACHIEVEMENT_LEVELS_V2[level-1].items.find(i=>i.key==='habitStreak');
  assert.deepEqual(item,{key:'habitStreak',title,target,bonus,bucket:'habit'});
 }
});

test('higher rating requirements keep reward amounts and labels',()=>{
 for(const [level,target,bonus] of [[5,60,7],[6,80,7],[7,100,11]]){
  assert.deepEqual(ACHIEVEMENT_LEVELS_V2[level-1].items.find(i=>i.key==='rating'),
    {key:'rating',title:'Достичь рейтинга эффективности '+target+'%',target,bonus,bucket:'task'});
 }
});

test('level six requires one newly created goal and retains the nine-point reward',()=>{
 assert.deepEqual(ACHIEVEMENT_LEVELS_V2[5].items[2],{key:'goalCreated',title:'Создать цель',target:1,bonus:9,bucket:'task'});
});
