import {plannerGoalsService,prepareGoalAction,sameGoalAction} from './planner-goals.service.js';
import { plannerToolsService, authorizePlannerActionReferences, PLANNER_OPERATIONS, PLANNER_BATCH_OPERATIONS, type PlannerActionInput, type PlannerBatchActionInput, type PlannerSearchInput, type PlannerListInput } from './planner-tools.service.js';
import { personalNotesToolsService, mergeTaskAndNoteSearchResults, validateNoteSearchInput } from './personal-notes-tools.service.js';
import { validateAiCreateNoteArgs, validateAiUpdateNoteArgs } from './ai-create-note.service.js';
import { normalizePlannerDueDate } from './planner-due-date.service.js';
import { editTaskDescription } from './ai-task-description.service.js';
import { runProductionCode,samePreparedCodeAction } from './ai-production-code-mode.service.js';
import { pilotDateFilters } from './ai-optimized-pilot.service.js';
import { requireMonitoredTask } from './task-monitoring.service.js';

export const TASK_CHAT_WORKSPACE_TOOL_NAMES = [
  'list_goals', 'goal_action', 'search_workspace', 'search_notes', 'read_note', 'create_note', 'update_note',
  'search_tasks', 'list_tasks', 'get_task', 'edit_task_description', 'list_sectors', 'task_action', 'task_actions'
] as const;

const MAX_ACTIONS = 100;

/**
 * Both interactive task chat and opt-in background monitoring use the same
 * authenticated planner and personal-notes adapters as the general assistant.
 * Writes are staged in ONE owner-scoped proposal; background monitoring may
 * auto-apply that proposal only after the owning task is checked again.
 */
export function createTaskChatWorkspaceTools(input: {
  userId: string; taskId: string; userTimeZone: string;
  autonomousMonitoring: boolean; now?: Date; optimized?:boolean; onProgress?:(status:import('./task-ai-progress.js').TaskAiProgressStatus)=>void;
}) {
  const resolvedNoteIds = new Set<string>();
  const readNoteVersions = new Map<string, string>();
  // This task has already been checked for user access by task chat.
  const resolvedItemIds = new Set<string>([input.taskId]);
  const resolvedSphereIds = new Set<string>();
  const readGoals=new Map<string,string>();
  const noteUpdates = new Set<string>();
  const readDescriptions = new Map<string, { description: string | null; parentTaskId: string | null }>();
  const editedDescriptions = new Set<string>();
  const actions: Record<string, unknown>[] = [];
  const now = input.now ?? new Date();

  const execute = async (name: string, value: unknown): Promise<unknown> => {
    if(name==='run_code'){
      if(!input.optimized||input.autonomousMonitoring)return {ok:false,code:'CODE_NOT_AVAILABLE'};
      const before=actions.length,oldNotes=new Set(noteUpdates),oldEdits=new Set(editedDescriptions);
      const rollback=()=>{actions.length=before;noteUpdates.clear();oldNotes.forEach(id=>noteUpdates.add(id));editedDescriptions.clear();oldEdits.forEach(id=>editedDescriptions.add(id));};
      const start=Date.now();let rpcCalls=0;
      const result=await runProductionCode(value,{scope:'task',userId:input.userId,zone:input.userTimeZone,now,
        execute:(inner,args)=>execute(inner,args),onResolved:ids=>ids.forEach(id=>resolvedItemIds.add(id)),onRead:()=>input.onProgress?.('analyzing_subtasks')
      },rollback,()=>{rpcCalls++;});
      console.info('[AI task code mode] completed',{taskId:input.taskId,ok:result.ok,durationMs:Date.now()-start,rpcCalls,stagedCount:actions.length-before,...(!result.ok?{code:result.code}:{})});
      return result.ok?{...result,preparedCount:actions.length-before}:result;
    }
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return { ok: false, code: 'INVALID_ARGUMENTS' };
    const args = value as Record<string, unknown>;
    try {
      if(input.optimized){
        const statuses:Record<string,import('./task-ai-progress.js').TaskAiProgressStatus>={search_workspace:'searching_subtasks',search_notes:'searching_files',read_note:'analyzing_retrieved_context',search_tasks:'searching_subtasks',list_tasks:'analyzing_subtasks',get_task:'reading_subtask',list_sectors:'analyzing_retrieved_context',task_action:'applying_changes',task_actions:'applying_changes',create_note:'applying_changes',update_note:'applying_changes',edit_task_description:'applying_changes'};
        if(statuses[name])input.onProgress?.(statuses[name]);
      }
      if (name === 'search_workspace' || name === 'search_notes') {
        const query = validateNoteSearchInput(args);
        const notes = await personalNotesToolsService.search(input.userId, query);
        notes.results.forEach(note => resolvedNoteIds.add(note.id));
        if (name === 'search_notes') return notes;
        const tasks = await plannerToolsService.search(input.userId, {
          queries: query.queries, keywords: query.keywords, sphereHints: [],
          itemType: 'any', statusScope: 'all', dueFrom: null, dueTo: null, limit: query.limit
        });
        tasks.results.forEach(item => resolvedItemIds.add(item.id));
        return mergeTaskAndNoteSearchResults(tasks, notes, query.limit);
      }
      if (name === 'read_note') {
        if (typeof args.id !== 'string' || !resolvedNoteIds.has(args.id))
          return { ok: false, code: 'NOTE_NOT_RESOLVED', message: 'Сначала найди заметку.' };
        const note = await personalNotesToolsService.read(input.userId, args.id);
        if (!note) return { ok: false, code: 'NOTE_NOT_FOUND' };
        readNoteVersions.set(args.id, note.updatedAt);
        return { ok: true, note };
      }
      if(name==='list_goals'){
        if(input.autonomousMonitoring)return {ok:false,code:'GOALS_INTERACTIVE_ONLY'};
        const goals=await plannerGoalsService.list(input.userId);goals.forEach(goal=>readGoals.set(goal.id,goal.updatedAt.toISOString()));return {ok:true,goals};
      }
      if(name==='goal_action'){
        if(input.autonomousMonitoring)return {ok:false,code:'GOALS_INTERACTIVE_ONLY'};
        if(actions.length>=MAX_ACTIONS)return {ok:false,code:'TOO_MANY_ACTIONS'};
        const action=await prepareGoalAction(input.userId,args,readGoals,resolvedItemIds,resolvedSphereIds);
        if(actions.some(a=>sameGoalAction(a,action)))return {ok:false,code:'GOAL_ALREADY_PREPARED'};
        actions.push(action);return {ok:true,status:'prepared',message:'Изменение цели подготовлено к подтверждению.'};
      }
      if (name === 'create_note' || name === 'update_note') {
        if (actions.length >= MAX_ACTIONS) return { ok: false, code: 'TOO_MANY_ACTIONS' };
        if (input.autonomousMonitoring) await requireMonitoredTask(input.userId, input.taskId);
        if (name === 'create_note') {
          if (actions.some(item => item.operation === 'create_note'))
            return { ok: false, code: 'NOTE_ALREADY_PREPARED' };
          const note = validateAiCreateNoteArgs(args);
          actions.push({ operation: 'create_note', ...note });
        } else {
          const note = validateAiUpdateNoteArgs(args);
          const expectedUpdatedAt = readNoteVersions.get(note.id);
          if (!expectedUpdatedAt || noteUpdates.has(note.id))
            return { ok: false, code: 'NOTE_NOT_READ', message: 'Сначала найди и прочитай заметку, затем внеси изменение один раз.' };
          actions.push({ operation: 'update_note', ...note, expectedUpdatedAt });
          noteUpdates.add(note.id);
        }
        return { ok: true, status: 'prepared', message: input.autonomousMonitoring
          ? 'Изменение подготовлено к автоматическому применению в конце этого обращения.'
          : 'Изменение подготовлено, будет показано в карточке подтверждения.' };
      }
      if (name === 'search_tasks') {
        const found = input.optimized?await plannerToolsService.search(input.userId,pilotDateFilters(args as PlannerSearchInput,input.userTimeZone,now),true):await plannerToolsService.search(input.userId, args as PlannerSearchInput);
        found.results.forEach(item => resolvedItemIds.add(item.id));
        return found;
      }
      if (name === 'list_tasks') {
        const result = input.optimized?await plannerToolsService.list(input.userId,pilotDateFilters(args as PlannerListInput,input.userTimeZone,now),{compact:true}):await plannerToolsService.list(input.userId, args as PlannerListInput);
        result.items.forEach((item: { id: string }) => resolvedItemIds.add(item.id));
        return result;
      }
      if (name === 'get_task') {
        if (typeof args.id !== 'string') return { ok: false, code: 'INVALID_ID' };
        const item = await plannerToolsService.getItem(input.userId, args.id);
        if (!item) return { ok: false, code: 'ITEM_NOT_FOUND' };
        resolvedItemIds.add(item.id);
        readDescriptions.set(item.id, { description: item.description ?? null, parentTaskId: item.parentTaskId ?? null });
        return { ok: true, item };
      }
      if (name === 'edit_task_description') {
        if (actions.length >= MAX_ACTIONS) return { ok: false, code: 'TOO_MANY_ACTIONS' };
        if (input.autonomousMonitoring) await requireMonitoredTask(input.userId, input.taskId);
        const itemId = args.itemId;
        if (typeof itemId !== 'string' || !readDescriptions.has(itemId))
          return { ok: false, code: 'DESCRIPTION_NOT_READ', message: 'Сначала прочитай описание через get_task.' };
        if (editedDescriptions.has(itemId)) return { ok: false, code: 'DESCRIPTION_ALREADY_PREPARED' };
        const old = readDescriptions.get(itemId)!;
        const description = editTaskDescription(old.description, args.content, args.mode, !!old.parentTaskId, args.format);
        actions.push({ operation: 'set_description', itemId, parentTaskId: null, title: null, description, dueDate: null,
          importance: null, urgency: null, notifyBeforeMinutes: null, sphereId: null, location: null, expectedDescription: old.description });
        editedDescriptions.add(itemId);
        return { ok: true, status: 'prepared', message: 'Изменение описания подготовлено к подтверждению.' };
      }
      if (name === 'list_sectors') {
        const sectors = await plannerToolsService.listSpheres(input.userId);
        sectors.forEach((sector: { id: string }) => resolvedSphereIds.add(sector.id));
        return sectors;
      }
      if (name === 'task_action' || name === 'task_actions') {
        if (input.autonomousMonitoring) await requireMonitoredTask(input.userId, input.taskId);
        const batch: PlannerActionInput[] = name === 'task_action'
          ? [{
              ...args,
              dueDate: normalizePlannerDueDate(args.dueDate as string | null, input.userTimeZone, now)
            } as PlannerActionInput]
          : (args as unknown as PlannerBatchActionInput).actions?.map(action => ({
              ...action,
              dueDate: normalizePlannerDueDate(action.dueDate, input.userTimeZone, now),
              parentTaskId: null, title: null, description: null, location: null
            } as PlannerActionInput)) ?? [];
        if (!batch.length || batch.length + actions.length > MAX_ACTIONS ||
            batch.some(action => name === 'task_action'
              ? !PLANNER_OPERATIONS.includes(action.operation)
              : !PLANNER_BATCH_OPERATIONS.includes(action.operation as typeof PLANNER_BATCH_OPERATIONS[number])))
          return { ok: false, code: 'INVALID_TASK_ACTION' };
        if (batch.some(action => action.operation === 'set_description'))
          return { ok: false, code: 'USE_DESCRIPTION_EDITOR', message: 'Используй get_task и edit_task_description.' };
        for (const action of batch) {
          const invalid = await authorizePlannerActionReferences(input.userId, action, resolvedItemIds, resolvedSphereIds, plannerToolsService.getItem);
          if (invalid) return invalid;
        }
        const pending=input.optimized?(batch.filter((action,index)=>![...actions,...batch.slice(0,index)].some(previous=>samePreparedCodeAction(previous,action)))):batch;
        actions.push(...pending.map(action => ({ ...action })));
        return { ok: true, status: 'prepared', requestedCount: batch.length, message: input.autonomousMonitoring
          ? 'Операция подготовлена к автоприменению с проверкой прав и актуальности данных.'
          : 'Операция будет показана для подтверждения.' };
      }
      return { ok: false, code: 'UNKNOWN_TOOL' };
    } catch (error) {
      return { ok: false, code: 'WORKSPACE_TOOL_FAILED',
        message: error instanceof Error ? error.message.slice(0, 300) : 'Не удалось выполнить операцию' };
    }
  };

  return { execute, actions, resolvedItemIds, resolvedSphereIds };
}
