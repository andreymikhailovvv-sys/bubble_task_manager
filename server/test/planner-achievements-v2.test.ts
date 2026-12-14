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
  [['aiTaskCreated',1],['focusMinutes',15],['habitStreak',5]],
  [['notes',10],['rating',40],['habitStreak',7]],
  [['rating',60],['tasks',10],['notes',15]],
  [['habitStreak',10],['goalProgress',1],['rating',80]],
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
