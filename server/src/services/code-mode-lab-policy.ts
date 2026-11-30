// PR1: only audited read handlers and in-memory task/note proposals.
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
  update_note: 'Подготовка правки заметки'
} as const;
export type LabToolName = keyof typeof LAB_TOOL_CATALOG;
export function isCodeModeLabTool(name: string): name is LabToolName {
  return Object.prototype.hasOwnProperty.call(LAB_TOOL_CATALOG, name);
}
export function codeModeLabAccess(userId: string | undefined, enabled: string | undefined, ids: string | undefined) {
  return enabled === 'true' && Boolean(userId && ids?.split(',').some(id => id.trim() === userId));
}
export function parseLabDiscovery(value: unknown): LabToolName[] | null {
  const names = (value as { names?: unknown } | null)?.names;
  if (!Array.isArray(names) || names.length < 1 || names.length > 12 || names.some(n => typeof n !== 'string' || !isCodeModeLabTool(n))) return null;
  return [...new Set(names)] as LabToolName[];
}
