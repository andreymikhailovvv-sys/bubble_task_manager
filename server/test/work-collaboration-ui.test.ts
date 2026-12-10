import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
const read=(name:string)=>readFile(new URL(name,import.meta.url),'utf8');

test('personal and Work share the exact focused subtask composer',async()=>{
 const [app,work,composer]=await Promise.all([
   read('../../client/src/App.tsx'),read('../../client/src/WorkTaskFocusDialog.tsx'),
   read('../../client/src/components/FocusedSubtaskComposer.tsx')]);
 assert.match(app,/FocusedSubtaskComposer/);
 assert.match(work,/FocusedSubtaskComposer/);
 assert.match(composer,/focused-task-inline-subtask-button/);
 assert.match(composer,/Название доп задачи/);
 assert.match(work,/WorkSubtaskDetailDialog/);
 assert.match(work,/work-subtask-author/);
 assert.doesNotMatch(work,/aria-label="Закрыть фокус задачи"/);
 assert.match(work,/aria-expanded=\{showParticipants\}/);
});

test('corporate subtask comments and human recipients cannot cross task/tenant scopes',async()=>{
 const [schema,migration,projects,ai,service]=await Promise.all([
   read('../prisma/schema.prisma'),
   read('../prisma/migrations/20261031233000_work_subtask_comments_chat_recipients/migration.sql'),
   read('../src/routes/business-projects.ts'),read('../src/routes/business-ai.ts'),
   read('../src/services/work-ai-assistant.service.ts')
 ]);
 assert.match(schema,/model OrganizationWorkSubtaskComment/);
 assert.match(schema,/parentCommentId String\?/);
 assert.match(migration,/CREATE TABLE "OrganizationWorkSubtaskComment"/);
 assert.doesNotMatch(migration,/ALTER TABLE "Task"/);
 assert.match(projects,/subtaskAccess\(req,res,true\)/);
 assert.match(projects,/authorMemberId:access\.member\.id/);
 assert.match(projects,/parentCommentId:parentId/);
 assert.match(projects,/where:\{id:parentId,subtaskId:subtask\.id\}/);
 assert.match(ai,/human-messages/);
 assert.match(ai,/!manager\(recipient\.role\)/);
 assert.match(ai,/\[task\.assignedMemberId,task\.createdByMemberId\]\.includes\(recipient\.id\)/);
 assert.match(ai,/organizationId:req\.params\.organizationId/);
 assert.match(ai,/senderMemberId:member\.id[\s\S]*?recipientMemberId:recipient\.id/);
 assert.match(service,/senderMemberId:true,recipientMemberId:true/);
});

test('Work rich chat shares personal markdown and dispatcher stays fixed height',async()=>{
 const [panel,body,quick,css,api]=await Promise.all([
   read('../../client/src/WorkAiPanel.tsx'),read('../../client/src/components/WorkAiMessageBody.tsx'),
   read('../../client/src/WorkQuickAi.tsx'),read('../../client/src/BusinessApp.css'),
   read('../../client/src/lib/api.ts')
 ]);
 assert.match(body,/renderAiContentBlocks/);
 assert.match(body,/AiInlineMarkup/);
 assert.match(body,/AiReplyMessageBody/);
 assert.match(panel,/Math\.floor\(credits\.aiCreditsMilli\/1000\)/);
 assert.match(panel,/work-ai-dispatcher-composer/);
 assert.match(panel,/work-ai-dispatcher-wallet/);
 assert.match(panel,/workSendParticipantMessage/);
 assert.match(panel,/recipientControl/);
 assert.match(quick,/WorkAiMessageBody/);
 assert.match(css,/work-ai-dispatcher\{/);
 assert.match(css,/overflow-y:auto;overscroll-behavior:contain/);
 assert.match(api,/workPostSubtaskComment/);
 assert.match(api,/workSendParticipantMessage/);
});


test('Work mounts real personal TaskEditor and personal comment window, not custom clones',async()=>{
 const [app,work,editor,detail,comments,shared,picker,ai,frame,migration]=await Promise.all([
   read('../../client/src/App.tsx'),read('../../client/src/WorkTaskFocusDialog.tsx'),
   read('../../client/src/components/TaskEditor.tsx'),
   read('../../client/src/WorkSubtaskDetailDialog.tsx'),
   read('../../client/src/WorkSubtaskCommentsDialog.tsx'),
   read('../../client/src/components/SubtaskCommentsDialog.tsx'),
   read('../../client/src/components/TaskAiRecipientPicker.tsx'),
   read('../../client/src/WorkAiPanel.tsx'),
   read('../../client/src/components/AiMessageReply.tsx'),
   read('../prisma/migrations/20261101001500_work_subtask_editor_fields/migration.sql')
 ]);
 assert.match(app,/<TaskEditor/);
 assert.match(detail,/<WorkCreateDialog/);
 assert.match(detail,/disabled=\{!canEdit\|\|busy\}/);
 assert.match(detail,/api\.workDeleteSubtask/);
 assert.match(detail,/api\.workUpdateSubtask/);
 assert.doesNotMatch(detail,/api\.updateTask\(/);
 assert.match(editor,/if \(externalSubtask \|\| !task\?\.id/);
 assert.match(app,/<SubtaskCommentsDialog/);
 assert.match(comments,/<SubtaskCommentsDialog/);
 assert.match(work,/<WorkSubtaskCommentsDialog/);
 assert.match(work,/setSubtaskComments\(st\)/);
 assert.match(app,/<TaskAiRecipientPicker/);
 assert.match(ai,/<TaskAiRecipientPicker/);
 assert.match(ai,/<AiReplyAction/);
 assert.match(frame,/MessageActionArrow direction="reply"/);
 assert.match(picker,/task-ai-recipient-menu/);
 assert.match(shared,/collaboration-comment-panel/);
 assert.match(migration,/ALTER TABLE "OrganizationWorkSubtask"/);
 assert.doesNotMatch(migration,/ALTER TABLE "Task"/);
});


test('Work shift headers and task chips expose independent keyboard accessible actions',async()=>{
 const [sheet,view,projects,focus,detail,dialog,theme,css]=await Promise.all([
 read('../../client/src/WorkScheduleSheet.tsx'),read('../../client/src/WorkScheduleView.tsx'),
 read('../../client/src/WorkProjectsView.tsx'),read('../../client/src/WorkTaskFocusDialog.tsx'),
 read('../../client/src/WorkSubtaskDetailDialog.tsx'),read('../../client/src/WorkCreateDialog.tsx'),
 read('../../client/src/WorkTheme.css'),read('../../client/src/BusinessApp.css')
 ]);
 assert.match(sheet,/data-editable-shift=\{canManage\}>\{canManage\?<button/);
 assert.match(sheet,/onClick=\{\(\)=>onShift\(c\.day\)\}/);
 assert.match(view,/onShift=\{d=>\{setShiftDay\(d\);setShiftOpen\(true\);\}\}/);
 assert.match(view,/day=\{shiftDay\?\?day\}/);
 assert.match(projects,/<div className="work-compact-task-open">/);
 assert.match(projects,/openProject\(t\.projectId\)/);
 assert.match(projects,/setEmployeeId\(t\.assignedMemberId\)/);
 assert.match(projects,/tasks\.filter\(t=>t\.assignedMemberId===employee\.id&&!t\.archivedProject\)/);
 assert.match(projects,/Показаны только доступные вам загруженные поручения/);
 assert.doesNotMatch(focus,/work-focus-project-dot|InlineDateTimePickerIcon|tp-row-edit/);
 assert.match(focus,/work-focus-subtask-meta/);
 assert.match(detail,/headerActions=/);
 assert.match(detail,/form=\{formId\}/);
 assert.match(detail,/mayComplete\?\?canEdit/);
 assert.doesNotMatch(detail,/setImportance|>Сохранить</);
 assert.match(dialog,/\{headerActions\}<button/);
 assert.match(css,/progress::-webkit-progress-value\{background:var\(--work-accent\);border-radius:999px/);
 assert.match(theme,/--work-surface:#22262c/);
});
