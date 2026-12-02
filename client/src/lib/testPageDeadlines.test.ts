import test from 'node:test';
import assert from 'node:assert/strict';
import {nextDeadlineAtSameTime,postponeDeadline,overdueLabel,matchesDeadline} from './testPageDeadlines';
const tz='Europe/Riga',now=new Date('2026-12-02T11:00:00Z');
test('bulk moves yesterday 14:00 to today 14:00, today 12:00 to tomorrow 12:00',()=>{
 assert.equal(nextDeadlineAtSameTime('2026-12-01T12:00:00Z',now,tz),'2026-12-02T12:00:00.000Z');
 assert.equal(nextDeadlineAtSameTime('2026-12-02T10:00:00Z',now,tz),'2026-12-03T10:00:00.000Z');
 assert.equal(nextDeadlineAtSameTime('2026-11-20T11:00:00Z',now,tz),'2026-12-03T11:00:00.000Z');
});
test('individual delays are measured from now; tomorrow retains original time',()=>{
 assert.equal(postponeDeadline('2026-12-01T12:00:00Z','15m',now,tz),'2026-12-02T11:15:00.000Z');
 assert.equal(postponeDeadline('2026-12-01T12:00:00Z','tomorrow',now,tz),'2026-12-03T12:00:00.000Z');
});
test('calendar clock survives DST transition',()=>{
 assert.equal(nextDeadlineAtSameTime('2026-03-27T06:00:00Z',new Date('2026-03-28T07:00:00Z'),tz),'2026-03-29T05:00:00.000Z');
});
test('overdue durations and date filters use actual time and account civil dates',()=>{
 assert.equal(overdueLabel('2026-12-01T10:30:00Z',now),'Просрочено на 1 день 30 мин');
 assert.equal(overdueLabel('2026-12-02T09:00:00Z',now),'Просрочено на 2 часа');
 assert.equal(matchesDeadline('2026-12-02T22:30:00Z',false,'tomorrow',now,tz),true);
 assert.equal(matchesDeadline('2026-12-01T12:00:00Z',true,'overdue',now,tz),false);
 assert.equal(matchesDeadline(null,false,'none',now,tz),true);
});
