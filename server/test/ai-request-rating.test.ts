import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { prisma } from '../src/db/prisma.js';
import { AI_CHAT_RATING_BONUS, grantAiChatRequestRating, grantGoalCompletionRating, grantTaskCompletionRewards, grantCompletedStageGoalRating, GOAL_COMPLETION_RATING_BONUS } from '../src/services/ai-request-rating.service.js';

const read = (name: string) => readFile(new URL(name, import.meta.url), 'utf8');

test('a successful AI request adds the adjusted AI bonus once, preserving other rating buckets', async () => {
  const original = prisma.$transaction;
  const recorded = new Set<string>();
  let score = { task: 3, habit: 2, ai: 0.3, focus: 1 };
  let total = 6.3;
  let transactions = 0;
  (prisma as unknown as { $transaction: unknown }).$transaction = async (
    fn: (tx: any) => Promise<unknown>, config: { isolationLevel: string }
  ) => {
    transactions++;
    assert.equal(config.isolationLevel, 'Serializable');
    return fn({
      aiRequestRatingGrant: {
        findUnique: async ({ where }: any) => recorded.has(where.userId_requestKey.requestKey) ? { id: 'old' } : null,
        create: async ({ data }: any) => { recorded.add(data.requestKey); return { id: data.requestKey }; }
      },
      user: {
        findUnique: async () => ({
          efficiencyTaskScore: score.task, efficiencyHabitScore: score.habit,
          efficiencyAiScore: score.ai, efficiencyFocusScore: score.focus,
          efficiencyLastActivityAt: new Date(), timeZone: 'Europe/Moscow'
        }),
        update: async ({ data }: any) => {
          score = { task: data.efficiencyTaskScore, habit: data.efficiencyHabitScore,
            ai: data.efficiencyAiScore, focus: data.efficiencyFocusScore };
          total = data.efficiencyScore;
          return score;
        }
      }
    });
  };
  try {
    assert.equal(AI_CHAT_RATING_BONUS, 0.1);
    assert.equal(await grantAiChatRequestRating('user-1', 'task:abc'), true);
    assert.equal(await grantAiChatRequestRating('user-1', 'task:abc'), false);
    assert.equal(await grantAiChatRequestRating('user-1', 'general:abc'), true);
    assert.equal(score.ai, 0.51175);
    assert.equal(total, 6.51175);
    assert.equal(score.task, 3);
    assert.equal(score.habit, 2);
    assert.equal(score.focus, 1);
    assert.equal(recorded.size, 2);
    assert.equal(transactions, 3);
  } finally {
    (prisma as unknown as { $transaction: unknown }).$transaction = original;
  }
});

test('only completed chat requests earn rating, and focus timer earns the matching extra 0.1', async () => {
  const [controller, web, mobile, picker, style] = await Promise.all([
    read('../src/controllers/ai.controller.ts'),
    read('../../client/src/App.tsx'),
    read('../../client/src/MiniApp.tsx'),
    read('../../client/src/components/DateTimePickerWithApply.tsx'),
    read('../../client/src/styles.css')
  ]);
  assert.equal((controller.match(/await grantAiChatRequestRating\(/g) ?? []).length, 3);
  assert.match(controller, /kind === 'replay'/);
  assert.match(web, /pushFocusBonusMessage\('ai', 0\.1\)/);
  assert.match(web, /\+0,1 за запрос/);
  assert.match(mobile, /\+0,1 за запрос/);
  assert.match(picker, /previousTime\.slice\(3, 5\) !== nextTime\.slice\(3, 5\)/);
  assert.match(web, /id="topbar-overdue-list"/);
  assert.equal((web.match(/timeline-overdue-panel/g) ?? []).length, 1);
  assert.match(style, /\.topbar-overdue-popover/);
});

test('goal reward adds 6.05 actual task points once, capped at 100',async()=>{
 const recorded=new Set<string>();
 let score={efficiencyTaskScore:12,efficiencyHabitScore:3,efficiencyAiScore:4,efficiencyFocusScore:1,efficiencyScore:20,efficiencyLastActivityAt:new Date(),timeZone:'UTC'};
 let stages=['DONE','TODO'];
 const tx={
  $queryRaw:async()=>[],
  user:{findUnique:async()=>score,update:async({data}:any)=>{score={...score,...data};return score;}},
  aiRequestRatingGrant:{createMany:async({data,skipDuplicates}:any)=>{assert.equal(skipDuplicates,true);const key=data[0].userId+':'+data[0].requestKey;if(recorded.has(key))return {count:0};recorded.add(key);return {count:1};}},
  plannerGoal:{findFirst:async({where}:any)=>{assert.deepEqual(where.tasks,{some:{},every:{status:'DONE'}});assert.equal(where.kind,'stages');return stages.length&&stages.every(x=>x==='DONE')?{id:where.id}:null;}}
 } as unknown as Parameters<typeof grantGoalCompletionRating>[0];
 assert.equal(GOAL_COMPLETION_RATING_BONUS,6.05);
 assert.equal(await grantGoalCompletionRating(tx,'u','quantity'),true);
 assert.equal(score.efficiencyScore,26.05);
 assert.equal(score.efficiencyTaskScore,18.05);
 assert.equal(await grantGoalCompletionRating(tx,'u','quantity'),false);
 assert.equal(score.efficiencyScore,26.05);
 assert.equal(await grantCompletedStageGoalRating(tx,'u','stage'),false);
 stages=[];assert.equal(await grantCompletedStageGoalRating(tx,'u','stage'),false);
 stages=['DONE','DONE'];assert.equal(await grantCompletedStageGoalRating(tx,'u','stage'),true);
 assert.equal(score.efficiencyScore,32.1);
 stages=['TODO','DONE'];assert.equal(await grantCompletedStageGoalRating(tx,'u','stage'),false);
 stages=['DONE','DONE'];assert.equal(await grantCompletedStageGoalRating(tx,'u','stage'),false);
 assert.equal(score.efficiencyScore,32.1);
 score={...score,efficiencyTaskScore:90,efficiencyScore:98};
 assert.equal(await grantGoalCompletionRating(tx,'u','cap'),true);
 assert.equal(score.efficiencyScore,100);
 assert.equal(score.efficiencyTaskScore,92);
 assert.equal(score.efficiencyHabitScore,3);
 assert.equal(score.efficiencyAiScore,4);
 assert.equal(score.efficiencyFocusScore,1);
 score={...score,efficiencyTaskScore:80,efficiencyScore:88};
 assert.equal(await grantGoalCompletionRating(tx,'u','cap'),false);
 assert.equal(score.efficiencyScore,88);
});
test('goal reward is attached to progress mutations and the goals title is not repeated',async()=>{
 const [goals,tasks,view]=await Promise.all([read('../src/services/planner-goals.service.ts'),read('../src/services/task.service.ts'),read('../../client/src/TestPageGoals.tsx')]);
 assert.ok(goals.includes('if(goal.count<goal.target&&count>=goal.target)await grantGoalCompletionRating(db,userId,id)'));
 assert.ok(tasks.includes('await grantCompletedStageGoalRating(tx,finalTask.userId,finalTask.goalId)'));
 assert.ok(tasks.includes('WHERE "id" = ${currentTask.goalId} AND "userId" = ${currentTask.userId} FOR UPDATE'));
 assert.ok(!view.includes('<h2>Мои цели</h2>'));
});

test('daily and all-task completion award exactly 6.05 and 12.1 only once per day',async()=>{
 const now=new Date('2026-12-15T12:00:00Z');
 let score={efficiencyTaskScore:12,efficiencyHabitScore:3,efficiencyAiScore:4,efficiencyFocusScore:1,efficiencyScore:20,efficiencyLastActivityAt:now,timeZone:'UTC'};
 const recorded=new Set<string>();
 const items=[{status:'DONE',dueDate:now,parentTaskId:null,collaboration:null},{status:'TODO',dueDate:new Date('2026-12-16T12:00:00Z'),parentTaskId:null,collaboration:null}];
 const tx={$queryRaw:async()=>[],user:{findUnique:async()=>score,update:async({data}:any)=>{score={...score,...data};}},task:{findMany:async()=>items},aiRequestRatingGrant:{createMany:async({data}:any)=>{const key=data[0].requestKey;if(recorded.has(key))return {count:0};recorded.add(key);return {count:1};}}} as any;
 await grantTaskCompletionRewards(tx,'u',[now],now);assert.equal(score.efficiencyScore,26.05);
 await grantTaskCompletionRewards(tx,'u',[now],now);assert.equal(score.efficiencyScore,26.05);
 items[1].status='DONE';await grantTaskCompletionRewards(tx,'u',[items[1].dueDate],now);assert.equal(score.efficiencyScore,38.15);
 await grantTaskCompletionRewards(tx,'u',[now],now);assert.equal(score.efficiencyScore,38.15);
 assert.equal(recorded.size,2);
});
