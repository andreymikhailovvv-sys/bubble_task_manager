import test from 'node:test';
import assert from 'node:assert/strict';
import { parentCompletionCandidate } from './testPageCompletion';
import type { Task } from './types';

const task = (id: string, status: Task['status'], parentTaskId: string | null = null) =>
  ({id, status, parentTaskId, taskType: 'TASK' as const});

test('offers the active parent only after the final child is completed', () => {
  const parent = task('p', 'TODO');
  const first = task('a', 'DONE', 'p');
  const last = task('b', 'DONE', 'p');
  assert.equal(parentCompletionCandidate([parent, first, last], 'b'), parent);
  assert.equal(parentCompletionCandidate([parent, first, task('b', 'TODO', 'p')], 'a'), undefined);
});
test('does not offer completion for a root, missing parent, reopened child or already-completed parent', () => {
  const child = task('a', 'DONE', 'p');
  assert.equal(parentCompletionCandidate([child], 'a'), undefined);
  assert.equal(parentCompletionCandidate([task('p', 'TODO')], 'p'), undefined);
  assert.equal(parentCompletionCandidate([task('p', 'DONE'), child], 'a'), undefined);
  assert.equal(parentCompletionCandidate([task('p', 'TODO'), task('a', 'TODO', 'p')], 'a'), undefined);
});
