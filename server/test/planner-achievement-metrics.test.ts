import test from 'node:test';
import assert from 'node:assert/strict';
import {ratingStreakDays} from '../src/services/planner-achievement-metrics.js';
import {focusElapsedSeconds} from '../src/services/planner-achievement-focus.service.js';
const start=new Date('2026-12-01T00:00:00Z'),day=86400000;
test('rating streak accounts for elapsed time, not logins or calendar changes',()=>{
 const stable={score:60,activity:null,zone:'UTC'};
 assert.equal(ratingStreakDays([],stable,start,new Date(+start+3*day-1)),2);
 assert.equal(ratingStreakDays([],stable,start,new Date(+start+3*day)),3);
 assert.equal(ratingStreakDays([],{...stable,activity:start},start,new Date(+start+3*day)),0);
});
test('a below-threshold interval resets a rating streak',()=>{
 const event={occurredAt:new Date(+start+2*day),data:{before:60,after:59,beforeActivity:null,afterActivity:null,beforeZone:'UTC',afterZone:'UTC'}};
 const recovery={occurredAt:new Date(+start+2*day+1000),data:{before:59,after:60,beforeActivity:null,afterActivity:null,beforeZone:'UTC',afterZone:'UTC'}};
 assert.equal(ratingStreakDays([event,recovery],{score:60,activity:null,zone:'UTC'},start,new Date(+start+3*day)),2);
 assert.equal(ratingStreakDays([event,recovery],{score:60,activity:null,zone:'UTC'},start,new Date(+start+5*day+1000)),3);
});
test('focus ignores stale heartbeats and time before level unlock',()=>{
 assert.equal(focusElapsedSeconds(start,new Date(+start+15000),start),15);
 assert.equal(focusElapsedSeconds(start,new Date(+start+15000),new Date(+start+10000)),5);
 assert.equal(focusElapsedSeconds(start,new Date(+start+60000),start),0);
});
