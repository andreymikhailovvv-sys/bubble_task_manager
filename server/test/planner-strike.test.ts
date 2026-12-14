import test from 'node:test';
import assert from 'node:assert/strict';
import {qualifiedStrikeDays,strikeSummary} from '../src/services/planner-strike.service.js';
const at=(s:string)=>new Date(s+'Z');
const event=(time:string,before:number,after:number,activity:string)=>({occurredAt:at(time),data:{before,after,beforeActivity:activity+'Z',afterActivity:time+'Z',beforeZone:'UTC',afterZone:'UTC'}});
test('strike day persists after crossing 85 then dropping; midnight carry counts',()=>{
 const events=[event('2026-12-12T23:50:00',80,85,'2026-12-12T23:00:00'),event('2026-12-13T01:00:00',85,84,'2026-12-12T23:50:00')];
 const days=qualifiedStrikeDays(events,{score:84,activity:at('2026-12-13T01:00:00'),zone:'UTC'},at('2026-12-12T00:00:00'),at('2026-12-14T00:00:00'),'UTC');
 assert.deepEqual(days,['2026-12-12','2026-12-13']);
});
test('projected decay before midnight does not qualify the next day',()=>{
 const days=qualifiedStrikeDays([],{score:85,activity:at('2026-12-12T15:00:00'),zone:'UTC'},at('2026-12-12T15:00:00'),at('2026-12-13T01:00:00'),'UTC');
 assert.deepEqual(days,['2026-12-12']);
});
test('local midnight rather than UTC; 84.999 is not 85',()=>{
 const start=at('2026-12-12T20:50:00'),now=at('2026-12-12T21:10:00');
 assert.deepEqual(qualifiedStrikeDays([],{score:85,activity:start,zone:'Europe/Moscow'},start,now,'Europe/Moscow'),['2026-12-12','2026-12-13']);
 assert.deepEqual(qualifiedStrikeDays([],{score:84.999,activity:start,zone:'Europe/Moscow'},start,now,'Europe/Moscow'),[]);
});
test('checkpoint placement, congratulations, and broken streak',()=>{
 let s=strikeSummary(['2026-12-12'],'2026-12-12');
 assert.equal(s.streak,1);assert.equal(s.days.find(d=>d.offset===2)?.checkpoint,3);
 s=strikeSummary(['2026-12-12','2026-12-13','2026-12-14'],'2026-12-14');
 assert.equal(s.checkpoint,3);assert.equal(s.daysUntil,4);assert.equal(s.days.some(d=>d.checkpoint),false);
 s=strikeSummary(['2026-12-12','2026-12-13','2026-12-14','2026-12-16'],'2026-12-16');
 assert.equal(s.best,3);assert.equal(s.streak,1);assert.equal(s.checkpoint,null);
});