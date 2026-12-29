export const nutritionNoticeMetrics=['calories','waterMl'] as const;
export type NutritionNoticeMetric=typeof nutritionNoticeMetrics[number];
export type NutritionGoalNotice={id:string;metric:NutritionNoticeMetric;goal:number;total:number};
type MetricValues<T>=Record<NutritionNoticeMetric,T>;
export type NutritionGoalObservation={userId:string;day:string;goals:MetricValues<number|null>;total:MetricValues<number>};
/** Only an actual increase across an unchanged, configured goal is a completion.
 * A new account/day, first observation, or a change to the goal is a baseline.
 * Historical diary views are never a source of today's celebrations. */
export function nutritionGoalTransitions(previous:NutritionGoalObservation|null,next:NutritionGoalObservation):NutritionGoalNotice[]{
 if(!previous||previous.userId!==next.userId||previous.day!==next.day)return [];
 return nutritionNoticeMetrics.flatMap(metric=>{
  const goal=next.goals[metric], total=next.total[metric];
  if(goal===null||goal<=0||previous.goals[metric]!==goal||previous.total[metric]>=goal||total<goal||!Number.isFinite(total))return [];
  return [{id:next.day+':'+metric,metric,goal,total}];
 });
}
export function claimNutritionGoalNotice(userId:string,notice:NutritionGoalNotice,seen:Set<string>,storage?:Pick<Storage,'getItem'|'setItem'>):boolean{
 const key='btm:'+userId+':nutrition-goal:'+notice.id;
 if(seen.has(key))return false;
 try{if(storage?.getItem(key)==='1'){seen.add(key);return false;}storage?.setItem(key,'1');}catch{/* In-memory fallback if storage is unavailable. */}
 seen.add(key);return true;
}
