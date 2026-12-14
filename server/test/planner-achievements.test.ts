import test from 'node:test';
import assert from 'node:assert/strict';
import {longestNewHabitStreak} from '../src/services/planner-achievements.service.js';
test('habit series counts complete consecutive calendar days for the same habit',()=>{
 const rows=Array.from({length:10},(_,i)=>({habitId:'a',dateKey:'2026-12-'+String(i+1).padStart(2,'0'),amount:2,targetAtCompletion:2}));
 assert.equal(longestNewHabitStreak(rows),10);
 assert.equal(longestNewHabitStreak(rows.map((r,i)=>i===4?{...r,amount:1}:r)),5);
 assert.equal(longestNewHabitStreak(rows.map((r,i)=>i>=5?{...r,habitId:'b'}:r)),5);
 assert.equal(longestNewHabitStreak([{...rows[0],amount:1},{...rows[0],amount:1}]),1);
});

test('ten levels each have three unique achievements',async()=>{
 const {ACHIEVEMENT_LEVELS}=await import('../src/services/planner-achievements.service.js');
 assert.equal(ACHIEVEMENT_LEVELS.length,10);
 assert.deepEqual(ACHIEVEMENT_LEVELS[0].map(d=>[d.key,d.target]),[['workspaceEntry',1],['firstTask',1],['firstHabit',1]]);
 for(const level of ACHIEVEMENT_LEVELS){assert.equal(level.length,3);assert.equal(new Set(level.map(d=>d.key)).size,3);}
 assert.deepEqual(ACHIEVEMENT_LEVELS[9].map(d=>d.target),[30,14,7]);
});
test('scheduled habit series carries across unlock, but not after a missed scheduled day',async()=>{
 const {scheduledStreak}=await import('../src/services/planner-achievements.service.js');
 const rows=['2026-12-01','2026-12-03','2026-12-08'].map(dateKey=>({habitId:'a',dateKey,recurrenceType:'WEEKDAYS',weekdays:[2,4],intervalDays:null,origin:'2026-12-01'}));
 assert.equal(scheduledStreak(rows,'2026-12-09','2026-12-09'),3);
 assert.equal(scheduledStreak(rows,'2026-12-09','2026-12-11'),0);
 assert.equal(scheduledStreak(rows,'2026-12-08','2026-12-11'),3);
});

test('all-time maximum of a scheduled habit includes a previously broken streak',async()=>{const {scheduledStreak}=await import('../src/services/planner-achievements.service.js');const rows=['2026-12-01','2026-12-03','2026-12-08'].map(dateKey=>({habitId:'a',dateKey,recurrenceType:'WEEKDAYS',weekdays:[2,4],intervalDays:null,origin:'2026-12-01'}));assert.equal(scheduledStreak(rows,'0000-01-01','2026-12-14'),3);});
