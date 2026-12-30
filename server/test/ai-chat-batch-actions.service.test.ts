import assert from 'node:assert/strict';
import test from 'node:test';
import { AI_CHAT_OPENAI_TOOLS, createPlannerActionReferences, runAiChatToolLoop, executePlannerBatchActions, formatPlannerActionReport, MAX_BATCH_TASK_ACTIONS, MAX_PROVIDER_CALLS, MAX_TOOL_CALLS } from '../src/services/ai-chat-tools.service.js';
import type { PlannerActionInput } from '../src/services/planner-tools.service.js';

const batchAction = (itemId: string, dueDate = '2026-10-05T10:00:00Z') => ({ operation: 'reschedule' as const, itemId, dueDate, importance: null, urgency: null, notifyBeforeMinutes: null, sphereId: null });

test('task_actions schema is compact and global limits remain unchanged', () => {
  const tool = AI_CHAT_OPENAI_TOOLS.find((candidate) => candidate.name === 'task_actions');
  assert.ok(tool);
  assert.equal((tool.parameters.properties.actions as { maxItems: number }).maxItems, 100);
  assert.equal(MAX_BATCH_TASK_ACTIONS, 100);
  assert.equal(MAX_TOOL_CALLS, 5);
  assert.equal(MAX_PROVIDER_CALLS, 6);
});

test('batch executes sequentially, retains successes, and rejects unresolved item', async () => {
  const called: string[] = []; const reports: string[] = [];
  const result = await executePlannerBatchActions({
    value: { actions: [batchAction('A'), batchAction('B'), batchAction('FAKE')] },
    execute: async (action: PlannerActionInput) => {
      called.push(action.itemId!);
      if (action.itemId === 'FAKE') return { ok: false, code: 'ITEM_NOT_RESOLVED', message: 'not resolved' };
      return { ok: true, report: action.itemId, undoOperation: { taskId: action.itemId } };
    },
    onSuccess: (value) => reports.push(value.report)
  });
  assert.deepEqual(called, ['A', 'B', 'FAKE']);
  assert.deepEqual(reports, ['A', 'B']);
  assert.deepEqual({ requestedCount: result.requestedCount, successCount: result.successCount, failureCount: result.failureCount, partial: result.partial }, { requestedCount: 3, successCount: 2, failureCount: 1, partial: true });
  assert.equal(result.failures?.[0].code, 'ITEM_NOT_RESOLVED');
});

test('batch rejects 101 actions before mutation', async () => {
  let calls = 0;
  const result = await executePlannerBatchActions({ value: { actions: Array.from({ length: 101 }, (_, index) => batchAction(String(index))) }, execute: async () => { calls += 1; return { ok: true }; } });
  assert.equal(result.code, 'BATCH_TOO_LARGE'); assert.equal(calls, 0);
});

test('batch rejects forbidden operations and duplicate mutations', async () => {
  let calls = 0;
  const duplicate = batchAction('A');
  const result = await executePlannerBatchActions({ value: { actions: [duplicate, duplicate, { ...duplicate, operation: 'delete' }] }, execute: async () => { calls += 1; return { ok: true, report: 'ok' }; } });
  assert.equal(calls, 1); assert.equal(result.successCount, 1); assert.equal(result.failureCount, 2);
  assert.deepEqual(result.failures?.map((failure) => failure.code), ['DUPLICATE_ACTION', 'INVALID_BATCH_OPERATION']);
});

test('creation reports expose real object references only', () => {
  assert.equal(formatPlannerActionReport({ operation: 'create_task', itemId: 'T-1', report: 'Создана задача.' }), 'Создана задача. [[task_ref=T-1]]');
  assert.equal(formatPlannerActionReport({ operation: 'create_event', itemId: 'E-2', report: 'Создано событие.' }), 'Создано событие. [[task_ref=E-2]]');
  assert.equal(formatPlannerActionReport({ operation: 'create_subtask', itemId: 'S-3', report: 'Добавлена подзадача.' }), 'Добавлена подзадача. [[task_ref=S-3]]');
  assert.equal(formatPlannerActionReport({ operation: 'reschedule', itemId: 'T-1', report: 'Перенесена задача.' }), 'Перенесена задача.');
  assert.equal(formatPlannerActionReport({ operation: 'create_task', report: 'Создана задача.' }), 'Создана задача.');
});

test('task and subtask references stay stable across searches and lists without confusing equal titles', () => {
  const refs = createPlannerActionReferences('test');
  const task = { id: 'real-task-id', title: 'Одинаковое название', kind: 'task' };
  const subtask = { id: 'real-subtask-id', title: 'Одинаковое название', kind: 'subtask' };
  const first = refs.expose(task);
  const second = refs.expose(subtask);
  assert.notEqual(first.actionRef, second.actionRef);
  assert.equal(refs.expose(task).actionRef, first.actionRef);
  assert.equal(refs.resolve(first.actionRef), task.id);
  assert.equal(refs.resolve(second.actionRef), subtask.id);
  assert.equal(refs.resolve(task.id), task.id);
  assert.equal(refs.resolve(null), null);
  const anotherRequest = createPlannerActionReferences('another');
  anotherRequest.expose(task);
  assert.equal(anotherRequest.resolve(first.actionRef), first.actionRef);
  assert.equal(refs.resolve('unknown'), 'unknown');
  assert.equal(refs.recent().length, 2);
});

test('a rejected fifth tool call can perform one corrective lookup and retry before final response', async () => {
  const script = ['search_tasks', 'search_tasks', 'list_tasks', 'search_tasks', 'task_actions', 'search_tasks', 'task_actions'];
  let round = 0;
  let allowance = 0;
  let staged = 0;
  const calls: string[] = [];
  const result = await runAiChatToolLoop({
    initialInput: [],
    extraToolCalls: () => allowance,
    request: async input => {
      if (round === script.length) {
        const last = input.at(-1) as { output: string };
        assert.equal(JSON.parse(last.output).preparedCount, 2);
        return { output_text: 'Подготовлено два изменения' };
      }
      const name = script[round++];
      return { output: [{ type: 'function_call', name, arguments: '{}', call_id: String(round) }] };
    },
    executeTool: async name => {
      calls.push(name);
      if (name !== 'task_actions') return { ok: true };
      if (calls.length === 5) {
        allowance = 2;
        return { ok: false, code: 'ITEM_NOT_RESOLVED', preparedCount: 0 };
      }
      staged += 2;
      return { ok: true, preparedCount: 2 };
    }
  });
  assert.equal(staged, 2);
  assert.deepEqual(calls, script);
  assert.equal(result.toolCalls, 7);
  assert.equal(result.providerCalls, 8);
});

test('without an explicit recovery allowance the ordinary five-tool limit is still enforced', async () => {
  let round = 0;
  let executed = 0;
  await assert.rejects(runAiChatToolLoop({
    initialInput: [],
    request: async () => ({ output: [{ type: 'function_call', name: 'search_tasks', arguments: '{}', call_id: String(++round) }] }),
    executeTool: async () => { executed++; return { ok: true }; }
  }), /безопасный лимит/);
  assert.equal(executed, 5);
});
