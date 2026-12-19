import assert from 'node:assert/strict';
import test from 'node:test';
import { taskDocument, exportTaskWord } from '../src/services/task-word-export.js';
import { prisma } from '../src/db/prisma.js';
import { taskAccessWhere } from '../src/lib/task-access.js';

test('Word preserves 500 subtasks, rich text and long descriptions without AI history', () => {
  const date = new Date('2026-12-19T13:45:00Z');
  const item = {
    title: 'План & сроки', taskType: 'TASK', status: 'DONE', importance: 3, urgency: 2,
    createdAt: date, updatedAt: date, dueDate: date, location: null,
    isRecurring: false, recurrenceText: null, recurrenceSummary: null, recurrenceUntil: null,
    aiNotificationsEnabled: false, aiMonitoringEnabled: false, notifyBeforeMinutes: 0,
    description: '<div>Первый</div><div>Второй &amp; третий</div>',
    attachments: [{ name: 'Макет.png', size: 1024 }], comments: [],
    aiMessages: [{ content: 'SECRET_CHAT' }]
  } as const;
  const root = { ...item, attachments: [...item.attachments], comments: [] };
  const children = Array.from({length: 500}, (_, i) => ({...root, title: 'Пункт ' + i,
    description: i === 499 ? 'я'.repeat(100001) + 'КОНЕЦ' : 'Описание ' + i }));
  const file = taskDocument(root, children, 'Europe/Moscow', []);
  assert.equal(file.readUInt32LE(0), 0x04034b50);
  const xml = file.toString();
  for (const value of ['План &amp; сроки','16:45','Первый','Второй &amp; третий','Макет.png','500. Пункт 499','КОНЕЦ'])
    assert.ok(xml.includes(value), value);
  assert.equal(xml.match(/Описание \d+/g)?.length, 499);
  assert.doesNotMatch(xml, /SECRET_CHAT|&lt;div&gt;/);
});

test('export scopes both task and subtasks and stops when access is denied', async t => {
  const original = prisma.task.findFirst;
  t.after(() => { prisma.task.findFirst = original; });
  prisma.task.findFirst = (async ({where, select}) => {
    assert.deepEqual(where, {id:'t', parentTaskId:null, AND:[taskAccessWhere('u')]});
    assert.deepEqual(select.subtasks.where, taskAccessWhere('u'));
    assert.doesNotMatch(JSON.stringify(select), /aiMessages|aiConversation|contentBase64/);
    return null;
  }) as typeof original;
  assert.equal(await exportTaskWord('u','t'), null);
});
