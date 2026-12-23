import test from 'node:test';
import assert from 'node:assert/strict';
import {androidNoticeTaskDeadline} from '../src/lib/android-notice-deadline.js';
const now=Date.parse('2026-12-23T12:00:00Z');
const at=(s:string)=>Date.parse('2026-12-23T'+s+'Z');
const schedule=(mode:unknown,date:unknown,occupied:number[]=[])=>androidNoticeTaskDeadline(mode,date,now,occupied);
test('hard cutoff is scheduled before the deadline, including an imminent cutoff',()=>{
  assert.equal(schedule('before','2026-12-23T15:00:00+02:00'),'2026-12-23T12:30:00.000Z');
  assert.equal(schedule('before','2026-12-23T12:10:00Z'),'2026-12-23T12:05:00.000Z');
  assert.equal(schedule('before','2026-12-23T14:00:00Z',[at('13:30:00')]),'2026-12-23T13:00:00.000Z');
  assert.equal(schedule('before','2026-12-23T11:00:00Z'),null);
});
test('soon is relative to analysis time, avoiding occupied slots',()=>{
  assert.equal(schedule('soon',null),'2026-12-23T12:30:00.000Z');
  assert.equal(schedule('soon',null,[at('12:30:00'),at('13:00:00')]),'2026-12-23T13:30:00.000Z');
  assert.equal(schedule('soon',null,Array.from({length:12},(_,i)=>now+(i+1)*1800000)),null);
});
test('ambiguous and malformed timing never invents deadlines; explicit appointment stays exact',()=>{
  for(const mode of [null,undefined,'none','unknown'])assert.equal(schedule(mode,'2026-12-23T14:00:00Z'),null);
  assert.equal(schedule('before','tomorrow'),null);
  assert.equal(schedule('at','2026-12-23T14:00:00Z',[at('14:00:00')]),'2026-12-23T14:00:00.000Z');
  assert.equal(schedule('at','2026-12-23T10:00:00Z'),null);
});
