import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {scheduleDate,scheduleZone,scheduleOccurrences,overlaps} from '../src/lib/work-schedule.js';
import {parseWorkPermissions,effectiveWorkPermissions,hasWorkPermission,canGrantWorkRole,canManageCustomRoles,canChangeCustomMembership,projectAccessRole,aiAccessRole,type PermissionSubject} from '../src/lib/work-permissions.js';
import {parseWorkKeys,WORK_MODULES,WORK_OPTIONAL_TABS,workModuleEnabled,workChatEnabled,canConfigureWorkTabs} from '../src/lib/work-modules.js';
import {
  canAssignRole, canManageOrganization, createInvitationToken, invitationTokenHash,
  isInvitableRole, isWorkRole, normalizeDepartmentName, validInvitationToken,
  INVITATION_LIFETIME_MS
} from '../src/lib/work-company-roles.js';

const read = (relative: string) => readFile(new URL(relative, import.meta.url),'utf8');
test('permissions never grant administration to managers, members or viewers',()=>{
  for(const role of ['MANAGER','MEMBER','VIEWER'] as const){
    assert.equal(canManageOrganization(role),false);
    assert.equal(canAssignRole(role,'MEMBER','ADMIN'),false);
  }
  assert.equal(canManageOrganization('OWNER'),true);
  assert.equal(canManageOrganization('ADMIN'),true);
  assert.equal(canAssignRole('ADMIN','OWNER','MEMBER'),false);
  assert.equal(canAssignRole('ADMIN','ADMIN','MEMBER'),false);
  assert.equal(canAssignRole('ADMIN','MEMBER','OWNER'),false);
  assert.equal(canAssignRole('ADMIN','MEMBER','ADMIN'),false);
  assert.equal(canAssignRole('ADMIN','MEMBER','MANAGER'),true);
  assert.equal(canAssignRole('OWNER','MEMBER','OWNER'),true);
  assert.equal(isWorkRole('SYSTEM_ADMIN'),false);
  assert.equal(isInvitableRole('OWNER'),false);
  assert.equal(isInvitableRole('VIEWER'),true);
});

test('bearer invite tokens are cryptographically random, well-formed and saved only as digests',()=>{
  const first=createInvitationToken();
  const second=createInvitationToken();
  assert.notEqual(first,second);
  assert.equal(validInvitationToken(first),true);
  assert.equal(validInvitationToken(first.slice(1)),false);
  assert.notEqual(invitationTokenHash(first),first);
  assert.match(invitationTokenHash(first),/^[a-f0-9]{64}$/);
  assert.equal(invitationTokenHash(first),invitationTokenHash(first));
  assert.equal(INVITATION_LIFETIME_MS,7*24*3600*1000);
});

test('department name rejects controls and unbounded text',()=>{
  assert.equal(normalizeDepartmentName(' A '),null);
  assert.equal(normalizeDepartmentName(' A\nB '),null);
  assert.equal(normalizeDepartmentName('x'.repeat(81)),null);
  assert.equal(normalizeDepartmentName('  Отдел    продаж '),'Отдел продаж');
});

test('company APIs enforce tenant membership, role gates and serializable last-owner checks', async()=>{
  const [company,invitations,api]=await Promise.all([
    read('../src/routes/business-company-management.ts'),
    read('../src/routes/business-invitations.ts'),
    read('../src/routes/api.ts')
  ]);
  assert.match(company,/organizationId_userId: \{ organizationId, userId: req\.user!\.id \}/);
  assert.match(company,/canManageOrganization\(actor\.role\)/);
  assert.match(company,/canChangeCustomMembership\(currentActor,current\)/);
  assert.match(company,/owners <= 1/);
  assert.ok(company.split('TransactionIsolationLevel.Serializable').length>=3);
  assert.match(company,/where: \{ id: req\.params\.departmentId, organizationId: req\.params\.organizationId \}/);
  assert.match(company,/where: \{ id: req\.body\.departmentId, organizationId \}/);
  assert.match(company,/!canGrantWorkRole\(actor,role,customRoleId\)/);
  assert.match(company,/15 ссылок за час/);
  assert.match(invitations,/tokenHash: invitationTokenHash\(req\.params\.token\)/);
  assert.match(invitations,/updated\.count !== 1/);
  assert.match(invitations,/usedAt: null, revokedAt: null, expiresAt:/);
  assert.match(invitations,/isGuestAccount\(actor\)/);
  assert.match(invitations,/get\('\/session', asyncHandler/);
  assert.match(invitations,/registered: Boolean\(user && !isGuestAccount\(user\)\)/);
  assert.match(api,/organizationMember\.findFirst\(\{/);
  assert.doesNotMatch(company,/prisma\.task\./);
});

test('organization changes are additive and never rewrite personal data',async()=>{
  const [schema,sql,client,work]=await Promise.all([
    read('../prisma/schema.prisma'),
    read('../prisma/migrations/20261031170000_work_company_management/migration.sql'),
    read('../../client/src/WorkCompanyView.tsx'),
    read('../../client/src/BusinessApp.tsx')
  ]);
  assert.match(schema,/model OrganizationDepartment \{/);
  assert.match(schema,/model OrganizationInvitation \{/);
  assert.match(schema,/@@unique\(\[organizationId, name\]\)/);
  assert.match(schema,/@@index\(\[departmentId\]\)/);
  assert.doesNotMatch(sql,/ALTER TABLE "Task"/);
  assert.doesNotMatch(sql,/ALTER TABLE "Sphere"/);
  assert.match(client,/Сотрудники/);
  assert.match(client,/Приглашения/);
  assert.match(client,/Подразделения/);
  assert.match(work,/onChange=\{event=>selectOrganization\(event\.target\.value\)\}/);
  assert.match(work,/onOpenCompanyCard=\{\(\)=>setCompanyCardOpen\(true\)\}/);
});

test('Work audit, revocation and account deletion keep tenant changes atomic',async()=>{
 const [company,invites,api,schema,sql,join,audit]=await Promise.all([
 read('../src/routes/business-company-management.ts'),read('../src/routes/business-invitations.ts'),
 read('../src/routes/api.ts'),read('../prisma/schema.prisma'),read('../prisma/migrations/20261205130000_work_pilot_access_audit/migration.sql'),
 read('../../client/src/WorkInvitationJoin.tsx'),read('../../client/src/WorkAuditLog.tsx')
 ]);
 assert.match(schema,/model OrganizationAuditEvent/);
 assert.match(sql,/CREATE TABLE "OrganizationAuditEvent"/);
 assert.doesNotMatch(sql,/ALTER TABLE "(User|Task|Sphere)"/);
 assert.match(company,/get\('\/:organizationId\/audit'[\s\S]*?managerFor\(req,res\)[\s\S]*?where:\{organizationId\}/);
 assert.match(company,/recordWorkAudit\(tx,organizationId,currentActor\.userId,'MEMBER_UPDATED'/);
 assert.match(company,/organizationInvitation\.updateMany\(\{where:\{organizationId,createdById:target\.userId/);
 assert.match(invites,/!issuer\|\|!canGrantWorkRole\(issuer,invitation\.role,invitation\.customRoleId\)/);
 assert.match(invites,/recordWorkAudit\(tx,invitation\.organizationId,actor\.id,'MEMBER_JOINED'/);
 const deletion=api.slice(api.indexOf("apiRouter.delete('/user/account'"),api.indexOf('const requireAdminPassword'));
 assert.match(deletion,/owners<=1\)return false/);
 assert.match(deletion,/tx\.user\.delete/);
 assert.match(deletion,/TransactionIsolationLevel\.Serializable/);
 assert.match(join,/api\.provisionWorkInvitation\(/);
 // The new provisioning UI passes consent as a typed argument rather than a registration object.
 assert.match(join,/api\.provisionWorkInvitation\(token,name,consent\)/);
 assert.match(join,/if\(busy\|\|!consent\)return/);
 const invitationClient=await read('../../client/src/lib/api.ts');
 assert.match(invitationClient,/provisionWorkInvitation:[\s\S]*?JSON\.stringify\(\{name,consentAccepted\}\)/);
 const provision=invites.slice(invites.indexOf("workInvitationRouter.post('/:token/provision'"));
 assert.match(provision,/req\.body\?\.consentAccepted!==true/);
 assert.match(provision,/tx\.userConsent\.create\(/);
 assert.match(join,/api\.previewWorkInvitation\(token\)/);
 assert.match(audit,/api\.getWorkAudit\(organizationId\)/);
});

test('module policy rejects unknown keys and duplicates and enforces project dependency',()=>{
 assert.deepEqual(parseWorkKeys(['ai','projects'],WORK_MODULES),['projects','ai']);
 assert.deepEqual(parseWorkKeys([],WORK_MODULES),[]);
 for(const invalid of [null,{},'ai',['__proto__'],['projects','projects'],['team'],[1]])assert.equal(parseWorkKeys(invalid,WORK_MODULES),null);
 assert.deepEqual(parseWorkKeys(['team','ai'],WORK_OPTIONAL_TABS),['team','ai']);
 assert.equal(parseWorkKeys(['settings'],WORK_OPTIONAL_TABS),null);
 assert.equal(parseWorkKeys(['overview'],WORK_OPTIONAL_TABS),null);
 assert.equal(workModuleEnabled(['ai'],'ai'),true);
 assert.equal(workChatEnabled({enabledModules:['ai'],hiddenTabs:['ai']}),false);
 assert.equal(workChatEnabled({enabledModules:['ai'],hiddenTabs:[]}),true);
 assert.equal(workChatEnabled({enabledModules:['projects'],hiddenTabs:[]}),false);
 assert.equal(workModuleEnabled(['projects'],'ai'),false);
 assert.equal(workModuleEnabled(['projects','ai'],'ai'),true);
 assert.equal(workModuleEnabled([],'projects'),false);
 for(const role of ['OWNER','ADMIN','MANAGER'])assert.equal(canConfigureWorkTabs(role),true);
 for(const role of ['MEMBER','VIEWER','platform-admin',''])assert.equal(canConfigureWorkTabs(role),false);
});
test('module policy is tenant scoped and enforced before data access, including AI jobs',async()=>{
 const [schema,sql,api,company,projects,ai,assistant,actions,worker,organizations]=await Promise.all([
 read('../prisma/schema.prisma'),read('../prisma/migrations/20261205140000_work_pilot_modules/migration.sql'),
 read('../src/routes/api.ts'),read('../src/routes/business-company-management.ts'),read('../src/routes/business-projects.ts'),
 read('../src/routes/business-ai.ts'),read('../src/services/work-ai-assistant.service.ts'),read('../src/services/work-ai-actions.service.ts'),
 read('../src/services/work-ai-monitoring.service.ts'),read('../src/routes/business-organizations.ts')
 ]);
 assert.match(schema,/enabledModules\s+String\[\]/);
 assert.match(schema,/hiddenTabs\s+String\[\]/);
 assert.match(sql,/ALTER TABLE "Organization"/);
 assert.doesNotMatch(sql,/ALTER TABLE "(User|Task|Sphere)"/);
 assert.match(api,/post\('\/admin\/organizations\/:id\/modules'[\s\S]*?requireAdminPassword\(req,res\)/);
 assert.match(api,/data:\{enabledModules,hiddenTabs\}/);
 assert.match(api,/recordWorkAudit\(tx,req\.params\.id,'platform-admin','MODULES_UPDATED'/);
 assert.match(company,/patch\('\/:organizationId\/tabs'[\s\S]*?actorFor\(req,res\)[\s\S]*?hasWorkPermission\(current,'tabs\.manage'\)/);
 assert.match(company,/data:\{hiddenTabs\}/);
 assert.match(projects,/workModuleEnabled\(member\.organization\.enabledModules,'projects'\)&&!allowDisabled/);
 assert.equal((projects.match(/memberFor\(req,res,true\)/g)||[]).length,1);
 assert.match(ai,/workChatEnabled\(policy\)/);
 assert.match(assistant,/workChatEnabled\(org\)/);
 assert.match(actions,/workChatEnabled\(policy\)/);
 assert.match(worker,/state:'PENDING',dueAt:\{lte:now\}\},data:\{state:'CANCELLED'\}/);
 assert.match(organizations,/workPolicyFields/);
});
test('creation opens a shared modal; optional tabs are filtered in both settings and navigation',async()=>{
 const [shell,company,projects,focus,ai,dialog,settings,admin]=await Promise.all([
 read('../../client/src/BusinessApp.tsx'),read('../../client/src/WorkCompanyView.tsx'),read('../../client/src/WorkProjectsView.tsx'),
 read('../../client/src/WorkTaskFocusDialog.tsx'),read('../../client/src/WorkAiPanel.tsx'),read('../../client/src/WorkCreateDialog.tsx'),
 read('../../client/src/WorkModuleSettings.tsx'),read('../../client/src/AdminPage.tsx')
 ]);
 assert.match(shell,/visibleSections\.map/);
 assert.match(shell,/WorkCreateDialog title="Создать организацию"/);
 assert.match(company,/<h2>Сотрудники<\/h2>[\s\S]*?Добавить сотрудника/);
 assert.match(company,/WorkCreateDialog title="Добавить сотрудника"/);
 assert.match(company,/WorkCreateDialog title="Создать подразделение"/);
 assert.match(projects,/WorkCreateDialog title="Новый проект"/);
 assert.match(projects,/WorkCreateDialog title="Новое поручение"/);
 assert.match(focus,/WorkCreateDialog title="Создать подзадачу"/);
 assert.match(ai,/WorkCreateDialog title="Создать триггер"/);
 assert.match(dialog,/dialog\.showModal\(\)/);
 assert.match(settings,/key==='overview'\|\|key==='settings'/);
 assert.match(shell,/\{ id: 'projects', title: 'Поручения'/);
 assert.match(shell,/\{ id: 'data', title: 'Данные'/);
 assert.match(settings,/key:'data',name:'Данные'/);
 assert.match(settings,/if\(key==='data'\)return isWorkModuleEnabled\(value,'schedule'\)&&!getWorkPolicy\(value\)\.hiddenTabs\.includes\('data'\)/);
 assert.deepEqual(parseWorkKeys(['data'],WORK_OPTIONAL_TABS),['data']);
 assert.match(admin,/adminUpdateWorkModules/);
 assert.match(company,/updateWorkTabs/);
});

test('custom roles are deny-by-default, tenant-scoped and never administrative owners',()=>{
 const base:PermissionSubject={organizationId:'one',role:'VIEWER',customRoleId:'r',customRole:{id:'r',organizationId:'one',name:'Lead guide',permissions:['projects.read','projects.own.write'],archivedAt:null}};
 assert.deepEqual(effectiveWorkPermissions(base),['projects.read','projects.own.write']);
 assert.equal(projectAccessRole(base),'MEMBER');
 assert.equal(aiAccessRole(base),'VIEWER');
 assert.equal(hasWorkPermission(base,'catalog.manage'),false);
 assert.equal(canManageCustomRoles(base),false);
 assert.equal(canGrantWorkRole(base,'OWNER'),false);
 assert.equal(canGrantWorkRole(base,'MEMBER'),false);
 for(const invalid of [{...base,organizationId:'other'},{...base,customRole:null},{...base,role:'OWNER' as const},{...base,customRole:{...base.customRole!,archivedAt:new Date()}},{...base,customRole:{...base.customRole!,permissions:['unknown']}}])assert.deepEqual(effectiveWorkPermissions(invalid),[]);
 assert.deepEqual(parseWorkPermissions([]),[]);
 assert.equal(parseWorkPermissions(['projects.manage']),null);
 assert.equal(parseWorkPermissions(['ai.dispatch','ai.use','projects.read']),null);
 assert.deepEqual(parseWorkPermissions(['ai.use']),['ai.use']);
 assert.equal(parseWorkPermissions(['schedule.manage']),null);
 assert.deepEqual(parseWorkPermissions(['schedule.read','schedule.manage']),['schedule.read','schedule.manage']);
 assert.equal(parseWorkPermissions(['projects.read','projects.read']),null);
 assert.equal(parseWorkPermissions(['OWNER']),null);
 const manager:PermissionSubject={organizationId:'one',role:'MANAGER'};
 const owner:PermissionSubject={organizationId:'one',role:'OWNER'};
 assert.equal(canGrantWorkRole(manager,'VIEWER','r'),true);
 assert.equal(canGrantWorkRole(manager,'ADMIN'),false);
 assert.equal(canGrantWorkRole(manager,'MANAGER'),false);
 assert.equal(canChangeCustomMembership(manager,owner),false);
 assert.equal(canChangeCustomMembership(owner,manager),true);
 assert.equal(canGrantWorkRole(owner,'OWNER'),true);
 const dispatcher={...base,customRole:{...base.customRole!,permissions:['projects.read','projects.manage','ai.use']}};
 assert.equal(projectAccessRole(dispatcher),'MANAGER');
 assert.equal(aiAccessRole(dispatcher),'MANAGER');
 assert.equal(canManageCustomRoles(dispatcher),false);
});
test('custom-role acceptance, catalog mutation and field validation are scoped to a tenant',async()=>{
 const [schema,sql,config,company,invites,projects,ai,proposal,client]=await Promise.all([
 read('../prisma/schema.prisma'),read('../prisma/migrations/20261205150000_work_roles_and_catalogs/migration.sql'),
 read('../src/routes/business-configuration.ts'),read('../src/routes/business-company-management.ts'),read('../src/routes/business-invitations.ts'),
 read('../src/routes/business-projects.ts'),read('../src/services/work-ai-assistant.service.ts'),read('../src/services/work-ai-actions.service.ts'),
 read('../../client/src/WorkConfigurationPanel.tsx')
 ]);
 assert.match(schema,/model OrganizationCustomRole/);
 assert.match(schema,/model OrganizationDictionaryItem/);
 assert.match(schema,/model OrganizationFieldDefinition/);
 assert.match(sql,/CHECK \("customRoleId" IS NULL OR "role"='VIEWER'\)/);
 assert.doesNotMatch(sql,/ALTER TABLE "(User|Task|Sphere)"/);
 assert.match(config,/organizationId:req\.params\.organizationId,userId:req\.user!\.id/);
 assert.match(config,/canManageCustomRoles\(actor\):hasWorkPermission\(actor,'catalog\.manage'\)/);
 assert.match(config,/TransactionIsolationLevel\.Serializable/);
 assert.match(config,/customRoleId:role\.id,usedAt:null,revokedAt:null/);
 assert.match(config,/organizationMember\.count\(\{where:\{organizationId,customRoleId:role\.id\}/);
 assert.match(config,/id:dictionaryId,organizationId,archivedAt:null/);
 assert.match(config,/current\.kind!==data\.kind\|\|current\.dictionaryId!==data\.dictionaryId/);
 assert.match(company,/id:nextCustom,organizationId,archivedAt:null/);
 assert.match(invites,/customRole\.organizationId!==invitation\.organizationId/);
 assert.match(invites,/customRoleId:invitation\.customRoleId/);
 assert.match(projects,/hasWorkPermission\(member,'projects\.read'\)/);
 assert.match(projects,/projectAccessRole\(member\)/);
 assert.match(ai,/aiAccessRole\(member\)/);
 assert.match(proposal,/hasWorkPermission\(membership,'ai\.use'\)/);
 assert.match(client,/WorkCreateDialog/);
 assert.match(client,/normalizePermissions/);
});

test('schedule validates offset timestamps and preserves wall time through DST',()=>{
 const start=scheduleDate('2026-03-28T11:00:00+01:00')!,end=scheduleDate('2026-03-28T12:00:00+01:00')!;
 assert.equal(scheduleDate('2026-03-28T11:00:00'),null);
 assert.equal(scheduleZone('invalid-zone'),null);
 assert.equal(scheduleZone('Europe/Warsaw'),'Europe/Warsaw');
 assert.equal(scheduleOccurrences(start,end,'Europe/Warsaw',{frequency:'weekly',count:61}),null);
 assert.equal(scheduleOccurrences(end,start,'Europe/Warsaw',null),null);
 const slots=scheduleOccurrences(start,end,'Europe/Warsaw',{frequency:'daily',count:3})!;
 assert.equal(slots.length,3);
 assert.equal(slots[1].startsAt.toISOString(),'2026-03-29T09:00:00.000Z');
 assert.equal(slots[1].endsAt.toISOString(),'2026-03-29T10:00:00.000Z');
 assert.equal(overlaps(start,end,end,new Date(end.getTime()+3600000)),false);
 assert.equal(overlaps(start,end,new Date(start.getTime()+1000),end),true);
 assert.equal(scheduleOccurrences(scheduleDate('2026-03-28T02:30:00+01:00')!,scheduleDate('2026-03-28T03:30:00+01:00')!,'Europe/Warsaw',{frequency:'daily',count:2}),null);
});
test('schedule operations enforce membership, module permission, resource overlap and revisions',async()=>{
 const [route,schema,sql,api,app,quick,focus,projects,company,assistant,actions,admin]=await Promise.all([
 read('../src/routes/business-schedule.ts'),read('../prisma/schema.prisma'),read('../prisma/migrations/20261205160000_work_schedule_and_general_chat/migration.sql'),
 read('../src/routes/business-ai.ts'),read('../../client/src/BusinessApp.tsx'),read('../../client/src/WorkQuickAi.tsx'),
 read('../../client/src/WorkTaskFocusDialog.tsx'),read('../../client/src/WorkProjectsView.tsx'),read('../../client/src/WorkCompanyView.tsx'),
 read('../src/services/work-ai-assistant.service.ts'),read('../src/services/work-ai-actions.service.ts'),read('../src/routes/api.ts')
 ]);
 assert.match(schema,/model OrganizationScheduleEvent/);
 assert.match(schema,/model OrganizationScheduleResource/);
 assert.match(sql,/CHECK \("endsAt">"startsAt"\)/);
 assert.match(sql,/array_remove\("enabledModules",'ai'\)/);
 assert.doesNotMatch(sql,/ALTER TABLE "(Task|User|Sphere)"/);
 assert.match(route,/organizationId_userId:\{organizationId,userId:req\.user!\.id\}/);
 assert.match(route,/workModuleEnabled\(actor\.organization\.enabledModules,'schedule'\)/);
 assert.match(route,/hasWorkPermission\(actor,write\?'schedule\.manage':'schedule\.read'\)/);
 assert.match(route,/TransactionIsolationLevel\.Serializable/);
 assert.match(route,/startsAt:\{lt:data\.endsAt\},endsAt:\{gt:data\.startsAt\}/);
 assert.match(route,/guideMemberIds:\{hasSome:data\.guideMemberIds\}/);
 assert.match(route,/req\.body\.revision!==current\.revision/);
 assert.match(route,/movedFromId:current\.id/);
 assert.match(route,/dictionary:\{organizationId,archivedAt:null/);
 assert.match(route,/customValues\(tx,organizationId,b\.customValues/);
 assert.match(route,/scope==='future'/);
 assert.match(api,/res\.status\(410\)/);
 assert.match(assistant,/input\.feature!=='quick_chat'/);
 assert.match(assistant,/canReadProjects\?prisma\.organizationProject\.findMany/);
 assert.match(actions,/assistantMessage:\{taskId:null,memberId:actor\.id\}/);
 assert.match(app,/isWorkChatEnabled\(chosen\)&&<WorkQuickAi/);
 assert.doesNotMatch(app,/id: 'ai'/);
 assert.match(quick,/singleChat/);
 assert.doesNotMatch(quick,/api\.workAiHistory\(|api\.workAiAsk\(/);
 assert.doesNotMatch(focus,/WorkAiPanel|workMonitoringStatus/);
 assert.doesNotMatch(projects,/WorkAiPanel|activeAiTask/);
 assert.match(projects,/work-compact-task-open/);
 assert.match(company,/work-invite-new-role/);
 assert.match(admin,/post\('\/admin\/organizations\/create'[\s\S]*?requireAdminPassword\(req,res\)/);
});

test('calendar uses Moscow civil days, Monday weeks and non-overlapping lanes',async()=>{
 const {calendarDate,calendarRange,localToInstant,layoutCalendarDay,weekStart}=await import('../../client/src/lib/workScheduleCalendar.js');
 assert.equal(calendarDate('2026-12-05T22:00:00Z'),'2026-12-06');
 assert.equal(localToInstant('2026-12-05T11:00'),'2026-12-05T08:00:00.000Z');
 assert.equal(localToInstant('2026-02-31T11:00'),null);
 assert.equal(weekStart('2026-12-06'),'2026-11-30');
 const range=calendarRange('2026-12-05','week');
 assert.equal(range.days.length,7);
 assert.equal(range.from,'2026-11-29T21:00:00.000Z');
 assert.equal(range.to,'2026-12-06T21:00:00.000Z');
 type CalendarEvent=Parameters<typeof layoutCalendarDay>[0][number];
 const event=(id:string,a:string,b:string)=>({id,startsAt:a,endsAt:b}) as CalendarEvent;
 const rows=layoutCalendarDay([
 event('a','2026-12-05T08:00:00Z','2026-12-05T09:00:00Z'),
 event('b','2026-12-05T08:30:00Z','2026-12-05T09:30:00Z'),
 event('c','2026-12-05T09:30:00Z','2026-12-05T10:00:00Z'),
 event('midnight','2026-12-04T20:30:00Z','2026-12-04T21:30:00Z')
 ],'2026-12-05');
 assert.equal(rows.find(r=>r.event.id==='midnight')?.start,0);
 assert.equal(rows.find(r=>r.event.id==='midnight')?.end,30);
 assert.equal(rows.find(r=>r.event.id==='a')?.lanes,2);
 assert.notEqual(rows.find(r=>r.event.id==='a')?.lane,rows.find(r=>r.event.id==='b')?.lane);
 assert.equal(rows.find(r=>r.event.id==='c')?.lanes,1);
});
test('calendar connects the actual schedule API, permission gates and shared dialogs',async()=>{
 const [app,company,modules,view,editor,css]=await Promise.all([
 read('../../client/src/BusinessApp.tsx'),read('../../client/src/WorkCompanyView.tsx'),read('../../client/src/WorkModuleSettings.tsx'),
 read('../../client/src/WorkScheduleView.tsx'),read('../../client/src/WorkScheduleEditor.tsx'),read('../../client/src/WorkSchedule.css')
 ]);
 assert.match(app,/id: 'schedule'/);
 assert.match(company,/section === 'schedule' && scheduleVisible/);
 assert.match(modules,/value\.permissions\.includes\('schedule.read'\)/);
 assert.match(view,/hasPermission\(workspace.organization,'schedule.manage'\)/);
 assert.match(view,/api\.listWorkScheduleEvents/);
 assert.match(view,/layoutCalendarDay/);
 assert.match(view,/view==='table'/);
 assert.match(editor,/api\.createWorkScheduleEvent/);
 assert.match(editor,/api\.moveWorkScheduleEvent/);
 assert.match(editor,/api\.cancelWorkScheduleEvent/);
 assert.match(editor,/revision:event.revision/);
 assert.match(editor,/WorkCreateDialog/);
 assert.match(editor,/field.required/);
 assert.match(css,/var\(--work-accent-soft\)/);
});

test('monthly sheet keeps original five columns and all ten source rows, including custom participant notation',async()=>{
 const {calendarRange}=await import('../../client/src/lib/workScheduleCalendar.js');
 const {defaultSheetSettings,normalizeSheetSettings,sheetSlots}=await import('../../client/src/lib/workScheduleSheet.js');
 assert.equal(calendarRange('2026-02-13','table').days.length,28);
 assert.equal(calendarRange('2024-02-13','table').days.length,29);
 assert.equal(calendarRange('2026-12-05','list').days.length,7);
 assert.equal(defaultSheetSettings.columns,5);
 assert.equal(defaultSheetSettings.rows.length,10);
 assert.equal(normalizeSheetSettings({columns:0,rows:[]}).columns,2);
 assert.deepEqual(normalizeSheetSettings({rows:[]}).rows,['title']);
 assert.ok(sheetSlots([],defaultSheetSettings).includes(690));
});
test('shift cycle and exceptions take priority and enforce assignment interval',async()=>{
 const {shiftOnDay,shiftConflict,validShiftDay}=await import('../src/lib/work-shifts.js');
 const p={memberId:'a',teamName:'1 смена',anchorDay:'2026-12-01',workDays:2,offDays:2,startMinute:660,endMinute:1260};
 assert.equal(validShiftDay('2026-02-31'),false);
 assert.equal(shiftOnDay(p,undefined,'2026-12-02').kind,'WORK');
 assert.equal(shiftOnDay(p,undefined,'2026-12-03').kind,'OFF');
 assert.equal(shiftOnDay(p,undefined,'2026-11-30').kind,'UNKNOWN');
 const e={memberId:'a',day:'2026-12-03',kind:'WORK',startMinute:660,endMinute:1260,note:null};
 const start=new Date('2026-12-03T08:00:00Z'),end=new Date('2026-12-03T09:00:00Z');
 assert.equal(shiftConflict('a',start,end,[p],[]),'2026-12-03');
 assert.equal(shiftConflict('a',start,end,[p],[e]),null);
 assert.equal(shiftConflict('a',start,end,[],[]),null);
});

test('sheet preserves pinned columns, never compacts a gap, and validates formatting',async()=>{
 const {assignSheetColumns,parseSheetStyle}=await import('../src/lib/work-sheet.js');
 const rows=[{id:'a',startsAt:'2026-12-05T08:00:00Z',sheetColumn:3},{id:'b',startsAt:'2026-12-05T08:00:00Z',sheetColumn:null},{id:'c',startsAt:'2026-12-05T08:00:20Z',sheetColumn:null}];
 const columns=assignSheetColumns(rows);
 assert.equal(columns.get(3)?.id,'a');assert.equal(columns.get(0)?.id,'b');assert.equal(columns.get(1)?.id,'c');assert.equal(columns.has(2),false);
 assert.deepEqual(parseSheetStyle({background:'#abcdef',bold:true,foreground:null}),{background:'#abcdef',bold:true,foreground:null});
 assert.equal(parseSheetStyle({background:'url(x)'}),null);assert.equal(parseSheetStyle({bold:'yes'}),null);assert.equal(parseSheetStyle({position:'fixed'}),null);
});
test('sheet records, annotations, customer links and notifications remain tenant-scoped',async()=>{
 const [route,sheet,view,schema]=await Promise.all([read('../src/routes/business-schedule.ts'),read('../../client/src/WorkScheduleSheet.tsx'),read('../../client/src/WorkScheduleView.tsx'),read('../prisma/schema.prisma')]);
 assert.match(route,/assignSheetColumns\(rows\)/);
 assert.match(route,/isDraft:!ready/);
 assert.match(route,/organizationId_month_venueScope_cellKey:key/);
 assert.match(route,/authorUserId:req\.user!\.id/);
 assert.match(route,/recipientMemberId:actor\.id/);
 assert.match(route,/project:\{organizationId,isArchived:false\}/);
 assert.match(sheet,/api\.createWorkSheetRecord/);
 assert.match(sheet,/api\.updateWorkSheetAnnotation/);
 assert.match(view,/allEvents=\{sheetEvents\}/);
 assert.match(schema,/model OrganizationScheduleCustomer/);
});

test('spreadsheet virtual windows keep the total extent and overscan',async()=>{
 const {sheetWindow,SHEET_COLORS}=await import('../../client/src/lib/workScheduleSheet.js');
 const sizes=Array(155).fill(160);
 const w=sheetWindow(sizes,3200,800,320);
 assert.deepEqual(w,{start:18,end:27,before:2880,after:20480});
 assert.equal(w.before+(w.end-w.start)*160+w.after,155*160);
 assert.ok(w.end-w.start<155);
 const rows=sheetWindow([320,32,320,32,320],350,200,32);
 assert.equal(rows.start,0);
 assert.equal(rows.end,3);
 assert.equal(rows.before+[320,32,320].reduce((a,b)=>a+b,0)+rows.after,1024);
 assert.ok(SHEET_COLORS.some(c=>c.background===null));
});
test('report excludes cancelled and moved attendance, distinguishes unknown from zero, and deduplicates guides',async()=>{
 const {summarizeWorkSchedule}=await import('../src/lib/work-schedule-report.js');
 const base={startsAt:'2026-12-05T22:00:00Z',venueItemId:'v',typeItemId:null,paymentItemId:null,guideMemberIds:['a','a','b']};
 const r=summarizeWorkSchedule([
 {...base,id:'a',status:'HELD',plannedParticipants:20,actualParticipants:18},
 {...base,id:'b',status:'SCHEDULED',plannedParticipants:10,actualParticipants:99},
 {...base,id:'c',status:'HELD',plannedParticipants:null,actualParticipants:0},
 {...base,id:'d',status:'MOVED',plannedParticipants:40,actualParticipants:40},
 {...base,id:'e',status:'CANCELLED',plannedParticipants:50,actualParticipants:50},
 {...base,id:'f',status:'HELD',plannedParticipants:null,actualParticipants:null},
 ],{venue:{v:'Площадка'},type:{},payment:{},guide:{a:'А',b:'Б'}});
 assert.deepEqual(r.totals,{scheduled:1,held:3,cancelled:1,moved:1,plannedParticipants:30,actualParticipants:18,plannedKnown:2,actualKnown:2});
 assert.equal(r.groups.day[0].key,'2026-12-06');
 assert.equal(r.groups.guide[0].held,3);
 assert.equal(r.groups.guide.length,2);
});
test('report export uses tenant-scoped queries and preset sheet formatting',async()=>{
 const [route,view,sheet]=await Promise.all([read('../src/routes/business-schedule.ts'),read('../../client/src/WorkScheduleView.tsx'),read('../../client/src/WorkScheduleSheet.tsx')]);
 assert.match(route,/scheduleReport\(req:Request\)/);
 assert.match(route,/organizationId,isDraft:false,kind:'excursion',startsAt/);
 assert.match(route,/buildExcelWorkbookBuffer/);
 assert.match(view,/WorkScheduleReport/);
 assert.match(sheet,/columnWindow/);
 assert.match(sheet,/rowWindow/);
 assert.match(sheet,/SHEET_COLORS\.map/);
 assert.doesNotMatch(sheet,/type="color"/);
});

test('storage rights and quota protect each tenant',async()=>{
 const {workS3Config,fitsWorkStorage,signWorkS3,storageHash,WORK_STORAGE_MAX_FILE}=await import('../src/lib/work-s3.js');
 assert.equal(workS3Config({}),null);
 assert.equal(workS3Config({WORK_S3_ENDPOINT:'http://example.test',WORK_S3_BUCKET:'private-test',WORK_S3_REGION:'ru-1',WORK_S3_ACCESS_KEY:'abc',WORK_S3_SECRET_KEY:'def'}),null);
 const config=workS3Config({WORK_S3_ENDPOINT:'https://s3.example.test',WORK_S3_BUCKET:'private-test',WORK_S3_REGION:'ru-1',WORK_S3_ACCESS_KEY:'abc',WORK_S3_SECRET_KEY:'def'})!;
 const signed=signWorkS3(config,'PUT','work/v1/company/file',storageHash('hello'),new Date('2026-12-06T00:00:00Z'));
 assert.equal(signed.url,'https://s3.example.test/private-test/work/v1/company/file');
 assert.equal(signed.headers['x-amz-date'],'20261206T000000Z');
 assert.match(signed.headers.Authorization,/Credential=abc\/20261206\/ru-1\/s3\/aws4_request/);
 assert.equal(fitsWorkStorage(1024**3,1,1024),false);
 assert.equal(fitsWorkStorage(1024**3-1,1,1024),true);
 assert.equal(fitsWorkStorage(0,WORK_STORAGE_MAX_FILE+1,25600),false);
 assert.equal(parseWorkPermissions(['storage.manage']),null);
 assert.deepEqual(parseWorkPermissions(['storage.read','storage.manage']),['storage.read','storage.manage']);
 const [route,view]=await Promise.all([read('../src/routes/business-storage.ts'),read('../../client/src/WorkStorageView.tsx')]);
 assert.match(route,/workModuleEnabled\(member.organization.enabledModules,'storage'\)/);
 assert.match(route,/findFirst\(\{where:\{id,organizationId\}\}\)/);
 assert.match(route,/Serializable/);
 assert.match(route,/readWorkS3File/);
 assert.match(view,/uploadWorkStorageFile/);
});
test('sheet text suggestions require unambiguous exact dictionary labels',async()=>{
 const {resolveChoices}=await import('../../client/src/lib/workScheduleSheet.js');
 const options=[{id:'a',label:'Наличные'},{id:'b',label:'Безнал'}];
 assert.deepEqual(resolveChoices(' наличные ',options),['a']);
 assert.equal(resolveChoices('Налич',options),null);
 assert.deepEqual(resolveChoices('Безнал; Наличные; ',options,true),['b','a']);
 assert.equal(resolveChoices('Неизвестно',options),null);
 assert.equal(resolveChoices('Наличные',[...options,{id:'c',label:'Наличные'}]),null);
 const [route,sheet,view]=await Promise.all([read('../src/routes/business-schedule.ts'),read('../../client/src/WorkScheduleSheet.tsx'),read('../../client/src/WorkScheduleView.tsx')]);
 assert.match(route,/data.venueItemId\?\{venueItemId:data.venueItemId\}/);
 assert.doesNotMatch(sheet,/Скрыто фильтром/);
 assert.match(sheet,/invalidChoice/);
 assert.match(view,/const requestVenue=venue\|\|undefined/);
});

test('neutral default, distinct venue layouts and free text preserve shared records',async()=>{
 const {normalizeSheetSettings,territorySheetSettings,parseSheetTime}=await import('../../client/src/lib/workScheduleSheet.js');
 const {parseScheduleLayout,mergeSheetText}=await import('../src/lib/work-schedule-presets.js');
 const {calendarRange}=await import('../../client/src/lib/workScheduleCalendar.js');
 assert.deepEqual(normalizeSheetSettings(null).rows,['title','notes']);
 assert.equal(normalizeSheetSettings({preset:'cosmos'}).columns,5);
 assert.equal(territorySheetSettings.orientation,'records');
 assert.equal(territorySheetSettings.rows[0],'paymentComment');
 assert.ok(parseScheduleLayout(territorySheetSettings));
 assert.equal(parseScheduleLayout({...territorySheetSettings,columns:999}),null);
 assert.deepEqual(mergeSheetText({guideMemberIds:'уточняется'},{guideMemberIds:null,paymentItemId:'договор'},['guideMemberIds','paymentItemId']),{paymentItemId:'договор'});
 assert.equal(mergeSheetText({}, {organizationId:'wrong'},['guideMemberIds']),null);
 assert.equal(parseSheetTime('2027-01-02','10.30-14.00')?.endsAt,'2027-01-02T11:00:00.000Z');
 assert.equal(calendarRange('2027-02-02','month').days.length,28);
});

test('sheet free text is advisory and does not become a fake employee or payment ID',async()=>{
 const [route,sheet,modules]=await Promise.all([read('../src/routes/business-schedule.ts'),read('../../client/src/WorkScheduleSheet.tsx'),read('../../client/src/WorkModuleSettings.tsx')]);
 assert.match(route,/mergeSheetText/);
 assert.match(sheet,/if\(invalidChoice\)delta.sheetText/);
 assert.doesNotMatch(sheet,/disabled=\{busy\|\|invalidChoice\}/);
 assert.match(modules,/if\(!platform&&!available\)return null/);
});

test('managed employees use one-time passwords and tenant-specific reset',async()=>{
 const {newWorkLogin,newWorkPassword}=await import('../src/lib/work-managed-account.js');
 assert.match(newWorkLogin(),/^work_[a-f0-9]{16}$/);
 assert.ok(newWorkPassword().length>=24);
 assert.notEqual(newWorkPassword(),newWorkPassword());
 const [invites,auth,credentials,company]=await Promise.all([read('../src/routes/business-invitations.ts'),read('../src/middleware/auth.ts'),read('../src/lib/work-managed-account.ts'),read('../src/routes/business-company-management.ts')]);
 assert.match(invites,/passwordHash:authService.hashPassword\(password\)/);
 assert.match(credentials,/authVersion:\{increment:1\}/);
 assert.match(auth,/identity.workManagedOrganizationId/);
 assert.match(company,/actor\?\.role!=='OWNER'/);
});

test('global guide choices include people without an account from any venue',async()=>{
 const {guideChoices,parseGuideInput,formatGuideInput,pickGuide}=await import('../../client/src/lib/workGuideDirectory.js');
 const roster=[{id:'a',venueItemId:'cosmos',name:'Иван Петров',memberId:null},{id:'b',venueItemId:'territory',name:'Анна Соколова',memberId:null},{id:'c',venueItemId:null,name:'Мария',memberId:'member1'}];
 const choices=guideChoices(roster,[],false);
 assert.equal(choices.length,3);
 assert.deepEqual(parseGuideInput(' иван  Петров; Анна Соколова; Новый гид; Новый гид',choices),{ids:['guide:a','guide:b'],freeText:'Новый гид'});
 assert.equal(formatGuideInput(['guide:a','member1'],'Новый гид',choices),'Иван Петров; Мария; Новый гид');
 assert.deepEqual(parseGuideInput(pickGuide('Иван Петров; Ан', 'Анна Соколова'),choices),{ids:['guide:a','guide:b'],freeText:null});
 const duplicates=guideChoices([...roster,{id:'d',venueItemId:'slovo',name:'Иван Петров',memberId:null}],[],false);
 assert.equal(duplicates.filter(c=>c.label.startsWith('Иван Петров')).length,2);
 assert.deepEqual(parseGuideInput('Иван Петров',duplicates),{ids:[],freeText:'Иван Петров'});
});
test('global guide writes remain tenant scoped and shift membership stays venue scoped',async()=>{
 const [route,sql,editor,sheet,shift,view]=await Promise.all([read('../src/routes/business-schedule.ts'),read('../prisma/migrations/20261206130000_work_global_guide_directory/migration.sql'),read('../../client/src/WorkScheduleEditor.tsx'),read('../../client/src/WorkScheduleSheet.tsx'),read('../../client/src/WorkShiftDialog.tsx'),read('../../client/src/WorkScheduleView.tsx')]);
 assert.match(sql,/CREATE UNIQUE INDEX "WorkScheduleGuide_org_name_key".*\("organizationId","normalizedName"\)/);
 assert.match(route,/organizationId_normalizedName:\{organizationId,normalizedName\}/);
 assert.match(route,/where:\{id:guideId\.slice\(6\),organizationId\}/);
 assert.match(route,/guideMemberIds=result\.assigned/);
 assert.match(route,/organizationScheduleGuide\.findMany\(\{where:\{organizationId\}\}\)/);
 assert.match(route,/updateMany\(\{where:\{organizationId,venueItemId,teamName:data\.teamName/);
 assert.match(editor,/parseGuideInput\(guideText,choices\)/);
 assert.match(sheet,/parseGuideInput\(value,allGuideChoices\)/);
 assert.match(shift,/guideChoices\(data\.guides\?\?\[\],workspace\.members,false\)/);
 assert.match(shift,/className="work-shift-person"/);
 assert.match(view,/data-active=\{venue===v\.id\}/);
});

test('drag ranges use logical rows across both sheet orientations and support row handles',async()=>{
 const {sheetRangeKeys}=await import('../../client/src/lib/workSheetSelection.js');
 const rows=['row/all/660/all/title','row/all/660/all/notes','row/all/720/all/title'];
 const cols=['2026-12-01/0','2026-12-01/1','2026-12-02/0'];
 assert.deepEqual(sheetRangeKeys(rows[2],rows[0],rows,cols,'grid'),rows);
 assert.equal(sheetRangeKeys('cell/2026-12-01/660/0/title','cell/2026-12-02/720/0/title',rows,cols,'grid')?.length,9);
 const records=['cell/2026-12-01/660/0/__row','cell/2026-12-02/720/0/__row'];
 assert.deepEqual(sheetRangeKeys(records[1],records[0],records,['title','notes'],'records'),records);
 assert.equal(sheetRangeKeys('cell/2026-12-01/660/0/title','cell/2026-12-02/720/0/notes',records,['title','notes'],'records')?.length,4);
});
test('auto shift inference distinguishes cohorts, abstains on sparse evidence and preserves manual exclusions',async()=>{
 const {inferShiftRoster}=await import('../src/lib/work-shift-inference.js');
 const e=(memberId:string,day:string,venueItemId='v')=>({venueItemId,guideMemberIds:[memberId],startsAt:new Date(day+'T11:00:00+03:00'),endsAt:new Date(day+'T12:00:00+03:00')});
 const a=['2026-12-01','2026-12-02','2026-12-05'].map(d=>e('a',d));
 const b=['2026-12-03','2026-12-04','2026-12-07'].map(d=>e('b',d));
 const events=[...a,...b,e('c','2026-12-01')],allowed=new Set(['a','b','c']);
 const result=inferShiftRoster(events,[],allowed);
 assert.equal(result.patterns.length,2);
 assert.notEqual(result.patterns[0].teamName,result.patterns[1].teamName);
 assert.equal(result.observed.length,7);
 assert.equal(inferShiftRoster([...events,e('a','2026-12-06','other')],[],allowed).patterns.some(p=>p.memberId==='a'),false);
 const disabled={...result.patterns[0],autoDisabled:true};
 assert.equal(inferShiftRoster(events,[disabled],allowed).patterns.some(p=>p.memberId===disabled.memberId),false);
});

test('Google import parses grouped dates, stable IDs and horizontal blocks without writing Google',async()=>{
 const {parseGoogleConfig,parseGoogleRows,spreadsheetId}=await import('../src/lib/work-google-sheets.js');
 const row=parseGoogleConfig({mode:'records',range:'A1:H30',month:'2026-12',firstRow:2,dateColumn:'A',timeColumn:'B',idColumn:'D',fields:{title:'C',guideMemberIds:'E'}});
 const a=parseGoogleRows([['Дата','Время','Название','ID'],['1.12','11:00','Экскурсия','id1','Анна'],['','12:00–13:00','Программа','id2','Иван']],row);
 assert.equal(a.issueCount,0);assert.equal(a.records.length,2);assert.equal(a.records[0].startsAt,'2026-12-01T08:00:00.000Z');
 const changed=parseGoogleRows([[],['2.12','14:00','Другое название','id1','Анна']],row);
 assert.equal(changed.records[0].key,a.records[0].key);assert.notEqual(changed.records[0].fingerprint,a.records[0].fingerprint);
 assert.equal(parseGoogleRows([[],['1.12','11:00','Экскурсия','id1'],['','12:00','Программа','id1']],row).issueCount,1);
 const grid=parseGoogleConfig({mode:'grid',range:'A1:H30',month:'2026-12',firstRow:2,dateRow:1,firstColumn:'C',timeColumn:'A',labelColumn:'B',fields:{title:'Название',guideMemberIds:'Гид'}});
 const b=parseGoogleRows([['','','1.12','','2.12'],['11:00','Название','Альфа','Бета','Гамма'],['','Гид','Анна','Иван','Мария']],grid);
 assert.equal(b.issueCount,0);assert.equal(b.records.length,3);assert.equal(b.records[2].fields.guideMemberIds,'Мария');assert.equal(b.records[2].startsAt,'2026-12-02T08:00:00.000Z');
 const parallel=parseGoogleRows([['','','1.12','1.12'],['11:00','Название','Одинаковая','Одинаковая'],['','Гид','Анна','Иван']],grid);
 assert.equal(parallel.issueCount,0);assert.equal(parallel.records.length,2);assert.notEqual(parallel.records[0].key,parallel.records[1].key);
 assert.equal(parseGoogleRows([['','','ошибка даты'],['11:00','Название','Альфа'],['','Гид','Анна']],grid).issueCount,1);
 assert.equal(spreadsheetId('https://example.com/spreadsheets/d/abcdefghijklmnopqrst'),null);
 assert.throws(()=>parseGoogleConfig({...row,range:'A1:ZZ2000'}));
 const [source,route]=await Promise.all([read('../src/lib/work-google-sheets.ts'),read('../src/routes/business-schedule.ts')]);
 assert.match(source,/auth\/spreadsheets\.readonly/);
 assert.doesNotMatch(source,/batchUpdate|values\.update/);
 assert.match(route,/previous\.revision!==link\.eventRevision/);
 assert.match(route,/leaseToken,leaseUntil:\{gt:new Date\(\)\}/);
});

test('Google import tolerates isolated bad records and recognizes repeated normalized grid labels',async()=>{
 const {parseGoogleConfig,parseGoogleRows,googleGridLabels}=await import('../src/lib/work-google-sheets.js');
 const row=parseGoogleConfig({mode:'records',range:'A1:H30',month:'2026-12',firstRow:2,dateColumn:'A',timeColumn:'B',fields:{title:'C'}});
 const mixed=parseGoogleRows([[],['понедельник, 1 декабря 2026','11:00','Первая экскурсия'],['','неизвестно','Проблемная запись'],['','13:00','Новая экскурсия']],row);
 assert.equal(mixed.records.length,2);assert.equal(mixed.issueCount,1);assert.equal(mixed.blocking,false);assert.equal(mixed.scannedRows,4);
 assert.equal(parseGoogleRows([[],['1.12','11:00','Альфа'],['','11:00','Альфа']],row).blocking,true);
 const grid=parseGoogleConfig({mode:'grid',range:'A1:H30',month:'2026-12',firstRow:2,dateRow:1,firstColumn:'C',timeColumn:'A',labelColumn:'B',fields:{title:'Название экскурсии',guideMemberIds:'Экскурсовод',transport:'Транспорт'}});
 const values=[['','','1.12'],['11:00','Название \nэкскурсии:','Альфа'],['','Экскурсовод','Анна'],['','Транспорт','Автобус'],['12:00','НАЗВАНИЕ ЭКСКУРСИИ','Бета'],['','Экскурсовод:','Иван'],['','Транспорт','Нет']];
 const parsed=parseGoogleRows(values,grid);
 assert.equal(parsed.blocking,false);assert.equal(parsed.issueCount,0);assert.equal(parsed.records.length,2);
 assert.equal(parsed.records[1].fields.guideMemberIds,'Иван');assert.equal(parsed.records[1].fields.transport,'Нет');
 assert.equal(googleGridLabels(values,grid).find(v=>v.text==='Экскурсовод')?.count,2);
 assert.equal(parseGoogleRows(values,{...grid,fields:{...grid.fields,guideMemberIds:'D17'}}).blocking,true);
});

test('role tab flags preserve configured permissions and deny effective hidden module access',()=>{
 const raw=['projects.read','projects.manage','schedule.read','schedule.manage','storage.read','ai.use','social.read','social.write','tabs.hide.projects','tabs.hide.schedule','tabs.hide.ai','tabs.hide.social','tabs.hide.team'];
 const subject:PermissionSubject={role:'VIEWER',organizationId:'one',customRoleId:'role',customRole:{id:'role',organizationId:'one',name:'Employee',permissions:raw,archivedAt:null}};
 assert.ok(parseWorkPermissions(raw));
 assert.equal(hasWorkPermission(subject,'projects.read'),false);
 assert.equal(hasWorkPermission(subject,'schedule.manage'),false);
 assert.equal(hasWorkPermission(subject,'ai.use'),false);
 assert.equal(hasWorkPermission(subject,'social.read'),false);
 assert.equal(hasWorkPermission(subject,'storage.read'),true);
 assert.equal(hasWorkPermission(subject,'tabs.hide.team'),true);
 assert.equal(hasWorkPermission({organizationId:'one',role:'OWNER'},'tabs.hide.projects'),false);
 assert.equal(hasWorkPermission({...subject,customRole:{...subject.customRole!,permissions:raw.filter(k=>k!=='tabs.hide.schedule')}},'schedule.manage'),true);
});
test('record-oriented sheet exposes persistent append action and full cell value tooltip',async()=>{
 const sheet=await readFile(new URL('../../client/src/WorkScheduleSheet.tsx',import.meta.url),'utf8');
 assert.match(sheet,/Добавить строку/);assert.match(sheet,/appendRecord/);assert.match(sheet,/api.createWorkSheetRecord/);assert.match(sheet,/role="tooltip"/);assert.match(sheet,/hoverCell.value/);
});
