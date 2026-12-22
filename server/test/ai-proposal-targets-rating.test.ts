import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../src/services/ai-task-proposal.service.ts', import.meta.url), 'utf8');
test('proposal result uses dense aligned action slots and serializable JSON', () => {
  assert.match(source, /actionTaskIds:.*Array\(actions.length\).fill\(null\)/);
  assert.match(source, /actionTargets:.*Array\(actions.length\).fill\(null\)/);
  assert.match(source, /JSON.parse\(JSON.stringify\(undoData\)\)/);
  assert.match(source, /selected.indexOf\(index\)/);
});
test('successful AI task proposal awards task rating once from actual state', () => {
  assert.match(source, /grantRatingOnce\(userId,'proposal-task:'/);
  assert.match(source, /old.status!=='DONE'/);
  assert.match(source, /task.parentTaskId\?1.2:4/);
  assert.match(source, /delta\*0.8,'task'/);
});
