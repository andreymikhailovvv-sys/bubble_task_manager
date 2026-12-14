import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import type { Task } from '../../client/src/lib/types.js';
import type { StandaloneNote } from '../../client/src/lib/api.js';
import {
  searchWorkspace, noteSearchText, scoreWorkspaceRow, workspaceQueryVariants, matchesWorkspaceText
} from '../../client/src/lib/workspaceSearch.js';

const row = (id: string, title: string, description: string, parentTaskId?: string): Task =>
  ({id,title,description,parentTaskId,importance:3,urgency:3,priorityScore:50});
const note = (id:string,title:string,content:string):StandaloneNote =>
  ({id,title,content,groupId:null,createdAt:'2026-10-12T00:00:00Z',updatedAt:'2026-10-12T00:00:00Z'});

test('top search finds task title and description, child title and description, note title and formatted body', () => {
  const tasks = [
    row('t1','Выставка на ВДНХ','Подготовить маршрутный лист по экспозиции'),
    row('t2','Закупки','Согласовать материалы для сцены')
  ];
  const subtasks = [
    row('s1','Подготовить стенд','Проверить АФИНА на фотографии','t1'),
    row('s2','Договориться с организатором','Оформление выставки','t1')
  ];
  const notes = [
    note('n1','Идеи маршрута','<h1>Кураторские заметки</h1><ul><li>Афина на свирели</li></ul>'),
    note('n2','Контакты','<p>Данные по выставке</p>')
  ];
  const title = searchWorkspace(tasks,subtasks,notes,'выставка');
  assert.equal(title.task[0].id,'t1');
  assert.equal(title.subtask[0].id,'s2');
  assert.equal(title.note[0].id,'n2');
  assert.equal(title.subtask[0].context,'Выставка на ВДНХ');
  const byBody = searchWorkspace(tasks,subtasks,notes,'Афина');
  assert.equal(byBody.subtask[0].id,'s1');
  assert.equal(byBody.note[0].id,'n1');
  assert.equal(byBody.task.length,0);
  const description = searchWorkspace(tasks,subtasks,notes,'маршрутный лист');
  assert.equal(description.task[0].id,'t1');
  assert.ok(description.task[0].preview.includes('маршрутный лист'));
});

test('matching is case independent, Unicode-normalized and supports terms spread across fields', () => {
  const records=searchWorkspace([row('a','Ёлка','Записано в блокноте')],[],[],'елка блокноте');
  assert.equal(records.task[0].id,'a');
  const match=scoreWorkspaceRow({id:'a',kind:'task',title:'Очень нужная задача',description:''},'очень нужная');
  assert.ok(match && match.score>80);
});

test('rich text previews use text only, no HTML injection', () => {
  const plain=noteSearchText('<h1>Заголовок</h1><ol><li>Первая &amp; вторая</li></ol><script>alert("xss")</script>');
  assert.match(plain,/Заголовок/);
  assert.match(plain,/Первая & вторая/);
  assert.doesNotMatch(plain,/<|script|alert/);
});

test('bounded and empty results avoid massive dropdowns', () => {
  const tasks=Array.from({length:30},(_,i)=>row('task'+i,'Задача '+i,'Каталог'));
  const r=searchWorkspace(tasks,[],[],'задача',4);
  assert.equal(r.task.length,4);
  assert.deepEqual(searchWorkspace(tasks,[],[],'  '),{task:[],event:[],subtask:[],note:[],closed:[]});
});

test('top search filters workspace as before and opens corresponding editors', async () => {
  const [app,component,notesWidget,css]=await Promise.all([
    readFile(new URL('../../client/src/App.tsx', import.meta.url),'utf8'),
    readFile(new URL('../../client/src/components/WorkspaceGlobalSearch.tsx',import.meta.url),'utf8'),
    readFile(new URL('../../client/src/components/StandaloneNotesWorkspace.tsx',import.meta.url),'utf8'),
    readFile(new URL('../../client/src/styles.css',import.meta.url),'utf8')
  ]);
  assert.match(app,/if \(query && !matchesWorkspaceText\(task\.title, query\)\) return false/);
  assert.match(app,/<WorkspaceGlobalSearch/);
  assert.match(app,/onOpenTask=\{openTaskWithFocusGuard\}/);
  assert.match(app,/onOpenSubtask=\{\(subtask\) => setEditorState\(\{ task: subtask \}\)\}/);
  assert.match(app,/requestedNote=\{requestedStandaloneNote\}/);
  assert.match(component,/placeholder="Поиск"/);
  assert.match(component,/api\.getStandaloneNotes\(\)/);
  assert.match(component,/role="combobox"/);
  assert.match(component,/role="listbox"/);
  assert.match(component,/ArrowDown/);
  assert.match(component,/Escape/);
  assert.match(component,/onOpenNote\(item\.id\)/);
  assert.match(notesWidget,/requestedNote\?\.serial/);
  assert.match(notesWidget,/setEditing\(\{ \.\.\.note \}\)/);
  assert.match(css,/body\[data-theme='light'\] \.workspace-global-search-panel/);
  assert.match(css,/body\[data-theme='dark'\] \.workspace-global-search-panel/);
});


test('Mini App and mobile website share desktop global search, with note deep links and keyboard-safe results', async () => {
  const [mini, component, css] = await Promise.all([
    readFile(new URL('../../client/src/MiniApp.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../../client/src/components/WorkspaceGlobalSearch.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../../client/src/styles.css', import.meta.url), 'utf8')
  ]);
  // The same MiniApp component serves both Telegram and mobile web.
  assert.match(mini, /runtime === 'telegram'/);
  assert.match(mini, /runtime === 'web'/);
  assert.match(mini, /<WorkspaceGlobalSearch\s+mobile/);
  assert.match(mini, /value=\{taskSearch\}/);
  assert.match(mini, /tasks=\{tasks\}/);
  assert.match(mini, /subtasks=\{globalSearchSubtasks\}/);
  assert.match(mini, /onOpenTask=\{openTaskModal\}/);
  assert.match(mini, /onOpenSubtask=\{openSubtaskModal\}/);
  assert.match(mini, /setRequestedStandaloneNote\(\{ id, serial: Date\.now\(\) \}\)/);
  assert.match(mini, /requestedNote=\{requestedStandaloneNote\}/);
  assert.match(mini, /setIsHeaderVisible\(true\)/);
  assert.doesNotMatch(mini, /placeholder="Поиск по задачам"/);

  // No second search algorithm, no eager transfer of all note bodies.
  assert.match(component, /const deferredValue=useDeferredValue\(value\)/);
  assert.match(component, /searchWorkspace\(tasks, subtasks, indexedNotes, open\?deferredValue:''\)/);
  assert.match(component, /if \(!open \|\| entries.length === 0 \|\| deferredValue!==value\) return;/);
  assert.match(component, /api\.getStandaloneNotes\(\)/);
  assert.match(component, /if \(!open \|\| !hasQuery \|\| !userId\) return/);
  assert.match(component, /window\.visualViewport/);
  assert.match(component, /visualViewport\?\.addEventListener\('resize', update\)/);
  assert.match(component, /workspace-global-search-panel-mobile/);
  assert.match(component, /aria-label="Свернуть результаты поиска"/);
  assert.match(component, /<ChevronUp size=\{13\}/);
  assert.match(component, /onClick=\{\(\) => \{ setOpen\(false\); anchorRef\.current\?\.querySelector\('input'\)\?\.blur\(\); \}\}/);
  assert.doesNotMatch(component, /Нажмите на результат, чтобы открыть его/);
  assert.match(css, /\.workspace-global-search-collapse\s*\{/);
  assert.match(css, /\.workspace-global-search-collapse:hover/);
  assert.match(css, /body\[data-theme='light'\] \.workspace-global-search-panel-mobile/);
  assert.match(css, /body\[data-theme='dark'\] \.workspace-global-search-panel-mobile/);
  assert.match(css, /\.miniapp-shell \.miniapp-global-search-field input/);
});


test('English keyboard layout finds Russian tasks, subtasks and notes across all surfaces', () => {
  const tasks = [row('task','Привет планировыч','Заказать сувениры на выставку')];
  const children = [row('subtask','Проверить договор','Встретить гостя','task')];
  const notes = [note('note','Приветствие','<p>Важная заметка про договор</p>')];
  const result = searchWorkspace(tasks, children, notes,'ghbdtn');
  assert.equal(result.task[0]?.id,'task');
  assert.equal(result.note[0]?.id,'note');
  assert.equal(searchWorkspace(tasks, children, notes,'ghjdthbnm ljujdjh').subtask[0]?.id,'subtask');
  assert.equal(searchWorkspace(tasks, children, notes,'ljujdjh').note[0]?.id,'note');
  assert.equal(matchesWorkspaceText('Проверить договор','ghjdthbnm ljujdjh'),true);
  assert.equal(matchesWorkspaceText('Встреча','ghbdtn'),false);
});

test('Russian keyboard layout finds Latin texts without disrupting English searches', () => {
  assert.deepEqual(workspaceQueryVariants('руддщ'), ['руддщ','hello']);
  assert.deepEqual(workspaceQueryVariants('ghbdtn'), ['ghbdtn','привет']);
  assert.equal(matchesWorkspaceText('Hello world','руддщ'),true);
  assert.equal(scoreWorkspaceRow({id:'x',kind:'task',title:'Hello world',description:''},'hello')?.id,'x');
  assert.equal(scoreWorkspaceRow({id:'x',kind:'task',title:'Hello world',description:''},'руддщ')?.id,'x');
  assert.equal(matchesWorkspaceText('Согласовать договор','ghbdtn'),false);
  assert.equal(matchesWorkspaceText('Привет и договор','ghbdtn договор'),true);
});

test('верхний поиск компактнее в Telegram и мобильном браузере', async () => {
  const css = await readFile(new URL('../../client/src/styles.css', import.meta.url), 'utf8');
  const styles = css.slice(css.indexOf('.miniapp-shell .miniapp-global-search-field {'));
  assert.match(styles, /height: 36px;/);
  // Keep >= 16px on the focused input to avoid iOS Safari zooming.
  assert.match(styles, /\.miniapp-shell \.miniapp-global-search-field input \{[\s\S]*?font-size: 16px;/);
  assert.match(styles, /\.miniapp-shell \.miniapp-global-search-field input::placeholder \{\s*font-size: 13px;/);
});

test('completed matches stay searchable but render last in a separate group, rich task HTML is text-only', async () => {
  const rows = [
    { ...row('open', 'Маршрут ВДНХ', '&lt;h2&gt;Важный маршрут&lt;/h2&gt;&lt;li&gt;Подготовить стенд&lt;/li&gt;'), status: 'TODO' },
    { ...row('done', 'Маршрут готов', '<h2>Завершено</h2><li>Подготовить отчёт</li>'), status: 'DONE' }
  ] as Task[];
  const subs = [{ ...row('subdone','Маршрутный план','<li>Пункт 1</li>','open'), status: 'DONE' }] as Task[];
  const results = searchWorkspace(rows, subs, [], 'маршрут');
  assert.deepEqual(results.task.map(item => item.id), ['open']);
  assert.deepEqual(results.closed.map(item => item.id), ['done', 'subdone']);
  assert.doesNotMatch(results.task[0].preview, /<\/?(?:h2|li)>/);
  assert.match(results.task[0].preview, /Важный маршрут/);
  const component = await readFile(new URL('../../client/src/components/WorkspaceGlobalSearch.tsx', import.meta.url), 'utf8');
  assert.match(component, /Завершённые задачи и подзадачи/);
  assert.match(component, /События и напоминания/);
  assert.doesNotMatch(component, /Завершённые задачи, подзадачи и события/);
  assert.match(component, /\.\.\.results\.closed/);
});

 test('events and reminders have their own results, including completed events', () => {
  const rows = [
    {id:'t', title:'Встреча', status:'TODO', taskType:'TASK'},
    {id:'e', title:'Встреча', status:'TODO', taskType:'EVENT'},
    {id:'r', title:'Встреча', status:'TODO', taskType:'REMINDER'},
    {id:'d', title:'Встреча', status:'DONE', taskType:'EVENT'}
  ] as Task[];
  const result = searchWorkspace(rows, [], [], 'Встреча');
  assert.deepEqual(result.task.map(item=>item.id), ['t']);
  assert.deepEqual(result.event.map(item=>item.id).sort(), ['d','e','r']);
  assert.equal(result.closed.length, 0);
});
