import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { taskAttachmentLimitBytes, TASK_ATTACHMENT_STORAGE_LIMIT_MIB } from '../src/services/task-attachment.service.js';
import { storagePlan, validateStoragePolicy, DEFAULT_STORAGE_LIMITS } from '../src/lib/personal-storage-policy.js';

test('плановые квоты в байтах: guest 5, free 50, start 100, pro 200, max 400 MiB', () => {
  for (const [plan, size] of Object.entries(TASK_ATTACHMENT_STORAGE_LIMIT_MIB)) {
    assert.equal(taskAttachmentLimitBytes(plan), size * 1024 * 1024);
  }
  assert.equal(taskAttachmentLimitBytes(null), 50 * 1024 * 1024);
  assert.equal(taskAttachmentLimitBytes('unknown'), 50 * 1024 * 1024);
});

test('гостевой и истёкший тарифы, валидность настроек', () => {
  const future=new Date(Date.now()+86400000);
  assert.deepEqual(DEFAULT_STORAGE_LIMITS,{guest:5,free:50,start:100,pro:200,max:400});
  assert.equal(storagePlan({deviceId:'device'}),'guest');
  assert.equal(storagePlan({username:'pending',trialCreditsPendingEmailVerification:true}),'guest');
  assert.equal(storagePlan({deviceId:'device',yandexSub:'verified'}),'free');
  assert.equal(storagePlan({subscriptionPlan:'max',subscriptionExpiresAt:new Date(0)}),'free');
  assert.equal(storagePlan({subscriptionPlan:'max',subscriptionExpiresAt:future}),'max');
  assert.throws(()=>validateStoragePolicy({limits:{...DEFAULT_STORAGE_LIMITS,guest:60},capacityBytes:null}),TypeError);
  assert.throws(()=>validateStoragePolicy({limits:DEFAULT_STORAGE_LIMITS,capacityBytes:-1}),TypeError);
  assert.equal(validateStoragePolicy({limits:DEFAULT_STORAGE_LIMITS,capacityBytes:100000000000}).capacityBytes,100000000000n);
});

test('новая квота применяется в serializable транзакции, старые вложения не трогает', async () => {
  const source = await readFile(new URL('../src/services/task-attachment.service.ts', import.meta.url), 'utf8');
  assert.match(source, /isolationLevel: Prisma\.TransactionIsolationLevel\.Serializable/);
  const quota=await readFile(new URL('../src/services/personal-storage-quota.service.ts',import.meta.url),'utf8');
  const chat=await readFile(new URL('../src/services/ai-conversation-attachments.service.ts',import.meta.url),'utf8');
  const ai=await readFile(new URL('../src/services/personal-ai-object.service.ts',import.meta.url),'utf8');
  assert.match(source,/checkPersonalQuota/);
  assert.match(quota,/throw new TaskAttachmentQuotaError/);
  assert.match(quota,/FROM "TaskAttachment"/);
  assert.match(quota,/FROM "AiConversationAttachment"/);
  assert.match(quota,/FROM "AiGeneratedDocument"/);
  assert.match(chat,/checkPersonalQuota/);
  assert.match(ai,/checkPersonalQuota/);
  assert.doesNotMatch(chat,/aiConversationAttachment\.deleteMany/);
  assert.doesNotMatch(source.slice(source.indexOf('  create: async'), source.indexOf('  remove: async')), /deleteMany|updateMany/);
  assert.match(source, /listOwned: async/);
  assert.match(source, /where: \{ id: attachmentId, userId \}/);
  assert.match(source, /parentTask: \{ select: \{ title: true, id: true \} \}/);
});

test('переполнение квоты сообщает 413 и системное уведомление, не запускает загрузку', async () => {
  const [controller, routes, clientApi] = await Promise.all([
    readFile(new URL('../src/controllers/task-attachment.controller.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/routes/api.ts', import.meta.url), 'utf8'),
    readFile(new URL('../../client/src/lib/api.ts', import.meta.url), 'utf8')
  ]);
  assert.match(controller, /res\.status\(413\)\.json\(\{ error: error\.message, code: error\.code/);
  assert.match(controller, /systemNotification\.upsert/);
  assert.match(routes, /\/user\/attachments\/storage/);
  assert.match(routes, /\/user\/attachments\/:attachmentId/);
  assert.match(clientApi, /ATTACHMENT_STORAGE_LIMIT_EVENT/);
});

test('все поверхности отмечают вложения подзадач и принимают TXT', async () => {
  const [web, mini, editor, assistant, operations, taskService] = await Promise.all([
    readFile(new URL('../../client/src/App.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../../client/src/MiniApp.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../../client/src/components/TaskEditor.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/services/ai-assistant.service.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/services/ai-file-operations.service.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/services/task.service.ts', import.meta.url), 'utf8')
  ]);
  assert.match(taskService, /attachmentsByTaskId\.get\(task\.id\)/);
  assert.match(web, /renderWorkspaceAttachmentIndicator\(subtask\)/);
  assert.match(web, /const total = task\.attachmentCount \?\? 0/);
  assert.match(mini, /subtask\.attachmentCount/);
  assert.match(editor, /chunkSize = 0x8000/);
  assert.doesNotMatch(editor, /btoa\(String\.fromCharCode\(\.\.\.new Uint8Array/);
  assert.match(web, /\.txt/);
  assert.match(mini, /\.txt/);
  assert.match(assistant, /TXT-файла/);
  assert.match(operations, /format: 'txt'/);
});

test('старые chat uploads очищаются отдельно от постоянных task attachments', async () => {
  const migration = await readFile(new URL('../prisma/migrations/20261019160000_prune_old_ai_chat_uploads/migration.sql', import.meta.url), 'utf8');
  assert.match(migration, /PARTITION BY "userId"/);
  assert.match(migration, /DELETE FROM "AiConversationAttachment"/);
  assert.match(migration, /10485760/);
  assert.doesNotMatch(migration, /DELETE FROM "TaskAttachment"/);
});

test('события прикрепляют файлы через существующий task attachment API на всех экранах', async () => {
  const [web, editor, mini, service] = await Promise.all([
    readFile(new URL('../../client/src/App.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../../client/src/components/TaskEditor.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../../client/src/MiniApp.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/services/task-attachment.service.ts', import.meta.url), 'utf8')
  ]);
  assert.match(editor, /!task.parentTaskId && !isEventEditor/);
  assert.match(editor, /isSubtask \|\| isEventEditor/);
  assert.match(editor, /setPendingEventFiles/);
  assert.match(editor, /onSave\(isEditing \? taskEditorChangedFields\(baseline, form\) : form, draftSubtasks, eventAttachments\)/);
  assert.match(web, /api\.createTaskAttachment\(createdTask\.id, file\)/);
  assert.match(mini, /createTaskPendingFiles/);
  assert.match(mini, /api\.createTaskAttachment\(createdTask\.id, await fileToAttachmentPayload\(file\)\)/);
  assert.match(service, /taskAccessWhere\(userId\)/);
});

test('profile storage is calm and attachment filenames are teal; upcoming cards match list mode without sector stripes', async () => {
  const [app, css] = await Promise.all([
    readFile(new URL('../../client/src/App.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../../client/src/styles.css', import.meta.url), 'utf8')
  ]);
  assert.match(app, /profile-attachment-storage rounded-xl border/);
  const manager=await readFile(new URL('../../client/src/components/AttachmentStorageSettings.tsx',import.meta.url),'utf8');
  assert.match(manager, /profile-attachment-file-link mt-1/);
  assert.match(css, /\.profile-attachment-storage \{/);
  assert.match(css, /\.profile-attachment-file-link \{ color: #0891b2; \}/);
  assert.match(css, /body\[data-theme='dark'\] \.profile-attachment-file-link \{ color: #67e8f9; \}/);
  assert.doesNotMatch(app, /border-violet-400\/20 bg-violet-500\/5 p-3" aria-label="Хранилище вложений"/);
  assert.doesNotMatch(app, /upcoming-subtask-row-sector/);
  assert.doesNotMatch(css, /\.upcoming-subtask-row-sector/);
  assert.match(css, /\.upcoming-subtasks-list \.upcoming-subtask-row \{[\s\S]*?border-radius: 1\.25rem;[\s\S]*?box-shadow:/);
  assert.match(css, /body\[data-theme='light'\] \.upcoming-subtasks-list \.upcoming-subtask-row/);
});

test('settings show occupied bytes rather than remaining bytes in both web modes', async () => {
  const [summary, professional, simple] = await Promise.all([
    readFile(new URL('../../client/src/components/AttachmentStorageSettings.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../../client/src/App.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../../client/src/TestPageSettings.tsx', import.meta.url), 'utf8')
  ]);
  assert.match(summary, /formatStorageMiB\(storage\.usedBytes\)\} занято из \{formatStorageMiB\(storage\.limitBytes\)/);
  assert.doesNotMatch(summary, /свободно из/);
  assert.match(professional, /<AttachmentStorageSummary storage=\{settingsAttachmentStorage\.storage\}/);
  assert.match(simple, /<AttachmentStorageSummary storage=\{attachmentState\.storage\}/);
});

test('guest file limit reuses the creation-limit dialog in both browser streaming paths',async()=>{
  const [api,dialog,controller]=await Promise.all([
    readFile(new URL('../../client/src/lib/api.ts',import.meta.url),'utf8'),
    readFile(new URL('../../client/src/components/GuestRegistrationNotice.tsx',import.meta.url),'utf8'),
    readFile(new URL('../src/controllers/ai.controller.ts',import.meta.url),'utf8')
  ]);
  assert.match(api,/GUEST_ATTACHMENT_STORAGE_LIMIT/);
  assert.match(api,/btm:guest-creation-limit/);
  assert.match(dialog,/attachmentLimit/);
  assert.match(dialog,/лимита вложений пробного режима/);
  assert.match(api,/streamStorageError\(event\.message/);
  assert.match(controller,/code:error\.code/);
});
