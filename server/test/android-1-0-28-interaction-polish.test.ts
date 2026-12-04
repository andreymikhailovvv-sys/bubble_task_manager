import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const root='../../android-app/app/src/main/java/ru/planirovych/app/';
const read=(path:string)=>readFileSync(new URL(root+path,import.meta.url),'utf8');

test('planner search settles before filtering and pull refresh preserves workspace',()=>{
  const workspace=read('feature/home/ModernWorkspace.kt');
  const vm=read('feature/home/HomeViewModel.kt');
  assert.match(workspace,/LaunchedEffect\(state\.query\) \{[\s\S]*?delay\(300\)[\s\S]*?settledQuery=state\.query/);
  assert.match(workspace,/PullToRefreshBox\(isRefreshing=state\.workspaceRefreshing/);
  assert.match(vm,/fun refreshWorkspaceInPlace\(\)/);
  assert.match(vm,/if\(user\.id!=account\)return@launch/);
  assert.match(vm,/current\.tasks!=previous\.tasks/);
});

test('habit notification retains title and count, broadcasts actions and syncs confirmed changes',()=>{
  const delivery=read('notifications/AndroidNotificationDelivery.kt');
  const receiver=read('notifications/NotificationActionReceiver.kt');
  const home=read('feature/home/HomeScreen.kt');
  const activity=read('MainActivity.kt');
  assert.match(delivery,/val headline=if\(habitName!=null\)/);
  assert.match(delivery,/PendingIntent\.getBroadcast/);
  assert.match(receiver,/performNotificationAction[\s\S]*?HabitNotificationUpdates\.publish\(account\)/);
  assert.match(receiver,/\.setOnlyAlertOnce\(true\)/);
  assert.match(home,/HabitNotificationUpdates\.events\.collect/);
  assert.match(activity,/vm\.syncNotificationHabits\(\)/);
});

test('completion feedback follows successful mutation, and reminder text is readable',()=>{
  const vm=read('feature/home/HomeViewModel.kt');
  const home=read('feature/home/HomeScreen.kt');
  const focus=read('feature/home/MiniAppTaskFocusSheet.kt');
  const timeline=read('feature/home/NativeTimeline.kt');
  const child=read('feature/home/MiniAppSubtaskEditorSheet.kt');
  assert.match(vm,/mutateTask\(\{ repository\.updateStatus\(id, status\) \}\) \{[\s\S]*?completionNotice=notice/);
  assert.match(home,/NativeCompletionCelebration/);
  assert.match(home,/FLAG_BLUR_BEHIND/);
  assert.match(focus,/exit=fadeOut\(tween\(220\)\)\+shrinkVertically\(tween\(280\)\)/);
  assert.match(child,/closingAlpha\.animateTo\(0f,tween\(160\)\)/);
  assert.match(timeline,/reminder -> entry\.taskId\?\.let\(onOpen\)/);
  assert.match(home,/editingReminderId=openedTask\.id/);
  assert.match(timeline,/Text\("Просроченные",fontSize=11\.sp/);
});

test('finance hero cannot remain hidden by legacy preference and skeleton represents overview',()=>{
  const finance=read('feature/home/NativeEconomicCompose.kt');
  const skeleton=read('feature/home/NativeLoadingSkeleton.kt');
  const financeSkeleton=read('feature/home/NativeEconomicPage.kt');
  assert.match(finance,/"overview" -> \{\s*item \{ EcoHero\(colors\) \}/);
  assert.doesNotMatch(finance,/bannerHidden/);
  assert.match(finance,/PullToRefreshBox\(isRefreshing=loading/);
  assert.match(skeleton,/repeat\(2\)\{[\s\S]*?RoundedCornerShape\(21\.dp\)/);
  assert.match(financeSkeleton,/repeat\(2\)\{[\s\S]*?136\.dp/);
});
test('completion notice uses confirmed progress and server timezone',()=>{
  const vm=read('feature/home/HomeViewModel.kt');
  const home=read('feature/home/HomeScreen.kt');
  assert.match(vm,/taskCompletionNotice\(previous.tasks,current.tasks,task,previous.user\?\.timeZone\)/);
  assert.match(vm,/updated.none\{it.id==task.id && it.status==TaskStatus.DONE\}/);
  assert.match(home,/shine.animateTo/);
  assert.match(home,/notice.after else notice.before/);
});

test('quick note saves wrapped UTF-8 HTML and old entity fragments decode once',()=>{
  const quick=read('feature/home/NativeQuickCreateSheets.kt');
  const rich=read('feature/home/NativeRichTextEditor.kt');
  assert.match(quick,/plainTextToNoteHtml\(body\)/);
  assert.match(rich,/legacyNoteEntity.replace\(escaped\)/);
  assert.match(rich,/Html.fromHtml\(value,Html.FROM_HTML_MODE_COMPACT\)/);
  assert.match(quick,/shape=RoundedCornerShape\(16.dp\),singleLine=true/);
});

test('dashboard details are sheets and achievements use shared backend',()=>{
  const detail=read('feature/home/NativeDashboardDetails.kt');
  const workspace=read('feature/home/ModernWorkspace.kt');
  const achievements=read('feature/home/NativePlannerAchievements.kt');
  const api=read('core/network/PlanirovychApi.kt');
  assert.match(detail,/ModalBottomSheet\(onDismissRequest=onClose/);
  assert.match(workspace,/WorkspaceProgressCard\("За сегодня"[\s\S]*?NativePlannerAchievements\(/);
  assert.match(achievements,/api.plannerAchievements\(\)/);
  assert.match(api,/api\/planner\/achievements/);
});
