import { createHash, randomUUID } from 'node:crypto';
import { prisma } from '../db/prisma.js';
import { plannerTaskAccessWhere, rankPlannerSearchCandidates, type PlannerCandidate, type PlannerListInput, type PlannerSearchInput } from './planner-tools.service.js';
import { rankPersonalNotes, validateNoteSearchInput, noteHtmlToSearchText } from './personal-notes-tools.service.js';
import { aiHabitDateKey } from './ai-create-habit.service.js';
import { habitScheduledOnLocalDay } from '../lib/habit-notification-schedule.js';
import { labDateBound, labSearchScore } from './code-mode-lab-read-quality.js';
import { captureLabExtras, type LabExtras } from './code-mode-lab-extras.js';

export type SnapshotTask = PlannerCandidate & {
  createdAt: Date; importance: number; urgency: number; notifyBeforeMinutes: number | null; location: string | null;
};
type Note = { id: string; title: string; content: string; updatedAt: Date; group: { name: string } | null };
type Sphere = { id: string; name: string };
export type SnapshotHabit = {
  id: string; name: string; icon: string; recurrenceType: string; weekdays: unknown; intervalDays: number | null;
  targetCount: number; todayCompleted: number; completedTotal: number; durationMode: string; scheduledToday?:boolean;
  endDate: string | null; totalRepeatTarget: number | null; reminderTimes: string[]; updatedAt: string;
};
export type LabSnapshot = {
  id: string; userId: string; now: Date; timeZone: string; tasks: SnapshotTask[]; notes: Note[]; spheres: Sphere[]; habits: SnapshotHabit[]; extras?:LabExtras;
};
const MAX_TASKS = 6000, MAX_NOTES = 1000, MAX_SNAPSHOT_BYTES = 12 * 1024 * 1024;
const TTL = 20 * 60 * 1000;
const cache = new Map<string, { snapshot: LabSnapshot; fingerprint: string; expires: number }>();

async function capture(userId: string, timeZone: string, includeExtras=false): Promise<LabSnapshot> {
  const now = new Date();
  const dateKey = aiHabitDateKey(now, timeZone);
  return prisma.$transaction(async tx => {
    const tasks = await tx.task.findMany({
      where: plannerTaskAccessWhere(userId), take: MAX_TASKS + 1, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id:true, title:true, description:true, status:true, dueDate:true, taskType:true, parentTaskId:true,
        updatedAt:true, createdAt:true, importance:true, urgency:true, notifyBeforeMinutes:true, location:true,
        sphere:{select:{id:true,name:true}}, parentTask:{select:{id:true,title:true,sphere:{select:{id:true,name:true}}}} }
    });
    const notes = await tx.standaloneNote.findMany({where:{userId},take:MAX_NOTES+1,orderBy:[{updatedAt:'desc'},{id:'asc'}],
      select:{id:true,title:true,content:true,updatedAt:true,group:{select:{name:true}}}});
    const spheres = await tx.sphere.findMany({where:{userId},take:1001,orderBy:{createdAt:'asc'},select:{id:true,name:true}});
    const rawHabits = await tx.habit.findMany({where:{userId,isArchived:false,isAutoCompleted:false},take:501,orderBy:{createdAt:'asc'}});
    if (tasks.length>MAX_TASKS || notes.length>MAX_NOTES || spheres.length>1000 || rawHabits.length>500) throw new Error('LAB_SNAPSHOT_LIMIT');
    // These are SELECTs only. Do not call habitService.list: it persists automatic duration completion.
    const habitIds = rawHabits.map(h => h.id);
    const totals = await tx.habitCompletion.groupBy({by:['habitId'],where:{userId,habitId:{in:habitIds}},_sum:{amount:true}});
    const today = await tx.habitCompletion.groupBy({by:['habitId'],where:{userId,habitId:{in:habitIds},dateKey},_sum:{amount:true}});
    const totalById = new Map(totals.map(h => [h.habitId,h._sum.amount ?? 0]));
    const todayById = new Map(today.map(h => [h.habitId,h._sum.amount ?? 0]));
    const habits: SnapshotHabit[] = rawHabits.filter(h =>
      !(h.durationMode==='UNTIL_DATE' && h.endDate && dateKey>h.endDate.toISOString().slice(0,10)) &&
      !(h.durationMode==='REPEAT_COUNT' && h.totalRepeatTarget && (totalById.get(h.id)??0)>=h.totalRepeatTarget)
    ).map(h => ({
      id:h.id,name:h.name,icon:h.icon,recurrenceType:h.recurrenceType,weekdays:Array.isArray(h.weekdays)?h.weekdays:[],
      intervalDays:h.intervalDays,targetCount:h.targetCount,todayCompleted:todayById.get(h.id)??0,
      scheduledToday:habitScheduledOnLocalDay(h,dateKey,aiHabitDateKey(h.createdAt,timeZone)),
      completedTotal:totalById.get(h.id)??0,durationMode:h.durationMode,endDate:h.endDate?.toISOString().slice(0,10)??null,
      totalRepeatTarget:h.totalRepeatTarget,reminderTimes:[...new Set((Array.isArray(h.reminderTimes)?h.reminderTimes:[h.reminderTime])
        .filter((v):v is string=>typeof v==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)))].sort(),
      updatedAt:h.updatedAt.toISOString()
    }));
    const extras=includeExtras?await captureLabExtras(tx,userId):undefined;
    const snapshot: LabSnapshot = {id:randomUUID(),userId,now,timeZone,tasks,notes,spheres,habits,extras};
    if (Buffer.byteLength(JSON.stringify(snapshot))>MAX_SNAPSHOT_BYTES) throw new Error('LAB_SNAPSHOT_LIMIT');
    return snapshot;
  },{isolationLevel:'RepeatableRead',maxWait:5000,timeout:15000});
}

/** Same owner + comparison + prompt/model/zone share a frozen copy, not a long-lived DB transaction. */
export async function getLabSnapshot(input:{userId:string;comparisonId?:string;prompt:string;model:string;timeZone:string;includeExtras?:boolean}) {
  const key = input.userId + ':' + (input.comparisonId ?? randomUUID());
  const fingerprint = createHash('sha256').update(JSON.stringify([input.prompt,input.model,input.timeZone,Boolean(input.includeExtras)])).digest('hex');
  const existing = cache.get(key);
  if (existing && existing.expires>Date.now()) {
    if (existing.fingerprint!==fingerprint) throw new Error('LAB_COMPARISON_MISMATCH');
    return existing.snapshot;
  }
  cache.delete(key);
  const snapshot = await capture(input.userId,input.timeZone,input.includeExtras);
  for (const [k,v] of cache) if(v.expires<=Date.now()) cache.delete(k);
  while (cache.size>=2) cache.delete(cache.keys().next().value!);
  const entry = {snapshot,fingerprint,expires:Date.now()+TTL};
  cache.set(key,entry);
  const timer = setTimeout(()=>{if(cache.get(key)===entry)cache.delete(key);},TTL);
  timer.unref();
  return snapshot;
}
const parent = (t:SnapshotTask) => t.parentTask ? {id:t.parentTask.id,title:t.parentTask.title} : null;
const sphere = (t:SnapshotTask) => t.sphere??t.parentTask?.sphere??null;
const kind = (t:SnapshotTask):'task'|'subtask' => t.parentTaskId?'subtask':'task';
const due = (t:SnapshotTask) => t.dueDate?.toISOString()??null;
function matchFilter(snapshot:LabSnapshot,f:Pick<PlannerSearchInput,'itemType'|'statusScope'|'dueFrom'|'dueTo'>) {
  const from=labDateBound(f.dueFrom,snapshot.timeZone,snapshot.now,false),to=labDateBound(f.dueTo,snapshot.timeZone,snapshot.now,true);
  return (t:SnapshotTask)=>{
  return (f.itemType==='any'||!f.itemType||kind(t)===f.itemType) &&
    (f.statusScope==='active'?t.status!=='DONE':f.statusScope==='completed'?t.status==='DONE':true) &&
    (from===null||(t.dueDate!==null&&t.dueDate.getTime()>=from)) &&
    (to===null||(t.dueDate!==null&&t.dueDate.getTime()<=to));
  };
}
export function orderedTasks(tasks:SnapshotTask[]) {
  return [...tasks].sort((a,b)=>(a.dueDate?.getTime()??Infinity)-(b.dueDate?.getTime()??Infinity)||a.createdAt.getTime()-b.createdAt.getTime()||a.id.localeCompare(b.id));
}
/** Preserve PR1 search/ranking and pagination semantics on the frozen owner-scoped records. */
export function snapshotReaders(snapshot:LabSnapshot) {
  const assertOwner=(userId:string)=>{if(userId!==snapshot.userId)throw new Error('LAB_SNAPSHOT_OWNER');};
  const planner = {
    async search(userId:string,input:PlannerSearchInput) {
      assertOwner(userId);
      const candidates=snapshot.tasks.filter(matchFilter(snapshot,input));
      const lexical=candidates.map(candidate=>({candidate,score:labSearchScore(candidate.title,candidate.description??'',candidate.parentTask?.title??'',input),matchedTerms:[]})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||b.candidate.updatedAt.getTime()-a.candidate.updatedAt.getTime());
      const ranked=lexical.length?lexical:rankPlannerSearchCandidates(candidates,input);
      const limit=Math.max(1,Math.min(25,Math.round(input.limit||12))), chosen=ranked.slice(0,limit);
      const [first,second]=chosen;
      return {totalCandidates:ranked.length,truncated:ranked.length>limit,
        ambiguous:Boolean(first&&second&&second.score>=20&&(first.score-second.score<=Math.max(8,first.score*.12))),
        results:chosen.map(({candidate,score,matchedTerms})=>{const t=candidate as SnapshotTask;return {
          id:t.id,kind:kind(t),title:t.title,descriptionPreview:(t.description??'').slice(0,250),status:t.status,dueDate:due(t),
          taskType:t.taskType,sphere:sphere(t),parentTask:parent(t),score,matchedTerms};})};
    },
    async list(userId:string,input:PlannerListInput) {
      assertOwner(userId);
      const all=orderedTasks(snapshot.tasks.filter(matchFilter(snapshot,input)).filter(t=>(!input.sphereId||t.sphere?.id===input.sphereId||t.parentTask?.sphere?.id===input.sphereId)));
      const offset=Math.max(0,Math.round(input.offset||0)),limit=Math.max(1,Math.min(100,Math.round(input.limit||50)));
      const items=all.slice(offset,offset+limit).map(t=>({id:t.id,kind:kind(t),title:t.title,status:t.status,dueDate:due(t),
        importance:t.importance,urgency:t.urgency,taskType:t.taskType,sphere:sphere(t),parentTask:parent(t),
        descriptionPreview:(t.description??'').slice(0,400)}));
      return {ok:true as const,total:all.length,offset,count:items.length,hasMore:offset+items.length<all.length,
        nextOffset:offset+items.length<all.length?offset+items.length:null,items};
    },
    async getItem(userId:string,id:string) {
      assertOwner(userId);const t=snapshot.tasks.find(x=>x.id===id);if(!t)return null;
      return {id:t.id,title:t.title,description:t.description,status:t.status,dueDate:t.dueDate,taskType:t.taskType,
        parentTaskId:t.parentTaskId,importance:t.importance,urgency:t.urgency,notifyBeforeMinutes:t.notifyBeforeMinutes,
        location:t.location,sphere:t.sphere,parentTask:t.parentTask,
        subtasks:snapshot.tasks.filter(x=>x.parentTaskId===id).sort((a,b)=>a.createdAt.getTime()-b.createdAt.getTime()).map(x=>({
          id:x.id,title:x.title,description:x.description,status:x.status,dueDate:x.dueDate}))};
    },
    async listSpheres(userId:string){assertOwner(userId);return snapshot.spheres.map(s=>({...s}));}
  };
  const notes={
    async search(userId:string,raw:unknown){assertOwner(userId);const input=validateNoteSearchInput(raw);const rows=snapshot.notes.slice(0,500);const ranked=rows.map(note=>({note,score:labSearchScore(note.title,noteHtmlToSearchText(note.content),note.group?.name??'',input)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||b.note.updatedAt.getTime()-a.note.updatedAt.getTime());
      const results=ranked.length?ranked.slice(0,input.limit).map(({note,score})=>{const hits=rankPersonalNotes([note],input);return {...(hits[0]??{id:note.id,kind:'note' as const,title:note.title||'Без названия',group:note.group?.name??null,contentPreview:noteHtmlToSearchText(note.content).slice(0,380),matchedTerms:[],updatedAt:note.updatedAt.toISOString()}),score};}):rankPersonalNotes(rows,input);
      return {totalCandidates:ranked.length||rows.length,results,limit:input.limit};},
    async read(userId:string,id:string){assertOwner(userId);const n=snapshot.notes.find(x=>x.id===id);if(!n)return null;
      const content=noteHtmlToSearchText(n.content);return {id:n.id,kind:'note' as const,title:n.title||'Без названия',group:n.group?.name??null,
        content:content.slice(0,24000),truncated:content.length>24000,updatedAt:n.updatedAt.toISOString()};}
  };
  return {planner,notes};
}
