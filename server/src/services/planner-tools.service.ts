import { prisma } from '../db/prisma.js';
import { taskService } from './task.service.js';
import { labSearchScore } from './code-mode-lab-read-quality.js';

export const PLANNER_OPERATIONS = [
  'create_task', 'create_event', 'create_reminder', 'create_subtask', 'rename', 'set_description',
  'reschedule', 'clear_due_date', 'complete', 'reopen', 'delete', 'set_priority',
  'set_notification', 'change_sphere', 'set_recurrence'
] as const;

export type PlannerOperation = typeof PLANNER_OPERATIONS[number];
export type PlannerSearchInput = {
  queries: string[];
  keywords: string[];
  sphereHints: string[];
  itemType: 'any' | 'task' | 'subtask';
  statusScope: 'active' | 'completed' | 'all';
  dueFrom: string | null;
  dueTo: string | null;
  limit: number;
};
export type PlannerListInput = Pick<PlannerSearchInput, 'itemType' | 'statusScope' | 'dueFrom' | 'dueTo'> & {
  sphereId: string | null;
  offset: number;
  limit: number;
};
export type PlannerCandidate = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  dueDate: Date | null;
  taskType: string;
  parentTaskId: string | null;
  updatedAt: Date;
  sphere: { id: string; name: string } | null;
  parentTask: { id: string; title: string; sphere?: { id: string; name: string } | null } | null;
};
export type PlannerActionInput = {
  operation: PlannerOperation;
  itemId: string | null;
  parentTaskId: string | null;
  title: string | null;
  description: string | null;
  dueDate: string | null;
  importance: number | null;
  urgency: number | null;
  notifyBeforeMinutes: number | null;
  sphereId: string | null;
  location: string | null;
  recurrenceText?: string | null;
};
export const PLANNER_BATCH_OPERATIONS = ['reschedule', 'clear_due_date', 'complete', 'reopen', 'set_priority', 'set_notification', 'change_sphere'] as const;
export type PlannerBatchOperation = typeof PLANNER_BATCH_OPERATIONS[number];
export type PlannerBatchActionInput = {
  actions: Array<{
    operation: PlannerBatchOperation;
    itemId: string;
    dueDate: string | null;
    importance: number | null;
    urgency: number | null;
    notifyBeforeMinutes: number | null;
    sphereId: string | null;
  }>;
};
export type PlannerUndoOperation = { taskId: string; previous: { dueDate: string | null; status: 'TODO' | 'IN_PROGRESS' | 'DONE' } };

export const normalizePlannerSearchText = (value: string) => value
  .toLocaleLowerCase('ru-RU').replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');

const uniqueTerms = (values: string[], maximum: number) => Array.from(new Set(values.map(normalizePlannerSearchText).filter(Boolean))).slice(0, maximum);
const trigrams = (value: string) => {
  const normalized = `  ${normalizePlannerSearchText(value)} `;
  const result = new Set<string>();
  for (let index = 0; index <= normalized.length - 3; index += 1) result.add(normalized.slice(index, index + 3));
  return result;
};
export const plannerStringSimilarity = (left: string, right: string) => {
  const a = trigrams(left); const b = trigrams(right);
  if (!a.size || !b.size) return 0;
  let intersection = 0;
  for (const item of a) if (b.has(item)) intersection += 1;
  return (2 * intersection) / (a.size + b.size);
};

const textMatchesTerm = (text: string, term: string) => text.includes(term) || text.split(' ').some((word) => plannerStringSimilarity(word, term) >= 0.58);

export function rankPlannerSearchCandidates(candidates: PlannerCandidate[], input: Pick<PlannerSearchInput, 'queries' | 'keywords' | 'sphereHints'>) {
  const queries = uniqueTerms(input.queries, 4);
  const keywords = uniqueTerms(input.keywords, 10);
  const sphereHints = uniqueTerms(input.sphereHints, 6);
  return candidates.map((candidate) => {
    const title = normalizePlannerSearchText(candidate.title);
    const parent = normalizePlannerSearchText(candidate.parentTask?.title ?? '');
    const sphere = normalizePlannerSearchText(candidate.sphere?.name ?? candidate.parentTask?.sphere?.name ?? '');
    const description = normalizePlannerSearchText(candidate.description ?? '');
    let score = 0;
    for (const query of queries) {
      if (title === query) score += 65;
      else if (title.includes(query) || query.includes(title)) score += 38;
      if (parent.includes(query)) score += 27;
      if (sphere.includes(query)) score += 13;
      if (description.includes(query)) score += 9;
      score += plannerStringSimilarity(title, query) * 25;
      score += plannerStringSimilarity(parent, query) * 12;
    }
    const matchedTerms = keywords.filter((keyword) => {
      if (textMatchesTerm(title, keyword)) { score += 14; return true; }
      if (textMatchesTerm(parent, keyword)) { score += 10; return true; }
      if (textMatchesTerm(sphere, keyword)) { score += 6; return true; }
      if (textMatchesTerm(description, keyword)) { score += 4; return true; }
      const similarity = Math.max(plannerStringSimilarity(title, keyword), plannerStringSimilarity(parent, keyword));
      if (similarity >= 0.45) { score += 5 * similarity; return true; }
      return false;
    });
    if (matchedTerms.length > 1) score += matchedTerms.length * matchedTerms.length * 10;
    if (keywords.length) score += (matchedTerms.length / keywords.length) * 22;
    if (sphereHints.some((hint) => sphere.includes(hint) || plannerStringSimilarity(sphere, hint) >= 0.6)) score += 12;
    return { candidate, score: Math.round(score), matchedTerms };
  }).filter((entry) => entry.score >= 9).sort((a, b) => b.score - a.score || b.candidate.updatedAt.getTime() - a.candidate.updatedAt.getTime());
}

const errorResult = (code: string, message: string) => ({ ok: false as const, code, message });
const validIsoDate = (value: string) => /^\d{4}-\d{2}-\d{2}T/.test(value) && !Number.isNaN(new Date(value).getTime());

export const plannerTaskAccessWhere = (userId: string) => ({
  OR: [
    { userId, collaborationId: null },
    { collaboration: { members: { some: { userId, isHidden: false } } } }
  ]
});

export function validatePlannerActionResolution(action: PlannerActionInput, resolvedItemIds: Set<string>, resolvedSphereIds: Set<string>) {
  if (!PLANNER_OPERATIONS.includes(action.operation)) return errorResult('INVALID_OPERATION', 'Неизвестная операция planner_action.');
  if (action.operation === 'create_subtask' && (!action.parentTaskId || !resolvedItemIds.has(action.parentTaskId))) return errorResult('ITEM_NOT_RESOLVED', 'Сначала найдите родительскую задачу через search_planner_items.');
  if (!['create_task', 'create_event', 'create_reminder', 'create_subtask'].includes(action.operation) && (!action.itemId || !resolvedItemIds.has(action.itemId))) return errorResult('ITEM_NOT_RESOLVED', 'Сначала найдите объект через search_planner_items.');
  if (action.operation === 'change_sphere' && action.sphereId !== null && !resolvedSphereIds.has(action.sphereId)) return errorResult('SPHERE_NOT_RESOLVED', 'Сначала получите сектор через list_planner_spheres.');
  if (action.dueDate !== null && !validIsoDate(action.dueDate)) return errorResult('INVALID_DUE_DATE', 'dueDate должен быть корректной датой ISO-8601.');
  if ((action.operation === 'reschedule' || (action.operation === 'create_reminder'&&!action.recurrenceText)) && action.dueDate === null) return errorResult('DUE_DATE_REQUIRED', 'Для переноса необходимо указать dueDate.');
  if (['create_task', 'create_event', 'create_reminder', 'create_subtask', 'rename'].includes(action.operation) && !action.title?.trim()) return errorResult('TITLE_REQUIRED', 'Название не может быть пустым.');
  if (action.operation === 'set_recurrence' || action.recurrenceText != null) {
    if (!['create_task','create_event','create_reminder','set_recurrence'].includes(action.operation) || typeof action.recurrenceText !== 'string' || !action.recurrenceText.trim() || action.recurrenceText.length > 1000)
      return errorResult('INVALID_RECURRENCE', 'Укажите расписание повторения задачи, события или напоминания (до 1000 символов).');
  }
  if (action.notifyBeforeMinutes !== null && (!Number.isFinite(action.notifyBeforeMinutes) || action.notifyBeforeMinutes < 0)) return errorResult('INVALID_NOTIFICATION', 'notifyBeforeMinutes должен быть неотрицательным.');
  return null;
}

/**
 * A model may reuse an exact task ID obtained earlier in the conversation.
 * Verify that ID against the current user's access before admitting it into
 * this request's resolved set; never trust the ID on its own. Validation runs
 * BEFORE any approval card is stored, rather than failing after consent.
 */
export async function authorizePlannerActionReferences(
  userId: string,
  action: PlannerActionInput,
  resolvedItemIds: Set<string>,
  resolvedSphereIds: Set<string>,
  lookup: (userId: string, id: string) => Promise<{ id: string; parentTaskId: string | null } | null>
) {
  const targetId = action.operation === 'create_subtask'
    ? action.parentTaskId
    : ['create_task', 'create_event', 'create_reminder'].includes(action.operation) ? null : action.itemId;
  if (typeof targetId === 'string' && targetId && !resolvedItemIds.has(targetId)) {
    const target = await lookup(userId, targetId);
    // A subtask cannot become a parent of another subtask.
    if (target && (action.operation !== 'create_subtask' || target.parentTaskId === null)) {
      resolvedItemIds.add(target.id);
    }
  }
  return validatePlannerActionResolution(action, resolvedItemIds, resolvedSphereIds);
}

export function createPlannerToolsService(db: any = prisma, mutations: Pick<typeof taskService, 'create' | 'update' | 'remove'> = taskService) {
  const search = async (userId: string, input: PlannerSearchInput, optimized=false) => {
    const dueFrom = input.dueFrom && validIsoDate(input.dueFrom) ? new Date(input.dueFrom) : undefined;
    const dueTo = input.dueTo && validIsoDate(input.dueTo) ? new Date(input.dueTo) : undefined;
    const candidates: PlannerCandidate[] = await db.task.findMany({
      where: {
        ...plannerTaskAccessWhere(userId),
        ...(input.itemType === 'task' ? { parentTaskId: null } : input.itemType === 'subtask' ? { parentTaskId: { not: null } } : {}),
        ...(input.statusScope === 'active' ? { status: { not: 'DONE' } } : input.statusScope === 'completed' ? { status: 'DONE' } : {}),
        ...(dueFrom || dueTo ? { dueDate: { ...(dueFrom ? { gte: dueFrom } : {}), ...(dueTo ? { lte: dueTo } : {}) } } : {})
      },
      select: { id: true, title: true, description: true, status: true, dueDate: true, taskType: true, parentTaskId: true, updatedAt: true, sphere: { select: { id: true, name: true } }, parentTask: { select: { id: true, title: true, sphere: { select: { id: true, name: true } } } } }
    });
    const lexical=optimized?candidates.map(candidate=>({candidate,score:labSearchScore(candidate.title,candidate.description??'',candidate.parentTask?.title??'',input),matchedTerms:[] as string[]})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||b.candidate.updatedAt.getTime()-a.candidate.updatedAt.getTime()):[];
    const ranked = lexical.length?lexical:rankPlannerSearchCandidates(candidates, input);
    const limit = Math.max(1, Math.min(25, Math.round(input.limit || 12)));
    const selected = ranked.slice(0, limit);
    const [first, second] = selected;
    const ambiguous = Boolean(first && second && second.score >= 20 && (first.score - second.score <= Math.max(8, first.score * 0.12)));
    return {
      totalCandidates: ranked.length,
      truncated: ranked.length > limit,
      ambiguous,
      results: selected.map(({ candidate, score, matchedTerms }) => ({
        id: candidate.id, kind: candidate.parentTaskId ? 'subtask' : 'task', title: candidate.title,
        descriptionPreview: (candidate.description ?? '').slice(0, 250), status: candidate.status,
        dueDate: candidate.dueDate?.toISOString() ?? null, taskType: candidate.taskType,
        sphere: candidate.sphere ?? candidate.parentTask?.sphere ?? null,
        parentTask: candidate.parentTask ? { id: candidate.parentTask.id, title: candidate.parentTask.title } : null,
        score, matchedTerms
      }))
    };
  };

  const getItem = async (userId: string, id: string) => db.task.findFirst({
    where: { id, ...plannerTaskAccessWhere(userId) },
    select: { id: true, title: true, description: true, status: true, dueDate: true, taskType: true, parentTaskId: true, importance: true, urgency: true, notifyBeforeMinutes: true, location: true, sphere: { select: { id: true, name: true } }, parentTask: { select: { id: true, title: true, sphere: { select: { id: true, name: true } } } }, subtasks: { select: { id: true, title: true, description: true, status: true, dueDate: true }, orderBy: { createdAt: 'asc' } } }
  });
  const getSummary = async (userId:string,id:string) => db.task.findFirst({where:{id,...plannerTaskAccessWhere(userId)},select:{id:true,title:true,status:true,dueDate:true,taskType:true,parentTaskId:true,sphere:{select:{id:true,name:true}},parentTask:{select:{id:true,title:true}}}});
  type ListOptions={compact?:boolean;ordinaryOnly?:boolean;bulk?:boolean;codePage?:boolean;types?:string[];ids?:string[]};
  const listWhere = (userId:string,input:PlannerListInput,options?:ListOptions) => {
    const dueFrom = input.dueFrom && validIsoDate(input.dueFrom) ? new Date(input.dueFrom) : undefined;
    const dueTo = input.dueTo && validIsoDate(input.dueTo) ? new Date(input.dueTo) : undefined;
    return {
      AND: [
        plannerTaskAccessWhere(userId),
        ...(options?.ordinaryOnly?[{taskType:'TASK'}]:[]),
        ...(options?.types?.length?[{taskType:{in:options.types}}]:[]),
        ...(options?.ids?.length?[{id:{in:options.ids}}]:[]),
        ...(input.sphereId ? [{ OR: [{ sphereId: input.sphereId }, { parentTask: { sphereId: input.sphereId } }] }] : [])
      ],
      ...(input.itemType === 'task' ? { parentTaskId: null } : input.itemType === 'subtask' ? { parentTaskId: { not: null } } : {}),
      ...(input.statusScope === 'active' ? { status: { not: 'DONE' } } : input.statusScope === 'completed' ? { status: 'DONE' } : {}),
      ...(dueFrom || dueTo ? { dueDate: { ...(dueFrom ? { gte: dueFrom } : {}), ...(dueTo ? { lte: dueTo } : {}) } } : {})
    };
  };
  const list = async (userId:string,input:PlannerListInput,options?:ListOptions) => {
    const where=listWhere(userId,input,options);
    const offset=Math.max(0,Math.round(input.offset||0));
    const limit=Math.max(1,Math.min(options?.codePage?300:options?.bulk?101:100,Math.round(input.limit||50)));
    const [total, items] = await db.$transaction([
      db.task.count({ where }),
      db.task.findMany({ where, skip: offset, take: limit, orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }, ...(options?.codePage?[{id:'asc'}]:[])], select: { id: true, title: true, ...(!options?.codePage||!options.compact?{description:true}:{}), status: true, dueDate: true, importance: true, urgency: true, taskType: true, parentTaskId: true, sphere: { select: { id: true, name: true } }, parentTask: { select: { id: true, title: true, sphere: { select: { id: true, name: true } } } } } })
    ]);
    const compactItems = items.map((item: any) => ({ id: item.id, kind: item.parentTaskId ? 'subtask' : 'task', title: item.title, status: item.status, dueDate: item.dueDate?.toISOString() ?? null, importance: item.importance, urgency: item.urgency, taskType: item.taskType, sphere: item.sphere ?? item.parentTask?.sphere ?? null, parentTask: item.parentTask ? { id: item.parentTask.id, title: item.parentTask.title } : null, ...(options?.compact?{}:{descriptionPreview: (item.description ?? '').slice(0, 400)}) }));
    return { ok: true as const, total, offset, count: compactItems.length, hasMore: offset + compactItems.length < total, nextOffset: offset + compactItems.length < total ? offset + compactItems.length : null, items: compactItems };
  };
  // Aggregate only the requested owner-visible records; do not page or
  // truncate before counting. Keep descriptions out of the DB result.
  const groupForCode = async (userId:string,input:PlannerListInput,options:ListOptions,by:'sphere'|'taskType'|'status')=>{
    const rows:Array<{status:string;taskType:string;sphere:{id:string;name:string}|null;parentTask:{sphere:{id:string;name:string}|null}|null}>=await db.task.findMany({
      where:listWhere(userId,input,options),select:{status:true,taskType:true,sphere:{select:{id:true,name:true}},parentTask:{select:{sphere:{select:{id:true,name:true}}}}}
    });
    const groups=new Map<string,{key:string;sphereId?:string|null;count:number}>();
    for(const row of rows){
      const sphere=row.sphere??row.parentTask?.sphere??null;
      const key=by==='sphere'?sphere?.id??'':by==='taskType'?row.taskType:row.status;
      const value=groups.get(key)??{key:by==='sphere'?sphere?.name??'Без сектора':key,...(by==='sphere'?{sphereId:sphere?.id??null}:{}),count:0};
      value.count++;groups.set(key,value);
    }
    return {ok:true,total:rows.length,groups:[...groups.values()]};
  };
  const listSpheres = async (userId: string) => db.sphere.findMany({ where: { userId }, select: { id: true, name: true }, orderBy: { createdAt: 'asc' } });

  const action = async (userId: string, value: PlannerActionInput, resolvedItemIds: Set<string>, resolvedSphereIds: Set<string>, userTimeZone: string) => {
    const invalid = validatePlannerActionResolution(value, resolvedItemIds, resolvedSphereIds);
    if (invalid) return invalid;
    const createOperation = ['create_task', 'create_event', 'create_reminder', 'create_subtask'].includes(value.operation);
    let item: any = null;
    if (!createOperation) {
      item = await db.task.findFirst({ where: { id: value.itemId!, ...plannerTaskAccessWhere(userId) }, select: { id: true, title: true, dueDate: true, status: true, parentTaskId: true, importance: true, urgency: true, collaborationId: true, taskType: true } });
      if (!item) return errorResult('ITEM_NOT_FOUND', 'Объект не найден или недоступен этому пользователю.');
      if (item.parentTaskId && ['set_priority', 'set_notification', 'change_sphere'].includes(value.operation)) return errorResult('SUBTASK_OPERATION_NOT_ALLOWED', 'Эта операция недоступна для подзадачи.');
    }
    if(value.operation==='set_recurrence'&&(item.parentTaskId||item.collaborationId))return errorResult('RECURRENCE_NOT_ALLOWED','Повторение доступно для личной основной задачи.');
    let recurrence: Pick<Parameters<typeof taskService.update>[2],'isRecurring'|'recurrenceText'|'recurrenceJson'|'recurrenceSummary'|'recurrenceUntil'|'dueDate'>|undefined;
    if(value.recurrenceText?.trim()){
      const {aiAssistantService}=await import('./ai-assistant.service.js');
      const parsed=await aiAssistantService.parseRecurrence({userId,text:value.recurrenceText.trim(),userTimeZone});
      recurrence={isRecurring:true,recurrenceText:value.recurrenceText.trim(),recurrenceJson:parsed.schedule,recurrenceSummary:parsed.summary,recurrenceUntil:parsed.schedule.until??null,dueDate:null};
    }
    if (value.operation === 'create_subtask') {
      const parent = await db.task.findFirst({ where: { id: value.parentTaskId!, parentTaskId: null, ...plannerTaskAccessWhere(userId) }, select: { id: true, title: true } });
      if (!parent) return errorResult('PARENT_NOT_FOUND', 'Родительская задача не найдена.');
      item = await mutations.create(userId, { parentTaskId: parent.id, title: (value.title ?? '').trim().slice(0, 180), description: (value.description ?? ''), dueDate: value.dueDate ? new Date(value.dueDate) : null, importance: 3, urgency: 3, status: 'TODO', sphereId: null, notifyBeforeMinutes: 0 });
      return { ok: true, operation: value.operation, itemId: item.id, report: `Добавлена подзадача «${item.title}» к задаче «${parent.title}».` };
    }
    if (value.operation === 'create_task' || value.operation === 'create_event' || value.operation === 'create_reminder') {
      if (value.sphereId && !resolvedSphereIds.has(value.sphereId)) return errorResult('SPHERE_NOT_RESOLVED', 'Сначала получите сектор через list_planner_spheres.');
      const importance = Math.max(1, Math.min(5, Math.round(value.importance ?? 3))); const urgency = Math.max(1, Math.min(5, Math.round(value.urgency ?? 3)));
      if(recurrence){
        item=await mutations.create(userId,{title:(value.title??'').trim().slice(0,180),description:value.description??'',sphereId:value.sphereId,importance,urgency,status:'TODO',taskType:value.operation==='create_event'?'EVENT':value.operation==='create_reminder'?'REMINDER':'TASK',location:value.location?.slice(0,500)??null,notifyBeforeMinutes:value.operation==='create_reminder'?0:Math.round(value.notifyBeforeMinutes??0),...recurrence});
        return {ok:true,operation:value.operation,itemId:item.id,report:'Создано повторение «'+item.title+'»: '+recurrence.recurrenceSummary};
      }
      item = await db.task.create({ data: { userId, title: (value.title ?? '').trim().slice(0, 180), description: (value.description ?? ''), dueDate: value.dueDate ? new Date(value.dueDate) : null, taskType: value.operation === 'create_reminder' ? 'REMINDER' : value.operation === 'create_event' ? 'EVENT' : 'TASK', location: value.location?.slice(0, 500) ?? null, importance, urgency, priorityScore: Number((importance * .6 + urgency * .4).toFixed(2)), status: 'TODO', sphereId: value.sphereId, notifyBeforeMinutes: value.operation === 'create_reminder' ? 0 : Math.round(value.notifyBeforeMinutes ?? 0), aiNotificationsEnabled: value.operation === 'create_reminder' ? false : true } });
      return { ok: true, operation: value.operation, itemId: item.id, report: `Создано ${value.operation === 'create_reminder' ? 'напоминание' : value.operation === 'create_event' ? 'событие' : 'задача'} «${item.title}».` };
    }
    const undoOperation: PlannerUndoOperation | undefined = ['reschedule', 'clear_due_date', 'complete', 'reopen'].includes(value.operation) ? { taskId: item.id, previous: { dueDate: item.dueDate?.toISOString() ?? null, status: item.status } } : undefined;
    const patch: Parameters<typeof taskService.update>[2] = {};
    if(value.operation==='set_recurrence'&&recurrence)Object.assign(patch,recurrence);
    if (value.operation === 'rename') patch.title = (value.title ?? '').trim().slice(0, 180);
    if (value.operation === 'set_description') patch.description = value.description ?? '';
    if (value.operation === 'reschedule') patch.dueDate = new Date(value.dueDate!);
    if (value.operation === 'clear_due_date') patch.dueDate = null;
    if (value.operation === 'complete') patch.status = 'DONE';
    if (value.operation === 'reopen') patch.status = 'TODO';
    if (value.operation === 'set_priority') {
      patch.importance = Math.max(1, Math.min(5, Math.round(value.importance ?? item.importance)));
      patch.urgency = Math.max(1, Math.min(5, Math.round(value.urgency ?? item.urgency)));
    }
    if (value.operation === 'set_notification') patch.notifyBeforeMinutes = Math.round(value.notifyBeforeMinutes ?? 0);
    if (value.operation === 'change_sphere') patch.sphereId = value.sphereId;
    if (value.operation === 'delete') await mutations.remove(item.id, userId);
    else await mutations.update(item.id, userId, patch);
    const labels: Record<string, string> = { set_recurrence: `Настроено повторение «${item.title}»: ${recurrence?.recurrenceSummary}`, rename: `Переименован объект «${item.title}».`, set_description: `Обновлено описание «${item.title}».`, reschedule: `Перенесён объект «${item.title}» на ${new Date(value.dueDate!).toLocaleString('ru-RU', { timeZone: userTimeZone })}.`, clear_due_date: `Срок объекта «${item.title}» очищен.`, complete: `Объект «${item.title}» отмечен выполненным.`, reopen: `Объект «${item.title}» снова открыт.`, delete: `Удалён объект «${item.title}».`, set_priority: `Обновлён приоритет «${item.title}».`, set_notification: `Обновлено уведомление «${item.title}».`, change_sphere: `Изменён сектор «${item.title}».` };
    return { ok: true, operation: value.operation, itemId: item.id, report: labels[value.operation], ...(undoOperation ? { undoOperation } : {}) };
  };
  return { search, list, getItem, getSummary, listSpheres, groupForCode, action };
}

export const plannerToolsService = createPlannerToolsService();
