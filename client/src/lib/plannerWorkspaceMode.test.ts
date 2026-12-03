import assert from 'node:assert/strict';
import test from 'node:test';
import { isDefaultPlannerLocation, resolvePlannerWorkspaceMode } from './plannerWorkspaceMode';

test('new and legacy accounts open the simplified planner by default', () => {
  for (const value of [undefined, null, '', 'unknown', 'simple']) {
    assert.equal(resolvePlannerWorkspaceMode(value), 'simple');
  }
  assert.equal(resolvePlannerWorkspaceMode('professional'), 'professional');
});

test('welcome and marketing entry use the remembered mode but deep links keep their handlers', () => {
  for (const search of ['', '?enter=1', '?utm_source=yandex&yclid=123', '?enter=1&utm_campaign=launch']) {
    assert.equal(isDefaultPlannerLocation('/', search, ''), true);
  }
  for (const search of ['?joinTask=abc', '?openCredits=1', '?payment=return', '?openPlanik=1', '?focusTask=abc', '?googleAuthError=1']) {
    assert.equal(isDefaultPlannerLocation('/', search, ''), false);
  }
  for (const pathname of ['/professional','/test-page','/economic','/miniapp','/android-planik','/auth/email']) {
    assert.equal(isDefaultPlannerLocation(pathname, '', ''), false);
  }
  assert.equal(isDefaultPlannerLocation('/', '', '#task'), false);
});
