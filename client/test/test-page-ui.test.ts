import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {goalProgress,remainingGoalTime,completedGoalTransitions} from '../src/lib/plannerGoalProgress';
import {crossedRatingMilestones,ratingCelebrationRange} from '../src/lib/ratingMilestones';
import type {PlannerGoal} from '../src/lib/types';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const entry = read('../src/main.tsx');
const testPage = read('../src/TestPage.tsx');
const styles = read('../src/TestPage.css');
const planner = read('../src/App.tsx');

test('Test Page is an opt-in route and preserves the default planner and Economic routes', () => {
  assert.match(entry, /const TestPage = React\.lazy/);
  assert.match(entry, /const isTestPageRoute =/);
  assert.match(entry, /test-page\|test%20page/);
  assert.match(entry, /isTestPageRoute\s*\?\s*<TestPage/);
  assert.match(entry, /isEconomicRoute\s*\?\s*<EconomicApp/);
  assert.match(entry, /:\s*<App \/>/);
});

test('dashboard uses live task, sector, credits, subscriptions and notes data', () => {
  for (const method of ['getTasks', 'getSpheres', 'getMe', 'getCreditUsageStatistics', 'getSubscriptionLinks']) {
    assert.match(testPage, new RegExp('api\\.' + method + '\\('));
  }
  assert.match(testPage, /<StandaloneNotesWorkspace/);
  assert.match(testPage, /<SectorEditor/);
  assert.match(testPage, /<TaskEditor/);
  assert.match(testPage, /<FocusedTaskWindowFrame/);
  assert.match(testPage, /<PlanikMascot/);
  assert.doesNotMatch(testPage, /mockTasks|mockCredits|dummyTask|fakeBalance/);
});

test('Focus stays inside Test Page and opens full task AI chat with Luna by default', () => {
  const chat = read('../src/TestPageChat.tsx');
  assert.match(testPage, /Спросить ИИ/);
  assert.match(testPage, /<FocusedTaskWindowFrame/);
  assert.match(testPage, /<TaskDescriptionInput[^>]+richInlineEditing/);
  assert.match(testPage, /focusSubtaskSort/);
  assert.match(chat, /<TestPageTaskProposal/);
  assert.match(chat, /<TestPageFinanceProposal/);
  assert.match(chat, /<WorkAiMessageBody/);
  assert.match(chat, /'gpt-6-luna'/);
  assert.match(chat, /api\.askTaskAssistant/);
  assert.match(chat, /api\.getTaskAssistantHistory/);
});
test('settings and proposals stay on Test Page with reusable services and separate edit dialogs', () => {
  const settings = read('../src/TestPageSettings.tsx');
  const proposals = read('../src/TestPageProposalCards.tsx');
  assert.match(testPage, /<TestPageSettings/);
  assert.match(testPage, /is-overdue/);
  assert.match(settings, /<AiCheckupScheduleSettings/);
  assert.match(settings, /api\.updateUserSettings/);
  assert.match(proposals, /function EditModal/);
  assert.match(proposals, /api\.approveAiTaskProposal/);
  assert.match(proposals, /api\.setAiTaskProposalPreference/);
  assert.match(proposals, /\/preferences/);
});

test('violet Test Page theme is isolated from the Economic golden theme and mobile friendly', () => {
  assert.match(styles, /\.tp-root\s*\{/);
  assert.match(styles, /--tp-accent:/);
  assert.match(styles, /\.tp-light\s*\{/);
  assert.match(styles, /@media \(max-width:720px\)/);
  assert.doesNotMatch(styles, /\.econ-root\s*\{/);
});


test('Focus resizes bounded description and keeps Test Page subtask creation settings', () => {
  const taskDialog = read('../src/TestPageTaskDialog.tsx');
  const resizable = read('../src/components/ResizableDescriptionSurface.tsx');
  assert.match(testPage, /<ResizableDescriptionSurface/);
  assert.match(testPage, /storageKey=\{'btm:'\+user\?\.id\+':test-page:focus-description-height'\}/);
  assert.match(testPage, /maxHeight=\{320\}/);
  assert.match(testPage, /onClick=\{\(\) => setTestTaskDialog\(\{parentTask:focusTask\}\)\}/);
  assert.match(testPage, /<TestPageTaskDialog/);
  assert.match(testPage, /Настроить задачу/);
  assert.match(testPage, /setSubtaskFocusId\(task\.id\)/);
  assert.match(resizable, /localStorage\.setItem/);
  assert.match(taskDialog, /<TaskDescriptionInput/);
  assert.match(taskDialog, /buildManualRecurrence/);
  assert.match(taskDialog, /aiMonitoringEnabled/);
  assert.match(taskDialog, /notifyBeforeMinutes/);
  assert.match(taskDialog, /collaborationScope/);
});
test('AI chat windows are layered and offer the classic capability catalog in Test Page style', () => {
  const chat = read('../src/TestPageChat.tsx');
  const capabilities = read('../src/TestPageCapabilities.tsx');
  const welcome = read('../src/components/AiChatWelcome.tsx');
  assert.match(chat, /tp-chat-modal-backdrop/);
  assert.match(chat, /tp-chat-capabilities-button/);
  assert.match(chat, /<TestPageCapabilities kind=\{task\?'task':'general'\}/);
  assert.match(capabilities, /generalGroups, taskGroups/);
  assert.match(welcome, /export const taskGroups/);
  assert.match(welcome, /export const generalGroups/);
  assert.match(styles, /width:min\(1060px/);
  assert.match(styles, /z-index:470/);
});
test('theme-specific scrollbars, Notes and task chips use Test Page contrast variables', () => {
  assert.match(styles, /--tp-scroll-thumb:/);
  assert.match(styles, /scrollbar-color:var\(--tp-scroll-thumb\) var\(--tp-scroll-track\)/);
  assert.match(styles, /color-scheme:light/);
  assert.match(styles, /\.tp-notes-area \.standalone-note-card/);
  assert.match(styles, /\.tp-root\.tp-light \.tp-proposal/);
  assert.match(styles, /\.tp-root \.tp-secondary/);
  assert.match(styles, /\.tp-task-row\.is-overdue[\s\S]*?box-shadow:none/);
});


test('top global search reuses the interactive planner component and opens tasks, subtasks and notes', () => {
  const original = read('../src/components/WorkspaceGlobalSearch.tsx');
  assert.match(testPage, /<WorkspaceGlobalSearch key=\{user\.id\}/);
  assert.match(testPage, /const searchRootTasks=useMemo\(\(\)=>tasks\.filter\(task=>!task\.parentTaskId\),\[tasks\]\)/);
  assert.match(testPage, /tasks=\{searchRootTasks\} subtasks=\{subtasks\}/);
  assert.match(testPage, /onOpenSubtask=\{task=>setSubtaskFocusId\(task\.id\)\}/);
  assert.match(testPage, /onOpenNote=\{id=>\{setRequestedNote/);
  assert.match(testPage, /requestedNote=\{requestedNote\}/);
  assert.match(original, /const deferredValue=useDeferredValue\(value\)/);
  assert.match(original, /searchWorkspace\(tasks, subtasks, indexedNotes, open\?deferredValue:''\)/);
  assert.match(original, /api\.getStandaloneNotes\(/);
});
test('overview quick filter matches task titles and descriptions and habits use real API', () => {
  const habits = read('../src/TestPageHabits.tsx');
  assert.match(testPage, /tp-overview-search-toggle/);
  assert.match(testPage, /matchesWorkspaceText\(task\.title/);
  assert.match(testPage, /<TestPageHabits key=\{user\.id\}/);
  assert.match(habits, /api\.getHabits\(/);
  assert.match(habits, /api\.completeHabit/);
  assert.match(habits, /api\.uncompleteHabit/);
  assert.match(habits, /<MiniAppHabitTracker/);
});
test('task and subtask settings use a priority scale and expose only relevant fields', () => {
  const dialog = read('../src/TestPageTaskDialog.tsx');
  assert.match(dialog, /<select id="tp-task-sphere"/);
  assert.match(dialog, /<div id="tp-task-importance" className="tp-importance-buttons"/);
  assert.match(dialog, /aria-pressed=\{importance===i\}/);
  assert.doesNotMatch(dialog, /<select id="tp-task-importance"/);
  assert.match(dialog, /<select id="tp-task-reminder"/);
  assert.match(dialog, /<select id="tp-task-collaboration-scope"/);
  assert.doesNotMatch(dialog, /<CustomSelect/);
  assert.doesNotMatch(dialog, />Статус</);
  assert.doesNotMatch(dialog, />Срочность</);
  assert.doesNotMatch(dialog, />Место</);
  assert.doesNotMatch(dialog, />ИИ-уведомления</);
  assert.doesNotMatch(dialog, /Дополнительно|onAdvanced/);
  assert.match(dialog, /if\(isSubtask\)/);
  assert.match(dialog, /\{!isSubtask&&/);
  assert.match(dialog, /notifyBeforeMinutes/);
  assert.match(styles, /\.tp-task-settings-row select\.tp-task-native-select/);
});
test('subtask click opens its own focus and settings separately', () => {
  const subtask = read('../src/TestPageSubtaskFocus.tsx');
  assert.match(testPage, /task\.parentTaskId \? setSubtaskFocusId\(task\.id\)/);
  assert.match(testPage, /<TestPageSubtaskFocus/);
  assert.match(subtask, /Настроить подзадачу/);
  assert.match(subtask, /<TaskDescriptionInput/);
  assert.match(subtask, /<ResizableDescriptionSurface/);
  assert.match(subtask, /onToggleComplete/);
});
test('inline Notes uses an external centered editor portal without changing classic defaults', () => {
  const notes = read('../src/components/StandaloneNotesWorkspace.tsx');
  const workspace = testPage.match(/<StandaloneNotesWorkspace\b[\s\S]*?\/>/)?.[0] ?? '';
  assert.match(workspace, /\bmode="inline"/);
  assert.match(workspace, /\beditorOutsideInline(?=\s|\/>)/);
  assert.match(workspace, /\bonClose=\{/);
  assert.match(notes, /editorOutsideInline = false/);
  assert.match(notes, /inlineTarget=\{mode === 'inline' && !editorOutsideInline \? inlineMount : undefined\}/);
  assert.match(styles, /body:has\(\.tp-root\.tp-light\) \.notes-editor-backdrop/);
});
test('task list filter selectors are portalled with explicit theme', () => {
  assert.equal((testPage.match(/className="tp-filter-select" detachedPopup popupVariant="settings" menuClassName="tp-dropdown-menu tp-task-filter-menu"/g)||[]).length,4);
  for(const theme of ['light','dark']){
    assert.ok(styles.includes('.tp-task-filter-menu[data-theme="'+theme+'"] :is(.custom-select-option:hover,.custom-select-option:focus-visible,.custom-select-option-active)'));
  }
  assert.match(styles, /body:has\(\.tp-root\.tp-light\) \.tp-dropdown-menu\[data-theme="light"\]/);
});


test('Test Page creates ordinary tasks with the same compact settings as task editing', () => {
  assert.match(testPage, /<TestPageCalendarAdd global onCreate=\{kind=>/);
  assert.match(testPage, /if\(kind==='TASK'\)setTestTaskDialog\(\{\}\);else setEventDialog/);
  assert.match(testPage, /onClick=\{\(\) => setTestTaskDialog\(\{\}\)\}/);
  assert.match(testPage, /<TestPageTaskDialog/);
  assert.match(styles, /\.tp-root \.tp-task-settings-dialog \{\s*height:auto/);
});
test('Focus without subtasks and new subtask settings fit their actual content', () => {
  assert.match(testPage, /tp-focus-dialog.*tp-focus-empty/);
  assert.match(styles, /\.tp-root \.tp-focus-dialog\.tp-focus-empty/);
  assert.match(styles, /\.tp-root \.tp-task-settings-form \{flex:0 1 auto/);
});
test('habit tracker is compact and supports creation, settings, schedule and deletion', () => {
  const habits = read('../src/TestPageHabits.tsx');
  const dialog = read('../src/TestPageHabitDialog.tsx');
  assert.match(habits, /<MiniAppHabitTracker/);
  assert.match(habits, /<TestPageHabitDialog/);
  assert.match(habits, /api\.createHabit/);
  assert.match(habits, /api\.updateHabit/);
  assert.match(habits, /api\.deleteHabit/);
  assert.match(dialog, /Повторов в день/);
  assert.match(dialog, /Уведомления/);
  assert.match(dialog, /Дни недели/);
  assert.match(dialog, /До даты/);
  assert.match(dialog, /По количеству повторов/);
  assert.match(styles, /\.tp-root \.tp-habit-detail \.miniapp-habit-tracker-calendar/);
});
test('overview task filter is inline left of the search icon without duplicate clear', () => {
  assert.match(testPage, /tp-overview-search-field tp-overview-search-inline/);
  assert.match(testPage, /type="text" autoFocus value=\{overviewQuery\}/);
  assert.match(styles, /\.tp-root \.tp-overview-search-field\.tp-overview-search-inline/);
  assert.match(styles, /\.tp-root input:focus/);
});
test('system notifications use shared backend feed, left toast, chat and mascot counter', () => {
  const chat = read('../src/TestPageChat.tsx');
  assert.match(testPage, /api\.getSystemNotifications\(\)/);
  assert.match(testPage, /api\.markSystemNotificationsRead\(\)/);
  assert.match(testPage, /showBrowserSystemNotification/);
  assert.match(testPage, /tp-system-notice-toast/);
  assert.match(testPage, /notificationCount=\{unreadCount\}/);
  assert.match(chat, /tp-chat-system-notice/);
  assert.match(testPage, /onActivityChange=\{setAssistantActivity\}/);
});
test('AI composer shares classic attachment tiles, clipboard paste and streaming statuses', () => {
  const chat = read('../src/TestPageChat.tsx');
  const mascot = read('../src/components/PlanikMascot.tsx');
  assert.match(chat, /<AiAttachmentTiles/);
  assert.match(chat, /<AiMessageAttachments/);
  assert.match(chat, /clipboardImageFiles/);
  assert.match(chat, /<Paperclip size=\{17\}/);
  assert.match(chat, /<textarea ref=\{composerRef\} rows=\{1\}/);
  assert.match(chat, /Math\.min\(130,Math\.max\(40,node\.scrollHeight\+2\)\)/);
  assert.match(styles, /\.tp-root \.tp-chat-compose>button,\.tp-root \.tp-chat-compose \.voice-input-trigger\{width:37px;height:40px/);
  assert.match(chat, /<VoiceInputButton/);
  assert.match(chat, /api\.askAiChatStreaming/);
  assert.match(chat, /api\.askTaskAssistantStreaming/);
  assert.match(chat, /<AiProgress status=\{progress\}/);
  assert.match(mascot, /isThinking/);
});
test('subtask completion bar is shared by overview and task listing and today includes subtasks', () => {
  assert.match(testPage, /const todayTasks = useMemo\(\(\)=>completionItems\(tasks,'today',timeZone,clock\),\[tasks,timeZone,today\]\)/);
  assert.match(testPage, /const subtaskProgress = useMemo/);
  assert.match(testPage, /tp-task-subtask-progress-bar/);
  assert.match(styles, /\.tp-root \.tp-task-subtask-progress-bar/);
  assert.match(styles, /\.tp-root \.tp-filters \.tp-filter-select \.custom-select-trigger/);
  assert.match(styles, /\.tp-root \.tp-actions>button\.tp-primary:before/);
});


test('Test Page subtask has completion in header, without working-status stripe', () => {
  const subtask = read('../src/TestPageSubtaskFocus.tsx');
  assert.match(subtask, /tp-subtask-header-actions/);
  assert.match(subtask, /tp-subtask-complete/);
  assert.match(subtask, /onClick=\{\(\)=>void navigate\(onToggleComplete\)\}/);
  assert.doesNotMatch(subtask, /Подзадача в работе|tp-subtask-status/);
  assert.match(testPage, /completing=\{completingTaskId===subtaskFocus\.id\}/);
});

test('Focus task can be completed and reopening a completed task is supported', () => {
  assert.match(testPage, /tp-focus-header-actions/);
  assert.match(testPage, /tp-focus-complete/);
  assert.match(testPage, /isDone\(focusTask\)\?'Вернуть в работу':'Выполнить'/);
  assert.match(testPage, /saveFocusDescription\(\)\.then\(\(\)=>setComplete\(focusTask\)\)/);
});

test('successful task and subtask completion animates before refresh and dismissal', () => {
  assert.match(testPage, /setCompletingTaskId\(task\.id\)/);
  assert.match(testPage, /await new Promise<void>\(resolve=>window\.setTimeout\(resolve,360\)\)/);
  assert.match(testPage, /if \(focusId===task\.id\) setFocusId\(null\)/);
  assert.match(testPage, /if \(subtaskFocusId===task\.id\) setSubtaskFocusId\(null\)/);
  assert.match(testPage, /completingTaskId===task\.id\?' is-completing'/);
  assert.match(styles, /@keyframes tp-task-completion-exit/);
  assert.match(styles, /@keyframes tp-completion-dialog-exit/);
  assert.match(styles, /prefers-reduced-motion:reduce/);
});

test('Overview shows live, not fabricated, efficiency rating and breakdown', () => {
  const rating = read('../src/TestPageRating.tsx');
  assert.match(testPage, /<TestPageRating user=\{user\}/);
  assert.match(rating, /user\.efficiencyScore/);
  for (const field of ['efficiencyTaskScore','efficiencyHabitScore','efficiencyAiScore','efficiencyFocusScore']) {
    assert.match(rating, new RegExp('user\\.' + field));
  }
  assert.match(rating, /Рейтинг эффективности/);
  assert.match(rating, /aria-valuemax=\{100\}/);
  assert.match(styles, /\.tp-root \.tp-rating-card/);
});

test('Task and subtask descriptions accept explicit multiline Enter in Focus and settings', () => {
  const taskEditor = read('../src/TestPageTaskDialog.tsx');
  const subtaskEditor = read('../src/TestPageSubtaskFocus.tsx');
  const wrapper = read('../src/components/TaskDescriptionInput.tsx');
  const rich = read('../src/components/InlineRichDescriptionEditor.tsx');
  assert.match(testPage, /richInlineEditing enterCreatesLineBreak/);
  assert.match(taskEditor, /richInlineEditing enterCreatesLineBreak/);
  assert.match(subtaskEditor, /richInlineEditing enterCreatesLineBreak/);
  assert.match(wrapper, /enterCreatesLineBreak=\{enterCreatesLineBreak\}/);
  assert.match(rich, /event\.key === 'Enter'/);
  assert.match(rich, /event\.nativeEvent\.isComposing/);
  assert.match(rich, /range\.insertNode\(br\)/);
  assert.match(rich, /br\.after\(document\.createElement\('br'\)\)/);
  assert.match(rich, /selection\.addRange\(caret\)/);
  assert.match(rich, /emitChange\(\)/);
  assert.match(testPage, /focusDescriptionRef\.current/);
  assert.match(subtaskEditor, /descriptionRef\.current/);
});


test('Tasks search shares the keyboard-layout-aware matching from workspace search', () => {
  const search=read('../src/lib/workspaceSearch.ts');
  assert.match(testPage, /const deferredQuery=useDeferredValue\(query\)/);
  assert.match(testPage, /!deferredQuery\.trim\(\)\s*\|\|\s*matchesWorkspaceText\(task\.title\+' '\+\(task\.description\|\|''\),deferredQuery\)/);
  assert.match(search, /const EN_LAYOUT/);
  assert.match(search, /const RU_LAYOUT/);
  assert.match(search, /export function matchesWorkspaceText/);
});

test('Overview hero can be collapsed and restored with an account-scoped saved preference', () => {
  assert.match(testPage, /const \[heroHidden,setHeroHidden\]=useState\(false\)/);
  assert.match(testPage, /btm:'\+user\.id\+':test-page:hero-hidden'/);
  assert.match(testPage, /localStorage\.getItem/);
  assert.match(testPage, /localStorage\.setItem/);
  assert.match(testPage, /tp-hero-collapse/);
  assert.match(testPage, /tp-hero-restore/);
  assert.match(styles, /\.tp-root \.tp-hero-restore/);
});

test('Rating and page itself do not advertise being a secondary or experimental interface', () => {
  const rating=read('../src/TestPageRating.tsx');
  assert.doesNotMatch(rating, /синхронизированы с основным|main Planner|main planner/i);
  assert.doesNotMatch(testPage, /Экспериментальный интерфейс|TEST PAGE|Все данные общие/);
});

test('Task and subtask Focus and their settings open the real NotesEditor', () => {
  const settings=read('../src/TestPageTaskDialog.tsx');
  const subtask=read('../src/TestPageSubtaskFocus.tsx');
  const notes=read('../src/components/NotesEditor.tsx');
  assert.match(testPage, /Редактировать описание/);
  assert.match(settings, /Редактировать описание/);
  assert.match(subtask, /Редактировать описание/);
  assert.match(testPage, /<NotesEditor key=\{focusTask\.id\}/);
  assert.match(settings, /<NotesEditor heading=\{isSubtask/);
  assert.match(subtask, /<NotesEditor heading="Описание подзадачи"/);
  assert.match(notes, /NOTE_FORMAT_BUTTONS/);
  assert.match(notes, /createPortal/);
  assert.match(styles, /\.tp-root \.tp-description-notes-button/);
});

test('Habit calendar is enlarged to desktop proportions without losing viewport constraints', () => {
  assert.match(styles, /\.tp-root \.tp-habit-detail \{\s*width:min\(610px/);
  assert.match(styles, /\.tp-root \.tp-habit-detail \.miniapp-habit-tracker-calendar \{/);
  assert.match(styles, /max-width:495px/);
  assert.match(styles, /min-height:36px/);
});

test('Credit modal defaults to purchasable real packs and keeps plans and statistics', () => {
  assert.match(testPage, /const \[creditTab, setCreditTab\] = useState<'packs' \| 'plans' \| 'stats'>\('packs'\)/);
  assert.match(testPage, /setCreditTab\('packs'\)/);
  assert.match(testPage, /api\.getCreditPacks\(\)/);
  assert.match(testPage, /useCreditPurchase\(/);
  assert.match(testPage, /creditPurchase\.start\(pack\.key\)/);
  assert.match(testPage, /creditPurchase\.retryWithReceiptEmail/);
  assert.match(testPage, /Пакеты кредитов/);
  assert.match(testPage, /Подписки/);
  assert.match(testPage, /Статистика/);
  assert.match(styles, /\.tp-root \.tp-credits-dialog \{\s*width:min\(790px/);
  assert.match(styles, /\.tp-root \.tp-credit-packs/);
});

test('Integrations opens real embedded connection menu with unchanged nested settings', () => {
  const integrations=read('../src/TestPageIntegrationsDialog.tsx');
  const menu=read('../src/components/TelegramIntegrationsMenu.tsx');
  assert.match(testPage, /<TestPageIntegrationsDialog/);
  assert.match(integrations, /<TelegramIntegrationsMenu embedded/);
  assert.match(integrations, /api\.createTelegramLinkToken\(\)/);
  assert.match(menu, /embedded \? embeddedTarget! : document\.body/);
  assert.match(menu, /<TelegramAiAssistantSettings/);
  assert.match(menu, /<MailAssistantSettings/);
  assert.match(menu, /telegramIntegrationConfigure/);
  assert.doesNotMatch(testPage, /В тестовом интерфейсе настройки пока/);
});


test('Test Page asks about completing a parent only after a successful child completion and refresh', () => {
  assert.match(testPage, /parentCompletionCandidate\(freshTasks, task\.id\)/);
  assert.match(testPage, /Оставить в работе/);
  assert.match(testPage, /Завершить основную задачу\?/);
});
test('subtask focus is remounted after settings and its explicit saves follow pending autosaves', () => {
  const subtask = read('../src/TestPageSubtaskFocus.tsx');
  assert.match(testPage, /testTaskDialog\?\.task\?\.id!==subtaskFocus\.id/);
  assert.match(testPage, /if\(subtaskFocusId===task\.id\)setSubtaskFocusId\(null\)/);
  assert.match(subtask, /saveQueue\.current\.catch/);
  assert.match(subtask, /await persist\(snapshot\)/);
  assert.match(subtask, /while\(descriptionRef.current!==snapshot\)/);
});
test('notes close only on a backdrop-originated press and expose an optional save action', () => {
  const notes = read('../src/components/NotesEditor.tsx');
  assert.match(notes, /backdropPressRef\.current && event\.target === event\.currentTarget/);
  assert.match(notes, /showSaveAction = false/);
  assert.match(notes, /Сохранить и закрыть/);
  assert.match(styles, /\.notes-editor-content \{scrollbar-width:thin/);
});

test('violet design uses readable theme tokens and separate semantic accents', () => {
  assert.match(styles, /--tp-accent:#285ba6/);
  assert.match(styles, /--tp-accent:#a8c9fa/);
  assert.match(styles, /--tp-positive:#247653/);
  assert.match(styles, /--tp-credit-accent:#955d23/);
  assert.match(styles, /--tp-button-bg:#285ba6;--tp-button-text:#fff/);
  assert.match(styles, /--tp-button-bg:var\(--tp-create\);--tp-button-text:#fff/);
});
test('page scrolling is hidden visually and locked only while a modal or portal exists', () => {
  assert.match(styles, /html:has\(\.tp-root\),body:has\(\.tp-root\),\.tp-root[^\n]*scrollbar-width:thin/);
  assert.match(styles, /html:has\(\.tp-root\):has\(:is\(\.tp-overlay[\s\S]*?overflow:hidden;overscroll-behavior:none/);
  assert.match(styles, /\.mascot-wardrobe-dialog\[open\]/);
  assert.match(styles, /\.tp-dialog-content,\.tp-task-settings-form,\.tp-chat-list,\.tp-focus-subtasks\) \{overscroll-behavior:contain/);
  assert.match(styles, /background:var\(--tp-portal-scrim\)!important;backdrop-filter:blur\(8px\)!important/);
});
test('planner mascot colors and compact wardrobe control stay scoped to test-page', () => {
  assert.match(styles, /\.tp-light \.tp-mascot \.planik-mascot:not\(\.planik-mascot--economic\) \.planik-body-stop-start \{stop-color:#b8b3ec/);
  assert.match(styles, /\.tp-root \.tp-mascot-dressing \.mascot-wardrobe-trigger \{\s*font-size:10px/);
});


test('test-page chat sends the server-required userMessage and actual billing, using Luna only', () => {
  const chat=read('../src/TestPageChat.tsx');
  assert.match(chat,/clientRequestId:requestId, question:forAi, userMessage:userMessage\.content, model/);
  assert.match(chat,/const model: AiChatModel = 'gpt-6-luna'/);
  assert.doesNotMatch(chat,/MODEL_OPTIONS|<CustomSelect/);
  assert.match(chat,/creditsSpentMilli:answer\.billing\?\.creditsSpentMilli/);
  assert.match(chat,/<AiReplyAction/);
  assert.match(chat,/<TelegramMessageQuickShare/);
  assert.match(chat,/useLayoutEffect/);
  assert.match(chat,/if\(openScrollPending.current\)\{[\s\S]*?list.scrollTop=list.scrollHeight/);
  assert.match(testPage,/visible=\{assistantOpen&&!taskChatSelected\}/);
});
test('neutral backgrounds and classic completion progress replace the violet wash', () => {
  assert.match(styles,/--tp-bg:#0b0c0e;--tp-panel:#181a1d/);
  assert.match(styles,/--tp-bg:#f6f7f8;--tp-panel:#fff/);
  assert.match(testPage,/completionProgress\(tasks,task,timeZone/);
  assert.match(testPage,/completion=\{planikCompletion\}/);
  assert.match(testPage,/onClick=\{\(\)=>setAssistantOpen\(previous=>!previous\)\}/);
  assert.match(testPage,/document.addEventListener\('pointerdown',dismiss,true\)/);
  assert.doesNotMatch(testPage,/assistantHover/);
  assert.match(styles,/\.tp-assistant\[hidden\] \{display:none!important/);
});

test('overview progress uses local disclosures and rating opens an accessible details dialog',()=>{
  const rating=read('../src/TestPageRating.tsx');
  assert.match(rating,/<dialog ref=\{dialog\}/);
  assert.match(rating,/showModal\(\)/);
  assert.match(rating,/details\.map/);
  assert.match(rating,/onClose=\{\(\)=>\{setDetailsOpen\(false\);trigger\.current\?\.focus\(\{preventScroll:true\}\)/);
  assert.match(rating,/\{detailsOpen&&<RatingStrikeSummary/);
  assert.match(testPage,/className="tp-overview-duo"/);
  assert.match(testPage,/tp-progress-local/);
  assert.match(testPage,/key: 'calendar', title: 'Календарь'/);
  assert.doesNotMatch(testPage,/overviewCalendar|tasksCalendar/);
  assert.match(testPage,/<TestPageEventDialog/);
  assert.match(styles,/@keyframes tp-rating-refill/);
});

test('window exit keeps the committed React tree until the short transition completes',()=>{
 const presence=read('../src/TestPageWindowPresence.tsx');
 assert.match(presence,/TEST_PAGE_EXIT_MS=180/);
 assert.match(presence,/const content=active\?children:last.current/);
 assert.match(presence,/clearTimeout\(timer\)/);
 assert.match(presence,/prefers-reduced-motion/);
 assert.match(testPage,/<TestPageWindowPresence>/);
 assert.match(styles,/@keyframes tp-window-out/);
});

test('calendar refinement restores minimal scrollbars and uses a dedicated native calendar',()=>{
 const calendar=read('../src/TestPageCalendar.tsx');
 const main=read('../src/main.tsx');
 assert.match(styles,/::-webkit-scrollbar-button/);
 assert.match(styles,/@keyframes tp-rating-confetti/);
 assert.match(calendar,/mode==='month'\?\(groups.get\(day\)\|\|\[\]\).slice\(0,3\)/);
 assert.match(calendar,/tp-calendar-more/);
 assert.match(read('../src/TestPageCalendarAdd.tsx'),/kind:'REMINDER'/);
 assert.match(read('../src/TestPageCalendarAdd.tsx'),/createPortal/);
 assert.match(main,/const isClassicTimelineFrame = isTestPageRoute && window\.parent !== window && new URLSearchParams\(window\.location\.search\)\.get\('classicTimeline'\) === '1'/);
 assert.match(main,/isClassicTimelineFrame\s*\? <App timelineOnly \/>\s*: isTestPageRoute\s*\? <TestPage \/>/);
 assert.match(testPage,/tp-full-calendar/);
 assert.doesNotMatch(testPage,/tp-calendar-view-switch|classicTimeline=1/);
 assert.match(testPage,/tp-overdue-indicator/);
});

test('current recurring occurrence can move without changing its schedule',()=>{
 const dialog=read('../src/TestPageTaskDialog.tsx');
 assert.match(dialog,/if\(ruleChanged\|\|!task\?\.isRecurring\|\|!task\?\.recurrenceJson\)payload.dueDate=null/);
 assert.match(testPage,/api.updateTask\(task.id,\{dueDate\}\)/);
 assert.match(testPage,/onOpenDeadline=\{\(\)=>setDeadlineTaskId\(subtaskFocus.id\)/);
 const app=read('../src/App.tsx');
 assert.match(app,/timelineOnly\?renderWorkspaceContent\('timeline'\)/);
 assert.match(app,/!timelineOnly&&<>.*isTimelineOptimizePreviewEnabled/);
});

test('overdue indicator opens the full list and keeps smart rescheduling, task chips and filters functional',()=>{
 assert.match(testPage,/overdueItems.map\(overdueRow\)/);
 assert.match(testPage,/postpone\(\[task\],'smart'\)/);
 assert.match(testPage,/nextDeadlineAtSameTime\(task.dueDate,now,timeZone\)/);
 assert.match(testPage,/setOverdueOpen\(false\);setSectorEditor\(sector\)/);
 assert.match(testPage,/task.parentTaskId\?\(insideParent\?null:parentChip\(task,fromToday\?/);
 assert.match(testPage,/matchesTaskFilters\(task,\{sphere:sphereFilter,status:statusFilter,deadline:deadlineFilter,importance:importanceFilter\}/);
 assert.match(read('../src/TestPageAchievements.tsx'),/tp-achievements-card/);
 assert.match(testPage,/canPostpone\(task\)/);
 assert.match(read('../src/TestPageSubtaskFocus.tsx'),/navigate\(onOpenParent\)/);
 assert.match(testPage,/SubscriptionWeeklyRing/);
 assert.match(styles,/scrollbar-gutter:stable/);
 assert.match(read('../src/hooks/useTestPageModalScroll.ts'),/window.scrollTo/);
});

test('follow-up polish retains overview controls and functional attachments',()=>{
 const focusAttachments=read('../src/TestPageFocusAttachments.tsx');
 assert.match(testPage,/<SectorEditor testPage/);
 assert.match(testPage,/<TestPageHabits[\s\S]*?<TestPageRating/);
 assert.doesNotMatch(testPage,/tp-board-task-column/);
 assert.match(testPage,/aria-expanded=\{assistantOpen\}/);
 assert.match(testPage,/<TestPageFocusAttachments/);
 assert.match(read('../src/TestPageSubtaskFocus.tsx'),/<TestPageFocusAttachments/);
 assert.match(focusAttachments,/api.getTaskAttachments\(taskId\)/);
 assert.match(focusAttachments,/api.createTaskAttachment\(taskId/);
 assert.match(focusAttachments,/api.deleteTaskAttachment\(taskId/);
 assert.match(styles,/tp-chat-message.mine .ai-attachment-tiles-history .ai-attachment-tile-name/);
 assert.match(styles,/tp-sector-marker-chip::before/);
 assert.match(styles,/tp-limit-panel .subscription-limit-panel/);
});

test('follow-up focus, calendar and achievements use actual state',()=>{
 assert.match(testPage,/visibleFocusSubtasks.map\(item => taskRow\(item, true, true\)\)/);
 assert.match(testPage,/focusPendingSaves.current===0&&focusSavedDescriptions.current.get/);
 assert.match(testPage,/<TestPageDeadlineDialog/);
 assert.match(read('../src/TestPageDeadlineDialog.tsx'),/onSave\(clear\?null:/);
 assert.match(read('../src/TestPageTaskDialog.tsx'),/useState\(!task\?'0'/);
 assert.match(read('../src/TestPageHabits.tsx'),/tp-habit-completed-badge/);
 assert.match(styles,/mascot-wardrobe-anchor.tp-mascot-dressing \{position:fixed/);
 assert.match(read('../src/TestPageAchievements.tsx'),/api.getPlannerAchievements/);
});

test('overview and account controls retain the new compact accessible interaction',()=>{
 const settings=read('../src/TestPageSettings.tsx');
 const navigation=read('../src/components/PlannerNavigation.tsx');
 const chat=read('../src/TestPageChat.tsx');
 assert.match(testPage,/Обзор продуктивности/);
 assert.match(testPage,/overviewTasks\.slice\(0,6\)\.map\(task=>taskRow\(task\)\)/);
 assert.match(navigation,/aria-label="Режим"/);
 assert.match(navigation,/onPointerEnter/);
 assert.match(navigation,/api\.updateUserSettings\(\{plannerWorkspaceMode:target\}\)/);
 assert.match(settings,/readOnly=\{!profileEditing\}/);
 assert.match(settings,/window\.confirm\(/);
 assert.match(settings,/<EmailVerificationDialog/);
 assert.match(settings,/api\.requestEmailVerification\(\)/);
 assert.match(chat,/data-chat-capabilities-open/);
});

test('simple workspace shares existing collaborative APIs and pins chat above the notes portal',()=>{
 const collaboration=read('../src/TestPageCollaboration.tsx');
 const calendar=read('../src/TestPageCalendar.tsx');
 const achievements=read('../src/TestPageAchievements.tsx');
 const rating=read('../src/TestPageRating.tsx');
 assert.match(testPage,/<SharedTaskIcon task=\{task\}/);
 assert.match(calendar,/<SharedTaskIcon task=\{task\}/);
 for(const method of ['createTaskShare','getTaskShare','acceptTaskShare','updateTaskCollaboration','removeTaskCollaborator','disableTaskCollaboration','getTaskComments','createTaskComment','markTaskCommentsRead'])assert.ok(collaboration.includes('api.'+method+'('),method);
 assert.match(testPage,/api\.deleteTask\(task\.id,scope\?\?'me'\)/);
 assert.match(testPage,/tp-floating-layer/);
 assert.match(styles,/\.tp-root\.tp-floating-layer\{display:contents;\}/);
 assert.match(styles,/\.tp-root\.tp-floating-layer \.mascot-wardrobe-anchor\.tp-mascot-dressing\{z-index:2147483647;\}/);
 assert.doesNotMatch(achievements,/<small>Учитываются/);
 assert.doesNotMatch(rating,/RefreshCw|Обновить рейтинг/);
 assert.match(styles,/\.tp-root \.tp-habit-item\{background:color-mix\(in srgb,var\(--tp-habit-color\)/);
});

test('simple focus uses author filtering, shared timeline preview and drag-and-drop',()=>{
 const chat=read('../src/TestPageChat.tsx');
 const achievements=read('../src/TestPageAchievements.tsx');
 assert.match(testPage,/task.creatorUserId===selectedSubtaskAuthor/);
 assert.match(testPage,/!insideParent&&<SharedTaskIcon/);
 assert.match(testPage,/tp-subtask-author/);
 assert.match(testPage,/api.updateTask\(id,\{title:value.trim\(\)\}\)/);
 assert.match(testPage,/setPostponedIds\(moved\)/);
 assert.match(chat,/onDrop=/);
 assert.match(chat,/const sendingFiles=\[\.\.\.pendingFiles\];setPendingFiles\(\[\]\)/);
 assert.match(achievements,/achievementChanges\(old,value\)/);
 assert.match(achievements,/tp-achievement-confetti/);
 for(const path of ['TestPageDeadlineDialog','TestPageTaskDialog','TestPageEventDialog'])assert.match(read('../src/'+path+'.tsx'),/<TestPageTimelinePick/);
 assert.match(read('../src/TestPageTimelinePick.tsx'),/<DateTimePickerWithApply timelinePreviewOnly/);
});

test('simple chat uses the durable quick history and no hover launcher',()=>{
 const chat=read('../src/TestPageChat.tsx');
 assert.match(chat,/chatId:QUICK_CHAT_ID/);
 assert.match(chat,/api.getGeneralAssistantHistory\(\{\}\)/);
 assert.doesNotMatch(chat,/simpleHistorySince|afterSimpleHistoryReset/);
 assert.match(chat,/reconcileSimpleQuickHistory\(current,remote,optimisticIds.current\)/);
 assert.match(testPage,/incomingMessage=\{manualCheckup\}/);
 assert.doesNotMatch(testPage,/assistantCloseTimer|assistantHover/);
 assert.doesNotMatch(styles,/\.tp-root \.tp-shell\{max-width:none/);
 assert.match(styles,/max-width:1790px/);
});


test('simplified workspace uses one canvas, stacked overview cards and a dark notes editor',()=>{
 assert.match(testPage,/tp-root tp-workspace/);
 assert.match(styles,/body:has\(\.tp-workspace\.tp-dark\)\{--tp-workspace-background:radial-gradient/);
 assert.match(styles,/body:has\(\.tp-workspace\)\{background:var\(--tp-workspace-background\)/);
 assert.match(styles,/\.tp-root\.tp-workspace \.tp-shell,\.tp-root\.tp-workspace \.tp-main,\.tp-root\.tp-workspace \.tp-sidebar\{background:transparent/);
 assert.match(styles,/\.tp-root \.tp-shell \{display:flex;max-width:1790px/);
 assert.doesNotMatch(testPage,/SHOW_OVERDUE_OVERVIEW/);
 assert.match(testPage,/tp-overdue-indicator[^>]*onClick=\{\(\)=>setOverdueOpen\(true\)\}/);
 assert.match(testPage,/<TestPageRating[\s\S]*?tp-overview-tasks-card[\s\S]*?tp-upcoming-card/);
 assert.match(styles,/\.tp-root\.tp-workspace \.tp-board\{grid-template-columns:minmax\(0,1fr\)/);
 assert.doesNotMatch(styles,/\.tp-upcoming-list\{height:0/);
 assert.match(styles,/body:has\(\.tp-root\.tp-dark\) \.notes-editor-panel \{[^}]*--panel-bg:#181a1d;[^}]*color-scheme:dark;/);
 assert.match(styles,/body:has\(\.tp-root\.tp-light\) \.notes-editor-panel[^\n]*\{[^}]*color-scheme:light;/);
});

test('overview renders bounded lists, settings categories and semantic actions',()=>{
 assert.match(testPage,/overviewTasks\.slice\(0,6\)/);
 assert.match(testPage,/upcomingSubtasks\.slice\(0,9\)/);
 assert.match(testPage,/aria-label="Все ближайшие подзадачи"/);
 assert.doesNotMatch(testPage,/tp-collaboration-trigger|tp-account-action|<PlannerModeSwitch/);
 const settings=read('../src/TestPageSettings.tsx'),taskDialog=read('../src/TestPageTaskDialog.tsx'),add=read('../src/TestPageCalendarAdd.tsx');
 assert.match(settings,/tp-settings-index/);
 assert.match(settings,/section==='mode'/);
 assert.match(taskDialog,/id="tp-task-shared"/);
 assert.match(add,/onPointerEnter/);
 assert.match(styles,/--tp-create:#285ba6;--tp-edit:#285ba6;--tp-delete:#b63d4d;--tp-complete:#247653/);
 assert.match(styles,/\.tp-root \.tp-overview-task-list,\.tp-root \.tp-upcoming-list\{height:auto;max-height:none;overflow:visible/);
});

test('settings descriptions, inline mode menu, expanded checkups and attachment drop preserve the simple planner contracts',()=>{
 const settings=read('../src/TestPageSettings.tsx'),checkups=read('../src/components/AiCheckupScheduleSettings.tsx'),attachments=read('../src/TestPageFocusAttachments.tsx');
 assert.match(settings,/aria-label=\{title\}/);
 assert.match(settings,/<small>\{description\}<\/small>/);
 assert.match(settings,/<PlannerModeSwitch mode="simple" className="planner-mode-switch-setting"/);
 assert.match(settings,/alwaysExpanded/);
 assert.match(checkups,/alwaysExpanded \|\| expanded/);
 assert.match(attachments,/dataTransfer\.dropEffect=busy\|\|loading\?'none':'copy'/);
 assert.match(attachments,/dropHost\.addEventListener\('drop',drop\)/);
 assert.match(attachments,/createPortal\(<div className="tp-focus-file-drop-overlay"/);
 assert.match(attachments,/upload\(Array\.from\(event\.dataTransfer\.files\)\)/);
 assert.match(styles,/\.tp-focus-attach-button\.is-dragging/);
 assert.match(testPage,/tp-focus-scroll-body/);
 assert.match(testPage,/overdueItems=useMemo\(\(\)=>\[\.\.\.rootTasks,\.\.\.subtasks\]/);
 assert.match(testPage,/notifications=\{systemNotices\}/);
 const chat=read('../src/TestPageChat.tsx');
 assert.match(chat,/noticeTimeline\.buckets\[messages\.length\]\.map\(renderNotice\)/);
 assert.doesNotMatch(chat,/notifications\.filter\(item=>!item\.eventKey/);
});

test('simple planner uses professional streaming markup and preserves fast intro at reset',()=>{
 const chat=read('../src/TestPageChat.tsx'),navigation=read('../src/components/PlannerNavigation.tsx');
 assert.match(chat,/onTextReset:\(\)=>\{started=false;\}/);
 assert.match(chat,/first\?delta:current\+delta/);
 assert.match(chat,/<AiStreamingMessageBody content=\{streamText\}/);
 assert.match(chat,/index===finalStreamIndex\?streamTurn!\.key/);
 assert.match(navigation,/planner-mode-segments/);
 assert.match(navigation,/planner-mode-illustration/);
 assert.match(styles,/\.tp-overview-tasks-card \.tp-add-inline\{align-self:flex-start;width:max-content/);
 assert.match(styles,/\.tp-focus-attachment-tools>\.tp-description-notes-button\{margin-top:0;min-height:39px/);
});

test('task conversations use Planik floating panel, preserve task API and reset when focus closes',()=>{
 const chat=read('../src/TestPageChat.tsx');
 assert.match(testPage,/const USE_LEGACY_TASK_CHAT: boolean = false/);
 assert.match(testPage,/const TASK_CONTEXT_INTRO_MS = 2500/);
 assert.match(testPage,/floatingTask task=\{floatingChatTask\} contextTask=\{floatingChatTask\}[\s\S]*?visible=\{assistantOpen&&taskChatSelected&&!taskContextLoading\}/);
 assert.match(testPage,/focusTask\?\.id===focusChatId\|\|subtaskFocus\?\.id===focusChatId/);
 assert.match(testPage,/focusChatId&&!floatingChatTaskId\)resetTaskChat/);
 assert.match(testPage,/return\(\)=>window\.clearTimeout\(timer\)/);
 assert.match(testPage,/Загружаю контекст задачи/);
 assert.match(testPage,/USE_LEGACY_TASK_CHAT && focusChatId/);
 assert.match(chat,/const modalTask=!!task&&!floatingTask/);
 assert.match(chat,/api\.getTaskAssistantHistory\(task\.id\)/);
 assert.match(chat,/api\.askTaskAssistantStreaming\(task\.id/);
 assert.match(chat,/const title=modalTask\?'ИИ по задаче':'Планик AI'/);
 assert.match(styles,/\.tp-task-context-speech/);
});

test('simple overview defaults to week and filters both task lists in account time zone',()=>{
 assert.match(testPage,/useState<'today'\|'tomorrow'\|'week'>\('week'\)/);
 assert.match(testPage,/matchesDeadline\(effectiveDue\(task\),isDone\(task\),overviewPeriod,clock,timeZone\)/);
 assert.match(testPage,/subtasks\.filter\(task=>matchesTaskFilters\(task,overviewFilters,task.dueDate,clock,timeZone\)/);
 assert.match(testPage,/aria-label="Период задач на обзоре"/);
 assert.match(testPage,/section === 'calendar'[\s\S]*?\{calendar\(tasks\)\}/);
});
test('simple controls preserve semantic colors, keyboard focus and full-height canvas',()=>{
 const deadline=read('../src/TestPageDeadlineDialog.tsx'),timeline=read('../src/TestPageTimelinePick.tsx'),settings=read('../src/TestPageSettings.tsx'),taskDialog=read('../src/TestPageTaskDialog.tsx'),event=read('../src/TestPageEventDialog.tsx');
 assert.match(deadline,/tp-secondary tp-action-edit/);
 assert.match(deadline,/tp-secondary tp-action-complete/);
 assert.match(timeline,/tp-timeline-pick tp-action-feature/);
 assert.match(settings,/tp-secondary tp-action-create" type="button" onClick=\{\(\) => void runCheckup/);
 assert.match(taskDialog,/\{task&&<button type="submit" form="tp-task-settings-form" className="tp-save-close"/);
 assert.match(event,/kind==='REMINDER'\?' tp-reminder-dialog'/);
 assert.match(styles,/\.tp-task-open:not\(:focus-visible\):hover\{outline:none!important/);
 assert.match(styles,/\.tp-task-open:focus-visible\{outline:2px/);
 assert.match(styles,/\.tp-root\.tp-workspace\{min-height:100dvh;background:var\(--tp-workspace-background\)!important/);
 assert.match(styles,/\.tp-root\.tp-dark \.tp-parent-chip\.tp-sector-chip,\.tp-root\.tp-dark \.tp-parent-chip\.tp-sector-chip:hover\{color:#fff!important/);
 assert.match(styles,/\.tp-root\.tp-dark \.tp-parent-chip\.tp-sector-chip:not\(:disabled\):hover\{filter:brightness\(1\.12\)/);
 assert.match(styles,/\.tp-root \.tp-parent-chip\.tp-sector-chip \{background:color-mix\(in srgb,var\(--tp-sector-color,var\(--tp-muted\)\) 34%,var\(--tp-panel\)\);border-color:transparent;\}/);
 assert.doesNotMatch(styles,/\.tp-root \.tp-parent-chip\.tp-sector-chip(?:,|:hover\{color:#fff!important|:not\(:disabled\):hover\{filter:brightness\(1\.12\))/);
 assert.match(styles,/\.tp-notes-area :is\(\.standalone-notes-create/);
 assert.match(styles,/\.tp-capability-tier\{top:9px;right:9px;border:1px/);
 assert.match(styles,/@property --tp-habit-progress/);
 assert.match(read('../src/TestPageHabits.tsx'),/style=\{\{'--tp-habit-progress':\(progress\*100\)\+'%'\}/);
});

test('Neutral canvas matches the approved theme and semantic button tones',()=>{
 const layer=styles.slice(styles.indexOf('/* Neutral canvas — semantic color system.'));
 assert.match(layer,/--tp-bg:#0b0c0e;--tp-panel:#181a1d;--tp-panel2:#23262a/);
 assert.match(layer,/--tp-bg:#f6f7f8;--tp-panel:#fff;--tp-panel2:#edf0f3/);
 assert.match(layer,/--tp-soft-weight:12%/);
 assert.match(layer,/--tp-soft-weight:8%/);
 assert.match(layer,/--tp-paint:var\(--tp-role-soft/);
 assert.match(layer,/background:var\(--tp-paint,var\(--tp-create\)\)!important/);
 assert.match(layer,/--tp-action-shadow:0 0 0 2px/);
 assert.match(layer,/box-shadow:var\(--tp-action-shadow,none\)!important/);
 assert.match(layer,/filter:none!important/);
 assert.match(layer,/\.tp-root\.tp-light \.tp-parent-chip\.tp-sector-chip[^{}]*\{color:var\(--tp-text\)/);
 assert.match(layer,/\.tp-root\.tp-dark \.tp-parent-chip\.tp-sector-chip[^{}]*\{color:#fff!important/);
 assert.match(read('../src/components/SectorEditor.tsx'),/testPage \? SIMPLE_SECTOR_COLORS : HARMONIOUS_COLORS/);
 assert.match(read('../src/TestPageHabits.tsx'),/habitRingColor\(habitColor,'light'\)/);
 assert.match(read('../src/TestPageHabits.tsx'),/habitRingColor\(habitColor,'dark'\)/);
 assert.match(read('../src/TestPageSubtaskFocus.tsx'),/tp-ask-ai tp-action-feature tp-action-soft/);
 assert.match(testPage,/tp-ask-ai tp-action-feature tp-action-soft/);
 assert.match(read('../src/styles.css'),/\[data-classic-timeline-frame\] \{\s*--timeline-canvas-bg:#0b0c0e/);
});


test('guest Planik offers registration locally in both floating chat modes',()=>{
 const chat=read('../src/TestPageChat.tsx');
 const start=chat.indexOf('    if(guest){',chat.indexOf('const submit=async'));
 const end=chat.indexOf('    inFlight.current=true;',start);
 assert.ok(start>=0&&end>start,'guest guard must precede AI request and attachment handling');
 const guard=chat.slice(start,end);
 assert.match(guard,/300 тестовых кредитов/);
 assert.match(guard,/role:'assistant'/);
 assert.match(guard,/setError\(''\);return;/);
 assert.doesNotMatch(guard,/api\./);
 assert.match(chat,/message\.id\?\.startsWith\('guest-registration:'\)\?<button type="button" className="tp-primary" onClick=\{onRegister\}>Зарегистрироваться/);
 assert.equal((testPage.match(/guest=\{Boolean\(user\.isGuest\)\} onRegister=\{\(\)=>\{setAssistantOpen\(false\);setAuthMode\('register'\);\}\}/g)||[]).length,2);
});

test('neutral canvas retains filled high-contrast actions and colored note groups',()=>{
 const layer=styles.slice(styles.indexOf('/* Neutral canvas: surface hierarchy'));
 assert.match(layer,/--tp-brand:#6650a4/);
 assert.match(layer,/\.tp-habit-new\)\{\s*--tp-paint:var\(--tp-brand\);--tp-ink:#fff/);
 assert.match(layer,/\.tp-rating-fill\{stroke:var\(--tp-positive\)/);
 assert.match(layer,/\.tp-settings-action\{\s*background:var\(--tp-edit\)!important;[^}]*color:#fff!important/);
 assert.match(layer,/\.tp-calendar-entry\{background:var\(--tp-panel2\)/);
 assert.match(layer,/\.standalone-note-card\{\s*background:var\(--tp-note-surface\)/);
 assert.match(layer,/\.standalone-group-chip-colored\{\s*background:color-mix\(in srgb,var\(--note-group-color\)/);
 assert.match(read('../src/components/StandaloneNotesWorkspace.tsx'),/simpleNoteGroupColor\(group.color,group.id\)/);
});

test('simple workspace new focus, chat and filter contracts',()=>{
 const chat=read('../src/TestPageChat.tsx'),subtask=read('../src/TestPageSubtaskFocus.tsx'),proposals=read('../src/TestPageProposalCards.tsx');
 assert.match(testPage,/overviewFilterCount=taskFilterCount/);
 assert.match(testPage,/allFilterCount=taskFilterCount/);
 assert.match(testPage,/onClick=\{resetOverviewFilters\}/);
 assert.match(testPage,/setFilterWarning\(null\);resetAllFilters\(\)/);
 assert.match(testPage,/sectorChip\(focusTask,true\)/);
 assert.match(testPage,/setSectorPickTaskId\(task.id\)/);
 assert.match(testPage,/tp-parent-completion-actions/);
 assert.match(testPage,/deleteTestTask\(undefined,focusTask\)/);
 assert.match(subtask,/navigate\(onDelete\)/);
 assert.match(chat,/next.length>SIMPLE_CHAT_LIMIT\?next.slice\(-SIMPLE_CHAT_LIMIT\):next/);
 assert.match(chat,/anchoredTurn.current!==streamTurn.key/);
 assert.match(chat,/anchoredTurn.current=streamTurn.key;\s*list.scrollTop=list.scrollHeight/);
 assert.match(chat,/simpleWorkspace:true/);
 assert.match(proposals,/tp-finance-proposal/);
 assert.match(proposals,/tp-proposal-cancel/);
 assert.match(styles,/\.tp-parent-completion-actions\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.doesNotMatch(styles,/button:not\(:disabled\):not\(\[aria-disabled=true\]\):hover\{[^}]*outline:/);
});

test('overview filter controls have explicit accessible names independent of option text',()=>{
 for(const [label,key] of [['Сектор','sphere'],['Статус','status'],['Срок','deadline'],['Важность','importance']]){
   assert.ok(testPage.includes('<select aria-label="'+label+'" value={overviewFilters.'+key+'}'));
 }
});

test('simple calendar slots, chat downward growth and semantic buttons use the correct contracts',()=>{
 const chat=read('../src/TestPageChat.tsx'),calendar=read('../src/TestPageCalendar.tsx'),history=read('../src/lib/simpleQuickHistory.ts');
 assert.match(history,/SIMPLE_CHAT_LIMIT=50/);
 assert.doesNotMatch(history,/localStorage|simpleHistorySince|simple-chat-reset-20261209/);
 assert.match(chat,/const transcript=useMemo/);
 assert.match(chat,/<\/article>\{!guest&&<div className="ai-message-forward-actions tp-message-actions"/);
 assert.doesNotMatch(chat,/followBottom|onListScroll/);
 assert.doesNotMatch(chat,/tailRef|tp-chat-tail/);
 assert.match(calendar,/void drop\(day,time\)/);
 assert.match(calendar,/calendarInstant\(day\+\(time\?'T'\+time/);
 assert.match(calendar,/node.animate/);
 assert.match(styles,/--tp-paint:transparent;--tp-ink:var\(--tp-delete-text\);--tp-paint-border:var\(--tp-delete-text\)/);
 assert.match(styles,/button:is\(\.standalone-notes-create[^\n]*\n[\s\S]*?--tp-paint:var\(--tp-brand\)/);
 assert.match(styles,/\.workspace-global-search-hit:is\(:hover,\.workspace-global-search-hit-active\)/);
 assert.doesNotMatch(styles,/--tp-finance-surface/);
 assert.match(testPage,/compareTaskImportance\(a,b,overviewFilters.importance\)/);
 assert.match(testPage,/compareTaskImportance\(a,b,importanceFilter\)/);
});

test('simple calendar keeps weekly time slots mounted, message refs stay near their source line and cards have discrete surfaces',()=>{
 const calendar=read('../src/TestPageCalendar.tsx'),chat=read('../src/TestPageChat.tsx'),body=read('../src/components/WorkAiMessageBody.tsx'),rating=read('../src/TestPageRating.tsx');
 assert.match(calendar,/draggingId\.current=task.id/);
 assert.match(calendar,/mode==='month'\?\(groups.get\(day\)\|\|\[\]\).slice\(0,3\).map\(renderEntry\):<div className="tp-calendar-time-slots"/);
 assert.doesNotMatch(calendar,/dragging&&mode!=='month'/);
 assert.match(calendar,/slotGroups.get\(day\+'T'\+time\)/);
 assert.match(body,/parseTaskReferencesInLine\(line\)/);
 assert.match(chat,/renderTaskReference=\{message.role==='assistant'\?renderTaskReference:undefined\}/);
 assert.doesNotMatch(chat,/refs\(message.content,tasks\)/);
 assert.match(rating,/<div className="tp-rating-title-row tp-card-head tp-rating-heading">/);
 assert.match(styles,/\.tp-chat-turn.mine>\.tp-chat-message.mine\{\s*width:auto;max-width:100%/);
 assert.match(styles,/\.tp-root :is\(\.tp-overview-task-list,\.tp-upcoming-list,\.tp-sector-list\)>\.tp-task-row\{[\s\S]*?border:1px solid var\(--tp-list-card-border\);border-radius:11px/);
});

test('simple calendar current-time line and overdue surfaces preserve interaction',()=>{
 const calendar=read('../src/TestPageCalendar.tsx');
 assert.match(calendar,/calendarNowPosition\(now,timeZone,mode\)/);
 assert.match(calendar,/day===nowPosition.day&&time===nowPosition.slot/);
 assert.match(calendar,/\[mode,anchor,timeZone,todayRequest\]/);
 assert.match(calendar,/grid.scrollTop=Math.max/);
 assert.match(calendar,/data-calendar-kind=\{kind\}/);
 assert.match(styles,/\.tp-calendar-now\{[^}]*pointer-events:none/);
 assert.match(styles,/--tp-overdue-card-hover:#ffe2e7/);
 assert.match(styles,/--tp-overdue-card-hover:#402b37/);
 assert.match(styles,/\.tp-overdue-dialog-list>\.tp-overdue-line:hover/);
});

test('reference dashboard groups habits and rating and scopes the saturated theme',()=>{
 const skin=styles.slice(styles.indexOf('/* Reference dashboard v2:'));
 assert.match(skin,/--tp-brand:#7041c8/);
 assert.match(skin,/--tp-brand:#8053d5/);
 assert.match(skin,/\.tp-overview-duo\{display:grid;grid-template-columns:minmax\(0,1\.25fr\) minmax\(0,1fr\)/);
 assert.match(skin,/@media\(max-width:1000px\)/);
 assert.match(skin,/--tp-reference-paint:var\(--tp-reference-hover\)/);
 assert.match(styles,/background:var\(--tp-control-final-fill,var\(--tp-reference-paint,var\(--tp-paint,var\(--tp-create\)\)\)\)!important/);
 assert.match(read('../src/TestPageHabits.tsx'),/prioritizeHabits\(items,[^\n]+\.slice\(0,2\):items\.slice\(0,6\)/);
});

test('reference polish retains semantic roles and uses a separate raised surface finish',()=>{
 const polish=styles.slice(styles.indexOf('/* Reference polish:'));
 assert.match(polish,/--tp-depth-brand-image:linear-gradient/);
 assert.match(styles,/background-image:var\(--tp-control-final-image,var\(--tp-depth-image,none\)\)!important/);
 assert.match(polish,/\.tp-hero-art\{inset:0;width:100%/);
 assert.match(polish,/linear-gradient\(90deg,#087d55,#19bba2\)/);
 assert.match(polish,/\.tp-focus-actions>\.tp-secondary:not\(\.tp-focus-delete\):not\(\.tp-action-shared\)/);
 assert.match(read('../src/TestPageRating.tsx'),/stopColor="#42d4b5".*stopColor="#08734e"/);
});

test('simple refinement uses matte controls, teal editing and full-dialog file drop',()=>{
 const layer=styles.slice(styles.indexOf('/* Simple workspace refinement:'));
 assert.match(layer,/--tp-depth-image:none;--tp-depth-brand-image:none/);
 assert.match(layer,/\.tp-hero h2 em\{color:var\(--tp-positive\)!important/);
 assert.match(layer,/\.tp-calendar-month\{grid-auto-rows:minmax\(153px,auto\)/);
 assert.match(layer,/\.tp-focus-file-drop-overlay\{position:absolute;inset:0/);
 assert.match(layer,/accent-color:#159b8c!important/);
 assert.match(layer,/\.tp-timeline-pick\{\s*background:var\(--tp-matte-pink\)!important/);
 const attachments=read('../src/TestPageFocusAttachments.tsx');
 assert.match(attachments,/closest<HTMLElement>\('\.tp-focus-dialog,\.tp-subtask-focus-dialog'\)/);
 assert.match(attachments,/removeEventListener\('drop',drop\)/);
});

test('simple calendar slots reuse the add menu and forward the local time to all dialogs',()=>{
 const calendar=read('../src/TestPageCalendar.tsx'),add=read('../src/TestPageCalendarAdd.tsx'),event=read('../src/TestPageEventDialog.tsx');
 assert.match(calendar,/<TestPageCalendarSlotMenu anchor=\{slotMenu.anchor\}/);
 assert.match(calendar,/onCreate\(slotMenu.day,kind,slotMenu.time\)/);
 assert.match(add,/return createPortal\(<Menu id=\{id\}/);
 assert.match(event,/day\+'T'\+initialTime/);
 assert.match(testPage,/initialDueDate:day\+'T'\+time/);
 assert.match(testPage,/initialTime=\{eventDialog.time\}/);
 assert.match(styles,/data-calendar-kind=event\]\{background:#ffedc2;border:1px dashed/);
 assert.match(styles,/data-calendar-kind=reminder\]\{background:#dff1fc;border:1px solid/);
 assert.match(styles,/--tp-final-blue:#285ba6/);
 assert.match(styles,/--tp-final-pink:#a34278/);
});

test('explicit action roles feed the canonical high-specificity paint rule',()=>{
 assert.match(styles,/color:var\(--tp-control-final-ink,var\(--tp-ink,#fff\)\)!important/);
 assert.match(styles,/box-shadow:var\(--tp-control-final-shadow,var\(--tp-reference-shadow,var\(--tp-action-shadow,none\)\)\)!important/);
 assert.match(styles,/button:is\(\.tp-description-notes-button,\.tp-task-config-action\)\{--tp-control-final-fill:var\(--tp-final-blue\)/);
 assert.match(styles,/button:is\(\.tp-timeline-pick,\.tp-ask-ai\)\{--tp-control-final-fill:var\(--tp-final-pink\)/);
});

test('simple workspace uses semantic depth and opens system notice details',()=>{
 assert.match(testPage,/setSelectedNotice\(notice\)/);
 assert.match(testPage,/aria-label="Системное уведомление"/);
 assert.match(testPage,/task.attachmentCount\?\?0/);
 assert.match(styles,/\.tp-calendar-grid.tp-calendar-day>.tp-calendar-cell.is-today/);
 assert.match(styles,/\.tp-achievement:not\(\.is-complete\)/);
 assert.match(styles,/\.tp-assistant \.tp-message-body :is\(\.ai-inline-strong,strong,b\)\{font-weight:700/);
 const chat=read('../src/TestPageChat.tsx');
 assert.match(chat,/openScrollPending.current/);
 assert.match(chat,/preserveScrollTop.current=listRef.current\?\.scrollTop/);
});

test('completion dialogs and anchored subtask attachments use live task data',()=>{
 assert.match(testPage,/tp-progress-dialog-overlay/);
 assert.match(testPage,/todayTasks.filter\(isDone\)/);
 assert.match(testPage,/resetAllFilters\(\);setSection\('tasks'\)/);
 assert.match(testPage,/<TestPageAttachmentPopover taskId=\{task.id\}/);
 const preview=read('../src/TestPageAttachmentPopover.tsx');
 assert.match(preview,/api.getTaskAttachments\(taskId\)/);
 assert.match(preview,/api.deleteTaskAttachment\(taskId,item.id\)/);
 assert.match(preview,/getBoundingClientRect/);
 assert.match(preview,/<img/);
 assert.doesNotMatch(read('../src/TestPageEventDialog.tsx'),/tp-save-close/);
 assert.match(styles,/\.tp-achievement:not\(\.is-complete\) .tp-progress-track>span\{background:linear-gradient\(90deg,#43a9ce,#168d9f\)!important/);
});

test('simple focus uses a separate timer and protects exit even while paused',()=>{
 const timer=read('../src/TestPageFocusTimer.tsx');
 assert.match(testPage,/guardFocusExit/);
 assert.match(testPage,/<SimpleFocusTimer session=\{focusSession\}/);
 assert.match(timer,/api.recordEfficiencyEvent\(/);
 assert.match(timer,/locked.current/);
 assert.match(testPage,/taskRow\(t,true,false,true\)/);
 assert.match(read('../src/TestPageCalendar.tsx'),/data-calendar-quarter/);
});

test('simple focus uses an out-of-flow timer, transient anchored warnings and unconditional timer close',()=>{
 const timer=read('../src/TestPageFocusTimer.tsx');
 assert.match(timer,/const close=\(\)=>\{stop\(\);/);
 assert.match(timer,/aria-label="Закрыть таймер" onClick=\{s.close\}/);
 assert.match(timer,/setTimeout\(\(\)=>onDismiss\(notice.id\),NOTICE_MS\)/);
 assert.match(timer,/createPortal/);
 assert.match(styles,/\.tp-simple-focus-side\{position:absolute/);
 assert.match(styles,/\.tp-simple-focus-timer\{[^}]*overflow:hidden/);
 const mascot=read('../src/components/PlanikMascot.tsx');
 assert.match(mascot,/planik-rating-gain/);
 assert.match(mascot,/const elapsed=now-start;/);
 assert.match(mascot,/value.toFixed\(1\)/);
});


test('goal progress preserves small percentages and reflects actual stage status',()=>{
 const goal={kind:'quantity',target:1000000,count:500,tasks:[]} as unknown as PlannerGoal;
 assert.equal(goalProgress(goal).percent,0.05);
 const staged={kind:'stages',tasks:[{id:'one',status:'DONE'},{id:'two',status:'TODO'}]} as unknown as PlannerGoal;
 assert.equal(goalProgress(staged).percent,50);
 assert.equal(goalProgress({...staged,tasks:[]}).percent,0);
});
test('goal deadline uses calendar months and days',()=>{
 const now=new Date('2026-01-15T12:00:00Z');
 assert.equal(remainingGoalTime('2027-03-15T12:00:00Z',now,'UTC'),'Осталось 1 год и 2 мес.');
 assert.equal(remainingGoalTime('2026-04-25T12:00:00Z',now,'UTC'),'Осталось 3 мес. и 10 дней');
 assert.equal(remainingGoalTime('2026-01-14T12:00:00Z',now,'UTC'),'Срок истёк');
});
test('rating milestones queue only newly reached thresholds',()=>{
 assert.deepEqual(crossedRatingMilestones(29,81),[30,50]);
 assert.deepEqual(crossedRatingMilestones(25,100),[30,50,100]);
 assert.deepEqual(crossedRatingMilestones(90,20),[]);
});

test('central rating claims milestones without replaying a mascot animation after dismissal',async()=>{
 const {observeRating,getRatingNoticeSnapshot,dismissRatingNotice,ratingNoticeClaimsChange}=await import('../src/lib/ratingMilestones');
 const id='central-rating-test';
 observeRating({id,score:29});
 const claimed=observeRating({id,score:31});
 assert.deepEqual(getRatingNoticeSnapshot().queue,[30]);
 assert.equal(ratingNoticeClaimsChange(29,31,claimed),true);
 dismissRatingNotice(id,30);
 assert.deepEqual(getRatingNoticeSnapshot().queue,[]);
 assert.equal(ratingNoticeClaimsChange(29,31,observeRating({id,score:31})),true);
 assert.equal(ratingNoticeClaimsChange(31,32,observeRating({id,score:32})),false);
 observeRating({id,score:100});
 assert.deepEqual(getRatingNoticeSnapshot().queue,[50,100]);
 dismissRatingNotice(id,100);
 assert.deepEqual(getRatingNoticeSnapshot().queue,[50,100]);
});
test('goals reuse planner task rows and exclude completed attachment candidates',()=>{
 const goals=read('../src/TestPageGoals.tsx');
 assert.ok(goals.includes('renderTask(task,()=>setSelected(null))'));
 assert.ok(goals.includes("t.status!=='DONE'"));
 assert.ok(goals.includes('tp-goal-counter-group'));
});

test('day calendar, rating rings and full-card actions keep their geometry',()=>{
 const nav=read('../src/components/PlannerNavigation.tsx'),navCss=read('../src/components/PlannerNavigation.css');
 const side=read('../src/components/PrimaryWorkspaceSidebar.tsx'),ach=read('../src/components/AchievementRoadmap.css');
 const app=read('../src/App.tsx'),mascot=read('../src/components/PlanikMascot.css'),central=read('../src/components/RatingCentralNotices.css');
 const cal=read('../src/TestPageCalendar.tsx');
 assert.match(nav,/role="button" tabIndex=\{busy\|\|mode===value\?-1:0\}.*onClick=\{\(\)=>void switchMode\(value\)\}/);
 assert.doesNotMatch(navCss,/:where\(button,\[role=button\]\):[^{]+:hover\{[^}]*outline:/);
 assert.match(side,/onOpen=\{id==='achievements'\?props.onOpenAchievements:undefined\}/);
 assert.match(side,/event.target.closest\('button,a,input,select,textarea,\[role=button\]'\)/);
 assert.match(app,/<div className="achievement-professional-scroll"><AchievementRoadmap/);
 assert.match(ach,/\.achievement-professional-dialog\{[^}]*overflow:hidden/);
 assert.match(ach,/\.achievement-professional-scroll\{[^}]*overflow-y:auto/);
 assert.match(mascot,/\.planik-mascot \.planik-rating-orb>strong\{position:absolute;inset:0;display:grid;place-items:center/);
 assert.match(central,/\.central-notice-rating>\.central-notice-rating-value\{position:absolute;inset:0;display:grid;place-items:center/);
 assert.match(cal,/mode==='day'\?'\('\+calendarLocalValue/);
 assert.match(styles,/--tp-day-gutter:58px/);
 assert.match(styles,/grid-template-columns:var\(--tp-day-gutter\) minmax\(0,1fr\) var\(--tp-day-quarter\)/);
});

test('simple calendar bypasses saved list filters and uses an aligned time axis',()=>{
 const calendar=read('../src/TestPageCalendar.tsx');
 assert.match(testPage,/section === 'calendar'[\s\S]*?\{calendar\(tasks\)\}/);
 assert.match(testPage,/<CustomSelect value=\{sphereFilter\}/);
 assert.doesNotMatch(testPage,/tasksCalendar|overviewCalendar/);
 assert.match(testPage,/Активных фильтров нет/);
 assert.match(testPage,/onClick=\{openAllTasks\}/);
 assert.match(calendar,/tp-week-time-header/);
 assert.match(calendar,/gridColumn:dayIndex\+2,gridRow:slotIndex\+2/);
});
test('completed chat retains reading position without an artificial tail',()=>{
 const chat=read('../src/TestPageChat.tsx');
 assert.match(chat,/else if\(preserveScrollTop.current!==null\)/);
 assert.doesNotMatch(chat,/tailRef|tp-chat-tail/);
});
test('goal notices are triggered by a real transition rather than historical completions',()=>{
 const goal={id:'g',title:'Goal',kind:'quantity',target:10,count:9,tasks:[]} as unknown as PlannerGoal;
 const initial=completedGoalTransitions(null,[goal]);
 assert.equal(initial.completed.length,0);
 const complete={...goal,count:10};
 const changed=completedGoalTransitions(initial.next,[complete]);
 assert.deepEqual(changed.completed.map(g=>g.id),['g']);
 assert.equal(completedGoalTransitions(changed.next,[complete]).completed.length,0);
 assert.equal(completedGoalTransitions(null,[complete]).completed.length,0);
 assert.equal(completedGoalTransitions(new Map(),[complete]).completed.length,0);
 const staged={...goal,id:'stages',kind:'stages',tasks:[{status:'TODO'}]} as unknown as PlannerGoal;
 const stagesBefore=completedGoalTransitions(null,[staged]);
 const stagesAfter={...staged,tasks:[{status:'DONE'}]} as unknown as PlannerGoal;
 assert.equal(completedGoalTransitions(stagesBefore.next,[stagesAfter]).completed.length,1);
 assert.match(read('../src/components/RatingCentralNotices.tsx'),/btm:central-goal/);
});

 test('habit reminder rows stay editable and the add action follows them',()=>{
 const simple=read('../src/TestPageHabitDialog.tsx');const primary=read('../src/components/PrimaryHabitDialog.tsx');
 for(const dialog of [simple,primary]){
  assert.ok(dialog.includes('className="habit-reminder-row"'));
  assert.ok(dialog.includes('type="time"'));
  assert.ok(dialog.includes('type="date"'));
  assert.ok(dialog.indexOf('times.map((time,index)')<dialog.indexOf('habit-reminder-add'));
  assert.ok(dialog.includes("setTimes(old=>[...old,''])"));
 }
 });
 test('rich editor uses flat block formatting, native inline commands and preserves selection on blur',()=>{
 const editor=read('../src/components/NotesEditor.tsx');const structure=read('../src/lib/noteEditorStructure.ts');
 assert.ok(editor.includes("replaceBlockFormat(range,'checklist')"));
 assert.ok(editor.includes("replaceBlockFormat(range,'plain',true)"));
 assert.ok(editor.includes('isolateSelectedNoteItems(editor,range)'));
 assert.ok(editor.includes("replaceBlockFormat(range,'plain',true)"));
 assert.ok(editor.includes('normalizeLegacyNoteLists(editor)'));
 assert.ok(structure.includes('editor.replaceChildren(buildNoteEditorRows'));
 assert.ok(!editor.includes('range.insertNode(wrapper)'));
 });

 test('calendar hover stays out of time gutter and week slots have full border',()=>{
 const css=read('../src/TestPage.css');
 assert.ok(css.includes('height:calc(100dvh - 130px)'));
 assert.ok(css.includes('inset:0 0 0 calc(var(--tp-day-gutter) + 1px)'));
 assert.ok(css.includes('.tp-calendar-week .tp-calendar-time-slots>.tp-calendar-drop-slot:not(.is-drop-active):hover'));
 });
 test('monitoring subscription warning uses shared local notification and goal help layout',()=>{
 const dialog=read('../src/TestPageTaskDialog.tsx');
 assert.ok(dialog.includes('if(!monitoring&&!monitoringAllowed)'));
 assert.ok(dialog.includes('<ExitWarning'));
 assert.ok(dialog.includes('tp-goal-help-overlay'));
 assert.ok(!dialog.includes('tp-task-monitor-model'));
 assert.ok(read('../src/TestPage.tsx').includes("monitoringAllowed={Boolean(user?.subscriptionPlan==='max'&&activeSubscription)}"));
 });
 test('professional model choices default to off and are configurable in admin',()=>{
 const app=read('../src/App.tsx'),admin=read('../src/AdminPage.tsx'),schema=read('../../server/prisma/schema.prisma'),api=read('../../server/src/routes/api.ts');
 assert.ok(app.includes("currentUser?.professionalAiModelSelection===true&&currentUser?.plannerWorkspaceMode==='professional'"));
 assert.equal((app.match(/showModelSelection=\{false\}/g)||[]).length,4);
 assert.ok(admin.includes('adminSetProfessionalModelSelection'));
 assert.ok(schema.includes('professionalAiModelSelection Boolean @default(false)'));
 assert.ok(api.includes("'/admin/users/:userId/professional-model-selection'"));
 });

test('rating milestones can be reached again after a decrease without replaying on unchanged values',async()=>{
 const {observeRating,getRatingNoticeSnapshot,dismissRatingNotice}=await import('../src/lib/ratingMilestones');
 const id='central-rating-repeat-test';
 observeRating({id,score:49});
 observeRating({id,score:50});
 assert.deepEqual(getRatingNoticeSnapshot().queue,[50]);
 dismissRatingNotice(id,50);
 observeRating({id,score:50});
 assert.deepEqual(getRatingNoticeSnapshot().queue,[]);
 observeRating({id,score:49});
 observeRating({id,score:51});
 assert.deepEqual(getRatingNoticeSnapshot().queue,[50]);
 dismissRatingNotice(id,50);
 observeRating({id,score:51});
 assert.deepEqual(getRatingNoticeSnapshot().queue,[]);
});
test('simple task cards keep separate controls and comments grow to fit the reply action',()=>{
 assert.ok(testPage.includes('openTaskRow(task,fromToday,beforeOpen)'));
 assert.ok(testPage.includes('target.closest(\'button,a,input,select,textarea,[role="button"],.tp-sector-chip,.tp-parent-chip\')'));
 assert.ok(styles.includes('.tp-shared-comments>article{flex:0 0 auto;min-height:max-content;overflow:visible;}'));
 assert.ok(styles.includes('.tp-task-filter-menu[data-theme="light"]'));
 assert.ok(testPage.includes('changeThemeMode(theme===\'light\'?\'dark\':\'light\')'));
});
test('central level notices show earned rewards and await manual dismissal',()=>{
 const central=read('../src/components/RatingCentralNotices.tsx');
 assert.ok(central.includes("if(!active||active.notice.kind==='level'||active.notice.kind==='strike')return;"));
 assert.ok(central.includes('Полученные награды'));
 assert.ok(central.includes('notice.rewards.map'));
 assert.ok(central.includes("!manual&&e.target===e.currentTarget"));
});

test('strike notices are manual and calendar opens month; drafts reuse focus attachment overlay',()=>{const central=read('../src/components/RatingCentralNotices.tsx');assert.ok(central.includes("notice.kind==='level'||notice.kind==='strike'"));assert.ok(central.includes('Вы сегодня эффективны, так держать'));assert.ok(testPage.includes('initialMode="month"'));assert.ok(read('../src/TestPageFocusAttachments.tsx').includes('TestPageDraftAttachments'));assert.ok(read('../src/TestPageTaskDialog.tsx').includes('await onSave(payload,draftFiles)'));});

test('rating rewards at the cap replay only on new activity, not refreshes or decreases',()=>{
 assert.deepEqual(ratingCelebrationRange(100,100,1000,2000),{before:0,after:100,capped:true});
 assert.equal(ratingCelebrationRange(100,100,1000,1000),null);
 assert.equal(ratingCelebrationRange(100,99,1000,2000),null);
 assert.deepEqual(ratingCelebrationRange(95,99,1000,2000),{before:95,after:99,capped:false});
 const mascot=read('../src/components/PlanikMascot.tsx');
 assert.ok(mascot.includes('after===100&&value>=100'));
 assert.ok(!mascot.includes('planik-rating-gain-label'));
});

test('both planner surfaces expose the strike series and compact replies; task and general context stay separate',()=>{
 const summary=read('../src/components/RatingStrikeSummary.tsx'),chat=read('../src/TestPageChat.tsx'),dialog=read('../src/TestPageTaskDialog.tsx'),speech=read('../src/components/PlanikReplySpeech.tsx');
 assert.ok(summary.includes('api.getPlannerStrike()'));
 assert.ok(summary.includes('current.days.map'));
 assert.ok(planner.includes('<RatingStrikeSummary'));
 assert.ok(read('../src/TestPageRating.tsx').includes('<RatingStrikeSummary'));
 assert.ok(planner.includes('<PlanikReplySpeech'));
 assert.ok(testPage.includes('<PlanikReplySpeech simple'));
 assert.ok(chat.includes("onSelectContext('task')"));
 assert.ok(chat.includes("onSelectContext('general')"));
 assert.ok(dialog.indexOf('Редактировать описание</button>')<dialog.indexOf('<TestPageDraftAttachments'));
 assert.ok(dialog.includes('!task&&<TestPageDraftAttachments'));
 assert.ok(speech.includes('parseTaskReferencesInLine'));
 assert.ok(speech.includes('window.setTimeout(()=>setReply(\'\'),10000)'));
});

test('simple workspace uses shared module rail, card-level hover and correct capability tiers',()=>{
 const capabilities=read('../src/TestPageCapabilities.tsx');
 const rail=read('../src/components/ModuleRail.tsx');
 const navigation=read('../src/components/PlannerNavigation.tsx');
 assert.ok(testPage.includes('<ModuleRail active="planner"/>'));
 assert.ok(rail.includes('href={plannerModuleHref}'));
 assert.ok(navigation.includes('href={plannerModuleHref}'));
 assert.ok(!navigation.includes('target="_blank"'));
 assert.ok(styles.includes('.tp-rating-card,.tp-sector-interactive):hover'));
 assert.ok(!styles.includes('.tp-overview-tasks-card,.tp-upcoming-card,.tp-sector-interactive,.tp-overview-period-bar):hover'));
 assert.ok(styles.includes('var(--tp-depth-neutral-hover))!important'));
 assert.ok(capabilities.includes("title==='Электронная почта'||title==='Чтение и отправка сообщений')return {name:'Про'"));
 assert.ok(read('../src/TestPageCalendar.tsx').includes('calendarEntryColor(task,taskById,sphereColors)'));
});

test('calendar subtasks retain neutral surfaces and show the parent sector only on the left stripe',()=>{
 const calendar=read('../src/TestPageCalendar.tsx');
 assert.ok(calendar.includes('calendarEntryColor(task,taskById,sphereColors)'));
 assert.ok(calendar.includes('className="tp-calendar-entry-mark" style={{background:color}}'));
 for(const theme of ['light','dark']){
  const selector='.tp-root.tp-workspace.tp-'+theme+' .tp-calendar-entry[data-calendar-kind=subtask]';
  const base=styles.split(selector+'{')[1]?.split('}')[0];
  const hover=styles.split(selector+':hover{')[1]?.split('}')[0];
  assert.ok(base&&hover);
  assert.match(base,/background:#[0-9a-f]{6};border-color:#[0-9a-f]{6}/);
  assert.match(hover,/background:#[0-9a-f]{6};border-color:#[0-9a-f]{6}/);
  assert.ok(!base.includes('--tp-calendar-task-color')&&!hover.includes('--tp-calendar-task-color'));
 }
});


test('notes navigation clears an old explicit note request and mascot retains only its accessible name',()=>{
 assert.ok(testPage.includes('setRequestedNote(null);setSection(key)'));
 assert.ok(testPage.includes('onRequestedNoteDismissed={()=>setRequestedNote(null)}'));
 assert.ok(!testPage.includes('title="Чат с Плаником"'));
 assert.ok(testPage.includes('aria-label="Открыть чат с Плаником"'));
 const notes=read('../src/components/StandaloneNotesWorkspace.tsx');
 assert.ok(notes.includes('const justOpened = boardOpen && !previousBoardOpen.current'));
 assert.ok(notes.includes('if (justOpened && !editing) void reload()'));
});

test('provider consent is validated on click and linked marks do not alter centering',()=>{
 const buttons=read('../src/components/RussianIdButtons.tsx');
 const css=read('../src/components/RussianIdButtons.css');
 assert.match(buttons,/if\(!accepted\)\{setConsentError\(true\);return;\}/);
 assert.match(buttons,/disabled=\{!!busy\|\|!!linked\(provider\)\}/);
 assert.match(buttons,/if\(accepted\)setConsentError\(false\)/);
 assert.match(buttons,/rid-provider-content/);
 assert.match(buttons,/rid-linked/);
 assert.match(css,/\.rid-check\{position:absolute;/);
 assert.match(css,/\.rid-provider\.rid-linked\{[^}]*background:/);
 assert.match(buttons,/\/auth-icons\//);
 assert.match(testPage,/tp-dialog tp-auth-dialog/);
 assert.match(styles,/\.tp-root \.tp-account-heading\{justify-content:flex-start/);
 assert.match(styles,/\.tp-account-heading>\.tp-account-edit\{[^}]*min-height:37px/);
});

test('completed simplified dialogs use a shared read-only control scope',()=>{
 const frame=read('../src/components/FocusedTaskWindowFrame.tsx'),lock=read('../src/hooks/useCompletedTaskControls.ts'),sub=read('../src/TestPageSubtaskFocus.tsx');
 assert.match(testPage,/FocusedTaskWindowFrame completed=\{isDone\(focusTask\)\}/);
 assert.match(frame,/useCompletedTaskControls\(completed\)/);
 assert.match(sub,/useCompletedTaskControls\(task.status==='DONE'\)/);
 assert.match(lock,/node.inert=true/);
 assert.match(lock,/data-completed-task-allow/);
 assert.match(testPage,/completedOccurrence\?<div/);
});

test('strike celebration leaves today unmarked during entrance, then draws the check before fireworks',()=>{
 const central=read('../src/components/RatingCentralNotices.tsx');
 const css=read('../src/components/RatingCentralNotices.css');
 assert.ok(central.includes("notice.kind==='strike'?[800,1500]:[80,820]"));
 assert.ok(central.includes('const qualified=day.qualified&&(day.offset!==0||stage>0)'));
 assert.ok(central.includes('data-qualified={qualified}'));
 assert.ok(central.includes('qualified?<Check size={19}'));
 assert.ok(central.includes('stage===2&&notice.status.checkpoint&&<Fireworks'));
 assert.ok(central.includes("if(reduced)setStage(notice.kind==='level'?4:2)"));
 assert.match(css,/\.central-strike-check path\{[^}]*animation:central-strike-draw/);
 assert.match(css,/prefers-reduced-motion:reduce\)\{[^\n]*stroke-dashoffset:0/);
});

test('habit dashboard prioritizes unfinished daily habits, without mutating their original order', async()=>{
  const {prioritizeHabits}=await import('../src/lib/habitDashboard');
  const habits=[{id:'done-a',today:true,done:true},{id:'free',today:false,done:false},{id:'todo-a',today:true,done:false},{id:'done-b',today:true,done:true},{id:'todo-b',today:true,done:false}];
  const sorted=prioritizeHabits(habits,h=>h.today,h=>h.done);
  assert.deepEqual(sorted.slice(0,2).map(h=>h.id),['todo-a','todo-b']);
  assert.deepEqual(habits.map(h=>h.id),['done-a','free','todo-a','done-b','todo-b']);
  assert.deepEqual(prioritizeHabits(habits.filter(h=>h.done),h=>h.today,h=>h.done).map(h=>h.id),['done-a','done-b']);
  const source=read('../src/TestPageHabits.tsx');
  assert.doesNotMatch(source,/tp-habits-grid-dense/);
  assert.match(source,/group.items.map\(habit=>renderHabit\(habit,true\)\)/);
  assert.match(source,/tp-all-habit-icon-finished/);
  assert.match(read('../src/TestPage.css'),/\.tp-root\.tp-workspace \.tp-overview-duo \.tp-habits-grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});
