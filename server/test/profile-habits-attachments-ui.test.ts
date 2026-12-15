import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('profile login update canonicalizes, validates, checks ownership and relies on unique DB index', () => {
  const schema=read('../prisma/schema.prisma');
  const routes=read('../src/routes/api.ts');
  const reg=read('../src/services/account-registration.service.ts');
  const app=read('../../client/src/App.tsx');
  const mini=read('../../client/src/MiniApp.tsx');
  const api=read('../../client/src/lib/api.ts');
  assert.match(schema, /username\s+String\?\s+@unique/);
  assert.match(reg, /normalizeAccountLogin = \(value: string\) => value\.trim\(\)\.toLowerCase\(\)/);
  const profile=routes.slice(routes.indexOf("apiRouter.patch('/user/profile'"),routes.indexOf("apiRouter.delete('/user/account'"));
  assert.match(profile, /normalizeAccountLogin\(req\.body\.username\)/);
  assert.match(profile, /requestedUsername\.length < 3 \|\| requestedUsername\.length > 50/);
  assert.match(profile, /user\.passwordHash && !authService\.verifyPassword\(currentPassword, user\.passwordHash\)/);
  assert.match(profile, /prisma\.user\.findFirst\(/);
  assert.match(profile, /mode: 'insensitive'/);
  assert.match(profile, /usernameChanged \? \{ username: requestedUsername \}/);
  assert.match(profile, /error\.code === 'P2002'/);
  assert.match(profile, /Этот логин уже занят другим пользователем/);
  assert.match(app, /value=\{profileUsername\}/);
  assert.match(mini, /value=\{accountUsernameDraft\}/);
  assert.match(api, /username\?: string; currentPassword/);
});

test('bulk attachment removal only deletes signed-in user files after explicit confirmation', () => {
  const service=read('../src/services/task-attachment.service.ts');
  const controller=read('../src/controllers/task-attachment.controller.ts');
  const routes=read('../src/routes/api.ts');
  const client=read('../../client/src/lib/api.ts');
  const app=read('../../client/src/App.tsx');
  assert.match(service, /removeAllOwned: async \(userId: string\)/);
  assert.match(service, /prisma\.taskAttachment\.deleteMany\(\{ where: \{ userId \} \}\)/);
  assert.match(controller, /taskAttachmentService\.removeAllOwned\(req\.user!\.id\)/);
  assert.match(routes, /apiRouter\.delete\('\/user\/attachments', requireAuth, mailOrigin/);
  assert.match(client, /deleteAllAccountAttachments:/);
  const manager=read('../../client/src/components/AttachmentStorageSettings.tsx');
  const files=read('../src/services/personal-file-manager.service.ts');
  assert.match(app, /<AttachmentStorageSettings/);
  assert.match(manager, /confirmation/);
  assert.match(manager, /Удалить выбранные файлы/);
  assert.match(manager, /confirmation\.filter\(file=>file\.kind===kind\)/);
  assert.match(manager, /api\.listPersonalFiles\('all',search,sort,cursor,undefined,kindKey\)/);
  assert.match(files, /WHERE kind IN/);
  assert.match(manager, /api\.deletePersonalFiles/);
  assert.match(files, /const where=\{userId/);
});

test("Mini App groups today's and later habits with small next weekday badge, theme-aware styles", () => {
  const mini=read('../../client/src/MiniApp.tsx');
  const css=read('../../client/src/styles.css');
  const start=mini.indexOf('  const sortedHabits = useMemo(');
  const end=mini.indexOf('  const timelineHabitPlacements',start);
  const sorting=mini.slice(start,end);
  assert.match(sorting, /!habit\.isAutoCompleted && !habit\.isArchived/);
  assert.match(sorting, /if \(aToday !== bToday\) return aToday \? -1 : 1/);
  assert.match(mini, /nextHabitScheduledDate/);
  assert.match(mini, /HABIT_WEEKDAY_SHORT/);
  assert.match(mini, /miniapp-habit-days-divider/);
  assert.match(mini, /miniapp-habit-day-badge/);
  assert.match(mini, /miniapp-habit-circle--offday/);
  assert.match(mini, /isCompleted \? 100 : progress/);
  assert.match(css, /\.miniapp-light \.miniapp-habit-day-badge/);
  assert.match(css, /\.miniapp-light \.miniapp-habit-circle--offday/);
  assert.match(css, /\.miniapp-habit-circle-completed \.miniapp-habit-circle-core/);
  assert.match(css, /\.miniapp-habit-circle-completed \.miniapp-habit-emoji/);
  assert.match(mini, /miniapp-habit-emoji text-lg/);
});

test('Android habits group by schedule and keep centers unfilled while progress rings close', () => {
  const ui=read('../../android-app/app/src/main/java/ru/planirovych/app/feature/home/HomeScreen.kt');
  const primary=read('../../android-app/app/src/main/java/ru/planirovych/app/feature/home/ModernWorkspace.kt');
  assert.match(primary, /state\.habits\.filter \{ !it\.isAutoCompleted && !it\.isArchived \}/);
  assert.match(primary, /val otherHabits = habits\.filterNot \{ habitScheduledToday\(it, today\) \}/);
  assert.match(primary, /workspaceHabitNextDay/);
  assert.match(primary, /other-day-divider/);
  const modernRing = primary.slice(primary.indexOf('private fun WorkspaceHabitBubble('),
    primary.indexOf('private fun HabitsStrip('));
  assert.match(modernRing, /val progress by animateFloatAsState\(\(count\.toFloat\(\)\/target\)\.coerceIn\(0f,1f\)/);
  assert.match(modernRing, /drawArc\(color=accent,[\s\S]*sweepAngle=progress\*360f,[\s\S]*useCenter=false/);
  assert.match(modernRing, /style=Stroke\(width=ringWidth,cap=StrokeCap\.Round\)/);
  assert.match(modernRing, /Text\(habit\.name, fontSize=11\.sp/);
  assert.match(primary, /sortedBy \{ isHabitDoneToday\(it\) \}/);
  assert.match(primary, /animateItem\(placementSpec=tween\(420\)\)/);
  assert.doesNotMatch(modernRing, /done -> accent|useCenter=true|if \(done\) Color\.White/);
  assert.match(modernRing, /\.background\(core\)/);
  assert.match(modernRing, /habitEmojiCompletionFilter\(completed\)/);
  assert.match(ui, /private fun habitScheduledOn\(habit: Habit, date: LocalDate\)/);
  assert.match(ui, /HabitRecurrenceType\.WEEKDAYS -> habit\.weekdays\.contains\(date\.dayOfWeek\.value % 7\)/);
  assert.match(ui, /HabitRecurrenceType\.INTERVAL/);
  assert.match(ui, /val otherDays = active\.filterNot \{ habitScheduledOn\(it, today\) \}/);
  assert.match(ui, /other-days-divider/);
  assert.match(ui, /nextHabitWeekday/);
  const legacyRing = ui.slice(ui.indexOf('@Composable private fun HabitBubble('),
    ui.indexOf('/** Compact, clickable card'));
  assert.match(legacyRing, /val progress = \(amount\.toFloat\(\) \/ target\)\.coerceIn\(0f, 1f\)/);
  assert.match(legacyRing, /drawArc\(color = baseColor,[\s\S]*sweepAngle = progress \* 360f,[\s\S]*useCenter = false/);
  assert.match(legacyRing, /circleColor\.copy\(alpha = if \(scheduledToday\) \.2f else \.6f\)/);
  assert.doesNotMatch(legacyRing, /done -> baseColor|if \(done\) Color\.White|border = if \(done\)/);
  assert.match(ui, /habitEmojiCompletionFilter\(scheduledToday && amount>=target\)/);
});

test('personal file manager keeps four independent category filters, bounded rows and exact source anchors', () => {
  const ui=read('../../client/src/components/AttachmentStorageSettings.tsx');
  const css=read('../../client/src/styles.css');
  const source=read('../../client/src/lib/personalFileSource.ts');
  assert.match(ui,/useState<Category\[\]>\(\['task','chat','ai','deleted'\]\)/);
  assert.match(ui,/label: 'Вложения ИИ в чате'/);
  assert.match(ui,/setSelected\(\[\.\.\.result.values\(\)\]\)/);
  assert.match(ui,/ids.slice\(i,i\+100\)/);
  assert.match(css,/\.personal-storage-categories \{ display:grid; grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.doesNotMatch(ui,/setPage\(null\)/);
  assert.match(ui,/personal-storage-category-progress/);
  assert.match(ui,/aria-busy=\{updating\}/);
  assert.doesNotMatch(css,/\.personal-storage-manager \.personal-storage-category\[aria-pressed=true\] \{/);
  const simple=read('../../client/src/TestPage.tsx');
  const settings=read('../../client/src/TestPageSettings.tsx');
  assert.match(simple,/suspended=\{!!storageSource\}/);
  assert.match(simple,/setFocusChatId\(task.id\);setGeneralForContext\(false\);setTaskContextLoading\(false\);setAssistantOpen\(true\)/);
  assert.match(settings,/hidden=\{suspended\}/);
  assert.match(css,/grid-template-columns:18px 44px minmax\(0,1fr\) auto/);
  assert.match(css,/white-space:nowrap; overflow:hidden; text-overflow:ellipsis/);
  assert.match(source,/message.id===file.messageId/);
  assert.match(source,/message.generatedDocument\?\.id===file.id/);
  assert.match(source,/scrollIntoView\(/);
});
