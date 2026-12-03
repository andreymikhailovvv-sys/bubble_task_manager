export type AchievementProgress={level:number;activatedAt:string;tasks:number;subtasks:number;habitStreak:number};
const achievementDefinitions=[
 {key:'tasks',title:'Выполнить 5 задач',target:5},
 {key:'subtasks',title:'Выполнить 10 подзадач',target:10},
 {key:'habitStreak',title:'Выполнить серию из 10 дней в любой привычке',target:10}
] as const;
export type AchievementChange={title:string;before:number;after:number;total:number};
export function achievementChanges(previous:AchievementProgress|null,next:AchievementProgress):AchievementChange[]{
 if(!previous||previous.level!==next.level||previous.activatedAt!==next.activatedAt)return [];
 return achievementDefinitions.flatMap(({key,title,target})=>{
   const before=Math.max(0,Math.min(previous[key],target)),after=Math.max(0,Math.min(next[key],target));
   return after>before?[{title,before,after,total:target}]:[];
 });
}
