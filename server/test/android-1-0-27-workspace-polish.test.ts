import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read=(path:string)=>readFile(new URL(path,import.meta.url),'utf8');
const root='../../android-app/app/src/main/java/ru/planirovych/app/';
test('1.0.27 keeps navigation identifiers stable and persists optional tabs',async()=>{
  const [home,workspace,mini]=await Promise.all([read(root+'feature/home/HomeScreen.kt'),read(root+'feature/home/ModernWorkspace.kt'),read('../../client/src/MiniApp.tsx')]);
  assert.match(home,/pageCount=\{5\}/);
  assert.match(home,/putString\(navKey,order.joinToString/);
  assert.match(workspace,/4 -> \{[\s\S]*?NativeNotesPage/);
  assert.match(workspace,/val planned=state.tasks.filter/);
  assert.match(mini,/const plannedTodayTasks = tasks.filter/);
  assert.match(workspace,/IconButton\(onClick=onAdd/);
});
test('message cards require explicit action and financial rendering keeps the shared artwork',async()=>{
  const [cards,art,motion,timeline]=await Promise.all([read(root+'planik/PlanikPanelProposalCards.kt'),read(root+'feature/home/SharedMascotArtwork.kt'),read(root+'feature/home/NativeMascotMotion.kt'),read(root+'feature/home/NativeTimeline.kt')]);
  for(const kind of ['telegramSendDraft','mailSendDraft','telegramReadDraft','telegramSuggestedReply','mailSuggestedReply'])assert.ok(cards.includes(kind));
  assert.match(cards,/verifyAccount\(\);if\(isValid\(\)\)operation\(\)/);
  assert.match(cards,/locked=true[\s\S]*?repository.telegramQuickSend/);
  assert.match(art,/renderedMode==value/);
  assert.match(art,/postInvalidateOnAnimation\(\)/);
  assert.match(motion,/mode in setOf\("income","expense"\) -> 48/);
  assert.match(timeline,/AnimatedVisibility\(visibleState=visibility/);
});

test('Android 1.0.28 release has the correct version and retains prior one-time announcement',async()=>{
  const [gradle,home]=await Promise.all([read('../../android-app/app/build.gradle.kts'),read(root+'feature/home/HomeScreen.kt')]);
  assert.match(gradle,/versionCode = 30\b/);
  assert.match(gradle,/versionName = "1\.0\.28"/);
  assert.match(home,/getBoolean\("android_release_1_0_27_seen",false\)/);
  assert.match(home,/putBoolean\("android_release_1_0_27_seen",true\)/);
});
