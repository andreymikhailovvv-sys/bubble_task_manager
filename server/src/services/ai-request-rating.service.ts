import { publishWorkspaceChange } from '../lib/workspace-changes.js';
import { taskAccessWhere } from '../lib/task-access.js';
import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { projectEfficiencyScores, EFFICIENCY_GAIN_MULTIPLIER, EFFICIENCY_DIRECT_GAIN_MULTIPLIER, type EfficiencyBucketKey } from './efficiency-rating.service.js';

export const AI_CHAT_RATING_BONUS = 0.1;
const rounded = (value: number) => Number(Math.max(0, value).toFixed(6));

/** Exactly one bonus per successful human request, even when a response is replayed.
 * Use serializable isolation because another device may change the same buckets.
 */
export async function grantAiChatRequestRating(userId: string, requestKey: string) {
  return grantRatingOnce(userId,requestKey,AI_CHAT_RATING_BONUS,'ai');
}
export async function grantRatingOnce(userId:string,requestKey:string,bonus:number,bucket:EfficiencyBucketKey) {
  if (!requestKey || requestKey.length > 190) throw new TypeError('Invalid AI rating request key');
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const granted = await prisma.$transaction(async tx => {
        const existing = await tx.aiRequestRatingGrant.findUnique({
          where: { userId_requestKey: { userId, requestKey } }, select: { id: true }
        });
        if (existing) return false;
        const user = await tx.user.findUnique({
          where: { id: userId },
          select: { efficiencyTaskScore: true, efficiencyHabitScore: true, efficiencyAiScore: true,
            efficiencyFocusScore: true, efficiencyLastActivityAt: true, timeZone: true }
        });
        if (!user) return false;
        const now = new Date();
        const scores = projectEfficiencyScores({
          task: rounded(user.efficiencyTaskScore), habit: rounded(user.efficiencyHabitScore),
          ai: rounded(user.efficiencyAiScore), focus: rounded(user.efficiencyFocusScore)
        },user.efficiencyLastActivityAt,now,user.timeZone||'Europe/Moscow');
        const total = scores.task + scores.habit + scores.ai + scores.focus;
        const applied = rounded(Math.min(bonus * EFFICIENCY_DIRECT_GAIN_MULTIPLIER, Math.max(0, 100 - total)));
        scores[bucket] = rounded(scores[bucket] + applied);
        await tx.aiRequestRatingGrant.create({ data: { userId, requestKey } });
        await tx.user.update({ where: { id: userId }, data: {
          efficiencyTaskScore: scores.task, efficiencyHabitScore: scores.habit,
          efficiencyAiScore: scores.ai, efficiencyFocusScore: scores.focus,
          efficiencyScore: rounded(Math.min(100, total + applied)),
          efficiencyLastActivityAt: now
        } });
        return true;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      if (granted) publishWorkspaceChange(userId);
      return granted;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') return false;
        if (error.code === 'P2034' && attempt < 3) continue;
      }
      throw error;
    }
  }
  return false;
}

/** A completed goal earns 6.05 actual points, not a pre-multiplier amount.
 * Use the existing unique rating-grant ledger with a dedicated namespace.
 * The caller commits the progress and its reward in the same transaction.
 */
export const GOAL_COMPLETION_RATING_BONUS=6.05;
export async function grantGoalCompletionRating(tx:Prisma.TransactionClient,userId:string,goalId:string){
  const requestKey='goal-completed:'+goalId;
  // Serialize against other goal rewards for this account.
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
  const user=await tx.user.findUnique({where:{id:userId},select:{
    efficiencyTaskScore:true,efficiencyHabitScore:true,efficiencyAiScore:true,
    efficiencyFocusScore:true,efficiencyLastActivityAt:true,timeZone:true
  }});
  if(!user)return false;
  const grant=await tx.aiRequestRatingGrant.createMany({data:[{userId,requestKey}],skipDuplicates:true});
  if(!grant.count)return false;
  const now=new Date();
  const scores=projectEfficiencyScores({task:rounded(user.efficiencyTaskScore),habit:rounded(user.efficiencyHabitScore),
    ai:rounded(user.efficiencyAiScore),focus:rounded(user.efficiencyFocusScore)},user.efficiencyLastActivityAt,now,user.timeZone||'Europe/Moscow');
  const total=scores.task+scores.habit+scores.ai+scores.focus;
  const applied=rounded(Math.min(GOAL_COMPLETION_RATING_BONUS,Math.max(0,100-total)));
  await tx.user.update({where:{id:userId},data:{efficiencyTaskScore:rounded(scores.task+applied),
    efficiencyHabitScore:scores.habit,efficiencyAiScore:scores.ai,efficiencyFocusScore:scores.focus,
    efficiencyScore:rounded(Math.min(100,total+applied)),efficiencyLastActivityAt:now}});
  return true;
}
export async function grantCompletedStageGoalRating(tx:Prisma.TransactionClient,userId:string,goalId:string){
  const completed=await tx.plannerGoal.findFirst({where:{id:goalId,userId,kind:'stages',
    tasks:{some:{},every:{status:'DONE'}}},select:{id:true}});
  return completed?grantGoalCompletionRating(tx,userId,goalId):false;
}

export const TASK_COMPLETION_BONUSES={daily:6.05,all:12.1} as const;
export async function grantTaskCompletionRewards(tx:Prisma.TransactionClient,userId:string,completedDueDates:(Date|null)[],now=new Date()){
  if(!completedDueDates.length)return;
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
  const user=await tx.user.findUnique({where:{id:userId},select:{efficiencyTaskScore:true,efficiencyHabitScore:true,efficiencyAiScore:true,efficiencyFocusScore:true,efficiencyLastActivityAt:true,timeZone:true}});
  if(!user)return;
  const formatter=new Intl.DateTimeFormat('sv-SE',{timeZone:user.timeZone||'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'});
  const day=formatter.format(now);
  const items=await tx.task.findMany({where:{AND:[taskAccessWhere(userId),{taskType:'TASK'}]},select:{status:true,dueDate:true,parentTaskId:true,collaboration:{select:{members:{where:{userId,isHidden:false},select:{statusOverride:true}}}}}});
  const active=items.filter(item=>(!item.parentTaskId?item.collaboration?.members[0]?.statusOverride??item.status:item.status)!=='DONE');
  const kinds:('daily'|'all')[]=[];
  if(completedDueDates.some(d=>d&&formatter.format(d)===day)&&!active.some(item=>item.dueDate&&formatter.format(item.dueDate)===day))kinds.push('daily');
  if(items.length&&!active.length)kinds.push('all');
  let bonus=0;
  for(const kind of kinds){
    const grant=await tx.aiRequestRatingGrant.createMany({data:[{userId,requestKey:'tasks-completed:'+kind+':'+day}],skipDuplicates:true});
    if(grant.count)bonus+=TASK_COMPLETION_BONUSES[kind];
  }
  if(!bonus)return;
  const scores=projectEfficiencyScores({task:rounded(user.efficiencyTaskScore),habit:rounded(user.efficiencyHabitScore),ai:rounded(user.efficiencyAiScore),focus:rounded(user.efficiencyFocusScore)},user.efficiencyLastActivityAt,now,user.timeZone||'Europe/Moscow');
  const total=scores.task+scores.habit+scores.ai+scores.focus;
  const applied=rounded(Math.min(bonus,Math.max(0,100-total)));
  await tx.user.update({where:{id:userId},data:{efficiencyTaskScore:rounded(scores.task+applied),efficiencyHabitScore:scores.habit,efficiencyAiScore:scores.ai,efficiencyFocusScore:scores.focus,efficiencyScore:rounded(Math.min(100,total+applied)),efficiencyLastActivityAt:now}});
}

/** Apply the ordinary task reward/reversal in the same transaction as the status change. */
export async function applyTaskTransitionRating(tx:Prisma.TransactionClient,userId:string,taskId:string,isSubtask:boolean,done:boolean){
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
  const user=await tx.user.findUnique({where:{id:userId},select:{efficiencyTaskScore:true,efficiencyHabitScore:true,efficiencyAiScore:true,efficiencyFocusScore:true,efficiencyLastActivityAt:true,timeZone:true}});
  if(!user)return 0;
  const now=new Date();
  const scores=projectEfficiencyScores({task:rounded(user.efficiencyTaskScore),habit:rounded(user.efficiencyHabitScore),ai:rounded(user.efficiencyAiScore),focus:rounded(user.efficiencyFocusScore)},user.efficiencyLastActivityAt,now,user.timeZone||'Europe/Moscow');
  const total=scores.task+scores.habit+scores.ai+scores.focus;
  const nominal=rounded((isSubtask?1.2:4)*EFFICIENCY_GAIN_MULTIPLIER);
  let applied=rounded(Math.min(nominal,Math.max(0,100-total)));
  if(!done){
    const previous=await tx.taskActivityEvent.findFirst({where:{taskId,actorId:userId,type:'status_changed',details:{path:['afterStatus'],equals:'DONE'}},orderBy:{createdAt:'desc'},select:{details:true}});
    const details=previous?.details;
    const prior=details&&typeof details==='object'&&!Array.isArray(details)?details:null;
    const earned=prior?.automaticallyCompletedWithParent===true?0:typeof prior?.ratingDelta==='number'?Math.max(0,prior.ratingDelta):nominal;
    applied=-rounded(Math.min(scores.task,earned));
  }
  await tx.user.update({where:{id:userId},data:{efficiencyTaskScore:rounded(scores.task+applied),efficiencyHabitScore:scores.habit,efficiencyAiScore:scores.ai,efficiencyFocusScore:scores.focus,efficiencyScore:rounded(Math.min(100,total+applied)),efficiencyLastActivityAt:now}});
  return applied;
}
