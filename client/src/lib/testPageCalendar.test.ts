import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarDays,calendarMove,calendarKey,calendarInstant,calendarLocalValue} from './testPageCalendar';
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
