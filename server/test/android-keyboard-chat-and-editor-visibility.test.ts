import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const read = (path: string) => readFile(new URL(path, import.meta.url), 'utf8');

test('AI send icon is a closed stroked contour rather than crossing lines', async () => {
  const icon=await read('../../android-app/app/src/main/java/ru/planirovych/app/feature/home/AiChatVoiceInput.kt');
  const start=icon.indexOf('internal fun MiniAppAiSendIcon(');
  const end=icon.indexOf('internal fun appendAiDictation(',start);
  const send=icon.slice(start,end);
  assert.match(send, /val contour=androidx\.compose\.ui\.graphics\.Path\(\)/);
  assert.match(send, /drawPath\(contour,tint,style=/);
  assert.match(send, /drawLine\(tint,middle,tip/);
});

test('both AI conversations keep their composer and conversation above keyboard', async () => {
  const [general,task,composer]=await Promise.all([
    read('../../android-app/app/src/main/java/ru/planirovych/app/feature/home/NativeGeneralAiChat.kt'),
    read('../../android-app/app/src/main/java/ru/planirovych/app/feature/home/NativeTaskAiChat.kt'),
    read('../../android-app/app/src/main/java/ru/planirovych/app/feature/home/NativeAiComposerInput.kt')
  ]);
  assert.match(general, /Box\(Modifier\.fillMaxSize\(\)\.background/);
  assert.doesNotMatch(general, /Box\(Modifier\.fillMaxSize\(\)\.imePadding\(\)\.background/);
  assert.match(general, /Icon\(Icons\.Default\.ArrowUpward,"Отправить сообщение",tint=Color\.White/);
  assert.match(task, /Surface\(Modifier\.fillMaxSize\(\)\.imePadding\(\)/);
  assert.match(task, /composerHeightPx\.toDp\(\)\+48\.dp/);
  assert.match(task, /Color\(0xFFF2F7FF\)/);
  assert.match(composer, /shadow\(elevation=if\(compact\)0\.dp else 3\.dp,shape=shape/);
  assert.match(composer, /RoundedCornerShape\(if\(compact\)20\.dp/);
  for (const chat of [general,task]) {
    assert.match(chat, /compact=true,leading=\{/);
    assert.match(chat, /TaskChatPaperclip\(c\.accent\)/);
    assert.match(chat, /AiChatMicrophoneButton\(/);
  }
  assert.match(composer, /if\(leading!=null\)Box\(Modifier\.align\(Alignment\.BottomStart\)\)/);
  assert.match(composer, /start=if\(!expanded && leading!=null\)49\.dp else 0\.dp/);
  assert.match(composer, /end=if\(expanded\)0\.dp else if\(leading!=null\)98\.dp else 144\.dp/);
  assert.match(task, /NativeAiComposerBar\(/);
  assert.match(general, /NativeAiComposerBar\(/);
  assert.match(task, /Icon\(Icons\.Default\.ArrowUpward,"Отправить сообщение",tint=Color\.White/);
});

test('search focus is released before opening the task sheet', async () => {
  const home=await read('../../android-app/app/src/main/java/ru/planirovych/app/feature/home/HomeScreen.kt');
  assert.match(home, /focusManager\.clearFocus\(force=true\)/);
  assert.match(home, /softwareKeyboard\?\.hide\(\)/);
  assert.match(home, /snapshotFlow\{imeInsets\.getBottom\(density\)\}\.first\{it==0\}/);
  assert.match(home, /pendingFocusTaskId=taskId/);
});

test('subtask editor keeps create button fixed outside scrollable fields', async () => {
  const child=await read('../../android-app/app/src/main/java/ru/planirovych/app/feature/home/MiniAppSubtaskEditorSheet.kt');
  const scroll=child.indexOf('Column(Modifier.weight(1f,fill=false)');
  const footer=child.indexOf('// Sticky actions remain reachable',scroll);
  const end=child.indexOf('if(descriptionExpanded)',footer);
  assert.ok(scroll>0 && footer>scroll && end>footer);
  assert.match(child.slice(scroll,footer), /verticalScroll\(rememberScrollState\(\)\)/);
  assert.doesNotMatch(child.slice(scroll,footer), /ChildAction\("Создать подзадачу"/);
  assert.match(child.slice(footer,end), /ChildAction\("Создать подзадачу"/);
  assert.match(child, /BoxWithConstraints\(Modifier\.fillMaxSize\(\)/);
  assert.match(child, /SOFT_INPUT_ADJUST_RESIZE/);
  assert.match(child, /\.heightIn\(max=visibleMaxHeight\)/);
});

test('focus AI button is keyboard-sticky and sheet header has less wasted space', async () => {
  const focus=await read('../../android-app/app/src/main/java/ru/planirovych/app/feature/home/MiniAppTaskFocusSheet.kt');
  assert.match(focus, /imeVisible=WindowInsets\.ime\.getBottom\(resizeDensity\)>0/);
  assert.match(focus, /if\(imeVisible && task\.taskType!=TaskType\.EVENT\)/);
  assert.match(focus, /start=18\.dp,end=18\.dp,top=4\.dp,bottom=12\.dp/);
});
