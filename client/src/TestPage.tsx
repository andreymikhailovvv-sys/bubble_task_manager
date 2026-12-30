import {NutritionMealReminder,mealReminderId} from './components/NutritionMealReminder';
import { connectWorkspaceChanges, listenWorkspaceChanges } from './lib/workspaceChanges';
import { RussianIdButtons } from './components/RussianIdButtons';
import EmailVerificationDialog from './components/EmailVerificationDialog';
import { TestPageGoals } from './TestPageGoals';
import { completedGoalTransitions } from './lib/plannerGoalProgress';
import { SharedTaskIcon, TestPageCollaboration, TestPageInvitation, TestPageSubtaskComments } from './TestPageCollaboration';
import { ModuleSwitcher } from './components/PlannerNavigation';
import ModuleRail from './components/ModuleRail';
import { TestPageCalendarAdd } from './TestPageCalendarAdd';
import { useTestPageModalScroll } from './hooks/useTestPageModalScroll';
import { nextDeadlineAtSameTime, postponeDeadline, overdueLabel, matchesDeadline, BULK_POSTPONE_HELP, type DeadlineFilter, type PostponeOption } from './lib/testPageDeadlines';
import { createPortal } from 'react-dom';
import { TestPageFocusAttachments, focusAttachmentPayload } from './TestPageFocusAttachments';
import { TestPageAttachmentPopover } from './TestPageAttachmentPopover';
import { TestPageWindowPresence } from './TestPageWindowPresence';
import { SubscriptionLimitPanel, SubscriptionWeeklyRing, PLAN_BADGES, subscriptionPlanFeatures, isWardrobeFeature } from './components/SubscriptionLimitPanel';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent as ReactMouseEvent, type CSSProperties } from 'react';
import {
  ArrowRight, BookOpenText, Check, CheckCircle2, ChevronRight, CircleHelp,
  Coins, FolderKanban, LayoutDashboard, ListTodo, Loader2, LogIn, Menu,
  Clock3, ChevronDown, ChevronUp, Plus, Search, Settings, Settings2, SlidersHorizontal, Sparkles, Trash2,
  TrendingUp, UserPlus, MessageCircle, Pencil, Target, Sun, Moon, X
} from 'lucide-react';
import { api, type CreditPack, type CurrentUser, type CreditUsageStatistics, type SubscriptionLinks, type SubscriptionPlan } from './lib/api';
import { registerVisiblePlannerWorkspace, showBrowserSystemNotification, isWebSystemNotification } from './lib/browser-system-notifications';
import type { ChatAttachmentPayload, ChatMessage, Sphere, Task } from './lib/types';
import { TaskEditor } from './components/TaskEditor';
import { SectorEditor } from './components/SectorEditor';
import { FocusedTaskWindowFrame } from './components/FocusedTaskWindowFrame';
import { StandaloneNotesWorkspace } from './components/StandaloneNotesWorkspace';
import { PlanikMascot } from './components/PlanikMascot';
import { PlanikReplySpeech } from './components/PlanikReplySpeech';
import { useRatingCelebration } from './hooks/useRatingCelebration';
import { useSimpleFocusSession, SimpleFocusTimer, ExitWarning, type FocusWarning } from './TestPageFocusTimer';
import { Timer } from 'lucide-react';
import { useMascotWardrobe, MascotWardrobeDialog, MascotWardrobeTrigger } from './components/MascotWardrobe';
import { CustomSelect } from './components/CustomSelect';
import { TaskDescriptionInput } from './components/TaskDescriptionInput';
import { ResizableDescriptionSurface } from './components/ResizableDescriptionSurface';
import { TestPageTaskDialog } from './TestPageTaskDialog';
import { TestPageSubtaskFocus } from './TestPageSubtaskFocus';
import { TestPageHabits } from './TestPageHabits';
import { TestPageRating } from './TestPageRating';
import { inheritedOverdueByParent, effectiveTaskDue, inheritedOverdueLabel, type TaskFilterState, defaultTaskFilters, taskFilterCount, matchesTaskFilters, compareTaskImportance } from './lib/simpleTaskFilters';
import { TestPageLocalDetails } from './TestPageLocalDetails';
import { TestPageCalendar, type CalendarCreateKind } from './TestPageCalendar';
import { TestPageEventDialog } from './TestPageEventDialog';
import { TestPageDeadlineDialog } from './TestPageDeadlineDialog';
import { TestPageAchievements, usePlannerAchievementProgress } from './TestPageAchievements';
import { calendarKey } from './lib/testPageCalendar';
import { CalendarDays, Repeat } from 'lucide-react';
import { TestPageIntegrationsDialog } from './TestPageIntegrationsDialog';
import { NotesEditor } from './components/NotesEditor';
import { useCreditPurchase } from './lib/useCreditPurchase';
import { useSubscriptionPurchase } from './lib/useSubscriptionPurchase';
import { WorkspaceGlobalSearch } from './components/WorkspaceGlobalSearch';
import { matchesWorkspaceText } from './lib/workspaceSearch';
import { TestPageChat } from './TestPageChat';
import { TestPageSettings } from './TestPageSettings';
import { CreditUsageStats } from './components/CreditUsageStats';
import { loadThemePreference, resolveThemeMode, type ThemePreference } from './lib/autoTheme';
import { dueDateTimestamp, newestFocusSubtaskFirst, urgentFocusSubtaskFirst } from './lib/focusSubtaskSort';
import { completionItems, completionProgress, type CompletionProgress } from './lib/completionStatistics';
import { parentCompletionCandidate } from './lib/testPageCompletion';
import './TestPage.css';

type Section = 'overview' | 'tasks' | 'goals' | 'calendar' | 'sectors' | 'notes';
type AuthMode = 'login' | 'register';
// Retain the former full-size task chat for possible future reuse.
const USE_LEGACY_TASK_CHAT: boolean = false;
const TASK_CONTEXT_INTRO_MS = 2500;
const navigation = [
  { key: 'overview', title: 'Обзор', icon: LayoutDashboard },
  { key: 'tasks', title: 'Задачи', icon: ListTodo },
  { key: 'calendar', title: 'Календарь', icon: CalendarDays },
  { key: 'goals', title: 'Цели', icon: Target },
  { key: 'sectors', title: 'Сектора', icon: FolderKanban },
  { key: 'notes', title: 'Заметки', icon: BookOpenText }
] as const;

type SystemNotice={id:string;eventKey?:string;taskId?:string|null;content:string;readAt?:string|null;createdAt:string};
const isTask = (task: Task) => !task.taskType || task.taskType === 'TASK';
const isDone = (task: Task) => task.status === 'DONE';
const asDateKey = (value: string, timeZone: string) => {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(new Date(value)).reduce((parts, part) => ({ ...parts, [part.type]: part.value }), {} as Record<string, string>);
  } catch { return null; }
};
const keyOf = (value: string, timeZone: string) => {
  const date = asDateKey(value, timeZone);
  return date ? [date.year, date.month, date.day].join('-') : '';
};
const dateLabel = (value: string | null | undefined, timeZone: string) => {
  if (!value) return 'Без срока';
  try { return new Date(value).toLocaleDateString('ru-RU', { timeZone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
  catch { return 'Без срока'; }
};
const percent = (completed: number, total: number) => total ? Math.round(completed * 100 / total) : 0;
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Не удалось выполнить операцию.';
const sortByDate = (a: Task, b: Task) => (a.dueDate ? Date.parse(a.dueDate) : Infinity) - (b.dueDate ? Date.parse(b.dueDate) : Infinity);
const isOverdue = (task: Task) => !isDone(task) && !!task.dueDate && Number.isFinite(Date.parse(task.dueDate)) && Date.parse(task.dueDate) < Date.now();
const focusSubtaskSort = (a: Task, b: Task) =>
  Number(isDone(a)) - Number(isDone(b)) || urgentFocusSubtaskFirst(a, b);
const formatCredits = (credits: number) => credits.toLocaleString('ru-RU', { maximumFractionDigits: 2 });

export default function TestPage() {
  useTestPageModalScroll();
  const [section, setSection] = useState<Section>('overview');
  const [filterWarning,setFilterWarning]=useState<FocusWarning|null>(null);
  useEffect(()=>{if(!filterWarning)return;const timer=window.setTimeout(()=>setFilterWarning(null),3800);return()=>window.clearTimeout(timer);},[filterWarning]);
  const mainRef=useRef<HTMLElement>(null);
  const openAllTasks=()=>{setSection('tasks');requestAnimationFrame(()=>{mainRef.current?.scrollTo({top:0,behavior:'instant'});window.scrollTo({top:0,behavior:'instant'});});};
  const [user, setUser] = useState<CurrentUser | null>(null);
  useEffect(()=>{if(user?.id)return registerVisiblePlannerWorkspace(user.id);},[user?.id]);
  const wardrobe=useMascotWardrobe(user?.id,user?.subscriptionPlan,user?.subscriptionExpiresAt);
  const [spheres, setSpheres] = useState<Sphere[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  // Observe goal transitions across all tabs, not just while the goals page is mounted.
  useEffect(()=>{if(!user?.id||user.isGuest)return;const userId=user.id;let alive=true,running=false,again=false;let previous:Map<string,boolean>|null=null;
    const poll=async()=>{if(running){again=true;return;}running=true;try{const goals=await api.getGoals();if(!alive)return;const {next,completed}=completedGoalTransitions(previous,goals);previous=next;for(const goal of completed)window.dispatchEvent(new CustomEvent('btm:central-goal',{detail:{userId,id:goal.id,title:goal.title}}));}catch{/* Retry on next refresh. */}finally{running=false;if(again&&alive){again=false;void poll();}}};
    const refreshGoals=()=>void poll();window.addEventListener('btm:goals-changed',refreshGoals);void poll();const unsubscribe=listenWorkspaceChanges(refreshGoals);return()=>{alive=false;unsubscribe();window.removeEventListener('btm:goals-changed',refreshGoals);};
  },[user?.id,user?.isGuest]);
  const goalTaskSignature=useMemo(()=>tasks.filter(task=>task.goalId).map(task=>task.id+':'+task.goalId+':'+task.status).sort().join('|'),[tasks]);
  useEffect(()=>{window.dispatchEvent(new Event('btm:goals-changed'));},[goalTaskSignature]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [authMode, setAuthMode] = useState<AuthMode | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError,setAuthError]=useState('');
  useEffect(()=>{setAuthError('');},[authMode]);
  const [registrationVerify,setRegistrationVerify]=useState(false);
  const [registrationNotice,setRegistrationNotice]=useState('');
  const pendingVerificationSeen=useRef<string|null>(null);
  useEffect(()=>{if(user?.registrationPending&&pendingVerificationSeen.current!==user.id){pendingVerificationSeen.current=user.id;setRegistrationVerify(true);}},[user?.id,user?.registrationPending]);
  useEffect(()=>{const open=(event:Event)=>{setError('');setAuthMode((event as CustomEvent).detail==='register'?'register':'login');};window.addEventListener('btm:open-auth',open);return()=>window.removeEventListener('btm:open-auth',open);},[]);
  const [authForm, setAuthForm] = useState({ login: '', password: '', email: '', name: '', consent: false });
  const [editor, setEditor] = useState<{ task?: Task; sphereId?: string } | null>(null);
  const [testTaskDialog, setTestTaskDialog] = useState<{ task?: Task; parentTask?: Task; initialDueDate?: string; goalId?:string; goalSphereId?:string|null } | null>(null);
  const [subtaskFocusId, setSubtaskFocusId] = useState<string | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [requestedNote, setRequestedNote] = useState<{id:string;serial:number}|null>(null);
  const [overviewSearchOpen, setOverviewSearchOpen] = useState(false);
  const [overviewQuery, setOverviewQuery] = useState('');
  const [overviewPeriod,setOverviewPeriod]=useState<'today'|'tomorrow'|'week'>('week');
  const [postponing,setPostponing]=useState<string|null>(null);
  const [postponedIds,setPostponedIds]=useState<string[]>([]);
  const postponeGuard=useRef(false);
  const [overdueOpen,setOverdueOpen]=useState(false);
  const [overviewFiltersOpen,setOverviewFiltersOpen]=useState(false);
  const [overviewFilters,setOverviewFilters]=useState<TaskFilterState>(defaultTaskFilters);
  const [importanceFilter,setImportanceFilter]=useState('all');
  const [sectorPickTaskId,setSectorPickTaskId]=useState<string|null>(null);
  const [reopeningTaskId,setReopeningTaskId]=useState<string|null>(null);
  const [deadlineFilter,setDeadlineFilter]=useState<DeadlineFilter>('all');
  const [clock,setClock]=useState(()=>new Date());
  useEffect(()=>{const timer=window.setInterval(()=>setClock(new Date()),30000);return()=>window.clearInterval(timer);},[]);
  const [eventDialog,setEventDialog]=useState<{task?:Task;day:string;time?:string;kind?:'EVENT'|'REMINDER'}|null>(null);
  const [sectorEditor, setSectorEditor] = useState<Sphere | 'new' | null>(null);
  const [focusId, setFocusIdRaw] = useState<string | null>(null);
  const focusSession=useSimpleFocusSession(focusId,user?.id, user?.efficiencyFocusScore??0, (score)=>setUser(current=>current?{...current,...score}:current));
  const guardFocusExit=focusSession.canExit;
  const setFocusId=useCallback((next:string|null|((current:string|null)=>string|null))=>{
    const current=activeFocusRef.current;
    const target=typeof next==='function'?next(current):next;
    if(target!==current&&!guardFocusExit())return;
    setFocusIdRaw(target);
  },[guardFocusExit]);
  const [subtaskFilterMode,setSubtaskFilterMode]=useState<'none'|'urgency'|'importance'>('urgency');
  const [subtaskAuthors,setSubtaskAuthors]=useState<Record<string,string|null>>({});
  const [subtaskFilterOpen,setSubtaskFilterOpen]=useState(false);
  const [titleEdit,setTitleEdit]=useState<{id:string;value:string}|null>(null);
  const [titleSaving,setTitleSaving]=useState(false);
  useEffect(()=>{setSubtaskFilterOpen(false);setTitleEdit(null);},[focusId]);
  const activeFocusRef=useRef(focusId);activeFocusRef.current=focusId;
  useEffect(()=>{if(!focusSession.open)return;const key=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!guardFocusExit()){e.preventDefault();e.stopPropagation();}};window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true);},[focusSession.open,guardFocusExit]);
  const [focusChatId, setFocusChatId] = useState<string | null>(null);
  const [taskContextLoading,setTaskContextLoading]=useState(false);
  const activeSubtaskFocusRef=useRef(subtaskFocusId);activeSubtaskFocusRef.current=subtaskFocusId;
  const [focusDescription, setFocusDescription] = useState('');
  const [focusNotesOpen,setFocusNotesOpen]=useState(false);
  const [heroHidden,setHeroHidden]=useState(false);
  const focusDescriptionRef = useRef('');
  const focusSaveQueue = useRef<Promise<void>>(Promise.resolve());
  const focusSavedDescriptions=useRef(new Map<string,string>());
  const focusPendingSaves=useRef(0);
  const [focusClosing,setFocusClosing]=useState(false);
  const focusClosingGuard=useRef(false);
  const [deadlineTaskId,setDeadlineTaskId]=useState<string|null>(null);
  const [achievementRevision,setAchievementRevision]=useState(0);
  const focusSaveTimer = useRef<number | undefined>(undefined);
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null);
  const completionInFlightRef = useRef(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [storageSource,setStorageSource]=useState<{type:'task'|'subtask'|'event'|'chat';id?:string}|null>(null);
  const [settingsSection,setSettingsSection]=useState<'home'|'checkup'>('home');
  const [progressOpen,setProgressOpen]=useState<'today'|'all'|null>(null);
  useEffect(()=>{if(!progressOpen)return;const close=(e:KeyboardEvent)=>{if(e.key==='Escape')setProgressOpen(null);};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[progressOpen]);
  const [upcomingOpen,setUpcomingOpen]=useState(false);
  const [upcomingLimit,setUpcomingLimit]=useState(40);
  const [collaborationComplete, setCollaborationComplete] = useState<Task | null>(null);
  const [collaborationId,setCollaborationId]=useState<string|null>(null);
  const [commentsId,setCommentsId]=useState<string|null>(null);
  const [inviteToken,setInviteToken]=useState(()=>new URLSearchParams(window.location.search).get('joinTask'));
  const [collaborationDelete,setCollaborationDelete]=useState<Task|null>(null);
  const closeInvite=()=>{const url=new URL(window.location.href);url.searchParams.delete('joinTask');window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);setInviteToken(null);};
  const [parentCompletionId, setParentCompletionId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sphereFilter, setSphereFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('active');
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [creditStats, setCreditStats] = useState<CreditUsageStatistics | null>(null);
  const [subscriptionLinks, setSubscriptionLinks] = useState<SubscriptionLinks | null>(null);
  const [creditError, setCreditError] = useState('');
  const [creditPacksError,setCreditPacksError]=useState('');
  const [creditsBusy, setCreditsBusy] = useState(false);
  const [creditTab, setCreditTab] = useState<'packs' | 'plans' | 'stats'>('packs');
  const [creditPacks,setCreditPacks]=useState<CreditPack[]>([]);
  const [creditPurchaseAvailable,setCreditPurchaseAvailable]=useState(false);
  const [subscriptionPurchaseAvailable,setSubscriptionPurchaseAvailable]=useState(false);
  const [subscriptionPlans,setSubscriptionPlans]=useState<SubscriptionPlan[]>([]);
  const [subscriptionPlansError,setSubscriptionPlansError]=useState('');
  const activeSubscription=Boolean(user?.subscriptionExpiresAt&&new Date(user.subscriptionExpiresAt).getTime()>Date.now());
  const subscriptionPurchase=useSubscriptionPurchase({
    needsAccount:!user||Boolean(user.isGuest),
    surface:'web', openConfirmation:url=>window.location.assign(url),
    onSucceeded:async()=>{const me=await api.getMe();setUser(me.user);}
  });
  const creditPurchase=useCreditPurchase({
    needsAccount:!user||Boolean(user.isGuest),
    surface:'web',
    openConfirmation:url=>window.location.assign(url),
    onSucceeded:async()=>{const me=await api.getMe();setUser(me.user);}
  });
  const [integrationOpen, setIntegrationOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [generalForContext,setGeneralForContext]=useState(false);
  const [mascotFiles,setMascotFiles]=useState<File[]|null>(null);
  const [manualCheckup,setManualCheckup]=useState<ChatMessage|null>(null);
  useEffect(()=>{setManualCheckup(null);setAssistantOpen(false);setFocusChatId(null);setTaskContextLoading(false);setGeneralForContext(false);},[user?.id]);
  const openTaskChat=useCallback((id:string)=>{
    setAssistantOpen(false);
    setFocusChatId(id);setGeneralForContext(false);
    setTaskContextLoading(!USE_LEGACY_TASK_CHAT);
  },[]);
  const resetTaskChat=useCallback(()=>{setFocusChatId(null);setTaskContextLoading(false);setGeneralForContext(false);},[]);
  useEffect(()=>{
    if(!storageSource)return;
    const open=storageSource.type==='chat'?(assistantOpen||taskContextLoading)&&(!storageSource.id||focusChatId===storageSource.id&&(focusId===storageSource.id||subtaskFocusId===storageSource.id)):storageSource.type==='event'?eventDialog?.task?.id===storageSource.id:storageSource.type==='subtask'?subtaskFocusId===storageSource.id:focusId===storageSource.id;
    if(!open){if(storageSource.type==='chat'&&storageSource.id){setAssistantOpen(false);resetTaskChat();}setStorageSource(null);}
  },[storageSource,assistantOpen,taskContextLoading,eventDialog,subtaskFocusId,focusId,focusChatId,resetTaskChat]);
  useEffect(()=>{setStorageSource(null);},[user?.id]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [systemNotices,setSystemNotices]=useState<SystemNotice[]>([]);
  const [noticeToast,setNoticeToast]=useState<SystemNotice|null>(null);
  const [selectedNotice,setSelectedNotice]=useState<SystemNotice|null>(null);
  const noticedIds=useRef<Set<string>>(new Set());
  const [assistantActivity,setAssistantActivity]=useState<{busy:boolean;progress:string|null;reply?:string}>({busy:false,progress:null});
  const [taskAssistantActivity,setTaskAssistantActivity]=useState<{busy:boolean;progress:string|null;reply?:string}>({busy:false,progress:null});
  const lastCompactChannel=useRef<'task'|'general'>('general');
  useEffect(()=>{if(taskAssistantActivity.busy)lastCompactChannel.current='task';else if(assistantActivity.busy)lastCompactChannel.current='general';},[taskAssistantActivity.busy,assistantActivity.busy]);
  const [celebrationKey, setCelebrationKey] = useState(0);
  const [completionQueue,setCompletionQueue]=useState<CompletionProgress[]>([]);
  const completionSequence=useRef(0);
  const {progress:achievementProgress,error:achievementError}=usePlannerAchievementProgress(loading?undefined:user?.id,achievementRevision,tasks,changes=>{
    const animations=changes.map(change=>({...change,scope:'tasks' as const,sequence:++completionSequence.current}));
    setCompletionQueue(queue=>[...queue,...animations.filter(item=>item.after<item.total)]);
  });
  useEffect(()=>{setCompletionQueue([]);},[user?.id]);
  const planikCompletion=completionQueue[0];
  const ratingCelebration=useRatingCelebration(user?.id,user?.efficiencyScore,!!planikCompletion,user?.efficiencyLastActivityAt);
  useEffect(()=>{
    if(!planikCompletion)return;
    setCelebrationKey(key=>key+1);
    const timer=window.setTimeout(()=>setCompletionQueue(queue=>queue.slice(1)),3600);
    return()=>window.clearTimeout(timer);
  },[planikCompletion]);
  useEffect(()=>{
    if(!assistantOpen)return;
    const dismiss=(event:PointerEvent)=>{
      const target=event.target;
      if(!(target instanceof Element))return;
      // Portalled dialogs and controls owned by the chat are not outside clicks.
      if(target.closest('.tp-mascot-dressing,.tp-assistant:not(.tp-task-chat),.tp-capabilities-overlay,.telegram-quick-share,.telegram-integrations-modal,.standalone-group-manager-backdrop'))return;
      if(document.querySelector('.tp-capabilities-overlay,.telegram-quick-share'))return;
      // A contextual chat belongs to the task window; editing or closing that
      // window should not be treated as an unrelated outside click.
      if(focusChatId&&target.closest('.tp-focus-dialog,.tp-subtask-focus-dialog'))return;
      setAssistantOpen(false);
    };
    document.addEventListener('pointerdown',dismiss,true);
    return()=>document.removeEventListener('pointerdown',dismiss,true);
  },[assistantOpen,focusChatId]);
  const [menuOpen, setMenuOpen] = useState(false);

  const timeZone = user?.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Moscow';
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [themeMode, setThemeMode] = useState<ThemePreference>('auto');
  useEffect(() => {
    if (user) setThemeMode(loadThemePreference(localStorage, 'btm:' + user.id + ':theme-mode'));
  }, [user?.id]);
  useEffect(()=>{
    if(!user?.id)return;
    try{setHeroHidden(localStorage.getItem('btm:'+user.id+':test-page:hero-hidden')==='1');}
    catch{setHeroHidden(false);}
  },[user?.id]);
  const toggleHero=()=>{
    setHeroHidden(hidden=>{
      const next=!hidden;
      if(user?.id)try{localStorage.setItem('btm:'+user.id+':test-page:hero-hidden',next?'1':'0');}catch{}
      return next;
    });
  };
  useEffect(() => {
    const apply = () => setTheme(resolveThemeMode(themeMode, timeZone, new Date()));
    apply();
    const timer = window.setInterval(apply, 60_000);
    return () => window.clearInterval(timer);
  }, [themeMode, timeZone]);
  // Shared integration and note dialogs are portalled to document.body.
  useEffect(() => {
    const body=document.body, html=document.documentElement;
    const previousBody=body.dataset.theme, previousHtml=html.dataset.theme;
    body.dataset.theme=theme; html.dataset.theme=theme;
    return()=>{
      if(previousBody===undefined)delete body.dataset.theme;else body.dataset.theme=previousBody;
      if(previousHtml===undefined)delete html.dataset.theme;else html.dataset.theme=previousHtml;
    };
  },[theme]);
  const changeThemeMode = (next: ThemePreference) => {
    setThemeMode(next);
    if (user) localStorage.setItem('btm:' + user.id + ':theme-mode', next);
  };

  const reload = useCallback(async () => {
    const [nextTasks, nextSpheres, nextUser] = await Promise.all([api.getTasks(), api.getSpheres(), api.getMe()]);
    setTasks(nextTasks);
    setSpheres(nextSpheres);
    setUser(nextUser.user);
    return nextTasks;
  }, []);
  useEffect(() => {
    let mounted = true;
    void api.getMe().then(async ({ user: activeUser }) => {
      if (!mounted) return;
      setUser(activeUser);
      await reload().catch(cause => { if (mounted) setError(errorText(cause)); });
      // The dedicated poller below owns the authoritative unread count and feed.
      // Avoid racing a second request for the same notifications.
    }).catch(() => { if (mounted) setUser(null); }).finally(() => {
      if (mounted) setLoading(false);
    });
    return () => { mounted = false; };
  }, [reload]);

  const rootTasks = useMemo(() => tasks.filter(task => !task.parentTaskId && isTask(task)), [tasks]);
  const subtasks = useMemo(() => tasks.filter(task => !!task.parentTaskId && isTask(task)), [tasks]);
  const taskLookup = useMemo(() => new Map(tasks.map(task => [task.id, task])), [tasks]);
  const today = keyOf(clock.toISOString(), timeZone);
  const todayTasks = useMemo(()=>completionItems(tasks,'today',timeZone,clock),[tasks,timeZone,today]);
  const todayDone = todayTasks.filter(isDone).length;
  const totalDone = rootTasks.filter(isDone).length;
  const searchRootTasks=useMemo(()=>tasks.filter(task=>!task.parentTaskId),[tasks]);
  const inheritedOverdue=useMemo(()=>inheritedOverdueByParent(subtasks,clock),[subtasks,clock]);
  const effectiveDue=(task:Task)=>effectiveTaskDue(task,inheritedOverdue);
  const effectiveSort=(a:Task,b:Task)=>(Date.parse(effectiveDue(a)||'')||Infinity)-(Date.parse(effectiveDue(b)||'')||Infinity);
  const taskIsOverdue=(task:Task)=>!isDone(task)&&!!effectiveDue(task)&&Date.parse(effectiveDue(task)!)<clock.getTime();
  const overviewPeriodLabel={today:'Сегодня',tomorrow:'Завтра',week:'На неделю'}[overviewPeriod];
  const overviewFilterCount=taskFilterCount(overviewFilters)+(overviewQuery.trim()?1:0);
  const allFilters:TaskFilterState={sphere:sphereFilter,status:statusFilter,deadline:deadlineFilter,importance:importanceFilter};
  const allFilterCount=taskFilterCount(allFilters)+(query.trim()?1:0);
  const resetOverviewFilters=()=>{setOverviewFilters(defaultTaskFilters());setOverviewQuery('');};
  const resetAllFilters=()=>{setSphereFilter('all');setStatusFilter('active');setDeadlineFilter('all');setImportanceFilter('all');setQuery('');};
  const overviewSearchTasks = useMemo(()=>rootTasks.filter(task=>matchesTaskFilters(task,overviewFilters,effectiveTaskDue(task,inheritedOverdue),clock,timeZone)&&(!overviewQuery.trim()||matchesWorkspaceText(task.title+' '+(task.description||''),overviewQuery)))
    .sort((a,b)=>Number(isDone(a))-Number(isDone(b))||compareTaskImportance(a,b,overviewFilters.importance)||effectiveSort(a,b)),[rootTasks,overviewFilters,inheritedOverdue,clock,timeZone,overviewQuery]);
  const overviewMatchesPeriod=(task:Task)=>overviewFilters.deadline!=='all'||matchesDeadline(effectiveDue(task),isDone(task),overviewPeriod,clock,timeZone)||(!isDone(task)&&!task.parentTaskId&&inheritedOverdue.has(task.id)&&overviewPeriod!=='tomorrow');
  const overviewTasks=overviewSearchTasks.filter(overviewMatchesPeriod);
  const upcomingSubtasks=useMemo(()=>subtasks.filter(task=>matchesTaskFilters(task,overviewFilters,task.dueDate,clock,timeZone)&&(overviewFilters.deadline!=='all'||matchesDeadline(task.dueDate,isDone(task),overviewPeriod,clock,timeZone))).sort((a,b)=>compareTaskImportance(a,b,overviewFilters.importance)||sortByDate(a,b)),[subtasks,overviewFilters,overviewPeriod,clock,timeZone]);
  const deferredQuery=useDeferredValue(query);
  const visibleTasks = useMemo(()=>rootTasks.filter(task=>matchesTaskFilters(task,{sphere:sphereFilter,status:statusFilter,deadline:deadlineFilter,importance:importanceFilter},effectiveTaskDue(task,inheritedOverdue),clock,timeZone)&&(!deferredQuery.trim()||matchesWorkspaceText(task.title+' '+(task.description||''),deferredQuery)))
    .sort((a,b)=>Number(isDone(a))-Number(isDone(b))||compareTaskImportance(a,b,importanceFilter)||effectiveSort(a,b)),[rootTasks,sphereFilter,statusFilter,deadlineFilter,importanceFilter,inheritedOverdue,clock,timeZone,deferredQuery]);
  const focusTask = focusId ? taskLookup.get(focusId) : undefined;
  const subtaskFocus = subtaskFocusId ? taskLookup.get(subtaskFocusId) : undefined;
  const floatingChatTask=!USE_LEGACY_TASK_CHAT&&focusChatId&&(focusTask?.id===focusChatId||subtaskFocus?.id===focusChatId)?taskLookup.get(focusChatId):undefined;
  const floatingChatTaskId=floatingChatTask?.id;
  const taskChatSelected=!!floatingChatTaskId&&!generalForContext;
  const selectChatContext=(mode:'task'|'general')=>{setGeneralForContext(mode==='general');setAssistantOpen(true);};
  const compactChatActivity=taskAssistantActivity.busy?taskAssistantActivity:assistantActivity.busy?assistantActivity:lastCompactChannel.current==='task'?taskAssistantActivity:assistantActivity;
  useEffect(()=>{
    if(!USE_LEGACY_TASK_CHAT&&focusChatId&&!floatingChatTaskId)resetTaskChat();
  },[focusChatId,floatingChatTaskId,resetTaskChat]);
  useEffect(()=>{
    if(!floatingChatTaskId||!taskContextLoading)return;
    const timer=window.setTimeout(()=>{
      if(activeFocusRef.current!==floatingChatTaskId&&activeSubtaskFocusRef.current!==floatingChatTaskId)return;
      setTaskContextLoading(false);setAssistantOpen(true);
    },TASK_CONTEXT_INTRO_MS);
    return()=>window.clearTimeout(timer);
  },[floatingChatTaskId,taskContextLoading]);
  const focusSubtasks = focusTask ? subtasks.filter(task => task.parentTaskId === focusTask.id).sort((a,b)=>{
    const status=Number(isDone(a))-Number(isDone(b));
    if(status)return status;
    if(subtaskFilterMode==='none')return newestFocusSubtaskFirst(a,b);
    if(subtaskFilterMode==='urgency')return focusSubtaskSort(a,b);
    return (b.importance??3)-(a.importance??3)||dueDateTimestamp(a)-dueDateTimestamp(b);
  }) : [];
  const selectedSubtaskAuthor=focusTask?subtaskAuthors[focusTask.id]??null:null;
  const visibleFocusSubtasks=selectedSubtaskAuthor?focusSubtasks.filter(task=>task.creatorUserId===selectedSubtaskAuthor):focusSubtasks;
  const saveFocusTitle=async()=>{
    if(!titleEdit||titleSaving||!titleEdit.value.trim())return;
    const {id,value}=titleEdit;setTitleSaving(true);
    try{const saved=await api.updateTask(id,{title:value.trim()});setTasks(current=>current.map(task=>task.id===id?{...task,title:saved.title}:task));setTitleEdit(null);}
    catch(cause){setError(errorText(cause));}finally{setTitleSaving(false);}
  };
  const subtaskProgress = useMemo(()=>{
    const progress=new Map<string,{done:number;total:number}>();
    for(const item of subtasks){
      if(!item.parentTaskId)continue;
      const previous=progress.get(item.parentTaskId)||{done:0,total:0};
      previous.total++;
      if(isDone(item))previous.done++;
      progress.set(item.parentTaskId,previous);
    }
    return progress;
  },[subtasks]);
  useEffect(() => {
    setFocusNotesOpen(false);
    const content=focusTask?.description || '';
    if(focusTask)focusSavedDescriptions.current.set(focusTask.id,content);
    focusDescriptionRef.current=content;
    setFocusDescription(content);
  }, [focusId]);
  const persistFocusDescription = useCallback((id: string, description: string) => {
    if(focusPendingSaves.current===0&&focusSavedDescriptions.current.get(id)===description)return Promise.resolve();
    focusPendingSaves.current++;
    const operation = focusSaveQueue.current.catch(() => undefined).then(async () => {
      if(focusSavedDescriptions.current.get(id)===description)return;
      const saved = await api.updateTask(id, { description });
      focusSavedDescriptions.current.set(id,saved.description||'');
      setTasks(current => current.map(item => item.id === id ? { ...item, description: saved.description } : item));
    }).finally(()=>{focusPendingSaves.current--;});
    focusSaveQueue.current = operation;
    return operation;
  }, []);
  useEffect(() => {
    if (!focusTask || isDone(focusTask) || testTaskDialog?.task?.id === focusTask.id || focusDescription === (focusTask.description || '')) return;
    const id = focusTask.id;
    focusSaveTimer.current = window.setTimeout(() => {
      focusSaveTimer.current = undefined;
      void persistFocusDescription(id, focusDescription).catch(cause => setError(errorText(cause)));
    }, 900);
    return () => window.clearTimeout(focusSaveTimer.current);
  }, [focusDescription, focusId, focusTask?.status, focusTask?.description, testTaskDialog?.task?.id, persistFocusDescription]);
  const editFocusDescription = (next: string) => {focusDescriptionRef.current=next;setFocusDescription(next);};
  const saveFocusDescription = async () => {
    // The editor flushes buffered keystrokes on pointerdown. Read its
    // synchronous ref so clicking Complete never discards the final newline.
    window.clearTimeout(focusSaveTimer.current);
    if (!focusTask||isDone(focusTask)) return;
    const id=focusTask.id;
    // Drain every edit, including keystrokes while a previous save is pending.
    let content=focusDescriptionRef.current;
    do{
      content=focusDescriptionRef.current;
      window.clearTimeout(focusSaveTimer.current);
      await persistFocusDescription(id,content);
    }while(activeFocusRef.current===id&&focusDescriptionRef.current!==content);
  };

  const closeFocus=(event?:ReactMouseEvent<HTMLButtonElement>)=>{
    if(!focusTask||focusClosingGuard.current||!guardFocusExit(event?.currentTarget))return;
    window.clearTimeout(focusSaveTimer.current);
    if(focusPendingSaves.current===0&&focusSavedDescriptions.current.get(focusTask.id)===focusDescriptionRef.current){setFocusId(null);return;}
    focusClosingGuard.current=true;setFocusClosing(true);
    void saveFocusDescription().then(()=>setFocusId(current=>current===focusTask.id?null:current)).catch(cause=>setError(errorText(cause))).finally(()=>{focusClosingGuard.current=false;setFocusClosing(false);});
  };

  const openNotice=useCallback((notice:SystemNotice)=>{setNoticeToast(null);setSelectedNotice(notice);},[]);
  const navigateNotice=useCallback((notice:SystemNotice)=>{
    setSelectedNotice(null);
    const task=notice.taskId?taskLookup.get(notice.taskId):undefined;
    if(task&&notice.eventKey?.startsWith('monitoring:')){
      if(!USE_LEGACY_TASK_CHAT){
        if(task.parentTaskId)setSubtaskFocusId(task.id);
        else{setSubtaskFocusId(null);setFocusId(task.id);}
      }
      openTaskChat(task.id);
      return;
    }
    resetTaskChat();
    if(!task){setAssistantOpen(true);return;}
    setAssistantOpen(false);
    if(task.parentTaskId)setSubtaskFocusId(task.id);
    else{setSubtaskFocusId(null);setFocusId(task.id);}
  },[taskLookup,openTaskChat,resetTaskChat]);
  const openNoticeRef=useRef(openNotice);
  useEffect(()=>{openNoticeRef.current=openNotice;},[openNotice]);
  // Poll the same persisted feed as classic Planner; first load only sets a
  // baseline, so an old backlog never spams left-side alerts.
  useEffect(()=>{
    if(!user?.id)return;
    let active=true,baseline=false,pending=false;
    let toastTimeout:number|undefined;
    noticedIds.current.clear();
    const pull=async()=>{
      if(pending)return;
      pending=true;
      try{
        const result=await api.getSystemNotifications();
        if(!active)return;
        const notices=result.notifications.filter(isWebSystemNotification);
        const newcomers=notices.filter(item=>!noticedIds.current.has(item.id));
        notices.forEach(item=>noticedIds.current.add(item.id));
        setSystemNotices(current=>JSON.stringify(current)===JSON.stringify(notices)?current:notices);
        setUnreadCount(notices.filter(item=>item.readAt==null).length);
        if(baseline){
          for(const item of newcomers){
            if(item.readAt==null&&user.browserNotificationsEnabled!==false)
              void showBrowserSystemNotification(user.id,item,()=>openNoticeRef.current(item));
          }
          const unreadNew=newcomers.filter(item=>item.readAt==null);
          const unseen=unreadNew[unreadNew.length-1];
          if(unseen&&document.visibilityState==='visible'){
            setNoticeToast(unseen);
            if(toastTimeout!==undefined)window.clearTimeout(toastTimeout);
            toastTimeout=window.setTimeout(()=>setNoticeToast(null),5000);
          }
        }
        baseline=true;
      }catch(error){console.warn('[Test Page notifications]',error);}finally{pending=false;}
    };
    void pull();
    const timer=window.setInterval(pull,15_000);
    return()=>{active=false;window.clearInterval(timer);if(toastTimeout!==undefined)window.clearTimeout(toastTimeout);noticedIds.current.clear();};
  },[user?.id,user?.browserNotificationsEnabled]);
  useEffect(()=>{
    if(!assistantOpen||taskChatSelected||!unreadCount)return;
    setUnreadCount(0);
    setSystemNotices(old=>old.map(item=>({...item,readAt:item.readAt??new Date().toISOString()})));
    void api.markSystemNotificationsRead().catch(error=>console.warn('[Test Page notifications read]',error));
  },[assistantOpen,taskChatSelected,unreadCount]);
  // Reconcile shared rows while browsing without replacing an open editor's
  // local draft or competing with its autosave.
  useEffect(()=>{
    if(!user?.id||focusId||subtaskFocusId||testTaskDialog||editor||collaborationId||commentsId||busy||completingTaskId)return;
    let active=true,pending=false;
    const sync=async()=>{if(pending||document.visibilityState!=='visible')return;pending=true;
      try{const latest=await api.getTasks();if(active)setTasks(current=>JSON.stringify(current)===JSON.stringify(latest)?current:latest);}catch{/* Existing data remains visible. */}finally{pending=false;}
    };
    const timer=window.setInterval(sync,15000);window.addEventListener('focus',sync);
    return()=>{active=false;window.clearInterval(timer);window.removeEventListener('focus',sync);};
  },[user?.id,focusId,subtaskFocusId,testTaskDialog,editor,collaborationId,commentsId,busy,completingTaskId]);
  // Update only the rating fields; avoid replacing open editors or reloading
  // tasks merely to display inactivity decay.
  useEffect(()=>{
    if(!user?.id)return;
    const id=user.id;let active=true,pending=false;
    const pull=async()=>{if(pending||document.visibilityState!=='visible')return;pending=true;
      try{const {user:next}=await api.getMe();if(active)setUser(current=>{if(current?.id!==id||next.id!==id)return current;return {...current,subscriptionLimit:next.subscriptionLimit,subscriptionPlan:next.subscriptionPlan,subscriptionExpiresAt:next.subscriptionExpiresAt,aiCredits:next.aiCredits,aiCreditsMilli:next.aiCreditsMilli,efficiencyScore:next.efficiencyScore,efficiencyTaskScore:next.efficiencyTaskScore,efficiencyHabitScore:next.efficiencyHabitScore,efficiencyAiScore:next.efficiencyAiScore,efficiencyFocusScore:next.efficiencyFocusScore,efficiencyLastActivityAt:next.efficiencyLastActivityAt};});}catch{/* retry on next refresh */}finally{pending=false;}
    };
    const disconnect=connectWorkspaceChanges(id),unsubscribe=listenWorkspaceChanges(()=>void pull());
    return()=>{active=false;unsubscribe();disconnect();};
  },[user?.id]);
  useEffect(()=>{
    const onCount=(event:Event)=>{
      const {taskId,count}=(event as CustomEvent<{taskId:string;count:number}>).detail;
      setTasks(current=>current.map(task=>task.id===taskId?{...task,attachmentCount:count}:task));
    };
    window.addEventListener('btm:task-attachment-count',onCount);
    return()=>window.removeEventListener('btm:task-attachment-count',onCount);
  },[]);
  const refresh = async () => {
    try { const nextTasks = await reload(); setError(''); return nextTasks; }
    catch (cause) { setError(errorText(cause)); return undefined; }
  };
  useEffect(()=>{
    const open=(event:Event)=>{
      const target=(event as CustomEvent<{kind:string;id:string}>).detail;
      if(target.kind==='note'){event.preventDefault();setAssistantOpen(false);setRequestedNote({id:target.id,serial:Date.now()});setSection('notes');return;}
      if(target.kind!=='task')return;
      event.preventDefault();
      void api.getTasks().then(async items=>{const task=items.find(t=>t.id===target.id);if(!task)throw new Error('Объект недоступен или удалён.');
        await refresh();setAssistantOpen(false);if(task.parentTaskId)setSubtaskFocusId(task.id);else setFocusId(task.id);
      }).catch(cause=>setError(errorText(cause)));
    };window.addEventListener('btm:proposal-object',open);return()=>window.removeEventListener('btm:proposal-object',open);
  });
  const saveTask = async (payload: Partial<Task>, drafts: Array<Pick<Task, 'title' | 'description'>> = [], eventAttachments: ChatAttachmentPayload[] = []) => {
    setBusy(true);
    try {
      const saved = editor?.task
        ? await api.updateTask(editor.task.id, payload)
        : await api.createTask({ ...payload, ...(editor?.sphereId ? { sphereId: payload.sphereId ?? editor.sphereId } : {}) });
      for (const draft of drafts) await api.createTask({ ...draft, parentTaskId: saved.id, sphereId: saved.sphereId });
      for (const attachment of eventAttachments) await api.createTaskAttachment(saved.id, attachment);
      setEditor(null);
      if (!editor?.task) void api.recordEfficiencyEvent({ delta: 1, bucket: 'task' }).then(score=>setUser(current=>current?{...current,...score}:current)).catch(() => undefined);
      await refresh();
    } finally { setBusy(false); }
  };
  const generateWithAi = async (payload: { prompt: string; sphereId?: string | null; autoAssignSphere?: boolean; attachments: ChatAttachmentPayload[] }) => {
    const result = await api.generateTaskFromAi(payload);
    const created = await api.createTask({ ...result.task, sphereId: result.suggestedSphereId ?? payload.sphereId ?? null });
    for (const subtask of result.task.subtasks) {
      await api.createTask({ ...subtask, parentTaskId: created.id, sphereId: created.sphereId });
    }
    setEditor(null);
    void api.recordEfficiencyEvent({ delta: 1, bucket: 'task' }).then(score=>setUser(current=>current?{...current,...score}:current)).catch(() => undefined);
    await refresh();
  };
  const saveTestTask = async (payload: Partial<Task> & {collaborationScope?: 'me'|'all'},files:File[]=[]) => {
    if(!testTaskDialog)return;
    setBusy(true);
    try {
      const item=testTaskDialog.task;
      const parent=testTaskDialog.parentTask;
      const saved = await (item ? api.updateTask(item.id,payload) : api.createTask({...payload,parentTaskId:parent?.id??null,sphereId:testTaskDialog.goalId?testTaskDialog.goalSphereId??null:payload.sphereId??parent?.sphereId??null,...(testTaskDialog.goalId?{goalId:testTaskDialog.goalId,status:'TODO' as const}:{})}));
      if(item){
        setTasks(current=>current.map(task=>task.id===saved.id?saved:task));
        if(focusId===saved.id){focusSavedDescriptions.current.set(saved.id,saved.description||'');editFocusDescription(saved.description||'');}
      }
      if(!item)void api.recordEfficiencyEvent({delta:1,bucket:'task'}).then(score=>setUser(current=>current?{...current,...score}:current)).catch(()=>undefined);
      const failed:string[]=[];
      for(const file of files){try{await api.createTaskAttachment(saved.id,await focusAttachmentPayload(file));}catch{failed.push(file.name);}}
      setTestTaskDialog(null);
      await refresh();
      if(failed.length){setError('Задача сохранена, но не удалось прикрепить: '+failed.join(', ')+'. Повторите загрузку в окне фокуса.');if(saved.parentTaskId)setSubtaskFocusId(saved.id);else setFocusId(saved.id);}
    }finally{setBusy(false);}
  };
  const deleteTestTask = async (scope?:'me'|'all',target?:Task) => {
    const task=target??testTaskDialog?.task;
    if(!task)return;
    if(task.id===focusId&&!guardFocusExit())return;
    if(task.isCollaborative&&task.collaborationOwner&&!task.parentTaskId&&!scope){setCollaborationDelete(task);return;}
    if(!scope&&!window.confirm('Удалить «'+task.title+'»?'))return;
    setBusy(true);
    try{
      await api.deleteTask(task.id,scope??'me');
      setCollaborationDelete(null);
      if(testTaskDialog?.task?.id===task.id)setTestTaskDialog(null);
      if(focusId===task.id)setFocusId(null);
      if(subtaskFocusId===task.id)setSubtaskFocusId(null);
      await refresh();
    }finally{setBusy(false);}
  };
  const setComplete = async (task: Task, scope?: 'me' | 'all') => {
    if (completionInFlightRef.current) return;
    if(task.id===focusId&&!guardFocusExit())return;
    if (!isDone(task) && task.isCollaborative && task.collaborationOwner && !task.parentTaskId && !scope) {
      setCollaborationComplete(task);
      return;
    }
    completionInFlightRef.current=true;
    try {
      const markingDone=!isDone(task);
      const savedTask=await api.updateTask(task.id, {
        status: markingDone ? 'DONE' : 'TODO',
        ...(task.isCollaborative ? { collaborationScope: scope ?? 'me' } : {})
      });
      if (markingDone) {
        // Keep the outgoing row/modal mounted until the completion transition
        // finishes. Refreshing first would remove it before it could animate.
        setCompletingTaskId(task.id);
        const progress=completionProgress(tasks,task,timeZone,new Date(),++completionSequence.current);
        if(progress)setCompletionQueue(queue=>[...queue,progress]);
        const eligibleFocusBonus=!!focusId&&task.parentTaskId===focusId&&focusSession.phase==='running';
        if(eligibleFocusBonus)focusSession.awardAction(1.2,'subtask');
        await new Promise<void>(resolve=>window.setTimeout(resolve,360));
        if (focusId===task.id) setFocusId(null);
        if (subtaskFocusId===task.id) setSubtaskFocusId(null);
      }
      if(!markingDone){
        setReopeningTaskId(task.id);
        // Animate the completed row before it leaves a completed-only list.
        await new Promise<void>(resolve=>window.setTimeout(resolve,380));
        setTasks(current=>current.map(item=>item.id===task.id?{...item,status:savedTask.status??'TODO'}:item));
      }
      const freshTasks = await refresh();
      if(markingDone && task.parentTaskId && freshTasks){
        const parent = parentCompletionCandidate(freshTasks, task.id);
        if(parent)setParentCompletionId(parent.id);
      }
    } catch (cause) { setError(errorText(cause)); }
    finally {setCompletingTaskId(null);setReopeningTaskId(null);completionInFlightRef.current=false;}
  };
  const saveSphere = async (payload: Partial<Sphere>) => {
    try {
      if (sectorEditor && sectorEditor !== 'new') await api.updateSphere(sectorEditor.id, payload);
      else await api.createSphere(payload);
      setSectorEditor(null);
      await refresh();
    } catch (cause) { throw new Error(errorText(cause)); }
  };
  const deleteSphere = async (sphere: Sphere) => {
    if (!window.confirm('Удалить сектор «' + sphere.name + '»? Задачи останутся без этого сектора.')) return;
    try { await api.deleteSphere(sphere.id); await refresh(); }
    catch (cause) { setError(errorText(cause)); }
  };
  const submitAuth = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if(authBusy)return;
    setAuthBusy(true);
    setAuthError('');
    try {
      if (authMode === 'register' && !authForm.consent) throw new Error('Необходимо согласиться на обработку персональных данных и принять условия сервиса.');
      const result = authMode === 'register'
        ? await api.register({ login: authForm.login.trim(), password: authForm.password, name: authForm.name.trim(), email: authForm.email.trim(), consentAccepted: true })
        : await api.login({ login: authForm.login.trim(), password: authForm.password });
      setUser(result.user);
      setAuthMode(null);
      if(result.user.registrationPending){
        setRegistrationNotice('emailDelivery' in result && result.emailDelivery==='SENT'?'Письмо с кодом и ссылкой отправлено.':'Подтвердите почту. При необходимости отправьте письмо повторно.');
        setRegistrationVerify(true);
      }
      if(result.user.plannerWorkspaceMode==='professional'&&window.location.pathname==='/'){window.location.assign('/professional');return;}
      await refresh();
    } catch (cause) { setAuthError(errorText(cause)); }
    finally { setAuthBusy(false); }
  };
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const purchaseId = params.get('payment') === 'subscription' ? params.get('subscriptionPurchaseId') : null;
    if (!purchaseId) return;
    setCreditsOpen(true); setCreditTab('plans');
    void api.getSubscriptionPlans().then(result=>{setSubscriptionPlans(result.plans);setSubscriptionPurchaseAvailable(result.purchaseAvailable);setSubscriptionPlansError('');}).catch(cause=>{setSubscriptionPurchaseAvailable(false);setSubscriptionPlansError(errorText(cause));});
    subscriptionPurchase.setPendingPurchaseId(purchaseId);
    void subscriptionPurchase.check(purchaseId).catch(() => undefined);
    params.delete('payment'); params.delete('subscriptionPurchaseId');
    window.history.replaceState({}, '', window.location.pathname + (params.size ? '?' + params.toString() : '') + window.location.hash);
  }, []);
  const openCredits = async () => {
    setCreditsOpen(true);
    setCreditTab(activeSubscription?'stats':'plans');
    setCreditsBusy(true);
    setCreditError('');
    setCreditPacksError('');
    setSubscriptionPlansError('');
    try {
      const [stats,links,packs,plans,profile]=await Promise.allSettled([
        api.getCreditUsageStatistics(),api.getSubscriptionLinks(),api.getCreditPacks(),api.getSubscriptionPlans(),api.getMe()
      ]);
      if(profile.status==='fulfilled')setUser(profile.value.user);
      if(stats.status==='fulfilled')setCreditStats(stats.value.statistics);
      if(links.status==='fulfilled')setSubscriptionLinks(links.value.links);
      setSubscriptionPurchaseAvailable(plans.status==='fulfilled'&&plans.value.purchaseAvailable);
      if(plans.status==='fulfilled')setSubscriptionPlans(plans.value.plans);
      else {setSubscriptionPlans([]);setSubscriptionPlansError(errorText(plans.reason));}
      if(packs.status==='fulfilled'){
        setCreditPacks(packs.value.packs);
        setCreditPurchaseAvailable(packs.value.purchaseAvailable);
      }else{
        setCreditPacks([]);setCreditPurchaseAvailable(false);
        setCreditPacksError(errorText(packs.reason));
      }
    } catch (cause) { setCreditError(errorText(cause)); }
    finally { setCreditsBusy(false); }
  };
  useEffect(()=>{
    if(!user?.id)return;
    const params=new URLSearchParams(window.location.search);
    if(params.get('openCredits')!=='1')return;
    params.delete('openCredits');window.history.replaceState({},'',window.location.pathname+(params.size?'?'+params.toString():'')+window.location.hash);
    void openCredits();
  },[user?.id]);

  const deadlineLabel=(task:Task,inherit=true)=>{
    const info=!task.parentTaskId&&!isDone(task)&&inherit?inheritedOverdue.get(task.id):undefined;
    if(info)return inheritedOverdueLabel(info,clock);
    return isOverdue(task)&&task.dueDate?overdueLabel(task.dueDate,clock):dateLabel(task.dueDate,timeZone);
  };
  const openTaskRow=(task:Task,fromToday=false,beforeOpen?:()=>void)=>{beforeOpen?.();if(fromToday)setProgressOpen(null);setOverdueOpen(false);setUpcomingOpen(false);if(task.parentTaskId)setSubtaskFocusId(task.id);else setFocusId(task.id);};
  const taskRow = (task: Task, compact = false, insideParent=false, fromToday=false, beforeOpen?:()=>void) => (
    <div key={task.id} onClick={event=>{const target=event.target;if(!(target instanceof Element)||!event.currentTarget.contains(target)||target.closest('button,a,input,select,textarea,[role="button"],.tp-sector-chip,.tp-parent-chip'))return;openTaskRow(task,fromToday,beforeOpen);}} className={'tp-task-row' + (isDone(task) ? ' is-done' : '') + (taskIsOverdue(task) ? ' is-overdue' : '') + (completingTaskId===task.id?' is-completing':'')+(reopeningTaskId===task.id?' is-reopening':'')+(task.parentTaskId?' tp-task-row-subtask':'')}>
      <button type="button" className="tp-task-check" onClick={() => void setComplete(task)}
        title={isDone(task) ? 'Вернуть в работу' : 'Отметить выполненной'}
        aria-label={isDone(task) ? 'Вернуть задачу в работу' : 'Выполнить задачу'}>
        {isDone(task) ? <Check size={16}/> : null}
      </button>
      <div className="tp-task-main">
        <button type="button" className="tp-task-open" onClick={()=>openTaskRow(task,fromToday,beforeOpen)}><strong>{task.title}{task.isRecurring&&<Repeat size={14} aria-label="Повторяющаяся задача"/>}</strong>{!insideParent&&<SharedTaskIcon task={task}/>}</button>
        <span className="tp-task-meta">{task.parentTaskId?(insideParent?null:parentChip(task,fromToday?()=>{setProgressOpen(null);setSubtaskFocusId(null);setFocusId(task.parentTaskId!);}:undefined)):sectorChip(task)}
          {!insideParent&&<span className="tp-dot">·</span>}<button type="button" className="tp-row-deadline" disabled={(isDone(task)||!inheritedOverdue.has(task.id))&&(task.aiMonitoringEnabled||!!(task.parentTaskId&&taskLookup.get(task.parentTaskId)?.aiMonitoringEnabled))} onClick={()=>{if(fromToday)setProgressOpen(null);if(!task.parentTaskId&&!isDone(task)&&inheritedOverdue.has(task.id)){setOverdueOpen(false);setFocusId(task.id);}else setDeadlineTaskId(task.id);}} title={inheritedOverdue.has(task.id)?'Открыть задачу':'Изменить или очистить срок'}>{taskIsOverdue(task) && <Clock3 size={12} aria-hidden="true"/>}{deadlineLabel(task)}</button></span>
        {!task.parentTaskId&&subtaskProgress.has(task.id)&&(()=>{
          const progress=subtaskProgress.get(task.id)!;
          return <span className="tp-task-subtask-progress">
            <span className="tp-task-subtask-progress-bar" role="progressbar" aria-label={'Подзадачи '+task.title}
              aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}>
              <span style={{width:percent(progress.done,progress.total)+'%'}}/>
            </span>
            <span>{progress.done}/{progress.total}</span>
          </span>;
        })()}
      </div>
      {insideParent&&task.isCollaborative&&task.creatorName&&<span className="tp-subtask-author" title={task.creatorName} style={{'--author-color':task.creatorColor||'#8b5cf6'} as CSSProperties}>{task.creatorName.split(/\s+/)[0]}</span>}
      {insideParent&&task.parentTaskId&&(task.attachmentCount??0)>0&&<TestPageAttachmentPopover taskId={task.id} count={task.attachmentCount??0} theme={theme}/>}
      {task.isCollaborative&&task.parentTaskId&&<button type="button" className="tp-row-edit tp-comment-trigger tp-action-shared" aria-label="Комментарии к подзадаче" title="Комментарии к подзадаче" onClick={()=>setCommentsId(task.id)}><MessageCircle size={16}/>{!!task.unreadCommentCount&&<b>{task.unreadCommentCount}</b>}</button>}
      {!compact && <button type="button" className="tp-row-edit" aria-label="Настроить задачу" onClick={() => {setOverdueOpen(false);setTestTaskDialog({ task });}}><Settings2 size={17}/></button>}
      <ChevronRight className="tp-row-chevron" size={16}/>
    </div>
  );
  const progressCard = (title: string, done: number, total: number, subtitle: string, extraClass = '') => (
    <div className="tp-progress-local tp-local-details"><button type="button" aria-label={title} aria-haspopup="dialog" aria-expanded={progressOpen===(title==='План на сегодня'?'today':'all')} className={'tp-card tp-progress-card '+extraClass} onClick={()=>setProgressOpen(title==='План на сегодня'?'today':'all')}>
      <div className="tp-card-eyebrow">{title==='План на сегодня'?<CalendarDays size={18}/>:<TrendingUp size={18}/>} {title}</div>
      <div className="tp-progress-head"><strong>{done}<span> / {total}</span></strong><b>{percent(done,total)}%</b></div>
      <div className="tp-progress-track" role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent(done,total)}><span style={{width:percent(done,total)+'%'}}/></div>
      <span className="tp-progress-caption">{subtitle}</span>
    </button></div>
  );
  const remainingCount=rootTasks.length-totalDone;
  const sectorStats=useMemo(()=>{
    const groups=new Map([...spheres,{id:'',name:'Без сектора',color:'#64748b'}].map(s=>[s.id,{...s,total:0,remaining:0}]));
    for(const task of rootTasks){const group=groups.get(task.sphereId||'')??groups.get('')!;group.total++;if(!isDone(task))group.remaining++;}
    return [...groups.values()].filter(s=>s.total>0).sort((a,b)=>b.remaining-a.remaining);
  },[spheres,rootTasks]);
  const openCalendarItem=(task:Task)=>{
    if(task.taskType==='EVENT'||task.taskType==='REMINDER')setEventDialog({task,day:task.dueDate?calendarKey(task.dueDate,timeZone):today});
    else if(task.parentTaskId)setSubtaskFocusId(task.id);else setFocusId(task.id);
  };
  const createCalendarItem=(day:string,kind:CalendarCreateKind,time='09:00')=>{
    if(kind==='TASK')setTestTaskDialog({initialDueDate:day+'T'+time});
    else setEventDialog({day,kind,time});
  };
  const calendar=(items:Task[])=><TestPageCalendar items={items} spheres={spheres} timeZone={timeZone} initialMode="month"
    onOpen={openCalendarItem} onCreate={createCalendarItem} onMove={async(task,dueDate)=>{await api.updateTask(task.id,{dueDate});await refresh();}}/>;
  const updateDueDate=async(task:Task,value:string|null)=>{
    if(task.aiMonitoringEnabled||!!(task.parentTaskId&&taskLookup.get(task.parentTaskId)?.aiMonitoringEnabled))throw new Error('Срок управляется автомониторингом.');
    const saved=await api.updateTask(task.id,{dueDate:value});
    setTasks(current=>current.map(item=>item.id===saved.id?saved:item));
    setDeadlineTaskId(null);
    await refresh();
  };
  const overdueItems=useMemo(()=>[...rootTasks,...subtasks].filter(task=>!isDone(task)&&!!task.dueDate&&Date.parse(task.dueDate)<clock.getTime()).sort(sortByDate),[rootTasks,subtasks,clock]);
  const canPostpone=(task:Task)=>!task.aiMonitoringEnabled&&!(task.parentTaskId&&taskLookup.get(task.parentTaskId)?.aiMonitoringEnabled);
  const postpone=async(items:Task[],kind:PostponeOption|'all'|'smart')=>{
    if(postponeGuard.current)return;
    postponeGuard.current=true;setPostponing(kind==='all'?'all':items[0]?.id||null);setError('');
    const now=new Date();let failures=0;const moved:string[]=[];
    try{
      // Fetch fresh deadlines before a bulk update; never move completed or already rescheduled items.
      const fresh=await api.getTasks(),byId=new Map(fresh.map(task=>[task.id,task]));
      for(const item of items){
        const task=byId.get(item.id);
        if(!task?.dueDate||task.aiMonitoringEnabled||(task.parentTaskId&&byId.get(task.parentTaskId)?.aiMonitoringEnabled)||!isTask(task)||isDone(task)||Date.parse(task.dueDate)>=now.getTime())continue;
        try{
          const dueDate=(kind==='all'||kind==='smart')?nextDeadlineAtSameTime(task.dueDate,now,timeZone):postponeDeadline(task.dueDate,kind,now,timeZone);
          await api.updateTask(task.id,{dueDate});moved.push(task.id);
        }catch{failures++;}
      }
      if(moved.length){setPostponedIds(moved);await new Promise<void>(resolve=>window.setTimeout(resolve,240));}
      await refresh();
      if(failures)setError('Не удалось перенести '+failures+' задач. Успешные переносы сохранены.');
    }catch(cause){setError(errorText(cause));}finally{postponeGuard.current=false;setPostponing(null);setPostponedIds([]);}
  };
  const importanceOptions=[{value:'all',label:'По сроку'},{value:'desc',label:'Сначала важные'},{value:'asc',label:'Сначала менее важные'}];
  const sectorChip=(task:Task,pick=false)=>{
    const sector=spheres.find(s=>s.id===task.sphereId);
    if(pick)return <button type="button" className="tp-sector-chip tp-sector-marker-chip" style={{'--tp-sector-color':sector?.color} as CSSProperties} onClick={()=>setSectorPickTaskId(task.id)} title="Выбрать сектор">{sector?.name||'Без сектора'} <ChevronDown size={12}/></button>;
    return sector?<button type="button" className="tp-sector-chip tp-sector-marker-chip" style={{'--tp-sector-color':sector.color} as CSSProperties} onClick={()=>{setOverdueOpen(false);setSectorEditor(sector);}} title="Настройки сектора">{sector.name}</button>:<span className="tp-sector-chip tp-sector-marker-chip">Без сектора</span>;
  };
  const parentChip=(task:Task,openParent?:()=>void)=>{
    const parent=task.parentTaskId?taskLookup.get(task.parentTaskId):undefined;
    const sector=spheres.find(s=>s.id===parent?.sphereId);
    return parent?<button type="button" className="tp-parent-chip tp-sector-chip" style={{'--tp-sector-color':sector?.color} as CSSProperties} onClick={()=>{if(openParent){openParent();return;}setOverdueOpen(false);setSubtaskFocusId(null);setFocusId(parent.id);}} title="Открыть основную задачу">{parent.title}</button>:<span className="tp-parent-chip">Подзадача</span>;
  };
  const overdueRow=(task:Task)=><div key={task.id} className={'tp-overdue-line'+(postponedIds.includes(task.id)?' tp-postponed-exit':'')}>{taskRow(task,!!task.parentTaskId)}<div className="tp-overdue-actions"><button type="button" className="tp-secondary tp-overdue-postpone" disabled={!!postponing||!canPostpone(task)} title={canPostpone(task)?BULK_POSTPONE_HELP:'Срок управляется автомониторингом'} onClick={()=>void postpone([task],'smart')}>Отложить</button></div></div>;
  const bulkPostpone=()=> <div className="tp-bulk-postpone"><button type="button" disabled={!!postponing||!overdueItems.some(canPostpone)} onClick={()=>void postpone(overdueItems,'all')}>{postponing==='all'?'Переносим…':'Отложить все'}</button><TestPageLocalDetails label="Как работает перенос" className="tp-bulk-help" buttonClassName="tp-bulk-help-button" trigger={<CircleHelp size={15}/>}><p>{BULK_POSTPONE_HELP}</p></TestPageLocalDetails></div>;

  return <div data-theme={theme} className={'tp-root tp-workspace ' + (theme === 'light' ? 'tp-light' : 'tp-dark')}>
    <ModuleRail active="planner"/>
    <div className="tp-shell">
      <aside className={'tp-sidebar' + (menuOpen ? ' is-open' : '')}>
        <a className="tp-brand" href="/test-page"><span className="tp-brand-icon"><ListTodo size={25}/></span><span><strong>Планировыч AI</strong><small>Личное пространство</small></span></a>
        <span className="tp-sidebar-caption">РАБОЧЕЕ ПРОСТРАНСТВО</span>
        <nav className="tp-nav" aria-label="Разделы Планировыча">
          {navigation.map(({key,title,icon:Icon}) => <button key={key} type="button"
            className={section === key ? 'selected' : ''} aria-current={section === key ? 'page' : undefined}
            onClick={() => {setRequestedNote(null);setSection(key);setMenuOpen(false);requestAnimationFrame(()=>{mainRef.current?.scrollTo({top:0,behavior:'instant'});window.scrollTo({top:0,behavior:'instant'});}); }}><Icon size={19}/><span>{title}</span>{section === key && <ChevronRight size={15}/>}</button>)}
        </nav>
        <div className="tp-sidebar-footer"><span className="tp-avatar">{(user?.name || user?.username || 'П').slice(0, 1).toUpperCase()}</span>
          <div><strong>{user?.name || user?.username || 'Гость'}</strong><small>{user ? 'Личные задачи' : 'Войдите в аккаунт'}</small></div></div>
      </aside>
      <main ref={mainRef} className={"tp-main"+(section==='calendar'?" tp-main-calendar":"")}>
        <header className="tp-topbar">
          <div className="tp-heading"><button type="button" className="tp-mobile-menu" onClick={() => setMenuOpen(!menuOpen)} aria-label="Разделы"><Menu size={21}/></button>
            <div><div className="tp-eyebrow"><span className="tp-desktop-module-label">ПЛАНИРОВЫЧ AI</span><span className="tp-compact-module-switch"><ModuleSwitcher active="planner"/></span></div><h1>{section === 'overview' ? 'Обзор продуктивности' : navigation.find(item => item.key === section)?.title}</h1></div></div>
          <div className="tp-actions">
            {user&&<div className="tp-global-search">
              <WorkspaceGlobalSearch key={user.id} userId={user.id} value={globalSearch} onChange={setGlobalSearch}
                tasks={searchRootTasks} subtasks={subtasks}
                onOpenTask={openCalendarItem} onOpenSubtask={task=>setSubtaskFocusId(task.id)}
                onOpenNote={id=>{setRequestedNote({id,serial:Date.now()});setSection('notes');}}/>
            </div>}
            <TestPageCalendarAdd global onCreate={kind=>{if(!user){setAuthMode('login');return;}if(kind==='TASK')setTestTaskDialog({});else setEventDialog({day:today,kind});}}/>
            {user && <button type="button" className="tp-settings-action" aria-label="Настройки" title="Настройки" onClick={() => {setSettingsSection('home');setSettingsOpen(true);}}><Settings size={17}/><span>Настройки</span></button>}
            {user&&<button type="button" className="tp-top-credit" onClick={()=>void openCredits()}>{activeSubscription?<SubscriptionWeeklyRing limit={user.subscriptionLimit}/>:<><Coins size={16}/><span>Кредиты: {formatCredits((user.aiCreditsMilli??(user.aiCredits??0)*1000)/1000)}</span></>}</button>}
            {user?.registrationPending&&<button type="button" className="auth-register-button" onClick={()=>setRegistrationVerify(true)}>Подтвердить почту</button>}{(!user||user.isGuest) && <><button className="auth-login-button" type="button" title="Войти" onClick={() => setAuthMode('login')}><LogIn size={16}/> <span>Войти</span></button><button className="auth-register-button" type="button" title="Регистрация" onClick={() => setAuthMode('register')}><UserPlus size={16}/> <span>Регистрация</span></button></>}
            <button type="button" className="tp-top-theme" aria-label={theme==='light'?'Включить тёмную тему':'Включить светлую тему'} title={theme==='light'?'Включить тёмную тему':'Включить светлую тему'} onClick={()=>changeThemeMode(theme==='light'?'dark':'light')}>{theme==='light'?<Moon size={18}/>:<Sun size={18}/>}</button>
            <button type="button" aria-label="Интеграции" title="Интеграции" onClick={() => setIntegrationOpen(true)}><SlidersHorizontal size={16}/><span>Интеграции</span></button>
            <a className="tp-about-icon" href="/about" aria-label="О сервисе" title="О сервисе"><CircleHelp size={18}/></a>
          </div>
        </header>
        {error && <div className="tp-alert" role="alert">{error}<button type="button" onClick={() => setError('')} aria-label="Скрыть"><X size={16}/></button></div>}
        {loading ? <div className="tp-loading"><Loader2 className="tp-spin" size={25}/> Загружаем задачи…</div> : !user ? (
          <section className="tp-welcome"><span className="tp-kicker"><Sparkles size={16}/> Меньше хаоса, больше результата</span><h2>Держите задачи<br/><em>под контролем.</em></h2>
            <p>Понятный обзор дел, ближайших подзадач и прогресса. Войдите, чтобы увидеть ваши настоящие задачи, сектора и заметки.</p>
            <div className="tp-welcome-actions"><button className="tp-primary" onClick={() => setAuthMode('login')}>Войти</button><button onClick={() => setAuthMode('register')}>Создать аккаунт</button></div>
          </section>
        ) : <>
          {section === 'overview' && <>
            {!heroHidden?<section className="tp-hero">
              <div><span className="tp-kicker"><Sparkles size={16}/> Ваш день в порядке</span>
                <h2>Держите задачи<br/><em>под контролем.</em></h2>
                <p>Задачи, ближайшие шаги и результаты в одном спокойном пространстве.</p>
                <button type="button" className="tp-hero-add" onClick={() => setTestTaskDialog({})}><Plus size={16}/> Добавить задачу</button>
              </div>
              <div className="tp-hero-art" aria-hidden="true"><div className="tp-orbit one"/><div className="tp-orbit two"/><div className="tp-hero-main"><Check size={86} strokeWidth={4}/></div><div className="tp-art-satellite small"/><div className="tp-art-satellite big"/></div>
              <button type="button" className="tp-hero-collapse" onClick={toggleHero} aria-expanded="true"
                aria-label="Свернуть приветственный блок" title="Свернуть блок"><ChevronUp size={18}/></button>
            </section>:<button type="button" className="tp-hero-restore" onClick={toggleHero}
              aria-expanded="false"><ChevronDown size={16}/> Развернуть приветственный блок</button>}
            <div className="tp-progress-grid">
              {progressCard('План на сегодня', todayDone, todayTasks.length, todayTasks.length ? 'Задачи и подзадачи, назначенные на сегодня' : 'На сегодня задач и подзадач пока нет')}
              {progressCard('Общий прогресс', totalDone, rootTasks.length, 'Выполнено из всех ваших задач')}
              <TestPageAchievements key={user.id} progress={achievementProgress} error={achievementError} onReward={wardrobe.showReward}/>
            </div>
            <div className="tp-overview-duo">
              <TestPageHabits key={user.id} userId={user.id} compact timeZone={timeZone} onProgressChange={()=>setAchievementRevision(v=>v+1)}/>
              <TestPageRating user={user}/>
            </div>

            <div className="tp-overview-period-bar"><div><CalendarDays size={18}/><strong>Период задач</strong></div><div className="tp-overview-period-switch" role="group" aria-label="Период задач на обзоре">{(['today','tomorrow','week'] as const).map(period=><button type="button" key={period} aria-pressed={overviewPeriod===period} onClick={()=>setOverviewPeriod(period)}>{period==='today'?'Сегодня':period==='tomorrow'?'Завтра':'На неделю'}</button>)}</div></div>
            <div className="tp-board">
              <section className="tp-card tp-overview-tasks-card"><div className="tp-card-head tp-overview-tasks-head"><div><h2>Мои задачи</h2><p>{overviewPeriodLabel} · Ваши приоритеты</p></div>
                <div className="tp-overview-task-tools">
                  {overviewSearchOpen&&<label className="tp-overview-search-field tp-overview-search-inline">
                    <input type="text" autoFocus value={overviewQuery} onChange={event=>setOverviewQuery(event.target.value)}
                      onKeyDown={event=>{if(event.key==='Escape'){setOverviewSearchOpen(false);setOverviewQuery('');}}}
                      placeholder="Найти…" aria-label="Фильтр моих задач"/>
                    {overviewQuery&&<button type="button" onClick={()=>setOverviewQuery('')} aria-label="Очистить фильтр"><X size={15}/></button>}
                  </label>}
                  <button type="button" className="tp-overview-search-toggle" aria-label="Поиск в моих задачах"
                    title="Поиск в моих задачах" aria-expanded={overviewSearchOpen}
                    onClick={()=>{setOverviewSearchOpen(current=>!current);setOverviewQuery('');}}><Search size={18}/></button>
                  <button type="button" className="tp-overview-filter-trigger" onClick={()=>setOverviewFiltersOpen(true)} aria-label="Фильтры обзора"><SlidersHorizontal size={16}/> Фильтры{overviewFilterCount>0&&<b className="tp-filter-count">{overviewFilterCount}</b>}</button>
                  <button type="button" onClick={openAllTasks}>Все задачи <ChevronRight size={16}/></button>
                  <button type="button" className="tp-overdue-indicator" onClick={()=>setOverdueOpen(true)} aria-label={'Просрочено: '+overdueItems.length}><Clock3 size={15}/> Просрочено <b>{overdueItems.length}</b></button>
                </div></div>

                
                <div className="tp-overview-task-list">{overviewTasks.slice(0,6).map(task=>taskRow(task))}</div>
                {!overviewTasks.length&&<p className="tp-empty">{overviewQuery.trim()?'По вашему запросу задач не найдено.':'Нет активных задач на выбранный период.'}</p>}
                <button type="button" className="tp-add-inline" onClick={() => setTestTaskDialog({})}><Plus size={16}/> Добавить задачу</button>
              </section>
              <section className="tp-card tp-upcoming-card"><div className="tp-card-head"><div><h2>Ближайшие подзадачи</h2><p>{overviewPeriodLabel} · Конкретные следующие шаги</p></div><button type="button" onClick={()=>{setUpcomingLimit(40);setUpcomingOpen(true);}}>Посмотреть все <ChevronRight size={16}/></button></div>
                <div className="tp-upcoming-list">{upcomingSubtasks.slice(0,9).map(task => taskRow(task, true))}
                {!upcomingSubtasks.length && <p className="tp-empty">Нет подзадач на выбранный период.</p>}</div>
              </section>
            </div>
          </>}
          {section === 'tasks' && <section className="tp-work-area">
            <div className="tp-section-heading"><div><p>Ваши дела по секторам, срокам и статусу.</p></div><div className="tp-calendar-section-actions"><button className="tp-secondary tp-action-create" onClick={() => setTestTaskDialog({})}><Plus size={17}/> Задача</button></div></div>
            <div className="tp-filters">
              <label className="tp-search"><Search size={17}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Найти задачу…" aria-label="Поиск задач"/></label>
              <CustomSelect value={sphereFilter} onChange={setSphereFilter} ariaLabel="Фильтр по сектору"
                className="tp-filter-select" detachedPopup popupVariant="settings" menuClassName="tp-dropdown-menu tp-task-filter-menu"
                options={[{value:'all',label:'Все сектора'},{value:'none',label:'Без сектора'},...spheres.map(sphere=>({value:sphere.id,label:sphere.name,color:sphere.color}))]}/>
              <CustomSelect value={statusFilter} onChange={setStatusFilter} ariaLabel="Фильтр по статусу"
                className="tp-filter-select" detachedPopup popupVariant="settings" menuClassName="tp-dropdown-menu tp-task-filter-menu"
                options={[{value:'active',label:'Активные'},{value:'all',label:'Все статусы'},{value:'done',label:'Выполненные'}]}/>
              <CustomSelect value={deadlineFilter} onChange={value=>setDeadlineFilter(value as DeadlineFilter)} ariaLabel="Фильтр по времени" className="tp-filter-select" detachedPopup popupVariant="settings" menuClassName="tp-dropdown-menu tp-task-filter-menu" options={[{value:'all',label:'Все сроки'},{value:'today',label:'Сегодня'},{value:'tomorrow',label:'Завтра'},{value:'week',label:'Ближайшие 7 дней'},{value:'month',label:'Ближайшие 30 дней'},{value:'overdue',label:'Просрочено'},{value:'none',label:'Без срока'}]}/>
              <CustomSelect value={importanceFilter} onChange={setImportanceFilter} ariaLabel="Сортировка по важности" className="tp-filter-select" detachedPopup popupVariant="settings" menuClassName="tp-dropdown-menu tp-task-filter-menu" options={importanceOptions}/>
              <button type="button" className="tp-secondary tp-reset-filters" onClick={event=>{if(!allFilterCount){setFilterWarning({id:Date.now(),anchor:event.currentTarget,text:"Активных фильтров нет."});return;}setFilterWarning(null);resetAllFilters();}}>Сбросить{allFilterCount>0&&<b className="tp-filter-count">{allFilterCount}</b>}</button>
            </div>
            
            {spheres.filter(sphere => sphereFilter === 'all' || sphereFilter === sphere.id).map(sphere => {
              const bySector = visibleTasks.filter(task => task.sphereId === sphere.id);
              if (!bySector.length) return null;
              return <section className="tp-card tp-sector-list" key={sphere.id}><div className="tp-sector-heading"><span className="tp-sector-marker" style={{ background: sphere.color }}/><h3>{sphere.name}</h3><span>{bySector.length}</span></div>{bySector.map(task => taskRow(task))}</section>;
            })}
            {(sphereFilter === 'all' || sphereFilter === 'none') && visibleTasks.some(task => !task.sphereId) && <section className="tp-card tp-sector-list"><div className="tp-sector-heading"><span className="tp-sector-marker neutral"/><h3>Без сектора</h3></div>{visibleTasks.filter(task => !task.sphereId).map(task => taskRow(task))}</section>}
            {!visibleTasks.length && <p className="tp-empty tp-card">Задач по выбранным фильтрам нет.</p>}
          </section>}
          {section === 'goals' && user&&<TestPageGoals key={user.id} tasks={tasks} spheres={spheres} timeZone={timeZone} clock={clock} onChanged={refresh} renderTask={(task,beforeOpen)=>taskRow(task,true,false,false,beforeOpen)} onNewTask={goal=>setTestTaskDialog({goalId:goal.id,goalSphereId:goal.sphereId})}/>}
          {section === 'calendar' && <section className="tp-work-area tp-full-calendar" aria-label="Расписание">{calendar(tasks)}</section>}
          {section === 'sectors' && <section className="tp-work-area"><div className="tp-section-heading"><div><p>Разделите проекты и направления жизни по цветам.</p></div><button className="tp-secondary tp-action-create" onClick={() => setSectorEditor('new')} disabled={spheres.length >= 8}><Plus size={17}/> Добавить сектор</button></div>
            <div className="tp-sector-grid">{spheres.map(sphere => <article className="tp-card tp-sector-card tp-sector-interactive" key={sphere.id} onClick={event=>{if(event.target instanceof Element&&event.target.closest("button,a,input,select,textarea"))return;setSectorEditor(sphere);}}>
              <div className="tp-sector-tile" style={{ background: sphere.color + '22', color: sphere.color }}><FolderKanban size={25}/></div>
              <div><h3>{sphere.name}</h3><p>{rootTasks.filter(task => task.sphereId === sphere.id).length} задач</p></div>
              <div className="tp-sector-actions"><button type="button" className="tp-action-edit" onClick={() => setSectorEditor(sphere)}><Settings2 size={16}/> Настроить</button><button type="button" className="tp-action-delete" onClick={() => void deleteSphere(sphere)} aria-label={'Удалить сектор ' + sphere.name}><Trash2 size={16}/></button></div>
            </article>)}</div>{!spheres.length && <div className="tp-card tp-empty">Пока нет секторов. Создайте первый для группировки задач.</div>}
          </section>}
          {section === 'notes' && <section className="tp-work-area tp-notes-area"><div className="tp-section-heading"><div><h2>Мои заметки</h2><p>Списки, группы и редактор заметок.</p></div></div>
            <StandaloneNotesWorkspace key={user.id} userId={user.id} mode="inline" requestedNote={requestedNote}
              editorOutsideInline onRequestedNoteDismissed={()=>setRequestedNote(null)} onClose={() => {setRequestedNote(null);setSection('overview');}}/>
          </section>}
          <footer className="tp-footer">Планировыч AI · Задачи, привычки и ИИ в одном пространстве.</footer>
        </>}
      </main>
    </div>
    {user&&createPortal(<div data-theme={theme} className={'tp-root tp-floating-layer '+(theme==='light'?'tp-light':'tp-dark')}>
      <TestPageChat historyOwnerId={user.id} key={user.id+':'+Boolean(user.isGuest)} guest={Boolean(user.isGuest)} onRegister={()=>{setAssistantOpen(false);setAuthMode('register');}} visible={assistantOpen&&!taskChatSelected} contextTask={floatingChatTask} onSelectContext={selectChatContext} activeSubscription={activeSubscription} theme={theme} tasks={tasks} spheres={spheres}
      notifications={systemNotices}
      onActivityChange={setAssistantActivity} onOpenNotification={openNotice}
      onOpenCheckups={() => { setAssistantOpen(false);setSettingsSection('checkup'); setSettingsOpen(true); }}
      incomingMessage={manualCheckup} incomingFiles={mascotFiles}
      onClose={() => setAssistantOpen(false)}
      onOpenTask={task => { setAssistantOpen(false); task.parentTaskId ? setSubtaskFocusId(task.id) : setFocusId(task.id); }}
      onDataChanged={() => void refresh()}/>
      {floatingChatTask&&<TestPageChat key={'task:'+user.id+':'+floatingChatTask.id}
        floatingTask task={floatingChatTask} contextTask={floatingChatTask} onSelectContext={selectChatContext} visible={assistantOpen&&taskChatSelected&&!taskContextLoading} guest={Boolean(user.isGuest)} onRegister={()=>{setAssistantOpen(false);setAuthMode('register');}}
        activeSubscription={activeSubscription} theme={theme} tasks={tasks} spheres={spheres}
        onActivityChange={setTaskAssistantActivity} onSuccessfulReply={taskId=>{if(taskId===focusId||taskLookup.get(taskId)?.parentTaskId===focusId)focusSession.awardAction(.1,'ai');}} onClose={()=>setAssistantOpen(false)}
        onOpenTask={task=>{resetTaskChat();setAssistantOpen(false);if(task.parentTaskId)setSubtaskFocusId(task.id);else{setSubtaskFocusId(null);setFocusId(task.id);}}}
        onDataChanged={()=>void refresh()}/>}
      <div className="mascot-wardrobe-anchor tp-mascot-dressing">
      <PlanikReplySpeech simple active={compactChatActivity.busy} text={compactChatActivity.reply??''} chatVisible={assistantOpen||taskContextLoading}/>
      {floatingChatTaskId&&taskContextLoading&&<div className="tp-task-context-speech" role="status"><Loader2 size={17} className="tp-spin" aria-hidden="true"/><span>Загружаю контекст задачи<span className="tp-context-dots" aria-hidden="true"><i/><i/><i/></span></span></div>}
      <button className="tp-mascot" type="button" aria-label="Открыть чат с Плаником" aria-expanded={assistantOpen} disabled={!!floatingChatTaskId&&taskContextLoading}
      onClick={()=>setAssistantOpen(previous=>!previous)}>
      <PlanikMascot onFilesDrop={files=>{resetTaskChat();setMascotFiles(files);setAssistantOpen(true);}} notificationCount={unreadCount} celebrationKey={celebrationKey} completion={planikCompletion} rating={ratingCelebration}
        busy={(!!floatingChatTaskId&&taskContextLoading)||taskAssistantActivity.busy||assistantActivity.busy} progress={floatingChatTaskId&&taskContextLoading?'analyzing_request':taskAssistantActivity.busy?taskAssistantActivity.progress:assistantActivity.progress} skinId={wardrobe.rendered('planner')}/>
    </button><MascotWardrobeTrigger onClick={wardrobe.show}/></div>
    </div>,document.body)}
    <TestPageWindowPresence>{wardrobe.open&&<MascotWardrobeDialog wardrobe={wardrobe} variant="planner" theme={theme}/>}</TestPageWindowPresence>
    {filterWarning&&section==='tasks'&&<ExitWarning key={filterWarning.id} warning={filterWarning} theme={theme}/>}
    {noticeToast&&createPortal(<button type="button" className={'tp-system-notice-toast tp-toast-'+theme} onClick={()=>openNotice(noticeToast)}
      aria-label="Открыть системное уведомление">
      {noticeToast.eventKey?.startsWith('monitoring:')?<><strong>{noticeToast.content.split(/\r?\n/)[0]?.trim()}</strong><span className="tp-notice-detail">{noticeToast.content.split(/\r?\n/)[1]?.trim()}</span></>:<><span className="tp-notice-label">⚙️ Системное уведомление</span><strong>{noticeToast.content}</strong></>}
    </button>,document.body)}
    {selectedNotice&&createPortal(<div className={'tp-root tp-floating-layer tp-'+theme}><div className="tp-overlay tp-notice-detail-overlay" onMouseDown={event=>{if(event.target===event.currentTarget)setSelectedNotice(null);}}><section className="tp-dialog tp-notice-detail-dialog" role="dialog" aria-modal="true" aria-label="Системное уведомление"><header><div><h2>Системное уведомление</h2><p>{new Date(selectedNotice.createdAt).toLocaleString('ru-RU')}</p></div><button type="button" aria-label="Закрыть" onClick={()=>setSelectedNotice(null)}><X size={19}/></button></header><div className="tp-dialog-content"><p>{selectedNotice.content}</p>{mealReminderId(selectedNotice.eventKey)?<NutritionMealReminder eventKey={selectedNotice.eventKey}/>:<button type="button" className="tp-secondary" onClick={()=>navigateNotice(selectedNotice)}>{selectedNotice.taskId&&taskLookup.has(selectedNotice.taskId)?'Открыть задачу':'Открыть чат с ИИ'}</button>}</div></section></div></div>,document.body)}
    <TestPageWindowPresence>{progressOpen&&<div className="tp-overlay tp-progress-dialog-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)setProgressOpen(null);}}>
      <section className="tp-dialog tp-progress-dialog" role="dialog" aria-modal="true" aria-label={progressOpen==='today'?'План на сегодня':'Общий прогресс'}>
        <header><div><h2>{progressOpen==='today'?'План на сегодня':'Общий прогресс'}</h2><p>{progressOpen==='today'?todayDone+' из '+todayTasks.length+' выполнено':totalDone+' из '+rootTasks.length+' задач выполнено'}</p></div><button type="button" autoFocus aria-label="Закрыть" onClick={()=>setProgressOpen(null)}><X size={19}/></button></header>
        <div className="tp-dialog-content tp-progress-dialog-content">
          {progressOpen==='today'?<>{([['Выполнено',todayTasks.filter(isDone)],['Осталось',todayTasks.filter(t=>!isDone(t))]] as const).map(([label,rows])=><section className="tp-progress-task-group" key={label}><h3>{label} <small>{rows.length}</small></h3>{rows.length?rows.map(t=>t.completedOccurrence?<div key={t.id} className="tp-task-row is-done" aria-label="Выполненная постоянная задача"><Check size={16}/><span className="tp-task-open">{t.title}</span><Repeat size={14}/></div>:taskRow(t,true,false,true)):<p className="tp-progress-empty">Нет задач</p>}</section>)}</>:<>
          <div className="tp-progress-total"><div className="tp-progress-head"><strong>{totalDone}<span> / {rootTasks.length}</span></strong><b>{percent(totalDone,rootTasks.length)}%</b></div><div className="tp-progress-track" role="progressbar" aria-label="Выполнение основных задач" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent(totalDone,rootTasks.length)}><span style={{width:percent(totalDone,rootTasks.length)+'%'}}/></div><p>Осталось основных задач: <b>{remainingCount}</b></p><p>Подзадачи: <b>{subtasks.filter(isDone).length} / {subtasks.length}</b> выполнено</p></div>
          <section className="tp-progress-sector-list"><h3>Осталось по секторам</h3>{sectorStats.length?sectorStats.map(s=><div key={s.id} className="tp-progress-sector"><div><span className="tp-progress-sector-dot" style={{background:s.color}}/><strong>{s.name}</strong><b>{s.remaining} / {s.total}</b></div><div className="tp-progress-sector-track" role="progressbar" aria-label={'Осталось в секторе '+s.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent(s.remaining,s.total)}><span style={{width:percent(s.remaining,s.total)+'%',background:s.color}}/></div><small>{percent(s.remaining,s.total)}% задач сектора осталось · {percent(s.remaining,remainingCount)}% всех активных</small></div>):<p className="tp-progress-empty">Пока нет задач</p>}</section>
          <button type="button" className="tp-primary tp-progress-active-link" onClick={()=>{setProgressOpen(null);resetAllFilters();setSection('tasks');}}>Посмотреть невыполненные задачи <ChevronRight size={16}/></button>
          </>}
        </div>
      </section>
    </div>}</TestPageWindowPresence>
    <TestPageWindowPresence>{overviewFiltersOpen&&<div className="tp-overlay tp-overview-filter-overlay" onMouseDown={event=>{if(event.target===event.currentTarget)setOverviewFiltersOpen(false);}}><section className="tp-dialog" role="dialog" aria-modal="true" aria-label="Фильтры обзора"><header><h2>Фильтры задач{overviewFilterCount>0&&' · '+overviewFilterCount}</h2><button type="button" aria-label="Закрыть" onClick={()=>setOverviewFiltersOpen(false)}><X size={19}/></button></header><div className="tp-dialog-content tp-overview-filter-fields">
      <label>Сектор<select aria-label="Сектор" value={overviewFilters.sphere} onChange={e=>setOverviewFilters(f=>({...f,sphere:e.target.value}))}><option value="all">Все сектора</option><option value="none">Без сектора</option>{spheres.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label>Статус<select aria-label="Статус" value={overviewFilters.status} onChange={e=>setOverviewFilters(f=>({...f,status:e.target.value}))}><option value="active">Активные</option><option value="all">Все статусы</option><option value="done">Выполненные</option></select></label>
      <label>Срок<select aria-label="Срок" value={overviewFilters.deadline} onChange={e=>setOverviewFilters(f=>({...f,deadline:e.target.value as DeadlineFilter}))}>{[{value:'all',label:'Выбранный период'},{value:'today',label:'Сегодня'},{value:'tomorrow',label:'Завтра'},{value:'week',label:'Ближайшие 7 дней'},{value:'month',label:'Ближайшие 30 дней'},{value:'overdue',label:'Просрочено'},{value:'none',label:'Без срока'}].map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
      <label>Сортировка по важности<select aria-label="Важность" value={overviewFilters.importance} onChange={e=>setOverviewFilters(f=>({...f,importance:e.target.value}))}>{importanceOptions.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
      <div className="tp-parent-completion-actions"><button type="button" className="tp-secondary" onClick={resetOverviewFilters}>Сбросить всё</button><button type="button" className="tp-primary tp-action-edit" onClick={()=>setOverviewFiltersOpen(false)}>Готово</button></div></div></section></div>}</TestPageWindowPresence>
    <TestPageWindowPresence>{sectorPickTaskId&&taskLookup.get(sectorPickTaskId)&&<div className="tp-overlay tp-sector-pick-overlay" onMouseDown={event=>{if(event.target===event.currentTarget)setSectorPickTaskId(null);}}><section className="tp-dialog" role="dialog" aria-modal="true" aria-label="Выбрать сектор"><header><h2>Выбрать сектор</h2><button type="button" aria-label="Закрыть" onClick={()=>setSectorPickTaskId(null)}><X size={19}/></button></header><div className="tp-dialog-content tp-sector-pick-list">{[{id:'',name:'Без сектора',color:'#64748b'},...spheres].map(s=><button type="button" key={s.id} aria-pressed={(taskLookup.get(sectorPickTaskId)?.sphereId||'')===s.id} disabled={busy} onClick={async()=>{setBusy(true);try{const saved=await api.updateTask(sectorPickTaskId,{sphereId:s.id||null});setTasks(items=>items.map(t=>t.id===saved.id?{...t,sphereId:saved.sphereId}:t));setSectorPickTaskId(null);await refresh();}catch(cause){setError(errorText(cause));}finally{setBusy(false);}}}><span className="tp-sector-marker" style={{background:s.color}}/>{s.name}{(taskLookup.get(sectorPickTaskId)?.sphereId||'')===s.id&&<Check size={16}/>}</button>)}</div></section></div>}</TestPageWindowPresence>
    <TestPageWindowPresence>{deadlineTaskId&&taskLookup.get(deadlineTaskId)&&<TestPageDeadlineDialog key={deadlineTaskId} task={taskLookup.get(deadlineTaskId)!} timeZone={timeZone} tasks={tasks} spheres={spheres} onSave={value=>updateDueDate(taskLookup.get(deadlineTaskId)!,value)} onClose={()=>setDeadlineTaskId(null)}/>}</TestPageWindowPresence>
    <TestPageWindowPresence>{upcomingOpen&&<div className="tp-overlay tp-overdue-overlay" onMouseDown={event=>{if(event.target===event.currentTarget)setUpcomingOpen(false);}}><section className="tp-dialog tp-overdue-dialog" role="dialog" aria-modal="true" aria-label="Все ближайшие подзадачи"><header><div><h2>Ближайшие подзадачи</h2><p>{upcomingSubtasks.length} подзадач</p></div><button type="button" aria-label="Закрыть" onClick={()=>setUpcomingOpen(false)}><X size={19}/></button></header><div className="tp-dialog-content tp-overdue-dialog-list">{upcomingSubtasks.slice(0,upcomingLimit).map(task=>taskRow(task,true))}{!upcomingSubtasks.length&&<p>Нет подзадач на выбранный период.</p>}{upcomingLimit<upcomingSubtasks.length&&<button type="button" className="tp-secondary" onClick={()=>setUpcomingLimit(value=>value+40)}>Показать ещё</button>}</div></section></div>}</TestPageWindowPresence>
    <TestPageWindowPresence>{overdueOpen&&<div className="tp-overlay tp-overdue-overlay" onMouseDown={event=>{if(event.target===event.currentTarget)setOverdueOpen(false);}}><section className="tp-dialog tp-overdue-dialog" role="dialog" aria-modal="true" aria-label="Все просроченные задачи и подзадачи"><header><div><h2>Все просроченные</h2><p>{overdueItems.length} задач и подзадач</p></div><div className="tp-overdue-header-actions">{bulkPostpone()}<button type="button" onClick={()=>setOverdueOpen(false)} aria-label="Закрыть"><X size={19}/></button></div></header><div className="tp-dialog-content tp-overdue-dialog-list">{overdueItems.map(overdueRow)}{!overdueItems.length&&<p>Просроченных задач нет.</p>}</div></section></div>}</TestPageWindowPresence>
    <TestPageWindowPresence exitMs={100}>{focusTask && <FocusedTaskWindowFrame completed={isDone(focusTask)}>{focusSession.open&&<SimpleFocusTimer session={focusSession} theme={theme}/>}<div className={'tp-focus-dialog'+(!focusSubtasks.length?' tp-focus-empty':'')+(completingTaskId===focusTask.id?' is-completing':'')+(reopeningTaskId===focusTask.id?' is-reopening':'')} role="dialog" aria-modal="true" aria-label="Фокус задачи">
      <header><div><span className="tp-eyebrow">ФОКУС ЗАДАЧИ</span><div className="tp-focus-title-line">{titleEdit?.id===focusTask.id?<form className="tp-focus-title-edit" onSubmit={event=>{event.preventDefault();void saveFocusTitle();}}><input autoFocus aria-label="Название задачи" maxLength={180} value={titleEdit.value} onChange={event=>setTitleEdit({id:focusTask.id,value:event.target.value})} onKeyDown={event=>{if(event.key==='Escape')setTitleEdit(null);}}/><button type="submit" disabled={titleSaving||!titleEdit.value.trim()} aria-label="Сохранить название"><Check size={17}/></button><button type="button" disabled={titleSaving} onClick={()=>setTitleEdit(null)} aria-label="Отменить редактирование"><X size={17}/></button></form>:<><h2>{focusTask.title}<SharedTaskIcon task={focusTask}/></h2><button className="tp-title-pencil" type="button" aria-label="Изменить название задачи" title="Изменить название" onClick={()=>setTitleEdit({id:focusTask.id,value:focusTask.title})}><Pencil size={15}/></button></>}</div>
        <div className="tp-focus-meta">{sectorChip(focusTask,true)}{focusTask.isRecurring&&<Repeat size={15} aria-label="Повторяющаяся задача"/>}<button type="button" className="tp-focus-date" disabled={focusTask.aiMonitoringEnabled} onClick={()=>setDeadlineTaskId(focusTask.id)} title="Изменить или очистить срок">{deadlineLabel(focusTask,false)}</button></div></div>
        <div className="tp-focus-header-actions">
          <button type="button" className={'tp-focus-complete'+(isDone(focusTask)?' is-complete':'')}
            disabled={completingTaskId===focusTask.id}
            data-completed-task-allow aria-label={isDone(focusTask)?'Вернуть задачу в работу':'Выполнить задачу'}
            onClick={event => { if(!guardFocusExit(event.currentTarget))return;void saveFocusDescription().then(()=>setComplete(focusTask)).catch(cause=>setError(errorText(cause))); }}>
            {isDone(focusTask)?'Вернуть в работу':'Выполнить'}
          </button>
          <button type="button" className="tp-save-close" data-completed-task-allow title="Сохранить и закрыть" aria-label="Сохранить и закрыть" onClick={closeFocus} disabled={focusClosing}>{focusClosing?<Loader2 size={19} className="tp-spin"/>:<Check size={19}/>}</button>
          <button type="button" data-completed-task-allow onClick={closeFocus} disabled={focusClosing} aria-label="Закрыть"><X size={19}/></button>
        </div>
      </header>
      <div className="tp-focus-scroll-body" onScroll={()=>setSubtaskFilterOpen(false)}>
      <div className="tp-focus-description">
        <span className="tp-focus-description-label">Описание задачи</span>
        <ResizableDescriptionSurface storageKey={'btm:'+user?.id+':test-page:focus-description-height'}
          initialHeight={146} minHeight={100} maxHeight={320} className="tp-focus-description-resizable">
          <TaskDescriptionInput readOnly={isDone(focusTask)} value={focusDescription} onChange={editFocusDescription}
            richInlineEditing enterCreatesLineBreak
            placeholder="Нажмите, чтобы добавить описание…" className="tp-focus-description-editor"/>
        </ResizableDescriptionSurface>
        <div className="tp-focus-attachment-tools"><button type="button" className="tp-description-notes-button" onClick={()=>setFocusNotesOpen(true)}>
          <Settings2 size={15}/> Редактировать описание
        </button><TestPageFocusAttachments key={focusTask.id} taskId={focusTask.id} readOnly={isDone(focusTask)}/></div>
      </div>
      <div className="tp-focus-subtitle"><strong>Подзадачи</strong>
        <span>{focusSubtasks.filter(isDone).length} из {focusSubtasks.length} выполнено</span>
        <div className="tp-focus-filter"><button type="button" className={'tp-secondary'+(subtaskFilterMode!=='none'||selectedSubtaskAuthor?' tp-filter-active':'')} aria-expanded={subtaskFilterOpen} onClick={()=>setSubtaskFilterOpen(open=>!open)}>Фильтровать</button>
          {subtaskFilterOpen&&<div className="tp-focus-filter-menu">{([{mode:'urgency',label:'По срочности'},{mode:'importance',label:'По важности'},{mode:'none',label:'Без фильтра'}] as const).map(option=><button type="button" key={option.mode} aria-pressed={subtaskFilterMode===option.mode} onClick={()=>{setSubtaskFilterMode(option.mode);if(option.mode==='none')setSubtaskAuthors(prev=>({...prev,[focusTask.id]:null}));setSubtaskFilterOpen(false);}}>{option.label}</button>)}
          {!!focusTask.collaborationMembers?.length&&<div className="tp-filter-authors"><small>По участнику</small><button type="button" aria-pressed={!selectedSubtaskAuthor} onClick={()=>{setSubtaskAuthors(prev=>({...prev,[focusTask.id]:null}));setSubtaskFilterOpen(false);}}>Все</button>{focusTask.collaborationMembers.map(member=><button type="button" key={member.userId} style={{'--author-color':member.color} as CSSProperties} aria-pressed={selectedSubtaskAuthor===member.userId} onClick={()=>{setSubtaskAuthors(prev=>({...prev,[focusTask.id]:selectedSubtaskAuthor===member.userId?null:member.userId}));setSubtaskFilterOpen(false);}}>{member.name}</button>)}</div>}</div>}</div>
        <button type="button" className="tp-focus-add-subtask" onClick={() => setTestTaskDialog({parentTask:focusTask})}>
          <Plus size={16}/> Добавить
        </button>
      </div>
      <div className="tp-focus-subtasks" onScroll={()=>setSubtaskFilterOpen(false)}>{visibleFocusSubtasks.map(item => taskRow(item, true, true))}{!visibleFocusSubtasks.length && <p className="tp-empty">{focusSubtasks.length?'Нет подзадач выбранного участника.':'Подзадач пока нет.'}</p>}</div>
      </div>
      <div className="tp-focus-actions"><button className="tp-secondary tp-focus-delete" type="button" disabled={busy} onClick={event=>{if(guardFocusExit(event.currentTarget))void saveFocusDescription().then(()=>deleteTestTask(undefined,focusTask)).catch(cause=>setError(errorText(cause)));}}><Trash2 size={16}/> Удалить</button><button className="focus-mode-button tp-focus-timer-toggle" type="button" title="Режим концентрации" aria-label="Режим концентрации" aria-pressed={focusSession.open} onClick={event=>focusSession.toggle(event.currentTarget)}><Timer size={19}/></button><button className="tp-secondary tp-task-config-action" type="button" onClick={() => { void saveFocusDescription().then(()=>setTestTaskDialog({ task: focusTask })).catch(cause=>setError(errorText(cause))); }}><Settings2 size={16}/> Настроить задачу</button>
        <button className="tp-primary tp-ask-ai tp-action-feature tp-action-soft" type="button" onClick={() => { void saveFocusDescription().then(() => { if(activeFocusRef.current===focusTask.id)openTaskChat(focusTask.id); }).catch(cause=>setError(errorText(cause))); }}>
          <Sparkles size={16}/> Спросить ИИ</button>
      </div>
    </div></FocusedTaskWindowFrame>}</TestPageWindowPresence>
    <TestPageWindowPresence>{focusNotesOpen&&focusTask&&!isDone(focusTask)&&<NotesEditor key={focusTask.id} heading="Описание задачи"
      value={focusDescription} onChange={editFocusDescription} showSaveAction
      onClose={()=>{void saveFocusDescription().then(()=>setFocusNotesOpen(false)).catch(cause=>setError(errorText(cause)));}}/>}</TestPageWindowPresence>
    <TestPageWindowPresence exitMs={100}>{subtaskFocus&&user&&testTaskDialog?.task?.id!==subtaskFocus.id&&<TestPageSubtaskFocus key={subtaskFocus.id}
      task={subtaskFocus} completing={completingTaskId===subtaskFocus.id} reopening={reopeningTaskId===subtaskFocus.id}
      parentTask={subtaskFocus.parentTaskId ? taskLookup.get(subtaskFocus.parentTaskId) : undefined}
      userId={user.id} timeZone={timeZone} renderParentChip={openParent=>parentChip(subtaskFocus,openParent)} onOpenParent={()=>{if(subtaskFocus.parentTaskId){setSubtaskFocusId(null);setFocusId(subtaskFocus.parentTaskId);}}} onOpenDeadline={()=>setDeadlineTaskId(subtaskFocus.id)}
      onClose={()=>setSubtaskFocusId(null)}
      onSaveDescription={async description=>{
        const saved=await api.updateTask(subtaskFocus.id,{description});
        setTasks(current=>current.map(task=>task.id===saved.id?{...task,description:saved.description}:task));
      }}
      onToggleComplete={async()=>{await setComplete(subtaskFocus);}}
      onSettings={()=>setTestTaskDialog({task:subtaskFocus})} onDelete={()=>deleteTestTask(undefined,subtaskFocus)}
      onOpenComments={subtaskFocus.isCollaborative?()=>setCommentsId(subtaskFocus.id):undefined}
      onAskAi={()=>{if(activeSubtaskFocusRef.current===subtaskFocus.id)openTaskChat(subtaskFocus.id);}}/>}</TestPageWindowPresence>
    <TestPageWindowPresence>{USE_LEGACY_TASK_CHAT && focusChatId && taskLookup.get(focusChatId) && <TestPageChat key={focusChatId}
      onActivityChange={setTaskAssistantActivity} activeSubscription={activeSubscription}
      theme={theme} onOpenCheckups={() => { setFocusChatId(null);setSettingsSection('checkup'); setSettingsOpen(true); }}
      task={taskLookup.get(focusChatId)} tasks={tasks} spheres={spheres} onSuccessfulReply={taskId=>{if(taskId===focusId||taskLookup.get(taskId)?.parentTaskId===focusId)focusSession.awardAction(.1,'ai');}} onDataChanged={() => void refresh()}
      onClose={() => setFocusChatId(null)}
      onOpenTask={task => { setFocusChatId(null); task.parentTaskId ? setSubtaskFocusId(task.id) : setFocusId(task.id); }}/>}</TestPageWindowPresence>

    <TestPageWindowPresence>{settingsOpen && user && <TestPageSettings user={user} suspended={!!storageSource} initialSection={settingsSection} themeMode={themeMode} onThemeMode={changeThemeMode}
      onUserUpdated={setUser} onClose={() => {setSettingsOpen(false);setSettingsSection('home');}}
      onOpenSource={(file,history)=>{
        if(file.taskId){
          const task=taskLookup.get(file.taskId);if(!task)return false;
          if(file.kind!=='task'&&((history&&!history.recent)||task.taskType==='EVENT'||task.taskType==='REMINDER'))return false;
          if(!task.parentTaskId&&task.taskType!=='EVENT'&&task.taskType!=='REMINDER'&&focusId!==task.id&&!guardFocusExit())return false;
          if(file.kind==='task'){
            setAssistantOpen(false);
            setStorageSource({type:task.taskType==='EVENT'||task.taskType==='REMINDER'?'event':task.parentTaskId?'subtask':'task',id:task.id});
            openCalendarItem(task);
          }else{
            // The floating task chat is bound to an existing focus window.
            if(task.parentTaskId)setSubtaskFocusId(task.id);else setFocusId(task.id);
            setStorageSource({type:'chat',id:task.id});
            setFocusChatId(task.id);setGeneralForContext(false);setTaskContextLoading(false);setAssistantOpen(true);
          }
          return true;
        }
        if(file.chatId==='quick-ai-requests'&&(!history||history.recent)){
          setStorageSource({type:'chat'});resetTaskChat();setAssistantOpen(true);return true;
        }
        return false;
      }}
      onCheckup={message => { resetTaskChat();setManualCheckup(message); setAssistantOpen(true); }}/>}</TestPageWindowPresence>
    <TestPageWindowPresence>{parentCompletionId && taskLookup.get(parentCompletionId) && <div className="tp-overlay tp-parent-completion-overlay">
      <section className="tp-dialog" role="dialog" aria-modal="true" aria-label="Завершить основную задачу">
        <header><div><span className="tp-eyebrow">ВСЕ ПОДЗАДАЧИ ВЫПОЛНЕНЫ</span><h2>Завершить основную задачу?</h2></div>
          <button type="button" aria-label="Закрыть" onClick={()=>setParentCompletionId(null)}><X size={19}/></button></header>
        <div className="tp-dialog-content"><p>Все подзадачи задачи «{taskLookup.get(parentCompletionId)?.title}» выполнены.</p>
          <div className="tp-parent-completion-actions"><button type="button" className="tp-secondary" onClick={()=>setParentCompletionId(null)}>Оставить в работе</button>
          <button type="button" className="tp-primary tp-action-complete" onClick={()=>{
            const parent=taskLookup.get(parentCompletionId);
            setParentCompletionId(null);
            if(parent&&!isDone(parent)&&!subtasks.some(item=>item.parentTaskId===parent.id&&!isDone(item)))void setComplete(parent);
          }}><Check size={16}/> Завершить задачу</button></div>
        </div>
      </section>
    </div>}</TestPageWindowPresence>
    <TestPageWindowPresence>{collaborationId&&taskLookup.get(collaborationId)&&<TestPageCollaboration key={collaborationId} task={taskLookup.get(collaborationId)!} onClose={()=>setCollaborationId(null)} onChanged={refresh}/>}</TestPageWindowPresence>
    <TestPageWindowPresence>{commentsId&&taskLookup.get(commentsId)&&<TestPageSubtaskComments key={commentsId} task={taskLookup.get(commentsId)!} onClose={()=>setCommentsId(null)} onChanged={refresh}/>}</TestPageWindowPresence>
    <TestPageWindowPresence>{inviteToken&&!loading&&!authMode&&<TestPageInvitation key={inviteToken} token={inviteToken} spheres={spheres} authenticated={!!user&&!user.isGuest} onLogin={()=>setAuthMode('login')} onClose={closeInvite} onAccepted={async id=>{closeInvite();await refresh();setFocusId(id);}}/>}</TestPageWindowPresence>
    <TestPageWindowPresence>{collaborationDelete&&<div className="tp-overlay tp-collaboration-overlay"><section className="tp-dialog tp-collaboration-dialog" role="dialog" aria-modal="true" aria-label="Удаление совместной задачи"><header><h2>Удалить совместную задачу?</h2><button type="button" aria-label="Закрыть" onClick={()=>setCollaborationDelete(null)}><X size={19}/></button></header><div className="tp-dialog-content"><p>{collaborationDelete.title}</p><button type="button" className="tp-secondary tp-action-delete" disabled={busy} onClick={()=>void deleteTestTask('me',collaborationDelete).catch(cause=>setError(errorText(cause)))}>Удалить только у меня</button><button type="button" className="tp-task-settings-danger" disabled={busy} onClick={()=>{if(window.confirm('Удалить задачу у всех участников?'))void deleteTestTask('all',collaborationDelete).catch(cause=>setError(errorText(cause)));}}>Удалить у всех</button></div></section></div>}</TestPageWindowPresence>
    <TestPageWindowPresence>{collaborationComplete && <div className="tp-overlay"><section className="tp-dialog" role="dialog" aria-modal="true" aria-label="Завершить совместную задачу"><header><div><span className="tp-eyebrow">СОВМЕСТНАЯ ЗАДАЧА</span><h2>Завершение задачи</h2></div><button type="button" onClick={() => setCollaborationComplete(null)} aria-label="Закрыть"><X size={19}/></button></header><div className="tp-dialog-content"><p>Для кого завершить задачу «{collaborationComplete.title}»?</p><button type="button" className="tp-secondary tp-action-complete" onClick={() => { const task = collaborationComplete; setCollaborationComplete(null); void setComplete(task, 'me'); }}>Только для меня</button><button type="button" className="tp-primary tp-action-complete" onClick={() => { const task = collaborationComplete; setCollaborationComplete(null); void setComplete(task, 'all'); }}>Для всех участников</button></div></section></div>}</TestPageWindowPresence>
    <TestPageWindowPresence>{testTaskDialog && <TestPageTaskDialog
      key={testTaskDialog.task?.id || (testTaskDialog.parentTask?.id?'new-subtask-'+testTaskDialog.parentTask.id:'new-task')}
      task={testTaskDialog.task?taskLookup.get(testTaskDialog.task.id)||testTaskDialog.task:undefined} onOpenCollaboration={user&&!user.isGuest&&testTaskDialog.task&&!testTaskDialog.task.parentTaskId&&!testTaskDialog.task.goalId?()=>setCollaborationId(testTaskDialog.task!.id):undefined} parentTask={testTaskDialog.parentTask || (testTaskDialog.task?.parentTaskId ? taskLookup.get(testTaskDialog.task.parentTaskId) : undefined)}
      spheres={spheres} tasks={tasks} timeZone={timeZone} theme={theme} monitoringAllowed={Boolean(user?.subscriptionPlan==='max'&&activeSubscription)} initialDueDate={testTaskDialog.initialDueDate} lockedSphereId={testTaskDialog.goalId?testTaskDialog.goalSphereId??null:testTaskDialog.task?.goalId?testTaskDialog.task.sphereId??null:undefined}
      onClose={() => setTestTaskDialog(null)} onSave={saveTestTask}
      onDelete={testTaskDialog.task ? ()=>deleteTestTask() : undefined}/>}</TestPageWindowPresence> 
    <TestPageWindowPresence>{editor && <TaskEditor key={editor.task?.id || 'new'} task={editor.task} editorType={editor.task?.taskType==='EVENT'?'event':'task'} spheres={spheres} initialSphereId={editor.sphereId} subtasks={editor.task ? tasks.filter(task => task.parentTaskId === editor.task?.id) : []}
      defaultAiNotificationsEnabled={true} timeZone={timeZone} onCancel={() => setEditor(null)}
      onSave={saveTask} onAutoSave={editor.task ? async payload => { await api.updateTask(editor.task!.id, payload); } : undefined}
      onGenerateWithAi={generateWithAi}
      onComplete={editor.task ? async () => { await setComplete(editor.task!); setEditor(null); } : undefined}
      onDelete={editor.task ? async () => { if (!window.confirm('Удалить задачу?')) return; await api.deleteTask(editor.task!.id); setEditor(null); await refresh(); } : undefined}
      parentTaskTitle={editor.task?.parentTaskId ? taskLookup.get(editor.task.parentTaskId)?.title : undefined}
      onOpenParentTask={editor.task?.parentTaskId ? () => { const id = editor.task!.parentTaskId!; setEditor(null); setFocusId(id); } : undefined}
    />}</TestPageWindowPresence>
    <TestPageWindowPresence>{eventDialog&&<TestPageEventDialog key={eventDialog.task?.id||eventDialog.day} task={eventDialog.task} day={eventDialog.day} initialTime={eventDialog.time} initialKind={eventDialog.kind} timeZone={timeZone} spheres={spheres} tasks={tasks}
      onClose={()=>setEventDialog(null)} onSave={async payload=>{if(eventDialog.task){const safePayload={...payload};await api.updateTask(eventDialog.task.id,safePayload);}else await api.createTask(payload);setEventDialog(null);await refresh();}}
      onDelete={eventDialog.task?async()=>{await api.deleteTask(eventDialog.task!.id);setEventDialog(null);await refresh();}:undefined}/>}</TestPageWindowPresence>
    <TestPageWindowPresence>{sectorEditor && <SectorEditor testPage sphere={sectorEditor === 'new' ? undefined : sectorEditor} onCancel={() => setSectorEditor(null)} onSave={saveSphere}/>}</TestPageWindowPresence>
    <TestPageWindowPresence>{creditsOpen && <div className="tp-overlay tp-credits-overlay" onMouseDown={event=>{
      if(event.target===event.currentTarget)setCreditsOpen(false);
    }}><section className="tp-dialog tp-credits-dialog" role="dialog" aria-modal="true" aria-label="Баланс и подписки">
      <header className="tp-limit-hero"><div><span className="tp-limit-eyebrow"><Sparkles size={14}/> Больше возможностей ИИ</span><h2>{creditTab==='stats'?(activeSubscription?'Лимиты ИИ':'Статистика расхода ИИ-кредитов'):'Подписки и кредиты'}</h2><p>{activeSubscription?'':'Лимит расходуется в зависимости от модели, длины запроса и инструментов ИИ.'}</p></div>
        <button type="button" onClick={()=>setCreditsOpen(false)} aria-label="Закрыть"><X size={19}/></button></header>
      <div className="tp-dialog-content tp-credits-body">
        {activeSubscription?<div className="tp-limit-panel"><SubscriptionLimitPanel limit={user?.subscriptionLimit}/>{!user?.subscriptionLimit&&<p>Загружаем данные лимита…</p>}</div>:<div className="tp-credit-balance"><Coins size={24}/><div><span>Доступно</span><strong>{formatCredits((user?.aiCreditsMilli??(user?.aiCredits??0)*1000)/1000)} кредитов</strong></div></div>}
        <div className="tp-tabs tp-credit-tabs" role="tablist" aria-label="Разделы баланса">
          <button type="button" role="tab" aria-selected={creditTab==='packs'} className={creditTab==='packs'?'active':''}
            onClick={()=>setCreditTab('packs')}>Пакеты кредитов</button>
          <button type="button" role="tab" aria-selected={creditTab==='plans'} className={creditTab==='plans'?'active':''}
            onClick={()=>setCreditTab('plans')}>Подписки</button>
          <button type="button" role="tab" aria-selected={creditTab==='stats'} className={creditTab==='stats'?'active':''}
            onClick={()=>setCreditTab('stats')}>Статистика</button>
        </div>
        {creditsBusy?<p className="tp-empty"><Loader2 className="tp-spin" size={17}/> Загрузка…</p>:
          creditTab==='stats'?(<CreditUsageStats statistics={creditStats} error={creditError} allowanceMilli={user?.subscriptionLimit?.allowanceMilli} />):
          creditTab==='packs'?<>
            <p className="tp-credit-note">Разовое пополнение баланса без изменения подписки.</p>
            {creditPacksError&&<p className="tp-alert" role="alert">{creditPacksError}</p>}
            <div className="tp-credit-packs">{creditPacks.filter(pack=>pack.isActive).map(pack=>
              <article className="tp-credit-pack" key={pack.key}>
                <span className="tp-credit-pack-label">{pack.name}</span>
                <strong>{pack.creditsAmount.toLocaleString('ru-RU')}<small> ИИ-кредитов</small></strong>
                <div className="tp-credit-pack-price">{pack.price.toLocaleString('ru-RU')} ₽</div>
                <button type="button" disabled={(!!user&&!user.isGuest&&!creditPurchaseAvailable)||creditPurchase.creatingPackKey!==null}
                  onClick={()=>void creditPurchase.start(pack.key)}>
                  {creditPurchase.creatingPackKey===pack.key?'Создаём платёж…':creditPurchaseAvailable?'Купить':'Оплата недоступна'}
                </button>
              </article>)}
            </div>
            {!creditPacks.length&&!creditPacksError&&<p className="tp-empty">Сейчас нет доступных пакетов.</p>}
            {creditPurchase.isReceiptEmailRequired&&<div className="tp-credit-receipt">
              <input type="email" autoComplete="email" aria-label="Email для чека"
                placeholder="Email для чека" value={creditPurchase.receiptEmail}
                onChange={event=>creditPurchase.setReceiptEmail(event.target.value)}/>
              <button type="button" className="tp-primary"
                disabled={!creditPurchase.receiptEmail.trim()||creditPurchase.creatingPackKey!==null}
                onClick={()=>void creditPurchase.retryWithReceiptEmail()}>Продолжить</button>
            </div>}
            {creditPurchase.message&&<p className="tp-credit-notice" role="status">{creditPurchase.message}</p>}
            <p className="tp-credit-offer">Покупка означает согласие с <a href="/legal/offer" target="_blank"
              rel="noopener noreferrer">публичной офертой</a>.</p>
          </>:
          subscriptionPlansError?<p className="tp-alert" role="alert">{subscriptionPlansError}</p>:
          <div className="tp-plans">{subscriptionPlans.map(plan=><div key={plan.key} className="tp-plan">
            <div className="tp-limit-plan-head"><div><small>{PLAN_BADGES[plan.key]}</small><strong>{plan.name}</strong></div><b>{plan.price.toLocaleString('ru-RU')} ₽/мес</b></div>
            <ul className="tp-limit-features">{subscriptionPlanFeatures(plan).map(feature => <li key={feature} className={isWardrobeFeature(feature)?'tp-plan-wardrobe':undefined}><span><Check size={15} aria-hidden="true"/>{feature}</span>{isWardrobeFeature(feature)&&<button type="button" className="tp-plan-wardrobe-button" onClick={()=>{setCreditsOpen(false);wardrobe.show();}}>Показать образы</button>}</li>)}</ul><button className="tp-plan-buy" type="button" disabled={(!!user&&!user.isGuest&&!subscriptionPurchaseAvailable)||(activeSubscription&&user?.subscriptionPlan===plan.key)||subscriptionPurchase.creatingPlanKey!==null}
              onClick={()=>void subscriptionPurchase.start(plan.key)}>
              {subscriptionPurchase.creatingPlanKey===plan.key?'Создаём платёж…':activeSubscription?(user?.subscriptionPlan===plan.key?'Подписка активна':'Сменить тариф'):subscriptionPurchaseAvailable?'Купить':'Оплата недоступна'}
            </button>
          </div>)}
          {!subscriptionPlans.length&&<p className="tp-empty">Загружаем тарифы…</p>}
          <p className="tp-credit-note">Тариф действует один календарный месяц, без автопродления.</p>
          {subscriptionPurchase.isReceiptEmailRequired&&<div className="tp-credit-receipt">
            <input type="email" value={subscriptionPurchase.receiptEmail}
              onChange={event=>subscriptionPurchase.setReceiptEmail(event.target.value)}
              placeholder="Email для чека" aria-label="Email для чека подписки"/>
            <button type="button" className="tp-primary" disabled={!subscriptionPurchase.receiptEmail.trim()||!!subscriptionPurchase.creatingPlanKey}
              onClick={()=>void subscriptionPurchase.retryWithReceiptEmail()}>Продолжить</button>
          </div>}
          {subscriptionPurchase.message&&<p className="tp-credit-notice" role="status">{subscriptionPurchase.message}</p>}
          </div>}
      </div>
    </section></div>}</TestPageWindowPresence>
    <TestPageWindowPresence>{integrationOpen&&<TestPageIntegrationsDialog onClose={()=>setIntegrationOpen(false)}/>}</TestPageWindowPresence>
    <TestPageWindowPresence>{authMode && <div className="tp-overlay" onMouseDown={event => { if (!authBusy&&event.target === event.currentTarget) setAuthMode(null); }}>
      <section className="tp-dialog tp-auth-dialog" role="dialog" aria-modal="true" aria-labelledby="tp-auth-title">
        <header><div><h2 id="tp-auth-title">{authMode==='login'?'Вход в аккаунт':'Создать аккаунт'}</h2><p>{authMode==='login'?'Продолжите планирование в своём аккаунте.':'Сохраните задачи и откройте все возможности Планировыча.'}</p></div><button type="button" disabled={authBusy} onClick={()=>setAuthMode(null)} aria-label="Закрыть"><X size={19}/></button></header>
        <div className="tp-dialog-content tp-auth-content">
          <form className="tp-auth-form" onSubmit={submitAuth}>
            {authMode==='register'&&<div className="tp-auth-fields"><label>Имя<input required autoComplete="name" placeholder="Ваше имя" value={authForm.name} onChange={event=>setAuthForm(f=>({...f,name:event.target.value}))}/></label><label>Электронная почта<input required type="email" autoComplete="email" placeholder="name@example.com" value={authForm.email} onChange={event=>setAuthForm(f=>({...f,email:event.target.value}))}/></label></div>}
            <label>{authMode==='login'?'Логин или подтверждённая почта':'Логин'}<input required autoComplete="username" placeholder={authMode==='login'?'Введите логин или почту':'Придумайте логин'} value={authForm.login} onChange={event=>setAuthForm(f=>({...f,login:event.target.value}))}/></label>
            <label>Пароль<input required type="password" minLength={authMode==='register'?6:undefined} autoComplete={authMode==='login'?'current-password':'new-password'} placeholder={authMode==='register'?'Не менее 6 символов':'Введите пароль'} value={authForm.password} onChange={event=>setAuthForm(f=>({...f,password:event.target.value}))}/></label>
            {authMode==='login'&&<a className="tp-forgot-password" href="/auth/email?mode=forgot">Забыли пароль?</a>}
            {authMode==='register'&&<><p className="tp-auth-password-hint">300 пробных ИИ-кредитов после подтверждения почты.</p><label className="tp-consent"><input type="checkbox" checked={authForm.consent} onChange={event=>{setAuthForm(f=>({...f,consent:event.target.checked}));if(event.target.checked)setAuthError(current=>current.startsWith('Необходимо согласиться')?'':current);}}/><span>Согласен на <a href="/legal/consent" target="_blank" rel="noreferrer">обработку персональных данных</a> и принимаю <a href="/legal/terms" target="_blank" rel="noreferrer">условия сервиса</a>.</span></label></>}
            {authError&&<p className="tp-alert tp-auth-error" role="alert">{authError}</p>}
            <button type="submit" className="tp-primary tp-auth-submit" disabled={authBusy}>{authBusy?'Подождите…':authMode==='login'?'Войти':'Зарегистрироваться'}</button>
          </form>
          <RussianIdButtons key={authMode} consentAccepted={authMode==='register'?authForm.consent:undefined}/>
          <div className="tp-auth-switch-row"><span>{authMode==='login'?'Нет аккаунта?':'Уже есть аккаунт?'}</span><button type="button" className="tp-auth-switch" disabled={authBusy} onClick={()=>setAuthMode(authMode==='login'?'register':'login')}>{authMode==='login'?'Зарегистрироваться':'Войти'}</button></div>
        </div>
      </section>
    </div>}</TestPageWindowPresence>
    {user&&<EmailVerificationDialog open={registrationVerify&&!!user.registrationPending} alternative={<RussianIdButtons user={user} link/>} email={user.pendingEmail||user.email||''} initialNotice={registrationNotice} onClose={()=>setRegistrationVerify(false)} onVerified={async()=>{setRegistrationVerify(false);await refresh();}}/>}
    {busy && <div className="tp-saving" role="status"><Loader2 className="tp-spin" size={16}/> Сохраняем…</div>}
  </div>;
}
