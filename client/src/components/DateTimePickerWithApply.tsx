import { BellRing, CalendarDays, Check, PanelsTopLeft, Ticket, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { calendarInstant, calendarLocalValue } from '../lib/testPageCalendar';

const DEFAULT_TIMELINE_PREVIEW_SCROLL_HOUR = 10;

type Props = {
  value?: string | null;
  title?: string;
  className?: string;
  buttonClassName?: string;
  popupAlign?: 'left' | 'right';
  iconOnly?: boolean;
  dateOnly?: boolean;
  buttonLabel?: string;
  detachedPopup?: boolean;
  popupZIndex?: number;
  detachedOffset?: number;
  onChange: (value: string | null) => void | Promise<void>;
  onOpenChange?: (isOpen: boolean) => void;
  timelineTasks?: Array<{ id: string; title: string; dueDate?: string | null; isSubtask?: boolean; sphereColor?: string | null; taskType?: 'TASK' | 'EVENT' | 'REMINDER' }>;
  openTimelinePreviewSignal?: number;
  timelineTimeZone?: string;
  timelinePreviewOnly?: boolean;
  onTimelinePreviewClose?: () => void;
};

function toLocalParts(value?: string | null, timeZone?: string) {
  if (!value) return { date: '', time: '' };
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return { date: '', time: '' };
  if(timeZone){const civil=calendarLocalValue(value,timeZone);return {date:civil.slice(0,10),time:civil.slice(11)};}
  const local = new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60_000);
  const isoLocal = local.toISOString();
  return {
    date: isoLocal.slice(0, 10),
    time: isoLocal.slice(11, 16)
  };
}

function formatValue(value?: string | null) {
  if (!value) return 'Срок не выбран';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'Срок не выбран';
  return parsed.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function getLocalDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function DateTimePickerWithApply({
  value,
  title = 'Выбрать срок',
  className = '',
  buttonClassName = '',
  popupAlign = 'left',
  iconOnly = false,
  dateOnly = false,
  buttonLabel,
  detachedPopup = false,
  popupZIndex,
  detachedOffset = 10,
  onChange,
  onOpenChange,
  timelineTasks = [],
  openTimelinePreviewSignal, timelineTimeZone, timelinePreviewOnly=false, onTimelinePreviewClose
}: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [draftDate, setDraftDate] = useState('');
  const [draftTime, setDraftTime] = useState('');
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const [detachedPosition, setDetachedPosition] = useState<{ top: number; left: number } | null>(null);
  const [isTimelinePreviewOpen, setIsTimelinePreviewOpen] = useState(false);
  const [timelineError,setTimelineError]=useState('');
  const [previewMonthDate, setPreviewMonthDate] = useState(new Date());
  const [selectedPreviewDate, setSelectedPreviewDate] = useState<Date | null>(null);
  const [previewMode, setPreviewMode] = useState<'month' | 'day'>('month');
  const previewDayScrollRef = useRef<HTMLDivElement | null>(null);

  const formattedValue = useMemo(() => dateOnly ? (value ? new Date(value).toLocaleDateString('ru-RU') : 'Выбрать дату') : formatValue(value), [value,dateOnly]);


  useEffect(() => {
    onOpenChange?.(isOpen);
  }, [isOpen, onOpenChange]);
  useEffect(() => {
    if (!isOpen) {
      setDetachedPosition(null);
    }
  }, [isOpen]);
  useEffect(() => {
    if (!isOpen) return;
    const parts = toLocalParts(value,timelineTimeZone);
    setDraftDate(parts.date);
    setDraftTime(parts.time);
  }, [isOpen, value, timelineTimeZone]);

  useEffect(() => {
    if (openTimelinePreviewSignal === undefined) return;
    const parts = toLocalParts(value,timelineTimeZone);
    const todayKey=timelineTimeZone?calendarLocalValue(new Date().toISOString(),timelineTimeZone).slice(0,10):getLocalDateKey(new Date());
    const baseDate = new Date(`${parts.date||todayKey}T12:00`);
    setDraftDate(parts.date);
    setDraftTime(parts.time);
    setSelectedPreviewDate(baseDate);
    setPreviewMonthDate(baseDate);
    setPreviewMode('month');
    setIsTimelinePreviewOpen(true);
  }, [openTimelinePreviewSignal, value, timelineTimeZone]);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return;
      if (popupRef.current?.contains(event.target as Node)) return;
      setIsOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [isOpen]);

  useLayoutEffect(() => {
    if (!isOpen || !detachedPopup) return;
    const updatePosition = () => {
      const triggerRect = triggerRef.current?.getBoundingClientRect();
      if (!triggerRect) return;
      const popupWidth = 288;
      const popupHeight = dateOnly ? 132 : 220;
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const preferredLeft = popupAlign === 'right'
        ? triggerRect.right - popupWidth
        : triggerRect.left;
      const alignedLeft = detachedPopup && popupAlign === 'right'
        ? Math.min(preferredLeft, triggerRect.left - popupWidth - detachedOffset)
        : preferredLeft;
      const clampedLeft = Math.max(8, Math.min(alignedLeft, viewportWidth - popupWidth - 8));
      const preferredTop = triggerRect.bottom + detachedOffset;
      const shouldOpenUpward = preferredTop + popupHeight > viewportHeight - 8;
      const upwardTop = triggerRect.top - popupHeight - detachedOffset;
      setDetachedPosition({
        top: shouldOpenUpward ? Math.max(8, upwardTop) : Math.max(8, preferredTop),
        left: clampedLeft
      });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [detachedOffset, detachedPopup, isOpen, popupAlign,dateOnly]);

  useEffect(() => {
    if (!isTimelinePreviewOpen) return;
    const appRoot = document.getElementById('root');
    if (!appRoot) return;

    const hadInert = appRoot.hasAttribute('inert');
    const previousAriaHidden = appRoot.getAttribute('aria-hidden');
    if (document.activeElement instanceof HTMLElement && appRoot.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    appRoot.setAttribute('inert', '');
    appRoot.setAttribute('aria-hidden', 'true');
    appRoot.classList.add('app-background-inert');

    return () => {
      if (!hadInert) {
        appRoot.removeAttribute('inert');
      }
      if (previousAriaHidden === null) {
        appRoot.removeAttribute('aria-hidden');
      } else {
        appRoot.setAttribute('aria-hidden', previousAriaHidden);
      }
      appRoot.classList.remove('app-background-inert');
    };
  }, [isTimelinePreviewOpen]);


  useLayoutEffect(() => {
    if (!isTimelinePreviewOpen || previewMode !== 'day') return;
    const scrollContainer = previewDayScrollRef.current;
    if (!scrollContainer) return;

    window.requestAnimationFrame(() => {
      const targetRow = scrollContainer.children.item(DEFAULT_TIMELINE_PREVIEW_SCROLL_HOUR) as HTMLElement | null;
      scrollContainer.scrollTop = targetRow?.offsetTop ?? 0;
    });
  }, [isTimelinePreviewOpen, previewMode, selectedPreviewDate]);

  const popupPositionClass = popupAlign === 'right' ? 'right-0' : 'left-0';
  const today = useMemo(() => timelineTimeZone?new Date(calendarLocalValue(new Date().toISOString(),timelineTimeZone).slice(0,10)+'T12:00'):new Date(), [timelineTimeZone]);
  const monthCells = useMemo(() => {
    const monthStart = new Date(previewMonthDate.getFullYear(), previewMonthDate.getMonth(), 1);
    const monthEnd = new Date(previewMonthDate.getFullYear(), previewMonthDate.getMonth() + 1, 1);
    const monthLastDay = new Date(monthEnd);
    monthLastDay.setDate(monthLastDay.getDate() - 1);

    const start = new Date(monthStart);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));

    const lastWeekStart = new Date(monthLastDay);
    lastWeekStart.setDate(lastWeekStart.getDate() - ((lastWeekStart.getDay() + 6) % 7));
    const end = new Date(lastWeekStart);
    end.setDate(end.getDate() + 7);

    const dates: Date[] = [];
    for (let date = new Date(start); date < end; date.setDate(date.getDate() + 1)) {
      dates.push(new Date(date));
    }
    return dates;
  }, [previewMonthDate]);
  const timelineTasksByDate = useMemo(() => {
    const grouped = new Map<string, typeof timelineTasks>();
    timelineTasks.forEach((task) => {
      if (!task.dueDate) return;
      const date = new Date(task.dueDate);
      if (Number.isNaN(date.getTime())) return;
      const key = timelineTimeZone?calendarLocalValue(task.dueDate,timelineTimeZone).slice(0,10):getLocalDateKey(date);
      const current = grouped.get(key);
      if (current) {
        current.push(task);
      } else {
        grouped.set(key, [task]);
      }
    });
    grouped.forEach((tasks) => tasks.sort((a, b) => new Date(a.dueDate ?? '').getTime() - new Date(b.dueDate ?? '').getTime()));
    return grouped;
  }, [timelineTasks,timelineTimeZone]);
  const selectedDayTasks = useMemo(() => (
    selectedPreviewDate ? timelineTasksByDate.get(getLocalDateKey(selectedPreviewDate)) ?? [] : []
  ), [selectedPreviewDate, timelineTasksByDate]);
  const selectedDayTasksByHour = useMemo(() => {
    const groupedByHour = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      quarters: Array.from({ length: 4 }, (_, quarterIndex) => ({
        minute: quarterIndex * 15,
        tasks: [] as typeof timelineTasks
      }))
    }));
    selectedDayTasks.forEach((task) => {
      if (!task.dueDate) return;
      const date = new Date(task.dueDate);
      if (Number.isNaN(date.getTime())) return;
      const civil=timelineTimeZone?calendarLocalValue(task.dueDate,timelineTimeZone):null;
      const hour=civil?Number(civil.slice(11,13)):date.getHours();
      const minute=civil?Number(civil.slice(14,16)):date.getMinutes();
      const quarterIndex = Math.min(3, Math.floor(minute / 15));
      groupedByHour[hour].quarters[quarterIndex].tasks.push(task);
    });
    return groupedByHour;
  }, [selectedDayTasks,timelineTimeZone]);

  const popupContent = (
    <div
      ref={popupRef}
      className={`date-time-popover z-[190] w-72 rounded-xl border p-3 shadow-2xl ${
        detachedPopup ? 'fixed' : `absolute ${popupPositionClass} mt-2`
      }`}
      style={detachedPopup && detachedPosition ? { top: detachedPosition.top, left: detachedPosition.left, ...(popupZIndex!==undefined?{zIndex:popupZIndex}:{}) } : undefined}
      onClick={(event) => event.stopPropagation()}
    >
      <p className="mb-2 text-xs text-muted">{dateOnly?"Выбор даты":"Выбор даты и времени"}</p>
      <div className="space-y-2">
        <input
          type="date"
          className="form-field w-full rounded border px-2 py-1.5 text-sm"
          value={draftDate}
          onChange={(event) => setDraftDate(event.target.value)}
        />
        {!dateOnly&&<><input
          type="time"
          className="form-field w-full rounded border px-2 py-1.5 text-sm"
          value={draftTime}
          onChange={(event) => {
            const nextTime = event.target.value;
            const previousTime = draftTime;
            setDraftTime(nextTime);
            // Chromium's native two-column time picker stays open after a
            // minute is chosen. Blur only after the minute column changes,
            // not on the first hour click, so the user can finish choosing.
            if (previousTime && nextTime && previousTime.slice(3, 5) !== nextTime.slice(3, 5)) {
              const input = event.currentTarget;
              window.requestAnimationFrame(() => input.blur());
            }
          }}
        />
        <button
          type="button"
          className="timeline-pick-button flex w-full items-center justify-center gap-2 rounded px-2 py-1.5 text-sm font-medium"
          onClick={() => {
            setIsTimelinePreviewOpen(true);
            setSelectedPreviewDate(draftDate ? new Date(`${draftDate}T00:00`) : new Date());
            setPreviewMonthDate(draftDate ? new Date(`${draftDate}T00:00`) : new Date());
            setPreviewMode('month');
          }}
        >
          <PanelsTopLeft size={14} />
          Выбрать в таймлайне
        </button></>}
      </div>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          className="secondary-button flex-1 rounded px-2 py-1.5 text-xs"
          onClick={() => {
            void onChange(null);
            setIsOpen(false);
          }}
        >
          <span className="inline-flex items-center gap-1"><X size={12} /> Очистить</span>
        </button>
        <button
          type="button"
          className="success-button flex-1 rounded px-2 py-1.5 text-xs font-semibold"
          onClick={() => {
            if (!draftDate) {
              void onChange(null);
            } else {
              const nextDate = new Date(`${draftDate}T${dateOnly?'12:00':draftTime || '00:00'}`);
              void onChange(nextDate.toISOString());
            }
            setIsOpen(false);
          }}
        >
          <span className="inline-flex items-center gap-1"><Check size={12} /> Принять</span>
        </button>
      </div>
    </div>
  );

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      {!timelinePreviewOnly&&<button
        ref={triggerRef}
        type="button"
        className={`date-time-trigger flex ${iconOnly ? 'w-auto' : 'w-full'} items-center justify-between gap-2 rounded px-2 py-2 text-sm ${buttonClassName}`}
        title={title}
        aria-label={buttonLabel ?? title}
        onClick={(event) => {
          event.stopPropagation();
          setIsOpen((prev) => {
            const next = !prev;
            if (next && detachedPopup) {
              setDetachedPosition(null);
            }
            return next;
          });
        }}
      >
        {iconOnly ? null : <span className="truncate text-left">{formattedValue}</span>}
        <CalendarDays size={14} className="date-time-trigger-icon shrink-0" />
        {iconOnly && buttonLabel ? <span className="whitespace-nowrap">{buttonLabel}</span> : null}
      </button>}

      {isOpen
        ? (detachedPopup && detachedPosition ? createPortal(popupContent, document.body) : popupContent)
        : null}
      {isTimelinePreviewOpen ? createPortal(
        <div className={"timeline-preview-overlay fixed inset-0 z-[210] flex items-center justify-center p-4 backdrop-blur-sm"+(timelinePreviewOnly?" tp-timeline-preview-overlay":"")} role={timelinePreviewOnly?"dialog":undefined} aria-label={timelinePreviewOnly?"Предпросмотр таймлайна":undefined}>
          <div className={`timeline-preview-panel w-full max-w-4xl overflow-hidden rounded-2xl border p-4 ${previewMode === 'day' ? 'timeline-preview-panel-day flex max-h-[calc(100dvh-2rem)] flex-col' : ''}`}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="timeline-title text-sm font-semibold">Предпросмотр таймлайна ({previewMode === 'month' ? 'месяц' : 'день'})</h3>
              <button type="button" className="secondary-button rounded px-2 py-1 text-xs" onClick={() => {setIsTimelinePreviewOpen(false);onTimelinePreviewClose?.();}}>Закрыть</button>
            </div>
            <div className="mb-2 flex items-center justify-between text-sm">
              <button type="button" className="timeline-nav-button rounded border px-2 py-1" onClick={() => setPreviewMonthDate((p) => new Date(p.getFullYear(), p.getMonth() - 1, 1))}>←</button>
              <p>{previewMonthDate.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })}</p>
              <button type="button" className="timeline-nav-button rounded border px-2 py-1" onClick={() => setPreviewMonthDate((p) => new Date(p.getFullYear(), p.getMonth() + 1, 1))}>→</button>
            </div>
            {previewMode === 'month' ? (
              <div>
                <div className="mb-1 grid grid-cols-7 gap-1">
                  {['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map((day) => (
                    <div key={day} className="px-1 text-xs font-semibold uppercase tracking-wide text-subtle">
                      {day}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1">
                {monthCells.map((date, index) => {
                  const dayTasks = date ? timelineTasksByDate.get(getLocalDateKey(date)) ?? [] : [];
                  const isToday = Boolean(
                    date
                    && date.getFullYear() === today.getFullYear()
                    && date.getMonth() === today.getMonth()
                    && date.getDate() === today.getDate()
                  );
                  return (
                    <button key={`${date?.toISOString() ?? `empty-${index}`}`} type="button" disabled={!date} className={`timeline-preview-month-cell relative min-h-24 rounded border p-1 text-left text-xs ${date ? 'timeline-preview-month-cell-active' : 'timeline-preview-month-cell-empty'} ${isToday ? 'timeline-preview-month-cell-today ring-1 ring-inset' : ''} ${selectedPreviewDate && date && selectedPreviewDate.toDateString() === date.toDateString() ? 'timeline-preview-month-cell-selected' : ''}`} onClick={() => {
                      if (!date) return;
                      setSelectedPreviewDate(date);
                      setPreviewMode('day');
                    }}>
                      {date ? <p className="absolute left-1 top-1">{date.getDate()}</p> : null}
                      <div className="mt-5 space-y-1">
                        {dayTasks.slice(0, 3).map((task) => {
                          const isEvent = task.taskType === 'EVENT';
                          const isReminder = task.taskType === 'REMINDER';
                          return (
                            <div key={task.id} className={`timeline-preview-task-pill truncate rounded px-1 py-0.5 text-[9px] leading-tight ${isReminder ? 'timeline-preview-reminder-pill' : isEvent ? 'timeline-preview-event-pill' : task.isSubtask ? 'timeline-preview-subtask-pill' : 'text-white'}`} style={task.isSubtask ? { borderLeft: `3px solid ${task.sphereColor ?? '#94a3b8'}` } : (isEvent || isReminder) ? undefined : { backgroundColor: task.sphereColor ?? '#334155' }}>
                              {isReminder ? <BellRing size={10} className="mr-1 inline align-[-2px]" /> : isEvent ? <Ticket size={10} className="mr-1 inline align-[-2px]" /> : null}
                              {task.title}
                            </div>
                          );
                        })}
                      </div>
                    </button>
                  );
                })}
                </div>
              </div>
            ) : (
              <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                <div className="mb-2 flex items-center justify-between">
                  <button type="button" className="timeline-nav-button rounded border px-2 py-1 text-xs" onClick={() => setPreviewMode('month')}>← К месяцу</button>
                  <p className="text-xs text-muted">{selectedPreviewDate?.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
                </div>
                {timelineError&&<p role="alert" className="text-sm text-red-500">{timelineError}</p>}
                <div ref={previewDayScrollRef} className="timeline-preview-day-scroll min-h-0 min-w-0 flex-1 space-y-1 overflow-x-hidden overflow-y-auto pr-1">
                  {selectedDayTasksByHour.map(({ hour, quarters }) => (
                    <div key={hour} className="timeline-preview-hour-row flex w-full min-w-0 items-start gap-2 rounded border p-2 text-left">
                      <span className="timeline-today-text w-14 shrink-0 pt-1 text-xs">{`${hour.toString().padStart(2, '0')}:00`}</span>
                      <div className="min-h-6 min-w-0 flex-1 space-y-1">
                        {quarters.map(({ minute, tasks }) => (
                          <button
                            key={`${hour}-${minute}`}
                            type="button"
                            className="timeline-preview-slot flex w-full min-w-0 items-start gap-2 overflow-hidden rounded px-1.5 py-1 text-left transition"
                            onClick={() => {
                              if (!selectedPreviewDate) return;
                              try {
                                const picked = new Date(selectedPreviewDate);
                                picked.setHours(hour, minute, 0, 0);
                                const civil=getLocalDateKey(selectedPreviewDate)+'T'+String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0');
                                const iso=timelineTimeZone?calendarInstant(civil,timelineTimeZone):picked.toISOString();
                                const parts = toLocalParts(iso,timelineTimeZone);
                                setDraftDate(parts.date);setDraftTime(parts.time);setTimelineError('');
                                void onChange(iso);
                                setIsTimelinePreviewOpen(false);setIsOpen(false);
                              }catch(cause){setTimelineError(cause instanceof Error?cause.message:'Не удалось выбрать время');}
                            }}
                          >
                            <span className="timeline-today-text w-10 shrink-0 text-[11px] font-medium">{`:${minute.toString().padStart(2, '0')}`}</span>
                            <div className="min-h-4 min-w-0 flex-1 space-y-1 overflow-hidden">
                              {tasks.length === 0 ? <p className="text-xs text-subtle">Свободно</p> : tasks.map((task) => {
                                const isEvent = task.taskType === 'EVENT';
                          const isReminder = task.taskType === 'REMINDER';
                                return (
                                  <div key={task.id} className={`timeline-preview-task-pill truncate rounded px-1.5 py-0.5 text-[10px] ${isReminder ? 'timeline-preview-reminder-pill' : isEvent ? 'timeline-preview-event-pill' : task.isSubtask ? 'timeline-preview-subtask-pill' : 'text-white'}`} style={task.isSubtask ? { borderLeft: `3px solid ${task.sphereColor ?? '#94a3b8'}` } : (isEvent || isReminder) ? undefined : { backgroundColor: task.sphereColor ?? '#334155' }}>
                                    {isReminder ? <BellRing size={10} className="mr-1 inline align-[-2px]" /> : isEvent ? <Ticket size={10} className="mr-1 inline align-[-2px]" /> : null}
                                    {task.title}
                                  </div>
                                );
                              })}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>, document.body) : null}
    </div>
  );
}
