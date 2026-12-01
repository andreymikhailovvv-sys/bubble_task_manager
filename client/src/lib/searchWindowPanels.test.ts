import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveSearchWindowPanel, replaceFullscreenPanel } from './fullscreenWorkspacePanels';

test('search drag resolves tasks, subtasks, notes and events to their workspace panels', () => {
  assert.deepEqual(resolveSearchWindowPanel({kind:'task', id:'t'}, {id:'t', taskType:'TASK'}), {kind:'task-ai', taskId:'t'});
  assert.deepEqual(resolveSearchWindowPanel({kind:'subtask', id:'s'}, {id:'s', taskType:'TASK', parentTaskId:'t'}), {kind:'task-ai', taskId:'t'});
  assert.deepEqual(resolveSearchWindowPanel({kind:'note', id:'n'}), {kind:'notes'});
  assert.deepEqual(resolveSearchWindowPanel({kind:'task', id:'e'}, {id:'e', taskType:'EVENT'}), {kind:'event', eventId:'e'});
  assert.equal(resolveSearchWindowPanel({kind:'task', id:'r'}, {id:'r', taskType:'REMINDER'}), null);
  assert.equal(resolveSearchWindowPanel({kind:'task', id:'missing'}), null);
  assert.equal(resolveSearchWindowPanel({kind:'task', id:'wrong'}, {id:'t', taskType:'TASK'}), null);
});
test('dropping a subtask keeps the companion panel and selects the parent task', () => {
  const panel = resolveSearchWindowPanel({kind:'subtask', id:'closed'}, {id:'closed', parentTaskId:'parent', taskType:'TASK'});
  assert.ok(panel);
  const companion = {kind:'mode', mode:'timeline'} as const;
  assert.deepEqual(replaceFullscreenPanel([companion], 1, panel), [companion, {kind:'task-ai', taskId:'parent'}]);
});
