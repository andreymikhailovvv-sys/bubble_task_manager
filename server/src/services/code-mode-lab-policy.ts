// Audited snapshot reads and in-memory proposals only. Habit tools additionally require snapshot data.
export const LAB_TOOL_CATALOG = {
  search_workspace: 'Поиск задач и заметок вместе',
  search_notes: 'Поиск заметок',
  read_note: 'Чтение найденной заметки',
  search_tasks: 'Поиск задач и подзадач',
  list_tasks: 'Список задач по датам, статусу, сектору',
  get_task: 'Подробности задачи и подзадач',
  list_sectors: 'Список секторов',
  task_action: 'Подготовка одного изменения задачи',
  task_actions: 'Подготовка пакета изменений задач',
  edit_task_description: 'Подготовка правки описания задачи',
  create_note: 'Подготовка создания заметки',
  update_note: 'Подготовка правки заметки',
  list_habits: 'Чтение активных привычек и прогресса',
  create_habit: 'Подготовка новой привычки',
  complete_habit: 'Подготовка отметки привычки на сегодня',
  update_habit: 'Подготовка изменения срока привычки'
} as const;
export type LabToolName = keyof typeof LAB_TOOL_CATALOG;
export const isLabHabitTool = (name: string) => ['list_habits','create_habit','complete_habit','update_habit'].includes(name);
export function isCodeModeLabTool(name: string): name is LabToolName {
  return Object.prototype.hasOwnProperty.call(LAB_TOOL_CATALOG, name);
}
export function codeModeLabAccess(userId: string | undefined, enabled: string | undefined, ids: string | undefined) {
  return enabled === 'true' && Boolean(userId && ids?.split(',').some(id => id.trim() === userId));
}
export function parseLabDiscovery(value: unknown): LabToolName[] | null {
  const names = (value as { names?: unknown } | null)?.names;
  if (!Array.isArray(names) || names.length < 1 || names.length > 16 || names.some(n => typeof n !== 'string' || !isCodeModeLabTool(n))) return null;
  return [...new Set(names)] as LabToolName[];
}
