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
