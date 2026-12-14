export type AchievementItem={key:string;title:string;target:number;value:number;help?:string};
export type AchievementReward={id:string;variant:'planner'|'economic';kind:'accessory'|'skin';name:string};
export type AchievementLevel={level:number;title:string;status:'active'|'completed'|'locked';grandfathered?:boolean;items:AchievementItem[];rewards?:AchievementReward[]};
export type AchievementProgress={level:number;activatedAt:string;tasks:number;subtasks:number;habitStreak:number;items?:AchievementItem[];levelTitle?:string;levels?:AchievementLevel[];finished?:boolean;previousCompleted?:{level:number;title?:string;items:AchievementItem[]}|null};
export type AchievementChange={title:string;before:number;after:number;total:number};
export function achievementItems(progress:AchievementProgress|null):AchievementItem[]{
 if(progress?.items?.length)return progress.items;
 if(!progress)return [
 {key:'workspaceEntry',title:'Зайти в Планировыч AI',target:1,value:0},
 {key:'firstTask',title:'Создать первую задачу',target:1,value:0},
 {key:'firstHabit',title:'Создать первую привычку',target:1,value:0}
 ];
 return [
 {key:'tasks',title:'Выполнить 5 задач',target:5,value:progress?.tasks??0},
 {key:'subtasks',title:'Выполнить 10 подзадач',target:10,value:progress?.subtasks??0},
 {key:'habitStreak',title:'Серия привычки: 10 дней по расписанию',target:10,value:progress?.habitStreak??0}
 ];
}
export function achievementChanges(previous:AchievementProgress|null,next:AchievementProgress):AchievementChange[]{
 if(!previous)return [];
 const items=previous.level===next.level&&previous.activatedAt===next.activatedAt?achievementItems(next):
   next.previousCompleted?.level===previous.level?next.previousCompleted.items:[];
 const prior=new Map(achievementItems(previous).map(item=>[item.key,item]));
 return items.flatMap(({key,title,target,value})=>{
   const old=prior.get(key);if(!old||old.target!==target)return [];
   const before=Math.max(0,Math.min(old.value,target)),after=Math.max(0,Math.min(value,target));
   return after>before?[{title,before,after,total:target}]:[];
 });
}

export type CompletedAchievementLevel={level:number;title:string;items:AchievementItem[];rewards:AchievementReward[]};
export function completedAchievementLevel(previous:AchievementProgress|null,next:AchievementProgress):CompletedAchievementLevel|null{
 if(!previous)return null;
 const completed=next.level>previous.level&&next.previousCompleted?.level===previous.level?next.previousCompleted:
   next.level===previous.level&&!previous.finished&&next.finished?{level:next.level,title:next.levelTitle,items:achievementItems(next)}:null;
 if(!completed||completed.items.length!==3||!completed.items.every(i=>i.value>=i.target))return null;
 return {level:completed.level,title:completed.title??next.levels?.find(l=>l.level===completed.level)?.title??previous.levelTitle??'Уровень '+completed.level,items:completed.items,rewards:next.levels?.find(l=>l.level===completed.level)?.rewards??previous.levels?.find(l=>l.level===completed.level)?.rewards??[]};
}
