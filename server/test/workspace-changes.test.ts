import test from 'node:test';
import assert from 'node:assert/strict';
import { affectsWorkspace, publishWorkspaceChange, workspaceRevision } from '../src/lib/workspace-changes.js';
import { telegramIntegrationsEnabled } from '../src/lib/telegram-integrations-enabled.js';

test('workspace invalidations are isolated by account',()=>{
  const a=workspaceRevision('account-a'), b=workspaceRevision('account-b');
  publishWorkspaceChange('account-a');
  assert.notEqual(workspaceRevision('account-a'),a);
  assert.equal(workspaceRevision('account-b'),b);
});
test('workspace data refreshes on writes, not passive reads or notification polling',()=>{
  assert.equal(affectsWorkspace('PATCH','/api/tasks/task'),true);
  assert.equal(affectsWorkspace('POST','/api/habits/habit/complete'),true);
  assert.equal(affectsWorkspace('POST','/api/efficiency/events'),true);
  assert.equal(affectsWorkspace('GET','/api/planner/achievements'),false);
  assert.equal(affectsWorkspace('GET','/api/system-notifications'),false);
});
test('Telegram pause is global, reversible and disabled by default',()=>{
  assert.equal(telegramIntegrationsEnabled({}),false);
  assert.equal(telegramIntegrationsEnabled({TELEGRAM_INTEGRATIONS_ENABLED:'false'}),false);
  assert.equal(telegramIntegrationsEnabled({TELEGRAM_INTEGRATIONS_ENABLED:'true'}),true);
});
