import { normalizePlannerDueDate } from './planner-due-date.service.js';
import type { SnapshotHabit, LabSnapshot } from './code-mode-lab-snapshot.js';

export function labDateKey(date:Date,zone:string){
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  const get=(k:string)=>parts.find(p=>p.type===k)?.value;
  return get('year')+'-'+get('month')+'-'+get('day');
}
export function localCalendarContext(s:LabSnapshot){
  const today=labDateKey(s.now,s.timeZone);
  const tomorrow=new Date(Date.parse(today+'T00:00:00Z')+86400000).toISOString().slice(0,10);
  return {today,tomorrow,timeZone:s.timeZone};
}
/** Date-only lower bound is local midnight, upper bound includes the entire
 * local day. Explicit timestamps retain their offset. Invalid values never
 * silently turn into a completely unfiltered scan. */
export function labDateBound(value:string|null|undefined,zone:string,now:Date,upper:boolean){
  if(value==null||value==='')return null;
  let raw=value;
  const relative=/^(today|tomorrow|сегодня|завтра)$/i.exec(raw.trim());
  if(relative){
    const today=labDateKey(now,zone);
    raw=/tomorrow|завтра/i.test(relative[1])?new Date(Date.parse(today+'T00:00:00Z')+86400000).toISOString().slice(0,10):today;
  }
  if(/^\d{4}-\d{2}-\d{2}$/.test(raw)){
    const day=Date.parse(raw+'T00:00:00Z');
    if(!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==raw)throw new Error('LAB_INVALID_DATE_FILTER');
    if(upper){
      const next=new Date(day+86400000).toISOString().slice(0,10);
      const utc=normalizePlannerDueDate(next+'T00:00:00',zone,now);
      if(!utc?.endsWith('Z'))throw new Error('LAB_INVALID_DATE_FILTER');
      return Date.parse(utc)-1;
    }
    raw+='T00:00:00';
  }
  const normalized=normalizePlannerDueDate(raw,zone,now);
  if(!normalized||!normalized.endsWith('Z')||!Number.isFinite(Date.parse(normalized)))throw new Error('LAB_INVALID_DATE_FILTER');
  return Date.parse(normalized);
}
export function summarizeLabHabits(habits:SnapshotHabit[]){
  const scheduled=habits.filter(h=>h.scheduledToday===true);
  return {activeHabitCount:habits.length,scheduledHabitCount:scheduled.length,scheduledCompletedHabitCount:scheduled.filter(h=>h.todayCompleted>=h.targetCount).length,
    scheduledTargetRepeats:scheduled.reduce((n,h)=>n+h.targetCount,0),
    scheduledCompletedRepeats:scheduled.reduce((n,h)=>n+Math.min(h.targetCount,h.todayCompleted),0),
    unknownScheduleCount:habits.filter(h=>h.scheduledToday==null).length,
    completedRepeatsAllHabits:habits.reduce((n,h)=>n+h.todayCompleted,0)};
}
const stop=new Set(['найди','покажи','информация','информацию','приложения','приложение','задачах','задачи','задача','заметках','заметка','заметки','моих','мои','меня','про','что','как','для','или','все','это','есть','который','которые','сведения','данные']);
const aliases:Record<string,string>={};
for(const [canonical,words] of [
  ['market',['магазин приложений','магазинах приложений']],
  ['playstore',['play market','google play','гугл плей','плей маркет','playmarket','googleplay']],
  ['applestore',['app store','апп стор','appstore']],
  ['rustore',['rustore','ру стор']],
  ['publish',['публикация','публикации','публиковать','опубликовать','опубликуй','размещение','разместить','загрузить','загрузка','выкладка','выложить','релиз','release','publish','publication']],
  ['ios',['айфон','айфоне','iphone','ios']],
  ['android',['андроид','android']]
] as const)for(const word of words)aliases[word]=canonical;
function tokens(v:string){
  let s=v.toLowerCase().replace(/ё/g,'е').replace(/<[^>]*>/g,' ').replace(/https?:\/\/\S+/g,' ');
  for(const [phrase,alias] of Object.entries(aliases).filter(([k])=>k.includes(' ')))s=s.split(phrase).join(alias);
  return [...new Set((s.match(/[\p{L}\p{N}]+/gu)??[]).filter(w=>w.length>=3&&!stop.has(w)).map(w=>aliases[w]??(w.length>6&&/[а-я]$/u.test(w)?w.replace(/(?:иями|ами|ями|ого|ему|ыми|ими|ение|ения|ать|ить|овать|ой|ая|ые|ый|ий|ов|ев|ам|ям|ах|ях|а|я|ы|и|у|ю|е|о)$/u,''):w)))];
}
type SearchInput={queries?:string[];keywords?:string[];sphereHints?:string[]};
/** Exact title concepts dominate descriptions; don't award quadratic points
 * for repeated synonyms or accidental substrings in long descriptions. */
export function labSearchScore(title:string,description:string,parent:string,input:SearchInput){
  const q=[...(input.queries??[]),...(input.keywords??[])].filter(x=>typeof x==='string');
  const concepts=[...new Set(q.flatMap(tokens))];
  if(!concepts.length)return 0;
  const tt=new Set(tokens(title)),dt=new Set(tokens(description)),pt=new Set(tokens(parent));
  let titleMatches=0,bodyMatches=0,parentMatches=0;
  for(const c of concepts){
    if(tt.has(c))titleMatches++;
    else if(dt.has(c))bodyMatches++;
    else if(pt.has(c))parentMatches++;
  }
  const exact=q.some(x=>x.trim().toLowerCase()===title.trim().toLowerCase());
  return (exact?120:0)+titleMatches*34+Math.min(3,bodyMatches)*6+Math.min(2,parentMatches)*8+(titleMatches>=2?28:0);
}
export function preparedScheduleFacts(s:LabSnapshot,actions:readonly {itemId?:string|null;dueDate?:string|null}[]){
  const dates=new Map<string,number>();
  for(const a of actions){
    if(!a.dueDate||!Number.isFinite(Date.parse(a.dueDate)))continue;
    const date=labDateKey(new Date(a.dueDate),s.timeZone);dates.set(date,(dates.get(date)??0)+1);
  }
  return {count:actions.length,timeZone:s.timeZone,localDates:[...dates].sort(([a],[b])=>a.localeCompare(b)).map(([date,count])=>({date,count})),status:'prepared',applied:false};
}
