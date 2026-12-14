import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarDays,calendarMove,calendarKey,calendarInstant,calendarLocalValue,calendarNowPosition,calendarEntryColor} from './testPageCalendar';
test('calendar week starts Monday and spans year boundaries',()=>{
  assert.deepEqual(calendarDays('2026-01-01','week'),['2025-12-29','2025-12-30','2025-12-31','2026-01-01','2026-01-02','2026-01-03','2026-01-04']);
  assert.equal(calendarMove('2026-01-31','month',1),'2026-02-01');
  assert.equal(calendarDays('2026-02-01','month').length,35);
});
test('calendar civil dates honor account timezone and reject DST gaps',()=>{
  assert.equal(calendarKey('2026-12-01T22:30:00Z','Europe/Riga'),'2026-12-02');
  assert.equal(calendarInstant('2026-12-02T09:00','Europe/Riga'),'2026-12-02T07:00:00.000Z');
  assert.equal(calendarLocalValue('2026-07-01T06:00:00Z','Europe/Riga'),'2026-07-01T09:00');
  assert.throws(()=>calendarInstant('2026-03-29T03:30','Europe/Riga'));
});

test('current time maps to the actual local slot in both time views',()=>{
  const now=new Date('2026-12-01T22:37:00Z');
  assert.deepEqual(calendarNowPosition(now,'Europe/Riga','day'),{day:'2026-12-02',time:'00:37',slot:'00:30',percent:7/15*100});
  assert.deepEqual(calendarNowPosition(now,'Europe/Riga','week'),{day:'2026-12-02',time:'00:37',slot:'00:00',percent:37/60*100});
  assert.equal(calendarNowPosition(new Date('2026-12-02T10:00:00Z'),'Europe/Riga','day').percent,0);
});

test('calendar subtasks inherit current parent sector even with stale or missing own sector',()=>{
 const parents=new Map([['parent',{sphereId:'red'}],['unassigned',{sphereId:null}]]);
 const colors=new Map([['red','#e23445'],['blue','#3266aa']]);
 assert.equal(calendarEntryColor({parentTaskId:'parent',sphereId:null},parents,colors),'#e23445');
 assert.equal(calendarEntryColor({parentTaskId:'parent',sphereId:'blue'},parents,colors),'#e23445');
 assert.equal(calendarEntryColor({parentTaskId:'unassigned',sphereId:'blue'},parents,colors),'#64748b');
 assert.equal(calendarEntryColor({sphereId:'blue'},parents,colors),'#3266aa');
 assert.equal(calendarEntryColor({parentTaskId:'missing',sphereId:'blue'},parents,colors),'#3266aa');
 assert.equal(calendarEntryColor({taskType:'EVENT',sphereId:'blue'},parents,colors),'#eab308');
 assert.equal(calendarEntryColor({taskType:'REMINDER',sphereId:'red'},parents,colors),'#2586d4');
});
