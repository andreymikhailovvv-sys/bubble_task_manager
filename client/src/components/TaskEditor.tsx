import {
  Bold,
  CheckCircle2,
  Check,
  Coins,
  Edit3,
  Heading1,
  Heading2,
  Italic,
  CalendarPlus,
  Loader2,
  Maximize2,
  FileText,
  Paperclip,
  Plus,
  Trash2,
  Underline,
  X,
} from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type RefObject,
} from "react";
import type { ChatAttachmentPayload, Sphere, Task, TaskAttachment } from "../lib/types";
import { DateTimePickerWithApply } from "./DateTimePickerWithApply";
import { TaskMonitoringBadge } from "./TaskMonitoringBadge";
import { AiAttachmentTiles } from "./AiAttachmentTiles";
import { api } from "../lib/api";
import { taskEditorChangedFields, taskEditorEditableSnapshot, mergeRemoteDraftFields, TASK_EDITOR_EDIT_KEYS } from "../lib/taskDraftSync";
import { LinkifiedText } from "./LinkifiedText";
import { TaskDescriptionInput } from "./TaskDescriptionInput";
import { TaskEditorFrame } from "./TaskEditorFrame";
import { ResizableDescriptionSurface } from "./ResizableDescriptionSurface";
import { measureTitleTextareaRows } from "../lib/titleTextareaRows";
import { NotesEditor as TaskNotesEditor } from "./NotesEditor";
import { CustomSelect } from "./CustomSelect";

import { CalendarExportDialog } from "./CalendarExportDialog";
import { buildManualRecurrence, defaultRecurrenceSlots, loadManualRecurrence, recurrenceWeekdays, type RecurrencePeriod, type RecurrenceSlot } from "../lib/recurrenceSchedule";

type Props = {
  task?: Task;
  subtasks?: Task[];
  initialSphereId?: string;
  spheres: Sphere[];
  onSave: (
    payload: Partial<Task>,
    draftSubtasks?: Array<Pick<Task, "title" | "description">>,
    eventAttachments?: ChatAttachmentPayload[],
  ) => Promise<void>;
  onAutoSave?: (payload: Partial<Task>) => Promise<void>;
  onSphereChange?: (sphereId: string | null) => void;
  onGenerateWithAi: (payload: {
    prompt: string;
    sphereId?: string | null;
    autoAssignSphere?: boolean;
    attachments: ChatAttachmentPayload[];
  }) => Promise<void>;
  onDelete?: () => Promise<void>;
  onCancel: () => void;
  onComplete?: () => Promise<void>;
  onPrepareReport?: () => void;
  parentTaskTitle?: string | null;
  monitoringParent?: boolean;
  /** External corporate subtask uses this real personal editor but never personal Task endpoints. */
  externalSubtask?: boolean;
  externalReadOnly?: boolean;
  onOpenParentTask?: () => void;
  defaultAiNotificationsEnabled: boolean;
  editorType?: "task" | "event";
  timelineTasks?: Array<{
    id: string;
    title: string;
    dueDate?: string | null;
    isSubtask?: boolean;
    sphereColor?: string | null;
  }>;
  timeZone?: string;
  inlineTarget?: HTMLElement | null;
  notesInlineTarget?: HTMLElement | null;
};
const MAX_AI_ATTACHMENTS = 8;
const MAX_AI_ATTACHMENT_SIZE = 20 * 1024 * 1024;
const SUPPORTED_AI_FILE_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "text/plain",
]);
const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  txt: "text/plain",
};
const NOTIFY_PRESETS = [
  { value: "null", label: "Не уведомлять" },
  { value: "0", label: "Вовремя" },
  { value: "15", label: "За 15 минут" },
  { value: "30", label: "За 30 мин" },
  { value: "60", label: "За час" },
  { value: "180", label: "За 3 часа" },
] as const;

const IMPORTANCE_STYLES: Record<number, string> = {1:"planner-priority-1",2:"planner-priority-2",3:"planner-priority-3",4:"planner-priority-4",5:"planner-priority-5"};
const SUBTASK_IMPORTANCE_OPTIONS = [
  { level: 1, color: "#38bdf8", label: "Низкая важность" },
  { level: 2, color: "#facc15", label: "Средняя важность" },
  { level: 3, color: "#ef4444", label: "Высокая важность" },
] as const;

type NoteFormat = "h1" | "h2" | "bold" | "underline" | "italic";

type NotesEditorProps = {
  value: string;
  onChange: (value: string) => void;
  onClose: () => void;
};

const NOTE_FORMAT_BUTTONS: Array<{
  format: NoteFormat;
  label: string;
  title: string;
  icon: typeof Bold;
}> = [
  {
    format: "h1",
    label: "H1",
    title: "Заголовок первого порядка",
    icon: Heading1,
  },
  {
    format: "h2",
    label: "H2",
    title: "Заголовок второго порядка",
    icon: Heading2,
  },
  { format: "bold", label: "B", title: "Жирный", icon: Bold },
  { format: "underline", label: "U", title: "Подчёркнутый", icon: Underline },
  { format: "italic", label: "I", title: "Курсив", icon: Italic },
];

function replaceSelection(
  textareaRef: RefObject<HTMLTextAreaElement | null>,
  value: string,
  onChange: (value: string) => void,
  formatter: (selectedText: string) => {
    text: string;
    selectionStart: number;
    selectionEnd: number;
  },
) {
  const textarea = textareaRef.current;
  const start = textarea?.selectionStart ?? value.length;
  const end = textarea?.selectionEnd ?? value.length;
  const selectedText = value.slice(start, end);
  const formatted = formatter(selectedText);
  const nextValue = `${value.slice(0, start)}${formatted.text}${value.slice(end)}`;
  onChange(nextValue);
  window.requestAnimationFrame(() => {
    textarea?.focus();
    textarea?.setSelectionRange(
      start + formatted.selectionStart,
      start + formatted.selectionEnd,
    );
  });
}

function formatHeading(selectedText: string, level: 1 | 2) {
  const marker = level === 1 ? "# " : "## ";
  const text = selectedText || (level === 1 ? "Заголовок" : "Подзаголовок");
  const formattedText = text
    .split("\n")
    .map((line) => `${marker}${line.replace(/^#{1,6}\s+/, "")}`)
    .join("\n");
  return {
    text: formattedText,
    selectionStart: marker.length,
    selectionEnd: formattedText.length,
  };
}

function formatInline(
  selectedText: string,
  prefix: string,
  suffix = prefix,
  placeholder = "текст",
) {
  const text = selectedText || placeholder;
  return {
    text: `${prefix}${text}${suffix}`,
    selectionStart: prefix.length,
    selectionEnd: prefix.length + text.length,
  };
}

function formatDeadlineLeft(date: string) {
  const diff = new Date(date).getTime() - Date.now();
  const abs = Math.abs(diff);
  const days = Math.floor(abs / 86_400_000);
  const hours = Math.floor((abs % 86_400_000) / 3_600_000);
  const minutes = Math.max(1, Math.floor((abs % 3_600_000) / 60_000));
  const parts =
    days > 0
      ? `${days} д ${hours} ч`
      : hours > 0
        ? `${hours} ч ${minutes} мин`
        : `${minutes} мин`;
  return diff >= 0 ? parts : `просрочено на ${parts}`;
}

function NotesEditor({ value, onChange, onClose }: NotesEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const applyFormat = (format: NoteFormat) => {
    const formatters: Record<
      NoteFormat,
      (selectedText: string) => {
        text: string;
        selectionStart: number;
        selectionEnd: number;
      }
    > = {
      h1: (selectedText) => formatHeading(selectedText, 1),
      h2: (selectedText) => formatHeading(selectedText, 2),
      bold: (selectedText) => formatInline(selectedText, "**"),
      underline: (selectedText) => formatInline(selectedText, "<u>", "</u>"),
      italic: (selectedText) => formatInline(selectedText, "_"),
    };
    replaceSelection(textareaRef, value, onChange, formatters[format]);
  };

  return (
    <div
      className="notes-editor-backdrop fixed inset-0 z-[220] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <section
        className="notes-editor-panel flex h-[min(82vh,680px)] w-full max-w-4xl flex-col rounded-3xl border shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="notes-editor-header flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
          <div>
            <h4 className="text-base font-semibold text-primary">Заметки</h4>
            <p className="text-xs text-muted">
              Выделите текст и примените простое форматирование.
            </p>
          </div>
          <button
            type="button"
            className="notes-editor-close rounded-full px-3 py-1.5 text-sm font-semibold"
            onClick={onClose}
          >
            Готово
          </button>
        </div>
        <div className="notes-editor-toolbar flex flex-wrap gap-2 border-b px-4 py-3">
          {NOTE_FORMAT_BUTTONS.map(({ format, label, title, icon: Icon }) => (
            <button
              key={format}
              type="button"
              className="notes-editor-tool inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold"
              title={title}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => applyFormat(format)}
            >
              <Icon size={15} />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <textarea
          ref={textareaRef}
          className="notes-editor-textarea min-h-0 flex-1 resize-none border-0 p-5 text-sm leading-6 outline-none"
          placeholder="Пишите заметки, детали задачи, ссылки и план действий…"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoFocus
        />
      </section>
    </div>
  );
}

export function TaskEditor({
  task,
  subtasks = [],
  initialSphereId,
  spheres,
  onSave,
  onAutoSave,
  onSphereChange,
  onGenerateWithAi,
  onDelete,
  onCancel,
  onComplete,
  onPrepareReport,
  parentTaskTitle,
  monitoringParent = false,
  externalSubtask = false,
  externalReadOnly = false,
  onOpenParentTask,
  defaultAiNotificationsEnabled,
  timelineTasks = [],
  editorType,
  timeZone = "Europe/Moscow",
  inlineTarget,
  notesInlineTarget,
}: Props) {
  const isEditing = Boolean(task?.id);
  const completedTask=task?.status==='DONE'&&(task.taskType??'TASK')==='TASK';
  const isEventEditor = editorType === "event" || task?.taskType === "EVENT";
  const [form, setForm] = useState<Partial<Task>>({
    importance: 3,
    sphereId: initialSphereId ?? null,
  });
  const [notifyPreset, setNotifyPreset] = useState<string>("0");
  const [createMode, setCreateMode] = useState<"manual" | "ai">("manual");
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiSphereSelection, setAiSphereSelection] = useState<string>("auto");
  const [aiPendingFiles, setAiPendingFiles] = useState<File[]>([]);
  const [isGeneratingByAi, setIsGeneratingByAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrenceText, setRecurrenceText] = useState("");
  const [recurrenceLoading, setRecurrenceLoading] = useState(false);
  const [recurrenceMethod, setRecurrenceMethod] = useState<"manual" | "ai">("manual");
  const [recurrencePeriod, setRecurrencePeriod] = useState<RecurrencePeriod>("DAILY");
  const [recurrenceSlots, setRecurrenceSlots] = useState<RecurrenceSlot[]>(defaultRecurrenceSlots);
  const [recurrenceError, setRecurrenceError] = useState<string | null>(null);
  const [recurrenceAiReady, setRecurrenceAiReady] = useState(false);
  const [recurrenceSummary, setRecurrenceSummary] = useState<string | null>(
    null,
  );
  const [recurrenceNextDueLabel, setRecurrenceNextDueLabel] = useState<
    string | null
  >(null);
  const [isNotesEditorOpen, setIsNotesEditorOpen] = useState(false);
  const [draftSubtasks, setDraftSubtasks] = useState<
    Array<Pick<Task, "title" | "description">>
  >([]);
  const [draftSubtaskTitle, setDraftSubtaskTitle] = useState("");
  const [isAddingDraftSubtask, setIsAddingDraftSubtask] = useState(false);
  const [placeSuggestions, setPlaceSuggestions] = useState<string[]>([]);
  const [titleRows, setTitleRows] = useState(1);
  const [isCalendarExportOpen, setIsCalendarExportOpen] = useState(false);
  const [editorAttachments, setEditorAttachments] = useState<TaskAttachment[]>([]);
  const [pendingEventFiles, setPendingEventFiles] = useState<File[]>([]);
  const [isUploadingEditorAttachment, setIsUploadingEditorAttachment] = useState(false);
  const aiAttachmentInputRef = useRef<HTMLInputElement | null>(null);
  const editorAttachmentInputRef = useRef<HTMLInputElement | null>(null);
  const titleInputRef = useRef<HTMLTextAreaElement | null>(null);
  const autosaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autosaveSignatureRef = useRef<string | null>(null);
  const autosaveInFlightRef = useRef<Promise<void> | null>(null);
  const activeEditorTaskIdRef = useRef<string | null>(null);

  useEffect(() => {
    const query = (form.location ?? "").trim();
    if (!isEventEditor || query.length < 3) {
      setPlaceSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => {
      const params = new URLSearchParams({
        format: "jsonv2",
        limit: "5",
        q: query,
        addressdetails: "1",
        namedetails: "1",
      });
      fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          "Accept-Language": navigator.language || "ru",
        },
      })
        .then((response) => (response.ok ? response.json() : []))
        .then((items: Array<{ display_name?: string }>) => {
          setPlaceSuggestions(
            items
              .map((item) => item.display_name)
              .filter((value): value is string => Boolean(value))
              .slice(0, 5),
          );
        })
        .catch(() => {
          if (!controller.signal.aborted) setPlaceSuggestions([]);
        });
    }, 350);
    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [form.location, isEventEditor]);

  useEffect(() => {
    // A task may be changed by AI while this editor is open. Refresh fields
    // that are still clean, but never overwrite a user's unsaved text.
    if (task?.id && activeEditorTaskIdRef.current === task.id && autosaveSignatureRef.current) {
      const baseline = JSON.parse(autosaveSignatureRef.current) as Partial<Task>;
      const remote = taskEditorEditableSnapshot(task);
      if (JSON.stringify(baseline) !== JSON.stringify(remote)) {
        setForm((local) => ({
          ...local,
          ...mergeRemoteDraftFields(baseline, taskEditorEditableSnapshot(local), remote, TASK_EDITOR_EDIT_KEYS)
        }));
        autosaveSignatureRef.current = JSON.stringify(remote);
      }
      return;
    }
    const nextForm: Partial<Task> = task ?? {
      importance: 3,
      sphereId: initialSphereId ?? null,
      status: "TODO",
      notifyBeforeMinutes: 0,
      aiMonitoringEnabled: false,
      aiNotificationsEnabled: false,
      taskType: isEventEditor ? "EVENT" : "TASK",
      location: null,
    };
    setForm(nextForm);
    if (nextForm.notifyBeforeMinutes === null) {
      setNotifyPreset("null");
    } else if ([0, 15, 30, 60, 180].includes(nextForm.notifyBeforeMinutes ?? 0)) {
      setNotifyPreset(String(nextForm.notifyBeforeMinutes ?? 0));
    } else {
      // Preserve non-preset server values until the user explicitly edits them.
      setNotifyPreset("0");
    }
    setCreateMode("manual");
    setAiPrompt("");
    setAiSphereSelection("auto");
    setAiPendingFiles([]);
    setIsGeneratingByAi(false);
    setAiError(null);
    setTitleError(null);
    setIsRecurring(Boolean(nextForm.isRecurring));
    setRecurrenceText(nextForm.recurrenceText ?? "");
    const previousRule = loadManualRecurrence(nextForm.recurrenceJson);
    setRecurrenceMethod(nextForm.isRecurring && !previousRule ? "ai" : "manual");
    setRecurrencePeriod(previousRule?.period ?? "DAILY");
    setRecurrenceSlots(previousRule?.slots ?? defaultRecurrenceSlots());
    setRecurrenceError(null);
    setRecurrenceAiReady(Boolean(nextForm.recurrenceJson));
    setRecurrenceSummary(nextForm.recurrenceSummary ?? null);
    setRecurrenceNextDueLabel(
      nextForm.dueDate
        ? new Date(nextForm.dueDate).toLocaleString("ru-RU")
        : null,
    );
    setIsNotesEditorOpen(false);
    setDraftSubtasks([]);
    setDraftSubtaskTitle("");
    setIsAddingDraftSubtask(false);
    window.requestAnimationFrame(() => {
      const titleInput = titleInputRef.current;
      if (!titleInput) return;
      if (task?.parentTaskId) {
        // Read existing subtasks from the beginning; focus only on user tap.
        titleInput.blur();
        titleInput.scrollTop = 0;
        titleInput.scrollLeft = 0;
        return;
      }
      titleInput.focus();
      titleInput.select();
    });
    activeEditorTaskIdRef.current = task?.id ?? null;
    autosaveSignatureRef.current = task
      ? JSON.stringify(taskEditorEditableSnapshot(task))
      : null;
  }, [task, initialSphereId, defaultAiNotificationsEnabled, isEventEditor]);

  // Serialize targeted PATCH requests so an older, slower autosave cannot
  // arrive after a more recent save and put back the prior description.
  const applyEditorAutosavePatch = async (patch: Partial<Task>) => {
    if (!onAutoSave || Object.keys(patch).length === 0) return;
    const taskIdAtStart = task?.id ?? null;
    const previous = autosaveInFlightRef.current;
    const job = (async () => {
      if (previous) await previous;
      await onAutoSave(patch);
      if (activeEditorTaskIdRef.current !== taskIdAtStart) return;
      const baseline = autosaveSignatureRef.current
        ? JSON.parse(autosaveSignatureRef.current) as Partial<Task>
        : {};
      autosaveSignatureRef.current = JSON.stringify({ ...baseline, ...patch });
    })();
    autosaveInFlightRef.current = job;
    try { await job; }
    finally {
      if (autosaveInFlightRef.current === job) autosaveInFlightRef.current = null;
    }
  };

  useEffect(() => {
    if (completedTask || !isEditing || !task?.id || !onAutoSave || !autosaveSignatureRef.current) return;
    const baseline = JSON.parse(autosaveSignatureRef.current) as Partial<Task>;
    const patch = taskEditorChangedFields(baseline, form);
    if (autosaveTimeoutRef.current) {
      clearTimeout(autosaveTimeoutRef.current);
      autosaveTimeoutRef.current = null;
    }
    if (Object.keys(patch).length === 0) return;
    autosaveTimeoutRef.current = setTimeout(() => {
      void applyEditorAutosavePatch(patch).catch((error) => {
        console.error('[Task] classic editor autosave failed', error);
        setAiError(error instanceof Error ? error.message : 'Не удалось сохранить изменения задачи');
      });
    }, 700);
    return () => {
      if (autosaveTimeoutRef.current) clearTimeout(autosaveTimeoutRef.current);
    };
  }, [form, isEditing, onAutoSave, task?.id,completedTask]);

  const selectedImportance = form.importance ?? 3;
  const isSubtask = Boolean(form.parentTaskId);
  const canShowAiCreateMode = !isEventEditor && !isEditing && !isSubtask;
  const descriptionValue = form.description ?? "";
  const updateDescription = (description: string) =>
    setForm((previous) => ({ ...previous, description }));

  useEffect(() => {
    setEditorAttachments([]);
    if (externalSubtask || !task?.id || (!task.parentTaskId && !isEventEditor)) return;
    let isCancelled = false;
    void api.getTaskAttachments(task.id).then((attachments) => {
      if (!isCancelled) setEditorAttachments(attachments);
    });
    return () => { isCancelled = true; };
  }, [task?.id, task?.parentTaskId, isEventEditor, externalSubtask]);

  useLayoutEffect(() => {
    const textarea = titleInputRef.current;
    if (!textarea) return;
    const updateTitleRows = () => setTitleRows(measureTitleTextareaRows(textarea));
    updateTitleRows();
    window.addEventListener('resize', updateTitleRows);
    return () => window.removeEventListener('resize', updateTitleRows);
  }, [form.title, isSubtask, isEventEditor]);

  const resolveAttachmentMimeType = (file: File): string => {
    const fromBrowser = file.type?.trim();
    if (fromBrowser) return fromBrowser;
    const extension = file.name.split(".").pop()?.toLowerCase();
    if (!extension) return "application/octet-stream";
    return MIME_BY_EXTENSION[extension] ?? "application/octet-stream";
  };

  const fileToAttachmentPayload = async (
    file: File,
  ): Promise<ChatAttachmentPayload> => ({
    name: file.name,
    mimeType: resolveAttachmentMimeType(file),
    contentBase64: await file.arrayBuffer().then((buffer) => {
      const bytes = new Uint8Array(buffer);
      const chunks: string[] = [];
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
      }
      return btoa(chunks.join(""));
    }),
    size: file.size,
  });

  const handleAiFileSelect = (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(event.target.files ?? []);
    event.target.value = "";
    const normalized = selectedFiles.filter(
      (file) =>
        SUPPORTED_AI_FILE_TYPES.has(file.type) ||
        /\.(pdf|docx|xlsx?|png|jpe?g|webp|gif|txt)$/i.test(file.name),
    );
    if (normalized.length === 0) {
      setAiError("Разрешены PDF, DOCX, XLS/XLSX, TXT и изображения.");
      return;
    }
    const oversized = normalized.find(
      (file) => file.size > MAX_AI_ATTACHMENT_SIZE,
    );
    if (oversized) {
      setAiError(`Файл "${oversized.name}" превышает лимит 20MB.`);
      return;
    }
    setAiError(null);
    setAiPendingFiles((prev) => {
      const existing = new Set(prev.map((file) => `${file.name}:${file.size}`));
      const merged = [
        ...prev,
        ...normalized.filter(
          (file) => !existing.has(`${file.name}:${file.size}`),
        ),
      ];
      return merged.slice(0, MAX_AI_ATTACHMENTS);
    });
  };

  const uploadEditorAttachments = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (completedTask || files.length === 0 || (!isSubtask && !isEventEditor)) return;
    const normalized = files.filter((file) => SUPPORTED_AI_FILE_TYPES.has(file.type) || /\.(pdf|docx|xlsx?|png|jpe?g|webp|gif|txt)$/i.test(file.name));
    if (normalized.length !== files.length) { setAiError("Для события или подзадачи можно прикреплять PDF, DOCX, XLS/XLSX, TXT и изображения."); return; }
    const oversized = normalized.find((file) => file.size > MAX_AI_ATTACHMENT_SIZE);
    if (oversized) { setAiError(`Файл "${oversized.name}" превышает лимит 20MB.`); return; }
    if (!task?.id) {
      setPendingEventFiles((previous) => [...previous, ...normalized]);
      setAiError(null);
      return;
    }
    setIsUploadingEditorAttachment(true);
    try {
      for (const file of normalized) await api.createTaskAttachment(task.id, await fileToAttachmentPayload(file));
      setEditorAttachments(await api.getTaskAttachments(task.id));
      setAiError(null);
      // Subtask attachment upload is complete; no disruptive blocking alert.
    } catch (error) {
      setAiError(error instanceof Error ? error.message : "Не удалось загрузить вложение");
    } finally {
      setIsUploadingEditorAttachment(false);
    }
  };

  const removeEditorAttachment = async (attachmentId: string) => {
    if (!task?.id) return;
    await api.deleteTaskAttachment(task.id, attachmentId);
    setEditorAttachments((current) => current.filter((attachment) => attachment.id !== attachmentId));
  };

  const submitAiGenerate = async () => {
    const prompt = aiPrompt.trim();
    if (!prompt) {
      setAiError("Введите описание задачи для ИИ.");
      return;
    }
    try {
      setAiError(null);
      setIsGeneratingByAi(true);
      const attachments = await Promise.all(
        aiPendingFiles.map((file) => fileToAttachmentPayload(file)),
      );
      const autoAssignSphere = aiSphereSelection === "auto";
      const sphereId =
        aiSphereSelection === "none" || aiSphereSelection === "auto"
          ? null
          : aiSphereSelection;
      await onGenerateWithAi({
        prompt,
        sphereId,
        autoAssignSphere,
        attachments,
      });
    } catch (error) {
      setAiError(
        error instanceof Error
          ? error.message
          : "Не удалось сформировать задачу через ИИ",
      );
    } finally {
      setIsGeneratingByAi(false);
    }
  };
  const visibleSubtasks = subtasks
    .filter((subtask) => subtask.status !== "DONE")
    .slice(0, 5);
  const deadlineLabel = (task?.aiMonitoringEnabled || monitoringParent) ? "На усмотрение ИИ" : form.dueDate
    ? `До дедлайна: ${formatDeadlineLeft(form.dueDate)}`
    : "Дедлайн не задан";

  const commitManualRecurrence = (period: RecurrencePeriod, slots: RecurrenceSlot[]) => {
    setRecurrencePeriod(period);
    setRecurrenceSlots(slots);
    try {
      const { schedule, summary } = buildManualRecurrence(period, slots, timeZone);
      setRecurrenceError(null);
      setRecurrenceAiReady(false);
      setRecurrenceSummary(summary);
      setRecurrenceNextDueLabel(null);
      setForm((previous) => ({
        ...previous, isRecurring: true, recurrenceText: summary, recurrenceJson: schedule,
        recurrenceSummary: summary, recurrenceUntil: null, dueDate: null
      }));
    } catch (error) {
      setRecurrenceError(error instanceof Error ? error.message : "Некорректное расписание.");
      // Leave the last saved rule untouched; editing an invalid draft must
      // never cause autosave to erase the persisted schedule.
    }
  };
  const addManualSlot = () => {
    if (recurrencePeriod !== "DAILY" || recurrenceSlots.length >= 31) return;
    const used = new Set(recurrenceSlots.map((slot) => slot.time));
    const last = recurrenceSlots[recurrenceSlots.length - 1]?.time ?? "09:00";
    const [hour, minute] = last.split(":").map(Number);
    const start = (hour * 60 + minute + 60) % 1440;
    let nextTime: string | null = null;
    for (let step = 0; step < 1440; step += 1) {
      const candidate = (start + step) % 1440;
      const proposed = String(Math.floor(candidate / 60)).padStart(2, "0") + ":" + String(candidate % 60).padStart(2, "0");
      if (!used.has(proposed)) { nextTime = proposed; break; }
    }
    if (nextTime) commitManualRecurrence("DAILY", [...recurrenceSlots, { time: nextTime }]);
  };
  const updateManualSlot = (index: number, patch: Partial<RecurrenceSlot>) =>
    commitManualRecurrence("DAILY", recurrenceSlots.map((slot, position) => position === index ? { ...slot, ...patch } : slot));
  const selectRecurrencePeriod = (period: RecurrencePeriod) => {
    if (period === recurrencePeriod) return;
    const sharedTime = recurrenceSlots[0]?.time ?? "09:00";
    if(period==='YEARLY'){commitManualRecurrence(period,[{time:sharedTime,month:1,monthDay:1}]);return;}
    const slots = period === "DAILY"
      ? recurrencePeriod === "DAILY" ? recurrenceSlots : [{ time: sharedTime }]
      : period === "WEEKLY"
        ? [...new Set(recurrencePeriod === "WEEKLY" ? recurrenceSlots.map((slot) => slot.weekday ?? 1) : [1])]
            .sort((a, b) => a - b).map((weekday) => ({ time: sharedTime, weekday }))
        : [...new Set(recurrencePeriod === "MONTHLY" ? recurrenceSlots.map((slot) => slot.monthDay ?? 1) : [1])]
            .sort((a, b) => a - b).map((monthDay) => ({ time: sharedTime, monthDay }));
    commitManualRecurrence(period, slots);
  };
  const toggleManualDay = (day: number) => {
    if (recurrencePeriod === "DAILY") return;
    if(recurrencePeriod==='YEARLY'){commitManualRecurrence('YEARLY',[{time:recurrenceSlots[0]?.time??'09:00',month:recurrenceSlots[0]?.month??1,monthDay:day}]);return;}
    const key = recurrencePeriod === "WEEKLY" ? "weekday" : "monthDay";
    const selected = recurrenceSlots.some((slot) => slot[key] === day);
    if (selected && recurrenceSlots.length === 1) return;
    const time = recurrenceSlots[0]?.time ?? "09:00";
    const slots: RecurrenceSlot[] = selected
      ? recurrenceSlots.filter((slot) => slot[key] !== day)
      : [...recurrenceSlots, { time, [key]: day }];
    commitManualRecurrence(recurrencePeriod, slots.sort((a, b) => (a[key] ?? 0) - (b[key] ?? 0)));
  };
  const updateSharedRecurrenceTime = (time: string) =>
    commitManualRecurrence(recurrencePeriod, recurrenceSlots.map((slot) => ({ ...slot, time })));
  const selectRecurrenceMethod = (method: "manual" | "ai") => {
    if (method === recurrenceMethod) return;
    setRecurrenceMethod(method);
    setRecurrenceError(null);
    if (method === "ai") setRecurrenceAiReady(false);
    if (method === "manual") commitManualRecurrence(recurrencePeriod, recurrenceSlots);
    else {
      setRecurrenceSummary(null);
      setRecurrenceNextDueLabel(null);
      // Keep the existing schedule in an edited task until AI returns a valid replacement.
    }
  };

  const applyRecurrence = async () => {
    if (!isRecurring) return;
    const text = recurrenceText.trim();
    if (!text) { setRecurrenceError("Опишите, когда должна повторяться задача."); return; }
    setRecurrenceError(null);
    setRecurrenceLoading(true);
    try {
      const parsed = await api.parseRecurrence({ text, ...(task?.id ? { taskId: task.id } : {}) });
      setRecurrenceSummary(parsed.summary);
      setRecurrenceNextDueLabel(
        parsed.nextDueDate
          ? new Date(parsed.nextDueDate).toLocaleString("ru-RU")
          : null,
      );
      setForm((p) => ({
        ...p,
        isRecurring: true,
        recurrenceText: text,
        recurrenceJson: parsed.schedule,
        recurrenceSummary: parsed.summary,
        recurrenceUntil: parsed.schedule.until,
        dueDate: parsed.nextDueDate,
      }));
      setRecurrenceAiReady(true);
    } catch (error) {
      setRecurrenceError(error instanceof Error ? error.message : "Не удалось настроить повторение через ИИ.");
    } finally {
      setRecurrenceLoading(false);
    }
  };

  const closeEditor = async () => {
    if(completedTask){onCancel();return;}
    if (autosaveTimeoutRef.current) {
      clearTimeout(autosaveTimeoutRef.current);
      autosaveTimeoutRef.current = null;
    }
    if (isEditing) {
      if (autosaveInFlightRef.current) await autosaveInFlightRef.current;
      const baseline = autosaveSignatureRef.current
        ? JSON.parse(autosaveSignatureRef.current) as Partial<Task>
        : taskEditorEditableSnapshot(task ?? {});
      await onSave(taskEditorChangedFields(baseline, form), draftSubtasks);
      return;
    }
    onCancel();
  };

  const flushEditorAutosave = async () => {
    if (!onAutoSave) return false;
    if (autosaveTimeoutRef.current) {
      clearTimeout(autosaveTimeoutRef.current);
      autosaveTimeoutRef.current = null;
    }
    if (autosaveInFlightRef.current) await autosaveInFlightRef.current;
    const baseline = autosaveSignatureRef.current
      ? JSON.parse(autosaveSignatureRef.current) as Partial<Task>
      : taskEditorEditableSnapshot(task ?? {});
    await applyEditorAutosavePatch(taskEditorChangedFields(baseline, form));
    return true;
  };

  const submitManualSave = async () => {
    if(completedTask){onCancel();return;}
    if (autosaveTimeoutRef.current) { clearTimeout(autosaveTimeoutRef.current); autosaveTimeoutRef.current=null; }
    if (!(form.title ?? "").trim()) {
      setTitleError(
        isEventEditor
          ? "Необходимо ввести название события."
          : "Необходимо ввести название задачи.",
      );
      titleInputRef.current?.focus();
      return;
    }
    if (isRecurring && (recurrenceError || !form.recurrenceJson || (recurrenceMethod === "ai" && !recurrenceAiReady))) { setRecurrenceError("Сначала настройте расписание повторения."); return; }
    setTitleError(null);
    try {
      const eventAttachments = isEventEditor && pendingEventFiles.length
        ? await Promise.all(pendingEventFiles.map((file) => fileToAttachmentPayload(file)))
        : [];
      if (isEditing && autosaveInFlightRef.current) await autosaveInFlightRef.current;
      const baseline = autosaveSignatureRef.current
        ? JSON.parse(autosaveSignatureRef.current) as Partial<Task>
        : taskEditorEditableSnapshot(task ?? {});
      await onSave(isEditing ? taskEditorChangedFields(baseline, form) : form, draftSubtasks, eventAttachments);
    } catch (error) {
      setAiError(error instanceof Error ? error.message : 'Не удалось сохранить событие с вложениями');
    }
  };

  const addDraftSubtask = () => {
    const title = draftSubtaskTitle.trim();
    if (!title) return;
    setDraftSubtasks((prev) => [...prev, { title, description: "" }]);
    setDraftSubtaskTitle("");
    setIsAddingDraftSubtask(false);
  };

  const renderSphereDropdown = () => (
    <CustomSelect
      value={form.sphereId ?? ""}
      onChange={(value) => {
        const nextSphereId = value || null;
        setForm((prev) => ({ ...prev, sphereId: nextSphereId }));
        if (isEditing) onSphereChange?.(nextSphereId);
      }}
      options={[
        { value: "", label: "Без сектора", color: "#7c3aed" },
        ...spheres.map((sphere) => ({ value: sphere.id, label: sphere.name, color: sphere.color })),
      ]}
      ariaLabel="Выбрать сектор"
      className="min-w-0"
      buttonClassName="focus-sector-dropdown-button focused-task-sector-button rounded-full bg-slate-100 text-slate-600"
      menuClassName="task-edit-sector-menu"
      detachedPopup
    />
  );

  return (
    <>
    <TaskEditorFrame completed={completedTask} onClose={() => void closeEditor()} inlineTarget={inlineTarget} showPlanik={!task?.id && !externalSubtask}
      className={`task-edit-shell focused-task-editor-shell relative ${externalSubtask ? "work-subtask-original-editor" : ""} ${externalReadOnly ? "work-subtask-readonly" : ""} ${isEventEditor ? "h-[min(590px,calc(100vh-24px))]" : isSubtask ? (titleRows === 3 ? "h-[min(630px,calc(100dvh-24px))]" : "h-[min(560px,calc(100dvh-24px))]") : "h-[min(760px,calc(100dvh-24px))]"} w-full max-w-3xl overflow-hidden rounded-[2.3rem] border bg-white p-5 shadow-2xl`}>
        <button
          type="button"
          className="focused-task-icon-button focused-task-calendar-like-button absolute right-5 top-3 z-20 inline-flex h-8 w-8 items-center justify-center rounded-full transition"
          onClick={() => void closeEditor()}
          aria-label="Закрыть окно" data-completed-task-allow
        >
          <X size={18} />
        </button>
        {isEditing && task?.id ? <button type="button" className="focused-task-icon-button focused-task-calendar-like-button absolute right-14 top-3 z-20 inline-flex h-8 w-8 items-center justify-center rounded-full transition" onClick={() => setIsCalendarExportOpen(true)} title="Добавить в календарь" aria-label="Добавить задачу в календарь"><CalendarPlus size={17} /></button> : null}
        {isEditing&&!externalReadOnly&&<button type="button" className="success-button absolute right-24 top-3 z-20 inline-flex h-8 w-8 items-center justify-center rounded-full transition" aria-label="Сохранить и закрыть" title="Сохранить и закрыть" data-completed-task-allow onClick={()=>void submitManualSave()}><Check size={18}/></button>}
        <main className="focus-main-card task-edit-card flex h-full min-h-0 flex-col overflow-hidden rounded-[2rem] bg-white p-3">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-500">
            {isEventEditor
              ? isEditing
                ? "Редактирование события"
                : "Новое событие"
              : isSubtask
                ? "Редактирование подзадачи"
                : isEditing
                  ? "Редактирование задачи"
                  : "Новая задача"}
          </p>
          {canShowAiCreateMode ? (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                className={`rounded-full px-3 py-2 text-sm font-semibold ${createMode === "manual" ? "primary-button" : "secondary-button"}`}
                onClick={() => setCreateMode("manual")}
              >
                Вручную
              </button>
              <button
                className={`ai-create-mode-button rounded-full border px-3 py-2 text-sm font-semibold transition ${createMode === "ai" ? "ai-create-mode-button-active" : ""}`}
                onClick={() => setCreateMode("ai")}
              >
                Через ИИ
              </button>
            </div>
          ) : null}
          {createMode === "ai" && canShowAiCreateMode ? (
            <div className="mt-4 flex min-h-0 flex-1 flex-col gap-3">
              <p className="text-xs text-muted">
                Опишите задачу в свободной форме — ИИ сам заполнит название,
                описание, сроки, степень важности и даст подсказки{" "}
                <span className="inline-flex items-center gap-1 text-rose-300">
                  (стоимость 2 <Coins size={11} />)
                </span>
              </p>
              <textarea
                className="form-field min-h-0 flex-1 resize-none rounded-2xl border p-3 text-sm"
                placeholder="Например: нужно подготовить презентацию…"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
              />
              <input
                ref={aiAttachmentInputRef}
                type="file"
                accept=".pdf,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.gif,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,image/png,image/jpeg,image/webp,image/gif"
                multiple
                className="hidden"
                onChange={handleAiFileSelect}
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="secondary-button inline-flex h-9 w-9 items-center justify-center rounded-xl border border-dashed text-primary hover:brightness-110"
                  onClick={() => aiAttachmentInputRef.current?.click()}
                  title="Добавить файл"
                >
                  <Paperclip size={15} />
                </button>
                <AiAttachmentTiles files={aiPendingFiles} onRemove={(file) =>
                  setAiPendingFiles((prev) => prev.filter((item) => item !== file))
                } busy={isGeneratingByAi} />

              </div>
              <CustomSelect
                value={aiSphereSelection}
                onChange={setAiSphereSelection}
                options={[
                  { value: "auto", label: "Автоматически", color: "#0ea5e9" },
                  { value: "none", label: "Без сектора", color: "#7c3aed" },
                  ...spheres.map((sphere) => ({
                    value: sphere.id,
                    label: sphere.name,
                    color: sphere.color,
                  })),
                ]}
                ariaLabel="Выбор сектора для ИИ"
                buttonClassName="focused-task-pill-select"
                menuClassName="task-edit-sector-menu"
                detachedPopup
                popupPlacement="top"
              />
              <div className="flex items-center justify-between gap-2">
                <p className="min-h-4 text-xs text-rose-300">{aiError ?? ""}</p>
                <button
                  className="primary-button rounded-full px-4 py-2 text-sm disabled:opacity-60"
                  onClick={() => void submitAiGenerate()}
                  disabled={isGeneratingByAi}
                >
                  {isGeneratingByAi ? "Формирую…" : "Сформировать задачу"}
                </button>
              </div>
            </div>
          ) : (
            <div
              className={`task-editor-scroll-content invisible-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto pb-4 pr-1 ${
                titleRows === 1 ? "focused-task-single-line-title" : ""
              }`}
            >
              <div className="mt-2 flex items-start justify-between gap-3">
                <textarea
                  ref={titleInputRef}
                  className="task-edit-title-input invisible-scrollbar min-h-[2.8rem] min-w-0 flex-1 resize-none overflow-y-auto border-0 bg-transparent px-0 pb-[0.2rem] pt-0 text-3xl font-bold leading-tight text-slate-950 shadow-none outline-none"
                  placeholder={
                    isEventEditor
                      ? "Введите название события"
                      : "Введите название"
                  }
                  rows={titleRows}
                  value={form.title ?? ""}
                  disabled={externalReadOnly}
                  onChange={(e) => {
                    setTitleError(null);
                    setForm((p) => ({ ...p, title: e.target.value }));
                  }}
                  aria-invalid={Boolean(titleError)}
                />
              </div>
              {titleError ? (
                <p className="mt-1 text-sm font-semibold text-rose-500">
                  {titleError}
                </p>
              ) : null}
              {isEventEditor ? (
                <div className="mt-2">
                  <input
                    className="form-field w-full rounded-2xl border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-300 focus:ring-inset"
                    placeholder="Место события"
                    value={form.location ?? ""}
                    list="event-place-suggestions"
                    autoComplete="street-address"
                    onChange={(e) =>
                      setForm((p) => ({ ...p, location: e.target.value }))
                    }
                  />
                  <datalist id="event-place-suggestions">
                    {placeSuggestions.map((place) => (
                      <option key={place} value={place} />
                    ))}
                  </datalist>
                  <p className="mt-1 text-[11px] text-subtle">
                    Подсказки ищутся через OpenStreetMap.
                  </p>
                </div>
              ) : null}
              <div className="focused-task-deadline-row mt-1 flex items-center gap-2 text-sm font-medium text-violet-500">
                {task?.aiMonitoringEnabled || monitoringParent ? <TaskMonitoringBadge /> : null}
                {task?.aiMonitoringEnabled || monitoringParent ? (
                  <span><span className="text-violet-500">Deadline:</span>{' '}<span className="text-primary">На усмотрение ИИ</span></span>
                ) : <span>{deadlineLabel}</span>}
                {!externalReadOnly && !task?.aiMonitoringEnabled && !monitoringParent ? <DateTimePickerWithApply
                  value={form.dueDate}
                  onChange={(nextValue) =>
                    setForm((p) => ({ ...p, dueDate: nextValue }))
                  }
                  timelineTasks={timelineTasks}
                  iconOnly
                  detachedPopup
                  buttonClassName="focused-task-icon-button"
                /> : null}
              </div>
              <ResizableDescriptionSurface className="focused-task-description-surface mt-3 rounded-2xl bg-slate-50/70 p-3">
                {isEditing && !isSubtask && !isEventEditor ? (
                  <p className="focus-task-description task-edit-description h-full min-h-0 min-w-0 w-full overflow-y-auto whitespace-pre-wrap text-sm leading-6 text-muted">
                    <LinkifiedText text={descriptionValue} fallback="Описание не заполнено." stopPropagationOnLinkClick />
                  </p>
                ) : (
                  <TaskDescriptionInput
                    key={task?.id ?? 'new-task'}
                    richInlineEditing
                    readOnly={externalReadOnly||completedTask}
                    className="subtask-description-inline invisible-scrollbar h-full min-h-0 w-full flex-1 resize-none overflow-y-auto border-0 bg-transparent text-sm leading-6 text-muted outline-none placeholder:text-slate-400"
                    placeholder="Введите описание"
                    value={descriptionValue}
                    onChange={externalReadOnly||completedTask ? () => undefined : updateDescription}
                  />
                )}
              </ResizableDescriptionSurface>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="focused-task-label-button inline-flex min-h-8 items-center justify-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition"
                  onClick={() => setIsNotesEditorOpen(true)}
                  disabled={externalReadOnly}
                  title="Редактировать описание"
                  aria-label="Редактировать описание"
                >
                  <Edit3 size={15} aria-hidden="true" />
                  <span>Редактировать описание</span>
                </button>
                {!externalSubtask&&<button
                  type="button"
                  className="focused-task-icon-button focused-task-calendar-like-button inline-flex h-8 w-8 items-center justify-center rounded-full border transition"
                  onClick={() => (isSubtask || isEventEditor ? editorAttachmentInputRef : aiAttachmentInputRef).current?.click()}
                  disabled={(isSubtask && !task?.id) || isUploadingEditorAttachment}
                  title="Добавить файл"
                >
                  <Paperclip size={15} />
                </button>}
                <AiAttachmentTiles files={isEventEditor ? pendingEventFiles : aiPendingFiles} onRemove={(file) =>
                  isEventEditor ? setPendingEventFiles((prev) => prev.filter((item) => item !== file)) : setAiPendingFiles((prev) => prev.filter((item) => item !== file))
                } busy={isGeneratingByAi} />

                {!externalSubtask && (isSubtask || isEventEditor) && task?.id ? editorAttachments.map((attachment) => (
                  <div key={attachment.id} data-personal-attachment={attachment.id} className="task-attachment-pill inline-flex max-w-[220px] items-center gap-1 rounded-full border px-2 py-1 text-[11px]">
                    <a className="inline-flex min-w-0 items-center gap-1" href={api.getTaskAttachmentDownloadUrl(task!.id, attachment.id)} download={attachment.name}><Paperclip size={11} /><span className="truncate">{attachment.name}</span></a>
                    <button type="button" className="task-attachment-remove rounded-md p-0.5" aria-label={`Удалить ${attachment.name}`} onClick={() => void removeEditorAttachment(attachment.id)}><X size={11} /></button>
                  </div>
                )) : null}
              </div>
              {(isEventEditor || isSubtask) && aiError ? <p role="alert" className="mt-2 text-xs text-rose-500">{aiError}</p> : null}
              <input
                ref={aiAttachmentInputRef}
                type="file"
                accept=".pdf,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.gif,.txt"
                multiple
                className="hidden"
                onChange={handleAiFileSelect}
              />
              <input ref={editorAttachmentInputRef} type="file" accept=".pdf,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.gif,.txt" multiple className="hidden" onChange={uploadEditorAttachments} />
              {isSubtask && parentTaskTitle && onOpenParentTask ? (
                <button
                  type="button"
                  className="main-task-link-button mt-2 inline-flex max-w-full min-w-0 rounded-full border px-3 py-1 text-xs font-semibold transition"
                  onClick={onOpenParentTask}
                >
                  <span className="truncate">
                    Основная задача: {parentTaskTitle}
                  </span>
                </button>
              ) : null}
              {isNotesEditorOpen && !externalReadOnly && !completedTask ? (
                <TaskNotesEditor
                  value={descriptionValue}
                  inlineTarget={notesInlineTarget}
                  onChange={updateDescription}
                  onClose={() => setIsNotesEditorOpen(false)}
                />
              ) : null}
              {!isSubtask ? (
                <div className="task-edit-compact-grid mt-4 grid grid-cols-2 gap-2">
                  {renderSphereDropdown()}
                  <CustomSelect
                    value={notifyPreset}
                    onChange={(value) => {
                      setNotifyPreset(value);
                      setForm((p) => ({
                        ...p,
                        notifyBeforeMinutes:
                          value === "null" ? null : Number(value),
                      }));
                    }}
                    options={NOTIFY_PRESETS}
                    ariaLabel="Уведомлять за"
                    disabled={isRecurring}
                    buttonClassName="focused-task-pill-select"
                    menuClassName="task-edit-notify-menu"
                    detachedPopup
                  />
                </div>
              ) : null}
              {!isEventEditor && !isSubtask ? (
                <div className="mt-3 pt-1">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-violet-500">
                    Важность: {selectedImportance}
                  </p>
                  <div className="importance-choice-group grid grid-cols-5 gap-2">
                    {[1, 2, 3, 4, 5].map((level) => (
                      <button
                        key={level}
                        className={`importance-choice-button task-edit-importance rounded-xl border px-2 py-2 text-sm font-semibold transition ${IMPORTANCE_STYLES[level]} ${selectedImportance === level ? "importance-choice-button-active ring-2" : "opacity-80 hover:opacity-100"}`}
                        disabled={externalReadOnly}
                        onClick={() =>
                          setForm((p) => ({ ...p, importance: level }))
                        }
                      >
                        {level}
                      </button>
                    ))}
                  </div>
                </div>
              ) : !isEventEditor ? (
                <div className="mt-auto pt-4">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-violet-500">
                    Важность: {selectedImportance}
                  </p>
                  <div className="importance-choice-group grid grid-cols-3 gap-2">
                    {SUBTASK_IMPORTANCE_OPTIONS.map(({ level, label }) => (
                      <button
                        key={level}
                        type="button"
                        title={label}
                        className={`importance-choice-button task-edit-importance rounded-xl border px-2 py-2 text-sm font-semibold transition ${IMPORTANCE_STYLES[level===1?1:level===2?3:5]} ${selectedImportance === level ? "importance-choice-button-active ring-2" : "opacity-80 hover:opacity-100"}`}
                        onClick={() =>
                          setForm((p) => ({ ...p, importance: level }))
                        }
                      >
                        {level}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              {!isSubtask ? (
                <div className="task-edit-checkbox-row mt-3 flex flex-wrap gap-3 text-sm">
                  <label data-tour="ai-recurrence" className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={isRecurring}
                      onChange={(e) => {
                        const enabled = e.target.checked;
                        setIsRecurring(enabled);
                        setForm((p) =>
                          enabled
                            ? {
                                ...p,
                                isRecurring: true,
                                recurrenceText:
                                  recurrenceText.trim() ||
                                  p.recurrenceText ||
                                  null,
                              }
                            : {
                                ...p,
                                isRecurring: false,
                                recurrenceText: null,
                                recurrenceJson: null,
                                recurrenceSummary: null,
                                recurrenceUntil: null,
                              },
                        );
                        setRecurrenceError(null);
                        if (enabled && recurrenceMethod === "manual") commitManualRecurrence(recurrencePeriod, recurrenceSlots);
                        if (!enabled) {
                          setRecurrenceSummary(null);
                          setRecurrenceNextDueLabel(null);
                        }
                      }}
                    />
                    повторять
                  </label>

                </div>
              ) : null}
              {isRecurring ? (
                <section className="recurrence-configuration surface-card mt-3 shrink-0 space-y-3 rounded-2xl border p-3 text-xs" aria-label="Расписание постоянной задачи">
                  <div className="grid grid-cols-2 gap-2" role="group" aria-label="Способ настройки расписания">
                    {([["manual", "Вручную"], ["ai", "Через ИИ"]] as const).map(([method, label]) => (
                      <button key={method} type="button" onClick={() => selectRecurrenceMethod(method)}
                        className="recurrence-choice-button rounded-xl border px-3 py-2 text-xs font-semibold transition"
                        aria-pressed={recurrenceMethod === method}>{label}</button>
                    ))}
                  </div>
                  {recurrenceMethod === "manual" ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-4 gap-2" role="group" aria-label="Период повторения">
                        {([["DAILY", "В день"], ["WEEKLY", "В неделю"], ["MONTHLY", "В месяц"], ["YEARLY","В год"]] as const).map(([period, label]) => (
                          <button key={period} type="button" aria-pressed={recurrencePeriod === period}
                            className="recurrence-choice-button rounded-xl border px-2 py-2 text-xs font-semibold transition"
                            onClick={() => selectRecurrencePeriod(period)}>{label}</button>
                        ))}
                      </div>
                      {recurrencePeriod === "DAILY" ? (
                        <div className="recurrence-manual-slots space-y-2" aria-label="Время ежедневных повторений">
                          {recurrenceSlots.map((slot, index) => (
                            <div key={index} className="recurrence-time-row flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2">
                              <label className="flex min-w-0 items-center gap-2 font-medium text-primary">
                                <span>Время уведомления {index + 1}</span>
                              </label>
                              <div className="flex items-center gap-1.5">
                                <input type="time" className="form-field w-[118px] rounded-lg border px-2 py-1 text-sm"
                                  value={slot.time} aria-label={"Время повтора " + (index + 1)}
                                  onChange={(event) => updateManualSlot(index, { time: event.target.value })}/>
                                {recurrenceSlots.length > 1 ? (
                                  <button type="button" className="recurrence-remove-time-button flex h-8 w-8 items-center justify-center rounded-lg border"
                                    aria-label={"Удалить время " + (index + 1)}
                                    onClick={() => commitManualRecurrence("DAILY", recurrenceSlots.filter((_, slotIndex) => slotIndex !== index))}>
                                    <X size={14}/>
                                  </button>
                                ) : null}
                              </div>
                            </div>
                          ))}
                          <button type="button" className="recurrence-add-time-button inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold"
                            disabled={recurrenceSlots.length >= 31} onClick={addManualSlot} aria-label="Добавить время уведомления">
                            <Plus size={14}/> Добавить время
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <label className="recurrence-time-row flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2 font-medium text-primary">
                            Время уведомления
                            <input type="time" className="form-field w-[118px] rounded-lg border px-2 py-1 text-sm"
                              value={recurrenceSlots[0]?.time ?? "09:00"} aria-label="Время еженедельных или ежемесячных повторений"
                              onChange={(event) => updateSharedRecurrenceTime(event.target.value)}/>
                          </label>
                          {recurrencePeriod === "WEEKLY" ? (
                            <>
                              <p className="font-medium text-primary">Выберите дни недели</p>
                              <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Дни недели для повторения">
                                {recurrenceWeekdays.map((day) => (
                                  <button key={day.value} type="button" aria-pressed={recurrenceSlots.some((slot) => slot.weekday === day.value)}
                                    className="recurrence-day-button aspect-square rounded-xl border text-xs font-semibold"
                                    onClick={() => toggleManualDay(day.value)}>{day.label}</button>
                                ))}
                              </div>
                            </>
                          ) : (
                            <>
                              {recurrencePeriod==="YEARLY"&&<label>Месяц <select className="form-field" aria-label="Месяц года" value={recurrenceSlots[0]?.month??1} onChange={e=>commitManualRecurrence("YEARLY",[{...recurrenceSlots[0],month:Number(e.target.value),monthDay:Math.min(recurrenceSlots[0]?.monthDay??1,new Date(Date.UTC(2024,Number(e.target.value),0)).getUTCDate())}])}>{Array.from({length:12},(_,i)=><option key={i} value={i+1}>{new Intl.DateTimeFormat("ru-RU",{month:"long",timeZone:"UTC"}).format(new Date(Date.UTC(2024,i,1)))}</option>)}</select></label>}
                              <p className="font-medium text-primary">Выберите числа месяца</p>
                              <div className="recurrence-month-calendar grid grid-cols-7 gap-1.5 rounded-xl border p-2"
                                role="group" aria-label="Календарь дней месяца">
                                {Array.from({ length: recurrencePeriod==="YEARLY"?new Date(Date.UTC(2024,recurrenceSlots[0]?.month??1,0)).getUTCDate():31 }, (_, i) => i + 1).map((day) => (
                                  <button key={day} type="button" aria-pressed={recurrenceSlots.some((slot) => slot.monthDay === day)}
                                    className="recurrence-day-button aspect-square rounded-lg border text-xs font-semibold"
                                    onClick={() => toggleManualDay(day)} aria-label={"Число месяца " + day}>
                                    {day}
                                  </button>
                                ))}
                              </div>
                              {recurrencePeriod==="MONTHLY"&&<p className="text-[11px] text-muted">Если выбранного числа нет в месяце, повторение будет в последний день: 31 → 30, 28 или 29 февраля.</p>}
                            </>
                          )}
                        </div>
                      )}
                      <p className="text-[11px] text-muted">Время указано для вашего часового пояса. Следующая дата рассчитывается при сохранении.</p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-muted">Опишите, когда должна повторяться {isEventEditor ? "событие" : "задача"}</p>
                      <textarea className="form-field min-h-16 w-full resize-y rounded-xl border p-2 text-sm"
                        placeholder="Например: каждый вторник и четверг в 17:00"
                        value={recurrenceText}
                        onChange={(event) => { setRecurrenceText(event.target.value); setRecurrenceError(null); }}/>
                      <div className="flex flex-wrap items-center gap-2">
                        <button type="button" className="recurrence-send-button rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-60"
                          onClick={() => void applyRecurrence()} disabled={recurrenceLoading}>
                          {recurrenceLoading ? <Loader2 size={14} className="animate-spin"/> : "Сформировать расписание"}
                        </button>
                        <span className="inline-flex items-center gap-1 text-[11px] text-muted"><Coins size={12}/> Списание по фактическим токенам</span>
                      </div>
                    </div>
                  )}
                  {recurrenceError ? <p className="rounded-lg bg-rose-500/10 px-2 py-2 text-xs text-rose-500" role="alert">{recurrenceError}</p> : null}
                  {recurrenceSummary && !recurrenceError ? (
                    <p className="recurrence-summary-text rounded-lg bg-emerald-500/10 px-2 py-1.5 text-xs">
                      {recurrenceSummary}{recurrenceNextDueLabel ? " · Ближайший срок: " + recurrenceNextDueLabel : ""}
                    </p>
                  ) : null}
                </section>
              ) : null}
              {!isEventEditor && !isEditing && !isSubtask ? (
                <div className="focused-task-subtasks task-create-draft-subtasks mt-3 flex shrink-0 flex-col space-y-2 border-t border-violet-100 pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="flex items-center gap-1.5 text-sm font-semibold">
                      Подзадачи
                      <button
                        type="button"
                        className="focused-task-add-subtask-button focused-task-calendar-like-button"
                        onClick={() => {
                          setDraftSubtaskTitle("");
                          setIsAddingDraftSubtask(true);
                        }}
                        title="Добавить подзадачу"
                        aria-label="Добавить подзадачу"
                      >
                        <Plus size={15} />
                      </button>
                    </h4>
                    <span className="text-xs text-subtle">
                      {draftSubtasks.length}
                    </span>
                  </div>
                  {isAddingDraftSubtask ? (
                    <div className="flex items-center gap-2">
                      <input
                        className="form-field min-w-0 flex-1 rounded-lg border px-2 py-1.5 text-xs"
                        placeholder="Название доп задачи"
                        value={draftSubtaskTitle}
                        onChange={(e) => setDraftSubtaskTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addDraftSubtask();
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="primary-button rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                        onClick={addDraftSubtask}
                      >
                        Сохранить
                      </button>
                      <button
                        type="button"
                        className="secondary-button rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                        onClick={() => {
                          setIsAddingDraftSubtask(false);
                          setDraftSubtaskTitle("");
                        }}
                      >
                        Отмена
                      </button>
                    </div>
                  ) : null}
                  {draftSubtasks.length > 0 ? (
                    <ul className="max-h-44 space-y-2 overflow-y-auto pr-1 text-sm">
                      {draftSubtasks.map((subtask, index) => (
                        <li
                          key={`${subtask.title}-${index}`}
                          className="focused-subtask-row flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700"
                        >
                          <input type="checkbox" checked={false} readOnly />
                          <span className="min-w-0 flex-1 truncate">
                            {subtask.title}
                          </span>
                          <button
                            type="button"
                            className="text-slate-400 hover:text-rose-500"
                            onClick={() =>
                              setDraftSubtasks((prev) =>
                                prev.filter(
                                  (_, itemIndex) => itemIndex !== index,
                                ),
                              )
                            }
                            title="Удалить подзадачу"
                          >
                            <X size={12} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-subtle">Пока нет подзадач</p>
                  )}
                </div>
              ) : null}
              {isEditing && !isSubtask && !isEventEditor && onPrepareReport ? (
                <button type="button" className="surface-muted mt-3 flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-primary"
                  onClick={onPrepareReport}><FileText size={15} /> Подготовить отчёт</button>
              ) : null}
              {isEditing && !isSubtask ? (
                <div className="mt-auto flex gap-2 pt-4">
                  <button
                    type="button"
                    className="success-button inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold"
                    data-completed-task-allow onClick={() => onComplete?.()}
                  >
                    <CheckCircle2 size={16} />
                    {completedTask?'Вернуть в работу':'Выполнить'}
                  </button>
                  <button
                    className="danger-button inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold"
                    onClick={() => onDelete?.()}
                  >
                    <Trash2 size={15} />
                    Удалить
                  </button>
                </div>
              ) : null}
              {!isEventEditor && isEditing && !isSubtask ? (
                <div className="mt-4 min-h-0 flex-1">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-primary">Подзадачи</h3>
                    <button
                      type="button"
                      className="task-edit-icon-button"
                      title="Показать все подзадачи"
                    >
                      <Maximize2 size={15} />
                    </button>
                  </div>
                  <ul className="focus-subtask-list mt-3 min-h-0 space-y-2 overflow-y-auto pr-1">
                    {visibleSubtasks.map((subtask) => (
                      <li
                        key={subtask.id}
                        className="focused-subtask-row flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700"
                      >
                        <input type="checkbox" checked={false} readOnly />
                        <span className="min-w-0 flex-1 truncate">
                          {subtask.title}
                        </span>
                      </li>
                    ))}
                    {visibleSubtasks.length === 0 ? (
                      <li className="text-sm text-subtle">
                        Активных подзадач пока нет.
                      </li>
                    ) : null}
                  </ul>
                </div>
              ) : null}
            </div>
          )}
          {!isEditing && (createMode !== "ai" || !canShowAiCreateMode) ? (
            <div className="task-create-save-footer shrink-0 border-t px-1 pb-1 pt-3">
              <button type="button" className="primary-button w-full rounded-xl px-3 py-2.5 text-sm font-semibold"
                onClick={() => void submitManualSave()}>
                {isEventEditor ? "Сохранить событие" : "Сформировать задачу"}
              </button>
            </div>
          ) : null}
          {isEditing && isSubtask ? (
            <div className="task-edit-subtask-footer mt-2 flex shrink-0 gap-2 border-t border-violet-100 pt-3">
              <button
                type="button"
                className="success-button inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold"
                data-completed-task-allow onClick={() => onComplete?.()}
              >
                <CheckCircle2 size={16} />
                {task?.status === 'DONE' ? 'Вернуть в работу' : 'Выполнить'}
              </button>
              <button
                type="button"
                className="danger-button inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold"
                disabled={externalReadOnly}
                onClick={() => onDelete?.()}
              >
                <Trash2 size={15} />
                Удалить
              </button>
            </div>
          ) : null}
        </main>
    </TaskEditorFrame>
    {!externalSubtask && !completedTask && isEditing && task?.id ? <CalendarExportDialog item={{ id: task.id, title: form.title ?? task.title, description: form.description, location: form.location, dueDate: form.dueDate }} isOpen={isCalendarExportOpen} onClose={() => setIsCalendarExportOpen(false)} onSaveBeforeExport={flushEditorAutosave} openExternalUrl={(url) => window.open(url, '_blank', 'noopener,noreferrer')} timeZone={timeZone} timelineTasks={timelineTasks} /> : null}
    </>
  );
}
