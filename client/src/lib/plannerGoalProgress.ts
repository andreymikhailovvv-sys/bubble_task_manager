import type {PlannerGoal} from './types';
export function goalProgress(goal:PlannerGoal){
 const total=goal.kind==='quantity'?goal.target??0:goal.tasks.length;
 const done=goal.kind==='quantity'?goal.count:goal.tasks.filter(step=>step.status==='DONE').length;
 return {done,total,percent:total?Math.max(0,Math.min(100,done/total*100)):0};
}
function day(value:Date,timeZone:string){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(value);
 const get=(type:string)=>Number(parts.find(p=>p.type===type)?.value);
 return new Date(Date.UTC(get('year'),get('month')-1,get('day')));
}
function addMonths(start:Date,n:number){const target=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+n,1));const last=new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate();target.setUTCDate(Math.min(start.getUTCDate(),last));return target;}
function plural(n:number,forms:[string,string,string]){return n%100>=11&&n%100<=14?forms[2]:n%10===1?forms[0]:n%10>=2&&n%10<=4?forms[1]:forms[2];}
export function remainingGoalTime(dueDate:string,now:Date,timeZone:string){
 const due=new Date(dueDate);if(!Number.isFinite(due.getTime()))return 'Без срока';
 if(due.getTime()<now.getTime())return 'Срок истёк';
 const from=day(now,timeZone),to=day(due,timeZone);
 let months=(to.getUTCFullYear()-from.getUTCFullYear())*12+to.getUTCMonth()-from.getUTCMonth();
 if(addMonths(from,months)>to)months--;
 const days=Math.round((to.getTime()-addMonths(from,months).getTime())/86400000);
 const years=Math.floor(months/12),rest=months%12;
 const parts=[years?years+' '+plural(years,['год','года','лет']):'',rest?rest+' мес.':'',days?days+' '+plural(days,['день','дня','дней']):''].filter(Boolean).slice(0,2);
 return parts.length?'Осталось '+parts.join(' и '):'Сегодня';
}

/** Only previously known, incomplete goals can produce a completion notice. */
export function completedGoalTransitions(previous:ReadonlyMap<string,boolean>|null,goals:readonly PlannerGoal[]){
 const next=new Map(goals.map(goal=>[goal.id,goalProgress(goal).percent>=100] as const));
 const completed=previous?goals.filter(goal=>previous.get(goal.id)===false&&next.get(goal.id)):[];
 return {next,completed};
}
