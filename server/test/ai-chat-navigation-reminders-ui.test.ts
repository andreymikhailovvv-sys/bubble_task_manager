import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('mini app task and subtask focus open above the general AI chat', async () => {
  const source = await readFile(new URL('../../client/src/MiniApp.tsx', import.meta.url), 'utf8');
  assert.ok(source.includes("isAiChatOpen ? 'z-[120]' : 'z-[90]'"));
  assert.ok(source.includes("isAiChatOpen ? 'z-[120]' : 'z-[100]'"));
  assert.ok(source.includes('onOpenTask={openAiTaskReference}'));
  assert.ok(source.includes("isAiChatOpen ? 'z-[130]' : 'z-[110]'"));
});

test('desktop task AI shows buttons and opens targets in four views', async () => {
  const source = await readFile(new URL('../../client/src/App.tsx', import.meta.url), 'utf8');
  assert.ok(source.split('showTaskReferenceButtons /> : <CollapsibleUserMessage>').length >= 5);
  assert.ok(source.includes('setIsFocusAiExpanded(false); openTaskReferenceFromAi(task);'));
  assert.ok(source.includes('setIsAiExpanded(false); openTaskReferenceFromAi(task);'));
});

test('desktop task references open above expanded general chat and notification buttons fit their labels', async () => {
  const [source, styles,frame] = await Promise.all([
    readFile(new URL('../../client/src/App.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../../client/src/styles.css', import.meta.url), 'utf8'),
    readFile(new URL('../../client/src/components/FocusedTaskWindowFrame.tsx', import.meta.url), 'utf8')
  ]);
  const frameOpening=source.match(/<FocusedTaskWindowFrame\s[^>]*>/)?.[0]??'';
  assert.ok(frameOpening.includes('aiChatOpen={isAiChatOpen}'));
  assert.ok(frameOpening.includes('focusModeOpen={isFocusModeOpen}'));
  assert.ok(frameOpening.includes("completed={focusedTask.status==='DONE'"));
  assert.ok(source.includes('embedded={embeddedFocusActive} inlineTarget={embeddedFocusActive ? fullscreenFocusTarget : null}'));
  assert.ok(frame.includes("aiChatOpen ? 'z-[180]' : focusModeOpen ? 'z-[150]' : 'z-40'"));
  assert.match(styles, /\.system-notification-task-button\s*\{[^}]*width:\s*auto;/s);
  assert.doesNotMatch(styles, /\.system-notification-task-button\s*\{[^}]*width:\s*12\.5rem;/s);
});

test('quick desktop and mini general chat default to Luna, other web chats keep Mini', async () => {
  const [app, mini] = await Promise.all([
    readFile(new URL('../../client/src/App.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../../client/src/MiniApp.tsx', import.meta.url), 'utf8')
  ]);
  assert.ok(app.includes("quickAiChatModel, setQuickAiChatModel] = useState<AiChatModel>('gpt-6-luna')"));
  assert.ok(app.includes("readSavedAiChatModel(activeAiChat?.model) ?? DEFAULT_WEB_PROJECT_CHAT_MODEL"));
  assert.ok(app.includes("activeAiChat?.id === QUICK_AI_CHAT_ID ? quickAiChatModel : activeProjectChatModel"));
  assert.ok(mini.includes("selectedAiChatModel, setSelectedAiChatModel] = useState<AiChatModel>(DEFAULT_TASK_AI_CHAT_MODEL)"));
});

test('general and task AI chats create a dedicated reminder instead of tasks or subtasks', async () => {
  const source = await readFile(new URL('../src/services/ai-assistant.service.ts', import.meta.url), 'utf8');
  assert.ok(source.includes('operation=create_reminder'));
  assert.ok(source.includes('action.type=create_reminder'));
  assert.ok(source.includes("taskType: 'REMINDER'"));
  assert.ok(source.includes('notifyBeforeMinutes=0'));
  assert.ok(source.includes('НЕ создавай подзадачу'));
  assert.ok(source.includes('создай самостоятельный объект'));
});
