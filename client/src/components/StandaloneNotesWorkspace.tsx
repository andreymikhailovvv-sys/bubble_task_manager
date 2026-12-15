import { TestPageWindowPresence } from '../TestPageWindowPresence';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type UIEvent } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, Check, ChevronDown, Maximize2, Plus, Search, Settings2, StickyNote, Tags, Trash2, X } from 'lucide-react';
import { api, type StandaloneNote, type StandaloneNoteGroup } from '../lib/api';
import { noteHtmlToPlainText, noteValueToEditorHtml } from '../lib/notes';
import { NotesEditor } from './NotesEditor';
import { PlanikMascot } from './PlanikMascot';
import { useMascotIdentity } from './MascotPresence';
import { StandaloneNoteGroupManager, noteGroupStyle, simpleNoteGroupColor } from './StandaloneNoteGroupManager';

type Props = { userId: string; requestedNote?: { id: string; serial: number } | null; mode?: 'widget' | 'mobile' | 'inline'; editorOutsideInline?: boolean; onClose?: () => void; onRequestedNoteDismissed?: () => void; mobileSafeAreaTop?: number; mobileSafeAreaBottom?: number; telegramMiniApp?: boolean; compactWidget?: boolean };
const sortNotes = (items: StandaloneNote[]) =>
  [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id));
const titleOf = (note: StandaloneNote) => note.title.trim() || 'Без названия';
const summaryOf = (note: StandaloneNote) => noteHtmlToPlainText(note.content).replace(/\s+/g, ' ').trim();
const getErrorMessage = (error: unknown) => error instanceof Error ? error.message : 'Не удалось сохранить заметку.';

export function StandaloneNotesWorkspace({ userId, requestedNote, mode = 'widget', editorOutsideInline = false, onClose, onRequestedNoteDismissed, mobileSafeAreaTop = 0, mobileSafeAreaBottom = 0, telegramMiniApp = false, compactWidget = false }: Props) {
  const managedMascot = useMascotIdentity();
  const simplePalette=mode==='inline'&&editorOutsideInline;
  const groupStyle=(group:StandaloneNoteGroup)=>noteGroupStyle(simplePalette?simpleNoteGroupColor(group.color,group.id):group.color);
  const [notes, setNotes] = useState<StandaloneNote[]>([]);
  const [groups, setGroups] = useState<StandaloneNoteGroup[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<string>('all');
  // Multi-select is mobile-only: every group, including ungrouped notes, starts visible.
  const [mobileExcludedGroupIds, setMobileExcludedGroupIds] = useState<string[]>([]);
  const [mobileIncludeUngrouped, setMobileIncludeUngrouped] = useState(true);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const mobileFiltersRef = useRef<HTMLDivElement | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [notesFiltersVisible, setNotesFiltersVisible] = useState(true);
  const notesHeaderRef = useRef<HTMLDivElement | null>(null);
  const [notesHeaderHeight, setNotesHeaderHeight] = useState(0);
  const notesLastScrollTopRef = useRef(0);
  const notesScrollIntentRef = useRef(0);
  const notesLastToggleAtRef = useRef(0);
  const handleNotesScroll = (event: UIEvent<HTMLDivElement>) => {
    // Mobile browser notes collapse the same filter strip as Telegram notes.
    // Desktop/widget notes retain their static toolbar.
    if (mode !== 'mobile') return;
    const top = event.currentTarget.scrollTop;
    const delta = top - notesLastScrollTopRef.current;
    notesLastScrollTopRef.current = top;
    if (top <= 12) {
      notesScrollIntentRef.current = 0;
      setNotesFiltersVisible(true);
      return;
    }
    // Collapsing filters changes the scrollable height. Ignore that brief
    // layout adjustment rather than treating it as a reverse swipe.
    if (delta === 0 || performance.now() - notesLastToggleAtRef.current < 160) return;
    const intent = notesScrollIntentRef.current;
    notesScrollIntentRef.current = Math.sign(intent) === Math.sign(delta) ? intent + delta : delta;
    if (notesScrollIntentRef.current > 24) {
      setMobileFiltersOpen(false);
      setNotesFiltersVisible(false);
      notesLastToggleAtRef.current = performance.now();
      notesScrollIntentRef.current = 0;
    } else if (notesScrollIntentRef.current < -16) {
      setNotesFiltersVisible(true);
      notesLastToggleAtRef.current = performance.now();
      notesScrollIntentRef.current = 0;
    }
  };
  const [groupManager, setGroupManager] = useState<'new' | 'manage' | null>(null);
  const [groupCreateForNoteId, setGroupCreateForNoteId] = useState<string | null>(null);
  const [groupPicker, setGroupPicker] = useState<{ noteId: string; top: number; left: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [boardOpen, setBoardOpen] = useState(mode === 'mobile' || mode === 'inline');
  const [inlineMount, setInlineMount] = useState<HTMLDivElement | null>(null);
  const [editing, setEditing] = useState<StandaloneNote | null>(null);
  useEffect(() => {
    if (!telegramMiniApp || !boardOpen) return;
    const header = notesHeaderRef.current;
    if (!header) return;
    const update = () => setNotesHeaderHeight(previous => {
      const next = Math.ceil(header.getBoundingClientRect().height);
      return previous === next ? previous : next;
    });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(header);
    return () => observer.disconnect();
  }, [telegramMiniApp, boardOpen]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!mobileFiltersOpen || mode !== 'mobile') return;
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !mobileFiltersRef.current?.contains(event.target)) {
        setMobileFiltersOpen(false);
      }
    };
    const dismissEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileFiltersOpen(false);
    };
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('keydown', dismissEscape);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('keydown', dismissEscape);
    };
  }, [mode, mobileFiltersOpen]);

  // Only one editor is open at a time. Serialize its writes so slower network
  // responses cannot overwrite a newer version of the same note.
  const draftRef = useRef<StandaloneNote | null>(null);
  const dirtyRef = useRef(false);
  const pendingRef = useRef<Promise<void>>(Promise.resolve());
  const timerRef = useRef<number | null>(null);
  const loadVersion = useRef(0);
  const instanceId = useRef(Symbol('notes workspace'));
  const openVersion = useRef(0);
  const ownerRef = useRef(userId);
  ownerRef.current = userId;
  const emitUpdate = useCallback((note?: StandaloneNote, deletedId?: string) => {
    window.dispatchEvent(new CustomEvent('standalone-notes-saved', { detail: { userId, source: instanceId.current, note, deletedId } }));
  }, [userId]);

  const reload = useCallback(async () => {
    if (!userId) return;
    const version = ++loadVersion.current;
    setLoading(true);
    try {
      const [result, allGroups] = await Promise.all([api.getStandaloneNotes(), api.getStandaloneNoteGroups()]);
      if (version !== loadVersion.current) return;
      const draft = draftRef.current;
      setNotes(sortNotes(draft && dirtyRef.current ? result.map(note => note.id === draft.id ? draft : note) : result));
      // Sectors are the default groups; independent groups follow them.
      setGroups([...allGroups].sort((a, b) => Number(Boolean(b.sphereId)) - Number(Boolean(a.sphereId))));
      setError(null);
    } catch (cause) {
      if (version === loadVersion.current) setError(getErrorMessage(cause));
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    // Clear cached notes immediately when an account changes, even if the
    // next account's API request is still in flight.
    ++loadVersion.current;
    ++openVersion.current;
    setNotes([]);
    setGroups([]);
    setSelectedGroup('all');
    setMobileExcludedGroupIds([]);
    setMobileIncludeUngrouped(true);
    setMobileFiltersOpen(false);
    setSearchQuery('');
    setNotesFiltersVisible(true);
    setGroupManager(null);
    setGroupCreateForNoteId(null);
    setGroupPicker(null);
    setBoardOpen(mode === 'mobile' || mode === 'inline');
    setEditing(null);
    draftRef.current = null;
    dirtyRef.current = false;
    pendingRef.current = Promise.resolve();
    if (!userId) return;
    void reload();
    return () => {
      ++openVersion.current;
      ++loadVersion.current;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [userId, reload, mode]);

  // Refresh when the board is opened: notes may have been created by AI or
  // Telegram since the widget first loaded.
  const previousBoardOpen = useRef(boardOpen);
  useEffect(() => {
    const justOpened = boardOpen && !previousBoardOpen.current;
    previousBoardOpen.current = boardOpen;
    // The account effect already loads on mount. Only refresh on a real reopen.
    if (justOpened && !editing) void reload();
  }, [boardOpen, reload]);

  useEffect(() => {
    const handleAiNoteUpdate = () => {
      if (!editing) void reload();
    };
    window.addEventListener('standalone-notes-updated', handleAiNoteUpdate);
    return () => window.removeEventListener('standalone-notes-updated', handleAiNoteUpdate);
  }, [editing, reload]);

  const saveChanges = useCallback(async () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const draft = draftRef.current;
    if (!draft || !dirtyRef.current) {
      await pendingRef.current;
      return;
    }
    dirtyRef.current = false;
    pendingRef.current = pendingRef.current.catch(() => {}).then(async () => {
      const saved = await api.updateStandaloneNote(draft.id, { title: draft.title, content: draft.content });
      if (ownerRef.current !== userId) return;
      emitUpdate(saved);
      setNotes((current) => sortNotes(current.map((note) => {
        if (note.id !== saved.id) return note;
        return dirtyRef.current && draftRef.current?.id === saved.id
          ? { ...saved, title: draftRef.current.title, content: draftRef.current.content }
          : saved;
      })));
    });
    try {
      await pendingRef.current;
      setError(null);
    } catch (cause) {
      dirtyRef.current = true;
      setError('Изменения не сохранены: ' + getErrorMessage(cause));
      throw cause;
    }
  }, [emitUpdate, userId]);

  useEffect(() => {
    const receive = (event: Event) => {
      const detail = (event as CustomEvent<{ userId: string; source: symbol; note?: StandaloneNote; deletedId?: string }>).detail;
      if (!detail || detail.userId !== userId || detail.source === instanceId.current) return;
      ++loadVersion.current;
      setLoading(false);
      if (detail.deletedId) {
        setNotes(current => current.filter(note => note.id !== detail.deletedId));
        if (draftRef.current?.id === detail.deletedId && !dirtyRef.current) { draftRef.current = null; setEditing(null); }
      } else if (detail.note) {
        const saved = detail.note;
        const active = draftRef.current;
        if (active?.id === saved.id && dirtyRef.current) return;
        setNotes(current => sortNotes([saved, ...current.filter(note => note.id !== saved.id)]));
        if (active?.id === saved.id && !dirtyRef.current) { draftRef.current = { ...saved }; setEditing({ ...saved }); }
      } else { void reload(); }
    };
    window.addEventListener('standalone-notes-saved', receive);
    return () => window.removeEventListener('standalone-notes-saved', receive);
  }, [userId, reload]);

  const changeDraft = (changes: { title?: string; content?: string }) => {
    const draft = draftRef.current;
    if (!draft) return;
    ++loadVersion.current;
    const next = { ...draft, ...changes };
    draftRef.current = next;
    dirtyRef.current = true;
    setEditing(next);
    setNotes((current) => current.map((note) => note.id === next.id ? next : note));
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => { void saveChanges().catch(() => {}); }, 800);
  };

  // A note may be open in the inline pane and the sidebar simultaneously.
  // Flush its pending autosave before fetching/opening a second editor.
  useEffect(() => {
    const flush = (event: Event) => {
      const detail = (event as CustomEvent<{ userId: string; id: string; source: symbol; waits: Promise<void>[] }>).detail;
      if (detail?.userId === userId && detail.source !== instanceId.current && draftRef.current?.id === detail.id) {
        detail.waits.push(saveChanges());
      }
    };
    window.addEventListener('standalone-notes-flush', flush);
    return () => window.removeEventListener('standalone-notes-flush', flush);
  }, [userId, saveChanges]);

  // Changing workspace blocks must not cancel a pending text edit.
  useEffect(() => () => {
    if (ownerRef.current === userId && dirtyRef.current) void saveChanges().catch(() => {});
  }, [userId, saveChanges]);

  const openFreshEditor = useCallback(async (id: string) => {
    const version = ++openVersion.current;
    try {
      await saveChanges();
      const waits: Promise<void>[] = [];
      window.dispatchEvent(new CustomEvent('standalone-notes-flush', { detail: { userId, id, source: instanceId.current, waits } }));
      await Promise.all(waits);
      const result = await api.getStandaloneNotes();
      if (version !== openVersion.current || ownerRef.current !== userId) return;
      const note = result.find(item => item.id === id);
      if (!note) { setError('Заметка не найдена или недоступна.'); return; }
      ++loadVersion.current;
      setLoading(false);
      setNotes(sortNotes(result));
      setBoardOpen(true);
      draftRef.current = { ...note };
      dirtyRef.current = false;
      setEditing({ ...note });
      setError(null);
    } catch (cause) {
      if (version === openVersion.current && ownerRef.current === userId) setError(getErrorMessage(cause));
    }
  }, [userId, saveChanges]);

  const openEditor = (note: StandaloneNote) => { void openFreshEditor(note.id); };
  useEffect(() => {
    if (requestedNote?.id && userId) void openFreshEditor(requestedNote.id);
  }, [requestedNote?.id, requestedNote?.serial, userId, openFreshEditor]);

  const closeEditor = async () => {
    try {
      await saveChanges();
      ++openVersion.current;
      onRequestedNoteDismissed?.();
      draftRef.current = null;
      dirtyRef.current = false;
      setEditing(null);
    } catch {
      // Keep the unsaved editor open so the user can retry.
    }
  };

  const createNote = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const note = await api.createStandaloneNote({ groupId: selectedGroup !== 'all' && selectedGroup !== 'ungrouped' ? selectedGroup : null });
      emitUpdate(note);
      setNotes((current) => sortNotes([note, ...current]));
      setBoardOpen(true);
      openEditor(note);
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setCreating(false);
    }
  };

  const deleteNote = async (note: StandaloneNote) => {
    if (!window.confirm('Удалить заметку «' + titleOf(note) + '»?')) return;
    try {
      await api.deleteStandaloneNote(note.id);
      emitUpdate(undefined, note.id);
      setNotes((current) => current.filter((item) => item.id !== note.id));
      setError(null);
    } catch (cause) {
      setError(getErrorMessage(cause));
    }
  };

  // HTML-to-text conversion may be costly for long formatted notes.
  // Build the index once per notes change, not on every search keystroke.
  const noteSearchIndex = useMemo(() => new Map(notes.map(note => [
    note.id, (note.title + ' ' + noteHtmlToPlainText(note.content))
      .normalize('NFKC').toLocaleLowerCase('ru-RU').replace(/ё/g, 'е')
  ])), [notes]);

  const mobileAllGroupsSelected = mobileIncludeUngrouped &&
    groups.every(group => !mobileExcludedGroupIds.includes(group.id));
  const filteredNotes = useMemo(() => {
    const groupNotes = mode === 'mobile'
      ? notes.filter(note => note.groupId
        ? !mobileExcludedGroupIds.includes(note.groupId)
        : mobileIncludeUngrouped)
      : selectedGroup === 'all' ? notes
        : selectedGroup === 'ungrouped' ? notes.filter(note => !note.groupId)
        : notes.filter(note => note.groupId === selectedGroup);
    const query = searchQuery.normalize('NFKC').toLocaleLowerCase('ru-RU').replace(/ё/g, 'е').trim();
    if (!query) return groupNotes;
    const terms = query.split(/\s+/);
    return groupNotes.filter(note => {
      const searchable = noteSearchIndex.get(note.id) ?? '';
      return terms.every(term => searchable.includes(term));
    });
  }, [notes, selectedGroup, searchQuery, noteSearchIndex, mode, mobileExcludedGroupIds, mobileIncludeUngrouped]);
  const groupFor = (note: StandaloneNote) => groups.find(group => group.id === note.groupId);

  const createGroup = async (data: { name: string; color: string }): Promise<StandaloneNoteGroup> => {
    const created = await api.createStandaloneNoteGroup(data);
    setGroups(current => [...current, created]);
    emitUpdate();
    return created;
  };
  const updateGroup = async (id: string, data: { name: string; color: string }) => {
    const updated = await api.updateStandaloneNoteGroup(id, data);
    setGroups(current => current.map(group => group.id === id ? updated : group));
    emitUpdate();
  };
  const deleteGroup = async (group: StandaloneNoteGroup) => {
    await api.deleteStandaloneNoteGroup(group.id);
    emitUpdate();
    setGroups(current => current.filter(item => item.id !== group.id));
    setMobileExcludedGroupIds(current => current.filter(id => id !== group.id));
    setNotes(current => current.map(note => note.groupId === group.id ? { ...note, groupId: null } : note));
    if (selectedGroup === group.id) setSelectedGroup('all');
    setGroupPicker(null);
  };
  const assignGroup = async (noteId: string, groupId: string | null) => {
    setGroupPicker(null);
    const original = draftRef.current?.id === noteId ? draftRef.current : notes.find(note => note.id === noteId);
    if (!original || original.groupId === groupId) return;
    try {
      // The rich-text editor saves title/content on a debounce. Flush that
      // write first so an older response cannot reset the newly chosen group.
      if (draftRef.current?.id === noteId) await saveChanges();
      setNotes(current => current.map(note => note.id === noteId ? { ...note, groupId } : note));
      if (draftRef.current?.id === noteId) {
        draftRef.current = { ...draftRef.current, groupId };
        setEditing(current => current?.id === noteId ? { ...current, groupId } : current);
      }
      const saved = await api.updateStandaloneNote(noteId, { groupId });
      emitUpdate(saved);
      if (saved.groupId !== groupId) throw new Error('Сервер не подтвердил изменение группы. Обновите страницу и повторите попытку.');
      setNotes(current => sortNotes(current.map(note => note.id === saved.id
        ? { ...note, groupId: saved.groupId, updatedAt: saved.updatedAt } : note)));
      setError(null);
    } catch (cause) {
      setNotes(current => current.map(note => note.id === noteId ? { ...note, groupId: original.groupId } : note));
      if (draftRef.current?.id === noteId) {
        draftRef.current = { ...draftRef.current, groupId: original.groupId };
        setEditing(current => current?.id === noteId ? { ...current, groupId: original.groupId } : current);
      }
      setError('Не удалось присвоить группу: ' + getErrorMessage(cause));
    }
  };
  const startNewGroupForNote = (noteId: string) => {
    setGroupPicker(null);
    setGroupCreateForNoteId(noteId);
    setGroupManager('new');
  };
  const openGroupManager = (mode: 'new' | 'manage') => {
    setGroupCreateForNoteId(null);
    setGroupPicker(null);
    setGroupManager(mode);
  };
  const showGroupPicker = (noteId: string, target: HTMLElement) => {
    const rect = target.getBoundingClientRect();
    const width = Math.min(250, window.innerWidth - 24);
    setGroupPicker({
      noteId, left: Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12)),
      top: rect.bottom + 225 > window.innerHeight ? Math.max(12, rect.top - 225) : rect.bottom + 7
    });
  };

  const pickerNoteGroupId = groupPicker ? notes.find(note => note.id === groupPicker.noteId)?.groupId ?? null : null;
  const closeBoard = () => {
    if (editing) return;
    ++openVersion.current;
    onRequestedNoteDismissed?.();
    setGroupPicker(null);
    setMobileFiltersOpen(false);
    setBoardOpen(false);
    if (mode === 'mobile' || mode === 'inline') onClose?.();
  };

  return (
    <>
      {mode === 'inline' ? <div ref={setInlineMount} className="standalone-notes-inline-mount relative h-full min-h-0 w-full" /> : null}
      {mode === 'widget' ? <section className={`workspace-widget-card standalone-notes-widget ${compactWidget ? 'standalone-notes-widget--embedded' : 'rounded-[1.35rem] border p-4'}`} aria-label="Личные заметки">
        <div className="mb-3 flex items-center justify-between gap-2">
          {compactWidget ? <span className="text-xs text-muted">Последние заметки</span> : <h3 className="flex items-center gap-2 text-base font-bold tracking-[-0.01em]">
            <StickyNote size={17} className="standalone-note-accent shrink-0" />
            Заметки
          </h3>}
          <div className="flex items-center gap-1.5">
            <button type="button" className="standalone-notes-icon-button rounded-lg p-1.5" onClick={() => void createNote()} disabled={creating} aria-label="Создать заметку" title="Новая заметка"><Plus size={16} /></button>
            <button type="button" className="standalone-notes-icon-button rounded-lg p-1.5" onClick={() => setBoardOpen(true)} aria-label="Открыть все заметки" title="Развернуть заметки"><Maximize2 size={15} /></button>
          </div>
        </div>
        {error ? <p role="alert" className="standalone-notes-error mb-2 rounded-lg px-2 py-1.5 text-xs">{error}</p> : null}
        {loading && notes.length === 0 ? <p className="text-xs text-muted">Загружаю заметки…</p> : null}
        {!loading && notes.length === 0 ? (
          <button type="button" onClick={() => void createNote()} className="standalone-notes-empty w-full rounded-xl border p-3 text-left text-xs text-muted">
            Здесь появятся три последние заметки. Нажмите, чтобы создать первую.
          </button>
        ) : null}
        <div className="space-y-2">
          {notes.slice(0, 3).map((note) => (
            <button key={note.id} type="button" onClick={() => { setBoardOpen(true); openEditor(note); }} className="standalone-note-recent block w-full rounded-xl border px-3 py-2.5 text-left">
              <span className="block truncate text-sm font-semibold text-primary">{titleOf(note)}</span>
              <span className="mt-1 block truncate text-xs text-muted">{summaryOf(note) || 'Пустая заметка'}</span>
            </button>
          ))}
        </div>
        {notes.length > 3 ? (
          <button type="button" className="mt-2 text-xs font-semibold standalone-note-accent hover:underline" onClick={() => setBoardOpen(true)}>
            Показать все ({notes.length})
          </button>
        ) : null}
      </section> : null}
      {boardOpen && (mode !== 'inline' || inlineMount) ? createPortal(
        <div className={`standalone-notes-backdrop fixed inset-0 z-[245] flex items-center justify-center p-3 sm:p-6 ${mode === 'mobile' ? 'standalone-notes-mobile' : ''} ${telegramMiniApp ? 'standalone-notes-telegram' : ''}  ${mode === 'inline' ? 'standalone-notes-inline' : ''} ${mode === 'mobile' && !telegramMiniApp ? 'standalone-notes-web-collapsible' : ''}`}
          style={mode === 'mobile' ? ({ '--miniapp-top-inset': `${mobileSafeAreaTop}px`, '--miniapp-bottom-inset': `${mobileSafeAreaBottom}px` } as CSSProperties) : undefined}
          onMouseDown={(event) => {
          if (event.target === event.currentTarget && !editing) closeBoard();
        }}>
          {telegramMiniApp ? <div className="standalone-notes-telegram-brand" aria-label="Планировыч AI">✦ Планировыч AI</div> : null}
          <section className="standalone-notes-board flex h-[min(87dvh,880px)] w-full max-w-6xl flex-col overflow-hidden rounded-3xl border shadow-2xl" role="dialog" aria-modal={mode !== 'inline'} aria-label="Все заметки"
            style={telegramMiniApp ? ({ '--notes-telegram-header-height': `${notesHeaderHeight}px` } as CSSProperties) : undefined}>
            <div ref={notesHeaderRef} className={`standalone-notes-board-header flex flex-col gap-2 border-b p-4 sm:px-6 ${mode === 'mobile' && !notesFiltersVisible ? 'standalone-notes-header-compact' : ''}`}>
              <div className="standalone-notes-header-title-row flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="standalone-note-accent text-xs font-semibold uppercase tracking-widest">Личные записи</p>
                  <h2 className="mt-1 text-xl font-bold text-primary">Мои заметки <span className="text-sm font-normal text-muted">({filteredNotes.length}{(mode === 'mobile' ? !mobileAllGroupsSelected : selectedGroup !== 'all') ? ' из ' + notes.length : ''})</span></h2>
                </div>
                <div className="flex shrink-0 items-center justify-end gap-2">
                  {mode !== 'mobile' ? <button type="button" className="standalone-notes-create inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold" disabled={creating} onClick={() => void createNote()}><Plus size={16} /> Новая заметка</button> : null}
                  <button type="button" className="standalone-notes-icon-button standalone-notes-header-close rounded-xl border p-2" onClick={closeBoard} aria-label="Закрыть список заметок"><X size={18} /></button>
                </div>
              </div>
              
              {mode === 'mobile' ? (
                <div className={`standalone-notes-mobile-controls ${!notesFiltersVisible ? 'standalone-notes-filters-collapsed' : ''}`}>
                  <div className="standalone-notes-mobile-actions">
                    <button type="button" className="standalone-notes-create standalone-notes-mobile-new inline-flex items-center justify-center gap-2"
                      disabled={creating} onClick={() => void createNote()}><Plus size={19} /> Новая заметка</button>
                    <div className="standalone-notes-mobile-filter-anchor" ref={mobileFiltersRef}>
                      <button type="button" className={`standalone-notes-mobile-filter-trigger ${mobileFiltersOpen ? 'is-open' : ''}`}
                        aria-label="Фильтры заметок" aria-haspopup="dialog" aria-controls="standalone-notes-mobile-filter-menu"
                        aria-expanded={mobileFiltersOpen}
                        onClick={() => setMobileFiltersOpen(current => !current)}>
                        <Settings2 size={19} aria-hidden="true" />
                        <span>Фильтры</span>
                      </button>
                      {mobileFiltersOpen ? (
                        <div className="standalone-notes-mobile-filter-menu" id="standalone-notes-mobile-filter-menu"
                          role="dialog" aria-label="Фильтры по группам заметок">
                          <div className="standalone-notes-mobile-filter-heading">Какие заметки показывать</div>
                          <button type="button" className={`standalone-notes-mobile-filter-option standalone-notes-mobile-filter-all ${mobileAllGroupsSelected ? 'is-selected' : ''}`}
                            role="checkbox" aria-checked={mobileAllGroupsSelected}
                            onClick={() => { setMobileExcludedGroupIds([]); setMobileIncludeUngrouped(true); }}>
                            <span className="standalone-notes-mobile-filter-check">{mobileAllGroupsSelected ? <Check size={15} /> : null}</span>
                            <span>Показать все группы</span>
                          </button>
                          <div className="standalone-notes-mobile-filter-list" role="group" aria-label="Выбор групп">
                            <button type="button" className="standalone-notes-mobile-filter-option"
                              role="checkbox" aria-checked={mobileIncludeUngrouped}
                              onClick={() => setMobileIncludeUngrouped(current => !current)}>
                              <span className={`standalone-notes-mobile-filter-check ${mobileIncludeUngrouped ? 'is-checked' : ''}`}>
                                {mobileIncludeUngrouped ? <Check size={15} /> : null}
                              </span>
                              <span className="standalone-notes-filter-group-title">Без группы</span>
                            </button>
                            {groups.map(group => {
                              const selected = !mobileExcludedGroupIds.includes(group.id);
                              return (
                                <button type="button" key={group.id} className="standalone-notes-mobile-filter-option"
                                  role="checkbox" aria-checked={selected}
                                  onClick={() => setMobileExcludedGroupIds(current =>
                                    current.includes(group.id) ? current.filter(id => id !== group.id) : [...current, group.id]
                                  )}>
                                  <span className={`standalone-notes-mobile-filter-check ${selected ? 'is-checked' : ''}`}>
                                    {selected ? <Check size={15} /> : null}
                                  </span>
                                  <span className="standalone-group-color-dot h-2.5 w-2.5 shrink-0 rounded-full"
                                    style={groupStyle(group)} />
                                  <span className="standalone-notes-filter-group-title">{group.name}</span>
                                </button>
                              );
                            })}
                          </div>
                          <div className="standalone-notes-mobile-filter-footer">
                            <button type="button" onClick={() => { setMobileFiltersOpen(false); openGroupManager('new'); }}
                              disabled={groups.length >= 40}><Plus size={17} /> Добавить группу</button>
                            <button type="button" onClick={() => { setMobileFiltersOpen(false); openGroupManager('manage'); }}>
                              <Settings2 size={17} /> Настройки групп
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <label className="standalone-notes-search relative flex w-full min-w-0 shrink-0 items-center overflow-hidden rounded-xl border sm:w-[255px]">
                  <Search size={16} className="ml-3 shrink-0 text-muted" aria-hidden="true" />
                  <input type="search" aria-label="Поиск по названию и содержимому заметок"
                    placeholder="Поиск по заметкам…" value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    className="min-w-0 flex-1 bg-transparent px-2.5 py-2 text-sm outline-none" />
                </label>
                </div>
              ) : (
                <div className="standalone-notes-board-filters flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
                  <nav className="standalone-group-filter flex min-w-0 flex-1 flex-nowrap items-center gap-2 overflow-x-auto pb-1" aria-label="Группы заметок">
                <button type="button" className="standalone-group-chip standalone-group-manage" title="Редактировать группы"
                  aria-label="Редактировать группы" onClick={() => openGroupManager('manage')}><Settings2 size={15} /><span className="sr-only">Управление группами</span></button>
                <button type="button" className={'standalone-group-chip ' + (selectedGroup === 'all' ? 'standalone-group-chip-active' : '')}
                  aria-pressed={selectedGroup === 'all'} onClick={() => setSelectedGroup('all')}>Все <span className="opacity-70">{notes.length}</span></button>
                <button type="button" className={'standalone-group-chip ' + (selectedGroup === 'ungrouped' ? 'standalone-group-chip-active' : '')}
                  aria-pressed={selectedGroup === 'ungrouped'} onClick={() => setSelectedGroup('ungrouped')}>Без группы</button>
                {groups.map(group => (
                  <button type="button" key={group.id} style={groupStyle(group)}
                    className={'standalone-group-chip standalone-group-chip-colored ' + (selectedGroup === group.id ? 'standalone-group-chip-active' : '')}
                    aria-pressed={selectedGroup === group.id} onClick={() => setSelectedGroup(group.id)}>
                    <span className="standalone-group-color-dot h-2.5 w-2.5 shrink-0 rounded-full" />
                    <span className="max-w-36 truncate">{group.name}</span>
                  </button>
                ))}
                <button type="button" className="standalone-group-chip standalone-group-add" title="Добавить группу"
                  aria-label="Добавить группу" onClick={() => openGroupManager('new')} disabled={groups.length >= 40}><Plus size={17} /> Группа</button>
                </nav>
                  <label className="standalone-notes-search relative flex w-full min-w-0 shrink-0 items-center overflow-hidden rounded-xl border sm:w-[255px]">
                  <Search size={16} className="ml-3 shrink-0 text-muted" aria-hidden="true" />
                  <input type="search" aria-label="Поиск по названию и содержимому заметок"
                    placeholder="Поиск по заметкам…" value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    className="min-w-0 flex-1 bg-transparent px-2.5 py-2 text-sm outline-none" />
                </label>
                </div>
              )}
            </div>
            {error ? <p role="alert" className="standalone-notes-error mx-4 mt-3 rounded-lg px-3 py-2 text-sm sm:mx-6">{error}</p> : null}
            <div className="standalone-notes-scroll-area min-h-0 flex-1 overflow-y-auto p-4 sm:p-6" onScroll={handleNotesScroll}>
              {filteredNotes.length === 0 ? (
                <div className="standalone-notes-empty rounded-2xl border p-8 text-center text-muted">
                  <StickyNote className="mx-auto mb-3 opacity-70" size={32} />
                  {searchQuery.trim() ? 'По запросу ничего не найдено. Попробуйте другие слова.' : notes.length ? 'В выбранных группах пока нет заметок.' : 'Пока нет заметок. Создайте первую запись.'}
                </div>
              ) : (
                <div className="standalone-notes-grid grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredNotes.map((note) => (
                    <article key={note.id} className="standalone-note-card group flex min-h-48 flex-col overflow-hidden rounded-2xl border">
                      <button type="button" className="standalone-note-open min-w-0 flex-1 px-4 pb-2 pt-4 text-left" onClick={() => openEditor(note)} aria-label={'Открыть заметку «' + titleOf(note) + '»'}>
                        {groupFor(note) ? (
                          <span className="standalone-group-note-label mt-2 inline-flex max-w-full items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium"
                            style={groupStyle(groupFor(note)!)}>
                            <span className="standalone-group-color-dot h-2 w-2 rounded-full shrink-0"/><span className="truncate">{groupFor(note)!.name}</span>
                          </span>
                        ) : null}
                        <h3 className="break-words text-base font-bold text-primary">{titleOf(note)}</h3>
                        <div className="standalone-note-preview mt-2 max-h-48 overflow-hidden text-sm leading-relaxed text-muted"
                          dangerouslySetInnerHTML={{ __html: noteValueToEditorHtml(note.content) }} />
                        {!note.content.trim() ? <p className="mt-2 text-sm text-subtle">Пустая заметка</p> : null}
                      </button>
                      <div className="standalone-note-card-footer flex items-center justify-between gap-2 border-t px-4 py-2">
                        <time className="standalone-note-updated-at flex min-w-0 items-center gap-1.5 truncate text-[11px] text-muted" dateTime={note.updatedAt}><CalendarDays size={15} aria-hidden="true" />{new Date(note.updatedAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' })}</time>
                        <div className="flex items-center gap-1">
                          <button type="button" className="standalone-notes-icon-button rounded-lg p-1.5" onClick={(event) => showGroupPicker(note.id, event.currentTarget)}
                            aria-label={'Выбрать группу заметки «' + titleOf(note) + '»'} title="Выбрать группу"><Tags size={16} /></button>
                          <button type="button" className="standalone-notes-delete rounded-lg p-1.5" onClick={() => void deleteNote(note)} aria-label={'Удалить заметку «' + titleOf(note) + '»'}><Trash2 size={16} /></button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>
          {mode === 'widget' && !editing && !managedMascot ? (
            <div className="planik-notes-companion" aria-hidden="true">
              <PlanikMascot size="sidekick" />
            </div>
          ) : null}
        </div>, mode === 'inline' ? inlineMount! : document.body) : null}
      {groupPicker ? createPortal(
        <div className={'fixed inset-0 ' + (editing ? 'z-[2147483647]' : 'z-[270]')} onMouseDown={() => setGroupPicker(null)}>
          <div role="dialog" aria-label="Выбрать группу заметки" className="standalone-group-picker fixed w-[min(250px,calc(100vw-24px))] max-h-[min(280px,65vh)] overflow-y-auto rounded-xl border p-2 shadow-2xl"
            style={{ top: groupPicker.top, left: groupPicker.left }} onMouseDown={(event) => event.stopPropagation()}
            onKeyDown={(event) => { if (event.key === 'Escape') setGroupPicker(null); }}>
            <p className="mb-2 px-2 text-xs font-semibold text-muted">Переместить в группу</p>
            <button type="button" className="standalone-group-picker-option flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm" onClick={() => void assignGroup(groupPicker.noteId, null)}>Без группы {pickerNoteGroupId === null ? <Check size={15} className="shrink-0"/> : null}</button>
            {groups.map(group => (
              <button type="button" key={group.id} className="standalone-group-picker-option flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm"
                onClick={() => void assignGroup(groupPicker.noteId, group.id)} style={groupStyle(group)}>
                <span className="standalone-group-color-dot h-3 w-3 shrink-0 rounded-full"/><span className="min-w-0 flex-1 truncate">{group.name}</span>
                {pickerNoteGroupId === group.id ? <Check size={15} className="shrink-0"/> : null}
              </button>
            ))}
            <div className="my-1 border-t" style={{ borderColor: 'var(--panel-border)' }} />
            <button type="button" className="standalone-group-picker-option flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm font-semibold"
              disabled={groups.length >= 40} onClick={() => startNewGroupForNote(groupPicker.noteId)}>
              <Plus size={15} /> Создать новую группу
            </button>
            {groups.length >= 40 ? <p className="p-2 text-xs text-muted">Достигнут лимит 40 групп.</p> : null}
          </div>
        </div>, document.body) : null}
      <TestPageWindowPresence enabled={editorOutsideInline}>{groupManager ? (
        <StandaloneNoteGroupManager simplePalette={simplePalette} key={groupManager + (groupCreateForNoteId ?? '')} groups={groups} startNew={groupManager === 'new'}
          onClose={() => { setGroupManager(null); setGroupCreateForNoteId(null); }}
          onCreate={createGroup} onUpdate={updateGroup} onDelete={deleteGroup}
          onCreated={(created) => {
            if (!groupCreateForNoteId) return;
            const noteId = groupCreateForNoteId;
            setGroupManager(null);
            setGroupCreateForNoteId(null);
            void assignGroup(noteId, created.id);
          }} />
      ) : null}</TestPageWindowPresence>
      <TestPageWindowPresence enabled={editorOutsideInline}>{editing ? (
        <NotesEditor
          inlineTarget={mode === 'inline' && !editorOutsideInline ? inlineMount : undefined}
          showSaveAction={editorOutsideInline}
          key={editing.id}
          telegramSafeTop={telegramMiniApp ? mobileSafeAreaTop : undefined}
          miniAppSheet={telegramMiniApp}
          value={editing.content}
          onChange={(content) => changeDraft({ content })}
          onClose={() => { void closeEditor(); }}
          heading="Редактирование заметки"
          titleEditor={
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                className="standalone-note-title-input min-w-0 flex-[1_1_220px] rounded-xl border px-3 py-2 text-sm font-semibold"
                aria-label="Название заметки"
                placeholder="Название заметки"
                maxLength={160}
                value={editing.title}
                onChange={(event) => changeDraft({ title: event.target.value })}
              />
              <button type="button"
                className="standalone-note-editor-group inline-flex max-w-full shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold"
                style={groupFor(editing) ? groupStyle(groupFor(editing)!) : undefined}
                aria-label="Выбрать группу заметки" title="Выбрать или создать группу"
                onClick={(event) => showGroupPicker(editing.id, event.currentTarget)}>
                {groupFor(editing) ? <span className="standalone-group-color-dot h-2.5 w-2.5 shrink-0 rounded-full"/> : <Tags size={14}/>}
                <span className="max-w-36 truncate">{groupFor(editing)?.name ?? 'Без группы'}</span>
                <ChevronDown size={14}/>
              </button>
            </div>
          }
        />
      ) : null}</TestPageWindowPresence>
    </>
  );
}
