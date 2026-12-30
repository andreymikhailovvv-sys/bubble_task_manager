import type {Prisma} from '@prisma/client';
import {prisma} from '../db/prisma.js';
import {strikeDateKey,strikeSummary} from './planner-strike.service.js';
import {summarizeNutrition,roundNutrition} from '../lib/nutrition.js';
// Only the current civil day qualifies; historical entries and target changes do not backfill a series.
const kind='nutritionStrikeDay';
export async function recordNutritionStrike(tx:Prisma.TransactionClient,userId:string,day:string,now=new Date()){
 const user=await tx.user.findUniqueOrThrow({where:{id:userId},select:{timeZone:true}});
 if(day!==strikeDateKey(now,user.timeZone||'UTC'))return;
 const [profile,entries]=await Promise.all([
  tx.nutritionProfile.findUnique({where:{userId},select:{calories:true}}),
  tx.nutritionEntry.findMany({where:{userId,day,kind:'food',plannedAt:null},select:{kind:true,calories:true,protein:true,fat:true,carbs:true,waterMl:true}})
 ]);
 const {total,missing}=summarizeNutrition(entries);
 if(!profile?.calories||missing.calories||roundNutrition(total.calories)<profile.calories)return;
 await tx.plannerAchievementEvent.createMany({data:[{userId,kind,key:day,occurredAt:now}],skipDuplicates:true});
}
export async function getNutritionStrike(userId:string,now=new Date()){
 const [user,days]=await Promise.all([
  prisma.user.findUniqueOrThrow({where:{id:userId},select:{timeZone:true}}),
  prisma.plannerAchievementEvent.findMany({where:{userId,kind},select:{key:true}})
 ]);
 return {userId,...strikeSummary(days.map(row=>row.key),strikeDateKey(now,user.timeZone||'UTC'))};
}
