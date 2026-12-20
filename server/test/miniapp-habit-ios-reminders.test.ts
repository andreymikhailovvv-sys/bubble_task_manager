import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  addHabitReminderSlot,
  habitReminderSlotsFromTimes,
  normalizeHabitReminderTimes,
  removeHabitReminderSlot,
  updateHabitReminderSlot
} from '../../client/src/lib/habitReminderSlots.js';

test('scrolling a native wheel edits just one slot, including passing another slot time', () => {
  const initial = habitReminderSlotsFromTimes(['09:00', '10:00']);
  let slots = initial;
  for (const time of ['09:59', '10:00', '10:01', '11:20', '08:05']) {
    slots = updateHabitReminderSlot(slots, initial[0].id, time);
    assert.deepEqual(slots, [{ id: initial[0].id, time }, initial[1]]);
  }
  assert.deepEqual(updateHabitReminderSlot(slots, initial[0].id, ''), slots);
  assert.deepEqual(updateHabitReminderSlot(slots, initial[0].id, '25:77'), slots);
});

test('only explicit add creates a slot; delete, save and reopen preserve final times', () => {
  let slots = addHabitReminderSlot([]);
  assert.deepEqual(slots, [{ id: 0, time: '09:00' }]);
  slots = addHabitReminderSlot(slots);
  assert.equal(slots.length, 2);
  assert.notEqual(slots[0].time, slots[1].time);
  slots = updateHabitReminderSlot(slots, slots[1].id, '07:30');
  const times = normalizeHabitReminderTimes(slots.map((slot) => slot.time));
  assert.deepEqual(times, ['07:30', '09:00']);
  const reopened = habitReminderSlotsFromTimes(times);
  assert.deepEqual(reopened.map((slot) => slot.time), times);
  slots = removeHabitReminderSlot(slots, slots[0].id);
  assert.deepEqual(slots.map((slot) => slot.time), ['07:30']);
  assert.deepEqual(updateHabitReminderSlot(slots, 0, '12:00'), slots);
  assert.deepEqual(normalizeHabitReminderTimes(removeHabitReminderSlot(slots, slots[0].id).map((slot) => slot.time)), []);
});

test('duplicate values are merged only at save and invalid legacy times are ignored', () => {
  let slots = habitReminderSlotsFromTimes(['09:00', '10:00', '10:00', '', '99:99']);
  slots = updateHabitReminderSlot(slots, slots[0].id, '10:00');
  assert.equal(slots.length, 2);
  assert.deepEqual(normalizeHabitReminderTimes(slots.map((slot) => slot.time)), ['10:00']);
});

test('habit reminder picker receives a real iOS touch in both create and edit settings', async () => {
  const source = await readFile(new URL('../../client/src/MiniApp.tsx', import.meta.url), 'utf8');
  const renderStart = source.indexOf('const renderHabitSettingsFields = () => (');
  assert.ok(renderStart >= 0);
  const notificationStart = source.indexOf('>Уведомления</label>', renderStart);
  const notificationEnd = source.indexOf('Продолжительность привычки', notificationStart);
  const notificationFields = source.slice(notificationStart, notificationEnd);

  assert.match(notificationFields, /habitDraft\.reminderSlots\.map\(\(slot\)/);
  assert.match(notificationFields, /key=\{slot\.id\}/);
  assert.match(notificationFields, /type="time"\s+value=\{slot\.time\}/);
  assert.match(notificationFields, /className="miniapp-habit-native-time-input absolute inset-0 z-10 h-full w-full cursor-pointer"/);
  assert.match(notificationFields, /onChange=\{\(event\) => \{[\s\S]*?updateHabitReminderSlot\(prev\.reminderSlots, slot\.id, nextTime\)/);
  assert.match(notificationFields, /onClick=\{\(\) => setHabitDraft\(\(prev\) => \(\{[\s\S]*?addHabitReminderSlot\(prev\.reminderSlots\)/);
  assert.match(notificationFields, /removeHabitReminderSlot\(prev\.reminderSlots, slot\.id\)/);
  assert.match(source, /normalizeHabitReminderTimes\(habitDraft\.reminderSlots\.map\(\(slot\) => slot\.time\)\)/);
  assert.match(source, /reminderTime: reminderTimes\[0\] \?\? null,\s+reminderTimes,/);
  assert.ok(!source.includes('habitReminderTimeInputRef'), 'must not reopen an offscreen time input by ref');
  assert.ok(!source.includes('pickerInput.showPicker()'), 'must not programmatically open the time picker');
  assert.equal(source.split('{renderHabitSettingsFields()}').length - 1, 2, 'the same control must be present in create and edit modes');
});

test('habit reminder time picker remains tappable while its native chrome is visually hidden', async () => {
  const css = await readFile(new URL('../../client/src/styles.css', import.meta.url), 'utf8');
  const start = css.indexOf('.miniapp-habit-reminder-clock .miniapp-habit-native-time-input {');
  assert.ok(start >= 0);
  const rules = css.slice(start, css.indexOf('\n}', start));
  assert.ok(rules.includes('opacity: 0.01'), 'hide native decoration without display:none or visibility:hidden');
  assert.ok(rules.includes('touch-action: manipulation'));
  assert.ok(rules.includes('font-size: 16px'));
});

test('native iPhone editor binds the time picker to a stable slot and adds only via a button', async () => {
  const source = await readFile(new URL('../../ios-app/Planirovych/NativeHabitsStrip.swift', import.meta.url), 'utf8');
  assert.match(source, /struct NativeHabitReminderSlot: Identifiable \{\s+let id = UUID\(\)\s+var date: Date/);
  assert.match(source, /ForEach\(\$reminderSlots\) \{ \$slot in/);
  assert.match(source, /DatePicker\("Напоминание .*?", selection: \$slot\.date,/);
  assert.match(source, /reminderSlots\.removeAll \{ \$0\.id == slotID \}/);
  assert.match(source, /\.buttonStyle\(\.borderless\)\s+\.accessibilityLabel\("Удалить напоминание/);
  assert.equal((source.match(/reminderSlots\.append\(/g) ?? []).length, 1);
  assert.match(source, /Array\(Set\(reminderSlots\.map \{ clock\.string\(from: \$0\.date\) \}\)\)\.sorted\(\)/);
});
