import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {socialDate,socialMonth,socialWeek,validSocialAnchor,canSocialReview,socialAccess,socialStatusAfterEdit,canSocialResubmit,canSubmitSocialWeek,canFinishSocialWeek} from '../src/lib/work-social.js';
import {parseWorkPermissions,effectiveWorkPermissions} from '../src/lib/work-permissions.js';
import {parseWorkKeys,WORK_MODULES,workModuleEnabled} from '../src/lib/work-modules.js';
test('calendar uses Monday and date-only values across leap years and month boundaries',()=>{
 assert.equal(socialDate('2028-02-29'),'2028-02-29');assert.equal(socialDate('2026-02-29'),null);
 assert.equal(socialWeek('2027-01-01'),'2026-12-28');
 assert.deepEqual(socialMonth('2026-12'),{start:'2026-11-30',end:'2027-01-04'});
 assert.equal(socialMonth('2026-13'),null);
});
test('editor can review directly but cannot change a published post',()=>{
 assert.equal(canSocialReview('draft','approved'),true);
 assert.equal(canSocialReview('approved','needs_fixes'),true);
 assert.equal(canSocialReview('published','approved'),false);
 assert.equal(canSocialReview('in_review','approved'),true);
 assert.equal(canSocialReview('in_review','needs_fixes'),true);
 assert.equal(canSocialReview('approved','published'),false);
 assert.equal(canSocialReview('published','draft'),false);
});
test('anchor coordinates match the exact saved text including UTF-16',()=>{
 const body='🚀 Космос';
 assert.equal(validSocialAnchor(body,3,9,'Космос'),true);
 assert.equal(validSocialAnchor(body,2,9,'Космос'),false);
 assert.equal(validSocialAnchor(body,-1,9,body),false);
});
test('module is opt in and permissions have dependencies',()=>{
 assert.deepEqual(parseWorkKeys(['social'],WORK_MODULES),['social']);
 assert.equal(workModuleEnabled(['projects'],'social'),false);
 assert.equal(parseWorkPermissions(['social.review']),null);
 assert.equal(parseWorkPermissions(['social.read','social.review']),null);
 assert.deepEqual(parseWorkPermissions(['social.review','social.write','social.read']),['social.read','social.write','social.review']);
 assert.equal(effectiveWorkPermissions({organizationId:'a',role:'MEMBER'}).includes('social.review'),false);
});

test('editorial roles are independent of corporate roles and only owner manages them',()=>{
 assert.deepEqual(socialAccess({role:'OWNER',socialRole:'viewer'},false),{role:'editor',canRead:true,canWrite:true,canReview:true,canManageRoles:true});
 assert.equal(socialAccess({role:'ADMIN',socialRole:'viewer'},true).canReview,false);
 assert.equal(socialAccess({role:'MEMBER',socialRole:'author'},true).canWrite,true);
 assert.equal(socialAccess({role:'MEMBER',socialRole:'author'},true).canReview,false);
 assert.equal(socialAccess({role:'VIEWER',socialRole:'editor'},false).canReview,true);
 assert.equal(socialAccess({role:'VIEWER',socialRole:'editor'},false).canManageRoles,false);
 assert.equal(socialAccess({role:'VIEWER',socialRole:'viewer'},false).canRead,false);
});

test('editorial role belongs to membership and matches the migration, not invitation',async()=>{
 const schema=await readFile(new URL('../prisma/schema.prisma',import.meta.url),'utf8');
 const migration=await readFile(new URL('../prisma/migrations/20261208110000_work_social_editorial_roles/migration.sql',import.meta.url),'utf8');
 const model=(name:string)=>schema.split('model '+name+' {')[1]?.split('\n}')[0]??'';
 assert.match(model('OrganizationMember'),/socialRole\s+String\s+@default\("viewer"\)/);
 assert.doesNotMatch(model('OrganizationInvitation'),/socialRole/);
 assert.match(migration,/ALTER TABLE "OrganizationMember" ADD COLUMN "socialRole"/);
});

test('correction stays pending until author explicitly resubmits',()=>{
 assert.equal(socialStatusAfterEdit('needs_fixes'),'needs_fixes');
 assert.equal(socialStatusAfterEdit('approved'),'draft');
 assert.equal(canSocialResubmit('needs_fixes'),true);
 for(const status of ['draft','approved','rejected','in_review','published'])assert.equal(canSocialResubmit(status),false);
});

test('partial weeks and textless posts can be submitted; completion needs decisions',()=>{
 assert.equal(canSubmitSocialWeek(['draft'],'draft'),true);
 assert.equal(canSubmitSocialWeek(['approved','needs_fixes','draft'],'ready_for_review'),true);
 assert.equal(canSubmitSocialWeek([],'draft'),false);
 assert.equal(canFinishSocialWeek(['approved'],'ready_for_review'),true);
 assert.equal(canFinishSocialWeek(['approved','needs_fixes','rejected'],'ready_for_review'),true);
 assert.equal(canFinishSocialWeek(['approved','draft'],'ready_for_review'),false);
 assert.equal(canFinishSocialWeek(['in_review'],'ready_for_review'),false);
 assert.equal(canFinishSocialWeek([],'draft'),false);
});
