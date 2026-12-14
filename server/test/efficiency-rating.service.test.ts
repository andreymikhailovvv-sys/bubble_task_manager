import assert from 'node:assert/strict';
import test from 'node:test';
import { deductEfficiencyPenalty, projectEfficiencyScores, EFFICIENCY_GAIN_MULTIPLIER, EFFICIENCY_PENALTY_MULTIPLIER, EFFICIENCY_DIRECT_GAIN_MULTIPLIER } from '../src/services/efficiency-rating.service.js';

test('списывает весь штраф из первой непустой категории', () => {
  const scores = deductEfficiencyPenalty({ task: 100, habit: 0, ai: 0, focus: 0 }, 4);

  assert.deepEqual(scores, { task: 96, habit: 0, ai: 0, focus: 0 });
});

test('переходит к следующей категории с остатком штрафа', () => {
  const scores = deductEfficiencyPenalty({ task: 1.5, habit: 3, ai: 8, focus: 5 }, 4);

  assert.deepEqual(scores, { task: 0, habit: 0.5, ai: 8, focus: 5 });
});

test('последовательно пропускает пустые категории', () => {
  const scores = deductEfficiencyPenalty({ task: 0, habit: 0, ai: 2, focus: 5 }, 4);

  assert.deepEqual(scores, { task: 0, habit: 0, ai: 0, focus: 3 });
});

test('frequent profile reads do not extend the inactivity grace period or double charge',()=>{
 const initial={task:100,habit:0,ai:0,focus:0};
 const last=new Date('2026-12-10T09:00:00Z');
 for(let i=0;i<4;i++)assert.equal(projectEfficiencyScores(initial,last,new Date('2026-12-10T12:59:00Z'),'UTC').task,100);
 assert.equal(projectEfficiencyScores(initial,last,new Date('2026-12-10T13:00:00Z'),'UTC').task,96.85);
 assert.equal(projectEfficiencyScores(initial,last,new Date('2026-12-10T14:00:00Z'),'UTC').task,93.7);
 assert.equal(initial.task,100);
 assert.equal(projectEfficiencyScores(initial,last,new Date('2026-12-12T14:00:00Z'),'UTC').task,0);
});
test('night penalty is ten percent lower and follows account timezone',()=>{
 const initial={task:100,habit:0,ai:0,focus:0};
 assert.equal(projectEfficiencyScores(initial,new Date('2026-12-10T19:00:00Z'),new Date('2026-12-10T23:00:00Z'),'Europe/Riga').task,98.425);
});

test('ordinary and direct rewards unchanged; inactivity penalty reduced another ten percent',()=>{
 assert.equal(EFFICIENCY_GAIN_MULTIPLIER,0.7);
 assert.equal(EFFICIENCY_PENALTY_MULTIPLIER,0.7875);
 assert.ok(Math.abs(EFFICIENCY_DIRECT_GAIN_MULTIPLIER-0.875)<1e-10);
});
