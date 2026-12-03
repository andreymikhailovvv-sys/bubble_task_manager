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
  assert.match(vm,/mutateTask\(\{ repository\.updateStatus\(id, status\) \}\) \{[\s\S]*?completionNotice=TaskCompletionNotice/);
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