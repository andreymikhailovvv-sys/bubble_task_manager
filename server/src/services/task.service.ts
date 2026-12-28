import { applyTaskTransitionRating, grantCompletedStageGoalRating, grantTaskCompletionRewards } from './ai-request-rating.service.js';
import { requireSubscriptionFeature } from './subscription-access.service.js';
import { Prisma, type Prisma as PrismaTypes } from '@prisma/client';
import { createCollaborationInviteToken } from '../lib/collaboration-security.js';
import { prisma } from '../db/prisma.js';
import { taskAccessWhere } from '../lib/task-access.js';
import { notifyCollaborativeSubtaskCompleted, notifyCollaborativeSubtaskCreated } from './collaboration-subtask-notification.service.js';
import { computeNextSlotRecurrenceDueDate, validateManualRecurrenceSchedule } from './recurrence-slots.service.js';
import { cancelMonitoringSource, rescheduleMonitoringSource, rescheduleMonitoringTree, enqueueMonitoringIntroduction, MONITORING_INTRO_KIND } from './task-monitoring-schedule.service.js';
import { signalTaskMonitoringWakeup } from './task-monitoring-wakeup.service.js';
import { MONITORING_FALLBACK_QUESTION } from './task-monitoring-followup-policy.js';

interface TaskInput {
  title?: string;
  description?: string | null;
  sphereId?: string | null;
  goalId?:string|null;
  parentTaskId?: string | null;
  importance?: number | string;
  urgency?: number | string;
  status?: 'TODO' | 'IN_PROGRESS' | 'DONE';
  dueDate?: string | Date | null;
  notifyBeforeMinutes?: number | string | null;
  isRecurring?: boolean;
  recurrenceText?: string | null;
  recurrenceJson?: PrismaTypes.InputJsonValue | null;
  recurrenceSummary?: string | null;
  recurrenceUntil?: string | Date | null;
  aiNotificationsEnabled?: boolean;
  aiMonitoringEnabled?: boolean;
  aiMonitoringModel?: 'gpt-6-luna' | 'gpt-6.1-terra' | 'gpt-6.1-sol';
  taskType?: 'TASK' | 'EVENT' | 'REMINDER';
  location?: string | null;
  collaborationScope?: 'me' | 'all';
}

const toRecurrenceJson = (value: PrismaTypes.InputJsonValue | null | undefined): PrismaTypes.InputJsonValue | PrismaTypes.NullableJsonNullValueInput | undefined => {
  if (value === undefined) return undefined;
  if (value === null) return Prisma.JsonNull;
  return value;
};

interface CreateTaskInput extends TaskInput {
  title: string;
}

const calcScore = (importance: number, urgency: number) => Number((importance * 0.6 + urgency * 0.4).toFixed(2));

const toNumber = (value: number | string, fieldName: 'importance' | 'urgency'): number => {
  const numericValue = typeof value === 'number' ? value : Number(value);
  if (Number.isNaN(numericValue)) {
    throw new TypeError(`Invalid ${fieldName} value`);
  }
  return numericValue;
};

const toDueDate = (value: string | Date | null): Date | null => {
  if (value === null) {
    return null;
  }

  const dateValue = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(dateValue.getTime())) {
    throw new TypeError('Invalid dueDate value');
  }
  return dateValue;
};

const toNotifyBeforeMinutes = (value: number | string | null): number | null => {
  if (value === null) return null;
  const numericValue = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numericValue) || numericValue < 0) {
    throw new TypeError('Invalid notifyBeforeMinutes value');
  }
  return Math.round(numericValue);
};

type RecurrenceSchedule = import('./recurrence-slots.service.js').RecurrenceSchedule;
const parseRRuleParts = (rrule: string): Record<string, string> => Object.fromEntries(
  rrule
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [key, value] = part.split('=');
      return [key?.toUpperCase() ?? '', value ?? ''];
    })
);
const WEEKDAY_TO_UTC_DAY: Record<string, number> = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6
};

export const computeNextRecurringDueDate = (schedule: RecurrenceSchedule, baseline: Date): Date | null => {
  if (!schedule.rrule) return null;
  if (schedule.slots !== undefined) return computeNextSlotRecurrenceDueDate(schedule, baseline);
  const parts = parseRRuleParts(schedule.rrule);
  const freq = parts.FREQ?.toUpperCase();
  const hour = Number(parts.BYHOUR ?? baseline.getUTCHours());
  const minute = Number(parts.BYMINUTE ?? baseline.getUTCMinutes());
  const step = Math.max(1, Number(parts.INTERVAL ?? 1));
  const until = schedule.until ? new Date(schedule.until) : null;
  const next = new Date(baseline);

  const applyTime = (date: Date) => {
    date.setUTCHours(Number.isFinite(hour) ? hour : 9, Number.isFinite(minute) ? minute : 0, 0, 0);
  };
  applyTime(next);

  if (freq === 'MONTHLY' && parts.BYMONTHDAY) {
    const monthDays = parts.BYMONTHDAY.split(',').map((v) => Number(v)).filter((n) => Number.isFinite(n) && n >= 1 && n <= 31).sort((a, b) => a - b);
    if (monthDays.length === 0) return null;
    for (let i = 0; i < 24; i += 1) {
      const probe = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + i, 1, next.getUTCHours(), next.getUTCMinutes(), 0, 0));
      for (const day of monthDays) {
        const lastDay = new Date(Date.UTC(probe.getUTCFullYear(), probe.getUTCMonth() + 1, 0)).getUTCDate();
        const candidate = new Date(Date.UTC(probe.getUTCFullYear(), probe.getUTCMonth(), Math.min(day, lastDay), next.getUTCHours(), next.getUTCMinutes(), 0, 0));
        if (candidate > baseline) return until && candidate > until ? null : candidate;
      }
    }
    return null;
  }

  if (freq === 'DAILY') {
    while (next <= baseline) next.setUTCDate(next.getUTCDate() + step);
    return until && next > until ? null : next;
  }
  if (freq === 'WEEKLY') {
    const rawDays = (parts.BYDAY ?? '').split(',').map((value) => value.trim().toUpperCase()).filter(Boolean);
    const allowedDays = rawDays
      .map((day) => WEEKDAY_TO_UTC_DAY[day])
      .filter((day): day is number => Number.isInteger(day));
    const targetDays = allowedDays.length > 0 ? [...new Set(allowedDays)].sort((a, b) => a - b) : [baseline.getUTCDay()];

    for (let week = 0; week < 104; week += step) {
      const weekStart = new Date(next);
      weekStart.setUTCDate(next.getUTCDate() + (week * 7));
      for (const day of targetDays) {
        const candidate = new Date(weekStart);
        const delta = day - weekStart.getUTCDay();
        candidate.setUTCDate(weekStart.getUTCDate() + delta);
        if (candidate > baseline) return until && candidate > until ? null : candidate;
      }
    }
    return null;
  }
  return null;
};

export const taskService = {
  list: async (userId: string) => {
    const items = await prisma.task.findMany({
      where: taskAccessWhere(userId),
      include: { user: { select: { name: true, username: true, email: true } }, collaboration: { include: { members: { include: { user: { select: { name: true, username: true, email: true } } } } } } },
      orderBy: { createdAt: 'desc' }
    });
    const visibleItems = items.filter((task) => !task.collaboration || !task.collaboration.members.find((member) => member.userId === userId)?.isHidden);
    const visibleIds = new Set(visibleItems.map((task) => task.id));
    const bubbleLinks = await prisma.taskBubbleLink.findMany({
      where: { userId },
      select: { firstTaskId: true, secondTaskId: true, anchorTaskId: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
    });
    const bubbleLinkByTaskId = new Map<string, string[]>();
    const bubbleAnchorByTaskId = new Map<string, string>();
    for (const link of bubbleLinks) {
      if (!visibleIds.has(link.firstTaskId) || !visibleIds.has(link.secondTaskId)) continue;
      const first = bubbleLinkByTaskId.get(link.firstTaskId) ?? [];
      const second = bubbleLinkByTaskId.get(link.secondTaskId) ?? [];
      first.push(link.secondTaskId);
      second.push(link.firstTaskId);
      bubbleLinkByTaskId.set(link.firstTaskId, first);
      bubbleLinkByTaskId.set(link.secondTaskId, second);
    }
    // Every member receives the same stable group anchor: the anchor of the
    // oldest surviving edge. Avoid switching the visual root on every new link.
    for (const link of bubbleLinks) {
      if (!bubbleLinkByTaskId.has(link.firstTaskId) || bubbleAnchorByTaskId.has(link.firstTaskId)) continue;
      const visited = new Set([link.firstTaskId]);
      const queue = [link.firstTaskId];
      for (const id of queue) {
        for (const neighbour of bubbleLinkByTaskId.get(id) ?? []) {
          if (visited.has(neighbour)) continue;
          visited.add(neighbour);
          queue.push(neighbour);
        }
      }
      const anchor = visited.has(link.anchorTaskId) ? link.anchorTaskId : link.firstTaskId;
      for (const id of visited) bubbleAnchorByTaskId.set(id, anchor);
    }
    // One aggregate query for all visible tasks, never send file bytes in task listings.
    const attachmentCounts = visibleItems.length ? await prisma.taskAttachment.groupBy({
      by: ['taskId'],
      where: { taskId: { in: visibleItems.map((task) => task.id) } },
      _count: { _all: true }
    }) : [];
    const attachmentsByTaskId = new Map(attachmentCounts.map((item) => [item.taskId, item._count._all]));
    const collaborativeSubtaskIds = visibleItems
      .filter((task) => Boolean(task.parentTaskId && task.collaborationId))
      .map((task) => task.id);
    const commentStats = new Map<string, { total: number; unread: number }>();

    if (collaborativeSubtaskIds.length > 0) {
      const [comments, readStates] = await Promise.all([
        prisma.taskComment.findMany({
          where: { taskId: { in: collaborativeSubtaskIds } },
          select: { taskId: true, userId: true, createdAt: true }
        }),
        prisma.taskCommentReadState.findMany({
          where: { taskId: { in: collaborativeSubtaskIds }, userId },
          select: { taskId: true, lastReadAt: true }
        })
      ]);
      const readAtByTaskId = new Map(readStates.map((state) => [state.taskId, state.lastReadAt]));
      for (const comment of comments) {
        const current = commentStats.get(comment.taskId) ?? { total: 0, unread: 0 };
        current.total += 1;
        const lastReadAt = readAtByTaskId.get(comment.taskId);
        if (comment.userId !== userId && (!lastReadAt || comment.createdAt > lastReadAt)) current.unread += 1;
        commentStats.set(comment.taskId, current);
      }
    }

    const rootCommentStats = new Map<string, { total: number; unread: number }>();
    for (const item of visibleItems) {
      if (!item.parentTaskId) continue;
      const stats = commentStats.get(item.id);
      if (!stats || (stats.total === 0 && stats.unread === 0)) continue;
      const current = rootCommentStats.get(item.parentTaskId) ?? { total: 0, unread: 0 };
      current.total += stats.total;
      current.unread += stats.unread;
      rootCommentStats.set(item.parentTaskId, current);
    }

    const monitoredRootIds = visibleItems.filter(task => task.aiMonitoringEnabled && !task.parentTaskId && task.userId === userId).map(task => task.id);
    const pendingTriggers = monitoredRootIds.length ? await prisma.taskMonitoringTrigger.findMany({
      where: { taskId: { in: monitoredRootIds }, userId, state: 'pending' },
      orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
      select: { id: true, taskId: true, title: true, dueAt: true }
    }) : [];
    const triggersByRoot = new Map<string, Array<{ id: string; title: string | null; dueAt: string }>>();
    for (const trigger of pendingTriggers) {
      const entries = triggersByRoot.get(trigger.taskId) ?? [];
      entries.push({ id: trigger.id, title: trigger.title, dueAt: trigger.dueAt.toISOString() });
      triggersByRoot.set(trigger.taskId, entries);
    }

    // Completed recurring slots retain their original due date even after the
    // same task row advances. Query a UTC envelope covering today's local date
    // in any supported time zone; the client selects the exact calendar day.
    const occurrenceIds=visibleItems.filter(task=>task.taskType==='TASK'&&task.userId===userId&&!task.parentTaskId).map(task=>task.id);
    const midnight=new Date();midnight.setUTCHours(0,0,0,0);
    const occurrenceFrom=new Date(midnight.getTime()-86400000).toISOString();
    const occurrenceTo=new Date(midnight.getTime()+2*86400000).toISOString();
    const occurrenceEvents=occurrenceIds.length?await prisma.taskActivityEvent.findMany({
      where:{actorId:userId,taskId:{in:occurrenceIds},type:'recurring_occurrence_completed',
        AND:[{details:{path:['dueDate'],gte:occurrenceFrom}},{details:{path:['dueDate'],lt:occurrenceTo}}]},
      select:{taskId:true,details:true}
    }):[];
    const completedOccurrences=new Map<string,Set<string>>();
    for(const event of occurrenceEvents){
      const details=event.details as {dueDate?:unknown}|null;
      if(typeof details?.dueDate!=='string')continue;
      const dates=completedOccurrences.get(event.taskId)??new Set<string>();
      dates.add(details.dueDate);completedOccurrences.set(event.taskId,dates);
    }
    return visibleItems.map(({ user, collaboration, ...task }) => {
      const ownMembership = collaboration?.members.find((member) => member.userId === userId);
      const creatorMembership = collaboration?.members.find((member) => member.userId === task.userId);
      const taskCommentStats = task.parentTaskId
        ? (commentStats.get(task.id) ?? { total: 0, unread: 0 })
        : (rootCommentStats.get(task.id) ?? { total: 0, unread: 0 });
      return ({
      ...task,
      completedRecurringDueDates:[...(completedOccurrences.get(task.id)??[])],
      monitoringTriggers: task.aiMonitoringEnabled ? (triggersByRoot.get(task.id) ?? []) : [],
      linkedTaskIds: bubbleLinkByTaskId.get(task.id) ?? [],
      bubbleLinkAnchorId: bubbleAnchorByTaskId.get(task.id) ?? null,
      attachmentCount: attachmentsByTaskId.get(task.id) ?? 0,
      commentCount: taskCommentStats.total,
      unreadCommentCount: taskCommentStats.unread,
      sphereId: !task.parentTaskId && collaboration ? (ownMembership?.sphereId ?? null) : task.sphereId,
      status: !task.parentTaskId && ownMembership?.statusOverride ? ownMembership.statusOverride : task.status,
      ...(!task.parentTaskId && ownMembership ? {
        importance: ownMembership.importance,
        urgency: ownMembership.urgency,
        priorityScore: calcScore(ownMembership.importance, ownMembership.urgency),
        notifyBeforeMinutes: ownMembership.notifyBeforeMinutes,
        aiNotificationsEnabled: ownMembership.aiNotificationsEnabled,
        isRecurring: ownMembership.isRecurring,
        recurrenceText: ownMembership.recurrenceText,
        recurrenceJson: ownMembership.recurrenceJson,
        recurrenceSummary: ownMembership.recurrenceSummary,
        recurrenceUntil: ownMembership.recurrenceUntil
      } : {}),
      creatorName: user.name || user.username || user.email || 'Участник',
      creatorUserId: task.userId,
      creatorColor: creatorMembership?.color ?? '#8b5cf6',
      collaborationColor: ownMembership?.color ?? '#8b5cf6',
      collaborationOwner: Boolean(collaboration && task.userId === userId && !task.parentTaskId),
      collaborationMembers: collaboration && !task.parentTaskId ? collaboration.members.filter((member) => !member.isHidden).map((member) => ({
        userId: member.userId,
        name: member.user.name || member.user.username || member.user.email || 'Участник',
        color: member.color,
        isOwner: member.userId === task.userId
      })) : undefined,
      isCollaborative: Boolean(task.collaborationId)
    });
    });
  },
  create: async (userId: string, input: CreateTaskInput) => {
    if (input.aiMonitoringEnabled === true) await requireSubscriptionFeature(userId, 'monitoring');
    const isEvent = input.taskType === 'EVENT';
    const isReminder = input.taskType === 'REMINDER';
    if (isReminder && !input.isRecurring && (!input.dueDate || !Number.isFinite(new Date(input.dueDate).getTime()))) throw new TypeError('Для напоминания нужны дата и время.');
    if (isReminder && input.parentTaskId) throw new TypeError('Напоминание не может быть подзадачей.');
    const isSubtask = Boolean(input.parentTaskId);
    const goal=input.goalId?await prisma.plannerGoal.findFirst({where:{id:input.goalId,userId,kind:'stages'},select:{id:true,sphereId:true}}):null;
    if(input.goalId&&(!goal||isSubtask||isEvent||isReminder||input.isRecurring||input.sphereId!==goal.sphereId))throw new TypeError('Новая задача должна быть обычной задачей в секторе этапной цели.');
    const importance = toNumber(input.importance ?? 3, 'importance');
    const urgency = toNumber(input.urgency ?? 3, 'urgency');
    const recurrenceSchedule = (!isSubtask && input.recurrenceJson && typeof input.recurrenceJson === 'object'
      ? input.recurrenceJson as unknown as RecurrenceSchedule
      : null);
    if (input.isRecurring && !isSubtask && !recurrenceSchedule?.rrule) {
      throw new TypeError('Сначала настройте расписание постоянной задачи.');
    }
    if (recurrenceSchedule?.slots !== undefined) validateManualRecurrenceSchedule(recurrenceSchedule);
    if (input.isRecurring && !isSubtask && recurrenceSchedule && !computeNextRecurringDueDate(recurrenceSchedule, new Date())) {
      throw new TypeError('Для постоянной задачи не найдено будущих повторений.');
    }
    const resolvedDueDate = (input.dueDate !== undefined && input.dueDate !== null)
      ? toDueDate(input.dueDate)
      : input.isRecurring && recurrenceSchedule
        ? computeNextRecurringDueDate(recurrenceSchedule, new Date())
        : null;

    const parent = input.parentTaskId ? await prisma.task.findFirst({
      where: { id: input.parentTaskId, AND: [taskAccessWhere(userId)] },
      select: { collaborationId: true, aiMonitoringEnabled: true }
    }) : null;
    if (input.parentTaskId && !parent) throw new Error('Parent task not found');
    // A guessed sphere ID must never attach the new task to another user's sector.
    if (input.sphereId) {
      await prisma.sphere.findFirstOrThrow({ where: { id: input.sphereId, userId } });
    }
    if (input.aiMonitoringModel !== undefined &&
        !['gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.1-sol'].includes(input.aiMonitoringModel)) {
      throw new TypeError('Недопустимая модель автомониторинга.');
    }
    const newMonitoringEnabled = !isSubtask && !isEvent && !isReminder && !parent?.collaborationId && input.aiMonitoringEnabled === true;
    const inheritsMonitoring = parent?.aiMonitoringEnabled === true;
    const created = await prisma.task.create({
      data: {
        title: input.title,
        user: { connect: { id: userId } },
        description: input.description,
        sphere: input.sphereId ? { connect: { id: input.sphereId } } : undefined,
        goal: goal?{connect:{id:goal.id}}:undefined,
        parentTask: !isEvent && !isReminder && input.parentTaskId ? { connect: { id: input.parentTaskId } } : undefined,
        taskType: isReminder ? 'REMINDER' : isEvent ? 'EVENT' : 'TASK',
        location: isEvent ? (input.location ?? null) : null,
        importance,
        urgency,
        priorityScore: calcScore(importance, urgency),
        status: goal ? 'TODO' : input.status ?? 'TODO',
        dueDate: newMonitoringEnabled || inheritsMonitoring ? null : resolvedDueDate,
        notifyBeforeMinutes: input.notifyBeforeMinutes !== undefined ? toNotifyBeforeMinutes(input.notifyBeforeMinutes) : 0
        ,
        isRecurring: isSubtask ? false : (input.isRecurring ?? false),
        recurrenceText: isSubtask ? null : (input.recurrenceText ?? null),
        recurrenceJson: isSubtask ? Prisma.JsonNull : toRecurrenceJson(input.recurrenceJson),
        recurrenceSummary: isSubtask ? null : (input.recurrenceSummary ?? null),
        recurrenceUntil: isSubtask ? null : (input.recurrenceUntil !== undefined ? toDueDate(input.recurrenceUntil) : null),
        aiNotificationsEnabled: false,
        aiMonitoringEnabled: newMonitoringEnabled,
        aiMonitoringModel: 'gpt-6-luna',
        aiMonitoringGeneration: !isSubtask && !isEvent && !isReminder && !parent?.collaborationId && input.aiMonitoringEnabled === true ? 1 : 0,
        
        collaboration: parent?.collaborationId ? { connect: { id: parent.collaborationId } } : undefined
      }
    });
    if (created.aiMonitoringEnabled && created.status !== 'DONE') {
      await enqueueMonitoringIntroduction(prisma, created);
    }
    if (created.aiMonitoringEnabled || parent?.aiMonitoringEnabled) {
      await rescheduleMonitoringSource(prisma, created.id);
      signalTaskMonitoringWakeup();
    }
    console.info('[Task] create', { userId, taskId: created.id, parentTaskId: created.parentTaskId, status: created.status, dueDate: created.dueDate?.toISOString() ?? null });
    if (created.parentTaskId && created.collaborationId) {
      await notifyCollaborativeSubtaskCreated({ subtaskId: created.id, actorUserId: userId });
    }
    return created;
  },
  update: async (id: string, userId: string, input: TaskInput, context: { source?: string; requestId?: string } = {}) => {
    if (input.aiMonitoringEnabled === true) await requireSubscriptionFeature(userId, 'monitoring');
    if (input.recurrenceJson && typeof input.recurrenceJson === 'object' && 'slots' in input.recurrenceJson) {
      validateManualRecurrenceSchedule(input.recurrenceJson as unknown as RecurrenceSchedule);
    }
    const currentTask = await prisma.task.findFirstOrThrow({
      where: { id, AND: [taskAccessWhere(userId)] }
    });
    if(currentTask.goalId&&(input.sphereId!==undefined&&input.sphereId!==currentTask.sphereId||input.parentTaskId||input.isRecurring===true||input.taskType&&input.taskType!=='TASK'))throw new TypeError('Задача привязана к цели. Сначала отвяжите её, чтобы изменить сектор или тип.');
    if (currentTask.collaborationId && input.collaborationScope === 'all' && currentTask.userId !== userId) throw new Error('Only collaboration owner can update everyone');
    if (input.aiMonitoringEnabled === true &&
        (currentTask.userId !== userId || currentTask.collaborationId || currentTask.parentTaskId || currentTask.taskType !== 'TASK')) {
      throw new TypeError('Мониторинг beta доступен только для личных основных задач.');
    }

    const monitoredParent = currentTask.parentTaskId
      ? await prisma.task.findUnique({
          where: { id: currentTask.parentTaskId },
          select: { aiMonitoringEnabled: true }
        })
      : null;
    const monitoringWillBeEnabled = input.aiMonitoringEnabled === true ||
      (currentTask.aiMonitoringEnabled && input.aiMonitoringEnabled !== false) ||
      monitoredParent?.aiMonitoringEnabled === true;
    if (monitoringWillBeEnabled && input.dueDate != null) {
      throw new TypeError('В режиме автомониторинга даты задачи и подзадач заменены триггерами.');
    }
    if (input.aiMonitoringModel !== undefined &&
        (currentTask.userId !== userId || currentTask.collaborationId || currentTask.parentTaskId ||
         !['gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.1-sol'].includes(input.aiMonitoringModel))) {
      throw new TypeError('Недопустимая модель автомониторинга.');
    }

    // Validate referenced objects *before* any member status or task changes.
    // Own-sector assignments remain legal for each member of a shared task.
    if (input.sphereId) {
      await prisma.sphere.findFirstOrThrow({ where: { id: input.sphereId, userId } });
    }
    if (input.parentTaskId) {
      await prisma.task.findFirstOrThrow({
        where: {
          id: { equals: input.parentTaskId, not: id },
          parentTaskId: null,
          ...(currentTask.collaborationId
            ? {
                collaborationId: currentTask.collaborationId,
                collaboration: { members: { some: { userId } } }
              }
            : { collaborationId: null, userId })
        },
        select: { id: true }
      });
    }

    const patch: Prisma.TaskUpdateInput = {};
    if (input.aiMonitoringModel !== undefined) {
      patch.aiMonitoringModel = 'gpt-6-luna';
    } else if (input.aiMonitoringEnabled === true && !currentTask.aiMonitoringEnabled && currentTask.aiMonitoringGeneration === 0) {
      // Pre-existing unmonitored tasks may carry Terra from the old database default.
      // Treat that legacy value as unset on their first opt-in, without touching
      // previous monitoring sessions or explicit model changes.
      patch.aiMonitoringModel = 'gpt-6-luna';
    }
    if (input.aiMonitoringEnabled !== undefined) {
      patch.aiMonitoringEnabled = input.aiMonitoringEnabled === true;
      if (input.aiMonitoringEnabled === true && !currentTask.aiMonitoringEnabled) {
        patch.aiMonitoringGeneration = { increment: 1 };
      }
    }
    const isCollaborativeRoot = Boolean(currentTask.collaborationId && !currentTask.parentTaskId);
    const personalSettingsPatch: Prisma.CollaborativeTaskMemberUpdateInput = {};
    const ownMember = isCollaborativeRoot && currentTask.collaborationId
      ? await prisma.collaborativeTaskMember.findUniqueOrThrow({
          where: { collaborationId_userId: { collaborationId: currentTask.collaborationId, userId } }
        })
      : null;
    const sharedDueDateChanged = input.dueDate !== undefined
      && (toDueDate(input.dueDate)?.getTime() ?? null) !== (currentTask.dueDate?.getTime() ?? null);
    const ownStatusChanged = input.status !== undefined
      && input.status !== (ownMember?.statusOverride ?? currentTask.status);
    if (isCollaborativeRoot) {
      if (input.importance !== undefined) personalSettingsPatch.importance = toNumber(input.importance, 'importance');
      if (input.urgency !== undefined) personalSettingsPatch.urgency = toNumber(input.urgency, 'urgency');
      if (input.notifyBeforeMinutes !== undefined) personalSettingsPatch.notifyBeforeMinutes = toNotifyBeforeMinutes(input.notifyBeforeMinutes);
      // Deprecated legacy AI nudges: never enable them on collaborative task settings.
      personalSettingsPatch.aiNotificationsEnabled = false;
      if (input.isRecurring !== undefined) personalSettingsPatch.isRecurring = Boolean(input.isRecurring);
      if (input.recurrenceText !== undefined) personalSettingsPatch.recurrenceText = input.recurrenceText;
      if (input.recurrenceJson !== undefined) personalSettingsPatch.recurrenceJson = toRecurrenceJson(input.recurrenceJson);
      if (input.recurrenceSummary !== undefined) personalSettingsPatch.recurrenceSummary = input.recurrenceSummary;
      if (input.recurrenceUntil !== undefined) personalSettingsPatch.recurrenceUntil = toDueDate(input.recurrenceUntil);
      if ((input.notifyBeforeMinutes !== undefined
          && toNotifyBeforeMinutes(input.notifyBeforeMinutes) !== ownMember?.notifyBeforeMinutes)
        || ownStatusChanged || sharedDueDateChanged) {
        personalSettingsPatch.telegramNotifiedAt = null;
      }
    }
    const requestedStatus = input.status;
    if (isCollaborativeRoot && requestedStatus !== undefined && input.collaborationScope !== 'all') {
      input = { ...input, status: undefined };
    }

    if (input.title !== undefined) {
      patch.title = input.title;
    }
    if (input.description !== undefined) {
      patch.description = input.description;
    }
    if (input.location !== undefined) {
      patch.location = input.location;
    }
    if (input.sphereId !== undefined && (!currentTask.collaborationId || currentTask.parentTaskId)) {
      patch.sphere = input.sphereId ? { connect: { id: input.sphereId } } : { disconnect: true };
    }
    if (input.status !== undefined) {
      patch.status = input.status;
    }
    if (input.parentTaskId !== undefined) {
      patch.parentTask = input.parentTaskId ? { connect: { id: input.parentTaskId } } : { disconnect: true };
    }
    if (!isCollaborativeRoot && input.importance !== undefined) {
      patch.importance = toNumber(input.importance, 'importance');
    }
    if (!isCollaborativeRoot && input.urgency !== undefined) {
      patch.urgency = toNumber(input.urgency, 'urgency');
    }

    if (!isCollaborativeRoot && (input.importance !== undefined || input.urgency !== undefined)) {
      const importance = toNumber(input.importance ?? currentTask.importance, 'importance');
      const urgency = toNumber(input.urgency ?? currentTask.urgency, 'urgency');
      patch.priorityScore = calcScore(importance, urgency);
    }

    if (input.dueDate !== undefined) {
      patch.dueDate = toDueDate(input.dueDate);
    }
    if (!isCollaborativeRoot && input.notifyBeforeMinutes !== undefined) {
      patch.notifyBeforeMinutes = toNotifyBeforeMinutes(input.notifyBeforeMinutes);
    }
    const nextDueDate = input.dueDate !== undefined ? toDueDate(input.dueDate) : currentTask.dueDate;
    const currentDueTime = currentTask.dueDate?.getTime() ?? null;
    const nextDueTime = nextDueDate?.getTime() ?? null;
    const shouldResetTelegramNotification =
      (input.status !== undefined && input.status !== currentTask.status)
      || (input.dueDate !== undefined && nextDueTime !== currentDueTime)
      || (input.notifyBeforeMinutes !== undefined && toNotifyBeforeMinutes(input.notifyBeforeMinutes) !== currentTask.notifyBeforeMinutes);

    if (shouldResetTelegramNotification && !isCollaborativeRoot) {
      patch.telegramNotifiedAt = null;
    }
    if (currentTask.taskType === 'EVENT' || currentTask.taskType === 'REMINDER') {
      if (!isCollaborativeRoot) patch.aiNotificationsEnabled = false;
      patch.parentTask = { disconnect: true };
    } else if (!isCollaborativeRoot) {
      // Keep old records compatible, but retire legacy AI nudges for edited tasks.
      patch.aiNotificationsEnabled = false;
    }

    const isSubtask = Boolean(currentTask.parentTaskId);
    if (!isSubtask && !isCollaborativeRoot) {
      if (input.isRecurring !== undefined) patch.isRecurring = Boolean(input.isRecurring);
      if (input.recurrenceText !== undefined) patch.recurrenceText = input.recurrenceText;
      if (input.recurrenceJson !== undefined) patch.recurrenceJson = toRecurrenceJson(input.recurrenceJson);
      if (input.recurrenceSummary !== undefined) patch.recurrenceSummary = input.recurrenceSummary;
      if (input.recurrenceUntil !== undefined) patch.recurrenceUntil = toDueDate(input.recurrenceUntil);
    } else if (isSubtask && (
      input.isRecurring !== undefined
      || input.recurrenceText !== undefined
      || input.recurrenceJson !== undefined
      || input.recurrenceSummary !== undefined
      || input.recurrenceUntil !== undefined
    )) {
      patch.isRecurring = false;
      patch.recurrenceText = null;
      patch.recurrenceJson = Prisma.JsonNull;
      patch.recurrenceSummary = null;
      patch.recurrenceUntil = null;
    }

    if (!isSubtask && !isCollaborativeRoot && (input.isRecurring === true || input.recurrenceJson !== undefined) && (input.dueDate === undefined || input.dueDate === null)) {
      const schedule = (input.recurrenceJson && typeof input.recurrenceJson === 'object'
        ? input.recurrenceJson as unknown as RecurrenceSchedule
        : currentTask.recurrenceJson as unknown as RecurrenceSchedule | null);
      patch.dueDate = computeNextRecurringDueDate(schedule ?? {}, new Date());
    }

    // A monitored task never has a conventional deadline, including one inferred
    // from its recurrence schedule. The trigger clock is stored separately.
    if (monitoringWillBeEnabled) {
      patch.dueDate = null;
      patch.telegramNotifiedAt = null;
    }

    const shouldNotifyForeignSubtaskCompletion = Boolean(
      currentTask.parentTaskId
      && currentTask.collaborationId
      && currentTask.userId !== userId
      && currentTask.status !== 'DONE'
      && input.status === 'DONE'
    );

    const finalTask = await prisma.$transaction(async (tx) => {
      // A shared goal lock serializes simultaneous completion of different stages.
      if(currentTask.goalId&&input.status!==undefined)await tx.$queryRaw`SELECT "id" FROM "PlannerGoal" WHERE "id" = ${currentTask.goalId} AND "userId" = ${currentTask.userId} FOR UPDATE`;
      if(requestedStatus!==undefined)await tx.$queryRaw`SELECT "id" FROM "Task" WHERE "id" = ${id} FOR UPDATE`;
      const previousTask = requestedStatus!==undefined ? await tx.task.findUniqueOrThrow({where:{id},select:{status:true}}) : currentTask;
      const previousMember = isCollaborativeRoot && currentTask.collaborationId && requestedStatus!==undefined ? await tx.collaborativeTaskMember.findUniqueOrThrow({where:{collaborationId_userId:{collaborationId:currentTask.collaborationId,userId}}}) : ownMember;
      if (isCollaborativeRoot && currentTask.collaborationId) {
        if(requestedStatus!==undefined){
          if(input.collaborationScope==='all')await tx.collaborativeTaskMember.updateMany({where:{collaborationId:currentTask.collaborationId},data:{statusOverride:requestedStatus}});
          else await tx.collaborativeTaskMember.update({where:{collaborationId_userId:{collaborationId:currentTask.collaborationId,userId}},data:{statusOverride:requestedStatus}});
        }
        await tx.collaborativeTaskMember.update({
          where: { collaborationId_userId: { collaborationId: currentTask.collaborationId, userId } },
          data: {
            ...personalSettingsPatch,
            ...(input.sphereId !== undefined ? { sphereId: input.sphereId } : {})
          }
        });
        if (sharedDueDateChanged || (input.status !== undefined && input.collaborationScope === 'all' && ownStatusChanged)) {
          await tx.collaborativeTaskMember.updateMany({
            where: { collaborationId: currentTask.collaborationId },
            data: { telegramNotifiedAt: null }
          });
        }
      }
      const updatedTask = await tx.task.update({ where: { id }, data: patch });
      if (!currentTask.aiMonitoringEnabled && updatedTask.aiMonitoringEnabled) {
        // Existing children lose their legacy deadlines when monitoring is enabled.
        await tx.task.updateMany({
          where: { parentTaskId: id },
          data: { dueDate: null, telegramNotifiedAt: null }
        });
      }
      if (!currentTask.aiMonitoringEnabled && updatedTask.aiMonitoringEnabled &&
          updatedTask.status !== 'DONE') {
        await enqueueMonitoringIntroduction(tx, updatedTask);
      }
      if (currentTask.aiMonitoringEnabled && (!updatedTask.aiMonitoringEnabled ||
          (updatedTask.status === 'DONE' && !updatedTask.isRecurring))) {
        await tx.taskMonitoringRun.updateMany({
          where: { taskId: id, kind: MONITORING_INTRO_KIND, state: 'scheduled' },
          data: { state: 'cancelled' }
        });
      }
      // Queue AI follow-up only on a genuine user-completed subtask transition.
      // This is an atomic DB event, not an AI call inside a task-save request.
      if (currentTask.parentTaskId && currentTask.status !== 'DONE' &&
          input.status === 'DONE' && context.source !== 'ai_monitoring' && !monitoredParent?.aiMonitoringEnabled) {
        const monitoredParent = await tx.task.findFirst({
          where: {
            id: currentTask.parentTaskId, userId: currentTask.userId,
            aiMonitoringEnabled: true, parentTaskId: null,
            collaborationId: null, taskType: 'TASK', status: { not: 'DONE' }
          }, select: { id: true }
        });
        if (monitoredParent && !currentTask.collaborationId) {
          await tx.taskMonitoringRun.createMany({
            data: [{
              userId: currentTask.userId, taskId: monitoredParent.id,
              sourceTaskId: id,
              eventKey: 'subtask-completed:' + id + ':' + updatedTask.updatedAt.toISOString(),
              kind: 'subtask_completed', state: 'scheduled', dueAt: new Date()
            }],
            skipDuplicates: true
          });
        }
      }
      // Opting out removes only the generic check-in automatically created by
      // monitoring. Named one-time reminders retain their independent meaning.
      if (input.aiMonitoringEnabled === true || input.aiMonitoringEnabled === false) {
        // Remove obsolete deadline-based queue entries, including subtask entries.
        await tx.taskMonitoringRun.updateMany({
          where: { taskId: id, kind: 'overdue', state: 'scheduled' },
          data: { state: 'cancelled' }
        });
      }
      if (input.aiMonitoringEnabled === false) {
        await tx.taskMonitoringTrigger.updateMany({
          where: { taskId: id, state: 'pending', question: MONITORING_FALLBACK_QUESTION },
          data: { state: 'cancelled' }
        });
      }
      // Completing a task cancels all remaining reminders, regardless of mode.
      if (input.status === 'DONE' && !updatedTask.isRecurring) {
        await tx.taskMonitoringTrigger.updateMany({
          where: { taskId: id, state: 'pending' }, data: { state: 'cancelled' }
        });
      }
      let finalTask = updatedTask;
      const statusBefore = previousMember?.statusOverride ?? previousTask.status;
      const statusAfter = requestedStatus ?? statusBefore;
      const ratingDelta = currentTask.taskType==='TASK' && (statusBefore==='DONE') !== (statusAfter==='DONE')
        ? await applyTaskTransitionRating(tx,userId,id,Boolean(currentTask.parentTaskId),statusAfter==='DONE') : null;
      const completedDueDates:(Date|null)[]=[currentTask.dueDate];
      const details = {
        beforeStatus: statusBefore, afterStatus: statusAfter,
        ...(ratingDelta!==null ? {ratingDelta} : {}),
        ...(statusBefore !== statusAfter ? { source: context.source ?? 'internal' } : {}),
        ...(input.title !== undefined && input.title !== currentTask.title ? { beforeTitle: currentTask.title, afterTitle: updatedTask.title } : {}),
        ...(sharedDueDateChanged ? { beforeDueDate: currentTask.dueDate?.toISOString() ?? null, afterDueDate: updatedTask.dueDate?.toISOString() ?? null } : {}),
        ...(input.description !== undefined && input.description !== currentTask.description ? { descriptionChanged: true } : {})
      };
      if (statusBefore !== statusAfter || 'beforeTitle' in details || 'beforeDueDate' in details || 'descriptionChanged' in details) {
        await tx.taskActivityEvent.create({
          data: { taskId: id, actorId: userId, type: statusBefore !== statusAfter ? 'status_changed' : 'details_updated',
            details }
        });
      }
      console.info('[Task] update', { userId, taskId: id, source: context.source ?? 'internal', requestId: context.requestId ?? null, requestedStatus: input.status ?? null, updatedFields: Object.keys(input).filter((key) => input[key as keyof TaskInput] !== undefined), beforeStatus: currentTask.status, afterStatus: updatedTask.status, beforeDueDate: currentTask.dueDate?.toISOString() ?? null, afterDueDate: updatedTask.dueDate?.toISOString() ?? null, parentTaskId: currentTask.parentTaskId });

      if (input.status === 'DONE' && updatedTask.isRecurring && !updatedTask.parentTaskId && !isCollaborativeRoot && !updatedTask.aiMonitoringEnabled) {
        const schedule = updatedTask.recurrenceJson as unknown as RecurrenceSchedule | null;
        const baseline = updatedTask.dueDate ?? new Date();
        const nextDue = computeNextRecurringDueDate(schedule ?? {}, baseline);
        if (nextDue) {
          if(statusBefore!=='DONE'&&updatedTask.taskType==='TASK'&&currentTask.dueDate){
            await tx.taskActivityEvent.create({data:{taskId:id,actorId:userId,type:'recurring_occurrence_completed',
              details:{dueDate:currentTask.dueDate.toISOString()}}});
          }
          finalTask = await tx.task.update({
            where: { id },
            data: { status: 'TODO', dueDate: nextDue, telegramNotifiedAt: null }
          });
        }
      } else if (input.status === 'DONE' && !currentTask.parentTaskId) {
        const autoCompleted = await tx.task.findMany({
          where: { parentTaskId: id, status: { not: 'DONE' } },
          select: { id: true, status: true, title: true, dueDate:true }
        });
        completedDueDates.push(...autoCompleted.map(item=>item.dueDate));
        await tx.task.updateMany({
          where: { parentTaskId: id, status: { not: 'DONE' } },
          data: { status: 'DONE', telegramNotifiedAt: null }
        });
        if (autoCompleted.length) console.info('[Task] children completed with parent', {
          source: context.source ?? 'internal', requestId: context.requestId ?? null,
          userId, parentTaskId: id, count: autoCompleted.length,
          childTaskIds: autoCompleted.map((subtask) => subtask.id)
        });
        if (autoCompleted.length) await tx.taskActivityEvent.createMany({
          data: autoCompleted.map(subtask => ({
            taskId: subtask.id, actorId: userId, type: 'status_changed',
            details: { beforeStatus: subtask.status, afterStatus: 'DONE', automaticallyCompletedWithParent: true, title: subtask.title }
          }))
        });
      }

      if (input.aiMonitoringEnabled !== undefined || input.dueDate !== undefined ||
          input.status !== undefined || input.parentTaskId !== undefined ||
          (currentTask.aiMonitoringEnabled && input.recurrenceJson !== undefined)) {
        if (currentTask.parentTaskId) {
          await rescheduleMonitoringSource(tx, id);
        } else if (currentTask.aiMonitoringEnabled || finalTask.aiMonitoringEnabled) {
          await rescheduleMonitoringTree(tx, id);
        }
      }
      if(finalTask.goalId&&currentTask.status!=='DONE'&&finalTask.status==='DONE'&&input.status==='DONE'){
        await grantCompletedStageGoalRating(tx,finalTask.userId,finalTask.goalId);
      }
      if(currentTask.taskType==='TASK'&&statusBefore!=='DONE'&&statusAfter==='DONE')await grantTaskCompletionRewards(tx,userId,completedDueDates);
      return finalTask;
    });

    if (input.aiMonitoringEnabled !== undefined || input.dueDate !== undefined ||
        input.status !== undefined || input.parentTaskId !== undefined || input.recurrenceJson !== undefined) {
      signalTaskMonitoringWakeup();
    }

    if (shouldNotifyForeignSubtaskCompletion) {
      await notifyCollaborativeSubtaskCompleted({ subtaskId: id, actorUserId: userId });
    }

    if (isCollaborativeRoot && currentTask.collaborationId) {
      const ownSettings = await prisma.collaborativeTaskMember.findUniqueOrThrow({
        where: { collaborationId_userId: { collaborationId: currentTask.collaborationId, userId } }
      });
      return {
        ...finalTask,
        sphereId: ownSettings.sphereId,
        status: ownSettings.statusOverride ?? finalTask.status,
        importance: ownSettings.importance,
        urgency: ownSettings.urgency,
        priorityScore: calcScore(ownSettings.importance, ownSettings.urgency),
        notifyBeforeMinutes: ownSettings.notifyBeforeMinutes,
        aiNotificationsEnabled: ownSettings.aiNotificationsEnabled,
        isRecurring: ownSettings.isRecurring,
        recurrenceText: ownSettings.recurrenceText,
        recurrenceJson: ownSettings.recurrenceJson,
        recurrenceSummary: ownSettings.recurrenceSummary,
        recurrenceUntil: ownSettings.recurrenceUntil
      };
    }
    return finalTask;
  },
  remove: async (id: string, userId: string, scope: 'me' | 'all' = 'me') => {
    const existing = await prisma.task.findFirst({ where: { id, AND: [taskAccessWhere(userId)] }, select: { id: true, userId: true, parentTaskId: true, status: true, dueDate: true } });
    if (!existing) {
      throw new Error('Task not found');
    }
    if (scope === 'all' && existing.userId !== userId) throw new Error('Only collaboration owner can delete for everyone');
    const taskWithCollaboration = await prisma.task.findUnique({ where: { id }, select: { collaborationId: true, parentTaskId: true } });
    if (taskWithCollaboration?.collaborationId && !taskWithCollaboration.parentTaskId && scope !== 'all') {
      await prisma.collaborativeTaskMember.update({ where: { collaborationId_userId: { collaborationId: taskWithCollaboration.collaborationId, userId } }, data: { isHidden: true } });
    } else {
      await prisma.task.delete({ where: { id } });
    }
    if (existing.parentTaskId) {
      await cancelMonitoringSource(prisma, id);
      signalTaskMonitoringWakeup();
    }
    console.info('[Task] remove', { userId, taskId: id, parentTaskId: existing?.parentTaskId ?? null, status: existing?.status ?? null, dueDate: existing?.dueDate?.toISOString() ?? null });
  },
  createShareLink: async (id: string, userId: string) => {
    const task = await prisma.task.findFirstOrThrow({ where: { id, parentTaskId: null, AND: [taskAccessWhere(userId)] } });
    if(task.goalId)throw new TypeError('Сначала отвяжите задачу от личной цели.');
    let collaboration = task.collaborationId ? await prisma.collaborativeTask.findUniqueOrThrow({ where: { id: task.collaborationId } }) : null;
    if (!collaboration) {
      collaboration = await prisma.$transaction(async (tx) => {
        const created = await tx.collaborativeTask.create({ data: { token: createCollaborationInviteToken(), rootTaskId: task.id } });
        await tx.task.updateMany({ where: { OR: [{ id: task.id }, { parentTaskId: task.id }] }, data: { collaborationId: created.id } });
        await tx.collaborativeTaskMember.create({ data: {
          collaborationId: created.id, userId, sphereId: task.sphereId,
          importance: task.importance, urgency: task.urgency,
          notifyBeforeMinutes: task.notifyBeforeMinutes,
          aiNotificationsEnabled: task.aiNotificationsEnabled,
          isRecurring: task.isRecurring,
          recurrenceText: task.recurrenceText,
          recurrenceJson: task.recurrenceJson ?? Prisma.JsonNull,
          recurrenceSummary: task.recurrenceSummary,
          recurrenceUntil: task.recurrenceUntil
        } });
        return created;
      });
    }
    return { token: collaboration.token };
  },
  sharePreview: async (token: string) => {
    const collaboration = await prisma.collaborativeTask.findUniqueOrThrow({ where: { token }, include: { tasks: { where: { parentTaskId: null }, include: { user: { select: { name: true, username: true } }, _count: { select: { subtasks: true } } } } } });
    const task = collaboration.tasks[0];
    return { title: task.title, description: task.description, subtaskCount: task._count.subtasks, ownerName: task.user.name || task.user.username || 'Пользователь' };
  },
  acceptShare: async (token: string, userId: string, sphereId: string | null) => {
    const collaboration = await prisma.collaborativeTask.findUniqueOrThrow({ where: { token }, include: { tasks: { where: { parentTaskId: null }, select: { id: true } } } });
    if (sphereId) await prisma.sphere.findFirstOrThrow({ where: { id: sphereId, userId } });
    const colors = ['#8b5cf6', '#ec4899', '#06b6d4', '#f97316', '#22c55e', '#eab308'];
    return prisma.$transaction(async (tx) => {
      // Serialize accepting this invite with any owner-initiated token revocation.
      // The guarded write must run before adding a member, otherwise an old
      // link read just before rotation could still succeed.
      const currentInvite = await tx.collaborativeTask.updateMany({
        where: { id: collaboration.id, token },
        data: { updatedAt: new Date() }
      });
      if (currentInvite.count !== 1) throw new Error('Share link is no longer valid');

      const memberCount = await tx.collaborativeTaskMember.count({ where: { collaborationId: collaboration.id } });
      await tx.collaborativeTaskMember.upsert({ where: { collaborationId_userId: { collaborationId: collaboration.id, userId } }, create: { collaborationId: collaboration.id, userId, sphereId, color: colors[memberCount % colors.length] }, update: { sphereId, isHidden: false } });
      return { taskId: collaboration.tasks[0].id };
    });
  },
  updateCollaboration: async (id: string, userId: string, color: string) => {
    if (!/^#[0-9a-f]{6}$/i.test(color)) throw new TypeError('Invalid color');
    const task = await prisma.task.findFirstOrThrow({ where: { id, parentTaskId: null, collaboration: { members: { some: { userId } } } }, select: { collaborationId: true } });
    await prisma.collaborativeTaskMember.update({ where: { collaborationId_userId: { collaborationId: task.collaborationId!, userId } }, data: { color } });
    return { color };
  },
  removeCollaborator: async (id: string, ownerId: string, memberUserId: string) => {
    const task = await prisma.task.findFirstOrThrow({
      where: { id, userId: ownerId, parentTaskId: null, collaborationId: { not: null } },
      select: { collaborationId: true }
    });
    if (memberUserId === ownerId) throw new TypeError('Task owner cannot be removed');
    // Removing a person revokes *all* previously copied invite URLs. Existing
    // members remain members; the owner can fetch a fresh invite as before.
    // Do both writes atomically to avoid deleting membership but retaining the
    // old publicly usable invitation after a partial failure.
    await prisma.$transaction(async (tx) => {
      // Lock the collaboration row before touching membership, matching the
      // lock order in acceptShare and avoiding a join-vs-removal deadlock.
      await tx.collaborativeTask.update({
        where: { id: task.collaborationId! },
        data: { token: createCollaborationInviteToken() }
      });
      await tx.collaborativeTaskMember.delete({
        where: { collaborationId_userId: { collaborationId: task.collaborationId!, userId: memberUserId } }
      });
    });
    return { ok: true as const };
  },
  disableCollaboration: async (id: string, userId: string) => {
    const root = await prisma.task.findFirstOrThrow({ where: { id, userId, parentTaskId: null, collaborationId: { not: null } }, include: { subtasks: true, collaboration: { include: { members: true } } } });
    await prisma.$transaction(async (tx) => {
      const ownerMembership = root.collaboration!.members.find((item) => item.userId === userId);
      if (ownerMembership) await tx.task.update({
        where: { id: root.id },
        data: {
          ...(ownerMembership.statusOverride ? { status: ownerMembership.statusOverride } : {}),
          sphereId: ownerMembership.sphereId,
          importance: ownerMembership.importance,
          urgency: ownerMembership.urgency,
          priorityScore: calcScore(ownerMembership.importance, ownerMembership.urgency),
          notifyBeforeMinutes: ownerMembership.notifyBeforeMinutes,
          aiNotificationsEnabled: ownerMembership.aiNotificationsEnabled,
          isRecurring: ownerMembership.isRecurring,
          recurrenceText: ownerMembership.recurrenceText,
          recurrenceJson: ownerMembership.recurrenceJson ?? Prisma.JsonNull,
          recurrenceSummary: ownerMembership.recurrenceSummary,
          recurrenceUntil: ownerMembership.recurrenceUntil,
          telegramNotifiedAt: null
        }
      });
      for (const member of root.collaboration!.members.filter((item) => item.userId !== userId && !item.isHidden)) {
        const clone = await tx.task.create({ data: { title: root.title, description: root.description, userId: member.userId, sphereId: member.sphereId, taskType: root.taskType, location: root.location, importance: member.importance, urgency: member.urgency, priorityScore: calcScore(member.importance, member.urgency), status: member.statusOverride ?? root.status, dueDate: root.dueDate, notifyBeforeMinutes: member.notifyBeforeMinutes, isRecurring: member.isRecurring, recurrenceText: member.recurrenceText, recurrenceJson: member.recurrenceJson ?? Prisma.JsonNull, recurrenceSummary: member.recurrenceSummary, recurrenceUntil: member.recurrenceUntil, aiNotificationsEnabled: member.aiNotificationsEnabled } });
        if (root.subtasks.length) await tx.task.createMany({ data: root.subtasks.map((subtask) => ({ title: subtask.title, description: subtask.description, userId: member.userId, parentTaskId: clone.id, importance: subtask.importance, urgency: subtask.urgency, priorityScore: subtask.priorityScore, status: subtask.status, dueDate: subtask.dueDate, notifyBeforeMinutes: subtask.notifyBeforeMinutes })) });
      }
      await tx.task.updateMany({ where: { collaborationId: root.collaborationId }, data: { collaborationId: null } });
      await tx.collaborativeTask.delete({ where: { id: root.collaborationId! } });
    });
    return { ok: true };
  }
};
