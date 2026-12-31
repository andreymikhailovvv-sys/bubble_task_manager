import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read=(path:string)=>readFile(new URL(path,import.meta.url),'utf8');
const root='../../android-app/app/src/main/java/ru/planirovych/app/';
test('1.0.27 keeps navigation identifiers stable and persists optional tabs',async()=>{
  const [home,workspace,mini]=await Promise.all([read(root+'feature/home/HomeScreen.kt'),read(root+'feature/home/ModernWorkspace.kt'),read('../../client/src/MiniApp.tsx')]);
  assert.match(home,/pageCount=\{7\}/);
  assert.match(home,/getString\(navKey,"0,1,2,3,6"\)/);
  assert.match(home,/\.filter\{it in 0\.\.6\}/);
  assert.match(workspace,/5 -> NativeGoalsPage\(/);
  assert.match(home,/putString\(navKey,order.joinToString/);
  assert.match(workspace,/4 -> \{[\s\S]*?NativeNotesPage/);
  assert.match(workspace,/val planned=state.tasks.filter/);
  assert.match(mini,/const plannedTodayTasks = completionItems\(tasks,'today',currentUser\?\.timeZone\|\|'Europe\/Moscow',new Date\(\)\)/);
  assert.match(mini,/const completedTodayTasks = plannedTodayTasks\.filter\(task => task\.status === 'DONE'\)\.length/);
  const statistics=await read('../../client/src/lib/completionStatistics.ts');
  assert.match(statistics,/scope==='today'\?\[\.\.\.live,\.\.\.completedRecurringItems\(tasks,timeZone,now\)\]:live/);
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

test('Android version does not regress and retains prior one-time announcement',async()=>{
  const [gradle,home]=await Promise.all([read('../../android-app/app/build.gradle.kts'),read(root+'feature/home/HomeScreen.kt')]);
  const code=Number(gradle.match(/versionCode\s*=\s*(\d+)/)?.[1]);
  const patch=Number(gradle.match(/versionName\s*=\s*"1\.0\.(\d+)"/)?.[1]);
  assert.ok(code>=31);
  assert.ok(patch>=29);
  assert.equal(code,patch+2);
  assert.match(home,/getBoolean\("android_release_1_0_39_seen",false\)/);
  assert.match(home,/putBoolean\("android_release_1_0_39_seen",true\)/);
});


test('Android interactive dashboard matches iOS task and AI capabilities',async()=>{
  const [workspace,detail,general,task,ios]=await Promise.all([
    read(root+'feature/home/ModernWorkspace.kt'),read(root+'feature/home/NativeDashboardDetails.kt'),
    read(root+'feature/home/NativeGeneralAiChat.kt'),read(root+'feature/home/NativeTaskAiChat.kt'),
    read('../../ios-app/Planirovych/NativeDashboardSheets.swift')]);
  assert.match(workspace,/onAbout=\{dashboardDetail=DashboardDetail\.ABOUT\}/);
  assert.match(workspace,/onClick=\{dashboardDetail=DashboardDetail\.ALL\}/);
  assert.match(workspace,/onClick=\{dashboardDetail=DashboardDetail\.TODAY\}/);
  assert.match(workspace,/onOpenTask=\{id->dashboardDetail=null;onOpenTask\(id\)\}/);
  assert.match(detail,/tasks\.filter\{it\.taskType==TaskType\.TASK\}/);
  assert.match(detail,/raw\?\.let\{value->\s*runCatching\{Instant\.parse\(value\)\}\s*\.recoverCatching\{OffsetDateTime\.parse\(value\)\.toInstant\(\)\}/);
  assert.match(detail,/TemporalAdjusters\.previousOrSame\(DayOfWeek\.MONDAY\)/);
  assert.match(detail,/actual\.filter\{\(it\.parentTaskId==null\)==root\}/);
  assert.match(detail,/today\.filter\{\(it\.status==TaskStatus\.DONE\)==done\}/);
  assert.match(detail,/Surface\(onClick=\{onOpenTask\(task\.id\)\}/);
  for(const label of ['Основные задачи','Подзадачи','На этой неделе','Прогресс на сегодня','Выполнено','Осталось']){
    assert.ok(ios.includes(label));assert.ok(detail.includes(label));
  }
  assert.match(general,/NativeCapabilitiesDialog\(CapabilitiesKind\.GENERAL,dark\)/);
  assert.match(task,/NativeCapabilitiesDialog\(CapabilitiesKind\.TASK,dark\)/);
});
