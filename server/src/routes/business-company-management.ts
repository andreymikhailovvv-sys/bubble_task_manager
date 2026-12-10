import { Router, type Request, type Response, type NextFunction } from 'express';
import { Prisma, type OrganizationRole } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { normalizeOrganizationName } from '../lib/organization-access.js';
import {
  canAssignRole, canManageOrganization, isWorkRole, isInvitableRole,
  normalizeDepartmentName, createInvitationToken, invitationTokenHash,
  INVITATION_LIFETIME_MS
} from '../lib/work-company-roles.js';

import {parseWorkKeys,WORK_OPTIONAL_TABS,workPolicyFields} from '../lib/work-modules.js';
import {permissionFields,customRoleFields,publicWorkAccess,canManageCustomRoles,canGrantWorkRole,canChangeCustomMembership,hasWorkPermission,type PermissionSubject} from '../lib/work-permissions.js';
import {changeManagedCredentials,workServiceUserId} from '../lib/work-managed-account.js';
import {recordWorkAudit} from '../lib/work-audit.js';

export const workCompanyRouter = Router();
workCompanyRouter.use(requireAuth, (_req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store');
  next();
});

type Actor = PermissionSubject & {userId:string};
class WorkAccessChanged extends Error {}
async function currentManager(tx:Prisma.TransactionClient,organizationId:string,userId:string){
  const actor=await tx.organizationMember.findUnique({where:{organizationId_userId:{organizationId,userId}},select:{role:true}});
  if(!actor||!canManageOrganization(actor.role))throw new WorkAccessChanged();
  return actor;
}
async function actorFor(req: Request, res: Response): Promise<Actor | null> {
  const organizationId = req.params.organizationId;
  if (!organizationId || organizationId.length > 128) {
    res.status(404).json({ error: 'Организация не найдена' });
    return null;
  }
  const member = await prisma.organizationMember.findUnique({
    where: { organizationId_userId: { organizationId, userId: req.user!.id } },
    select: { userId: true, ...permissionFields }
  });
  if (!member) res.status(404).json({ error: 'Организация не найдена' });
  return member;
}
async function managerFor(req: Request, res: Response): Promise<Actor | null> {
  const actor = await actorFor(req, res);
  if (!actor) return null;
  if (!canManageOrganization(actor.role)) {
    res.status(403).json({ error: 'Для этого действия нужны права владельца или администратора' });
    return null;
  }
  return actor;
}
const orgFields = { id: true, name: true, createdAt: true, updatedAt: true, ...workPolicyFields } as const;
const dbFailure = (cause: unknown, res: Response): boolean => {
  if(cause instanceof WorkAccessChanged){res.status(403).json({error:'Права доступа изменились'});return true;}
  if (cause instanceof Prisma.PrismaClientKnownRequestError && cause.code === 'P2002') {
    res.status(409).json({ error: 'Такая запись уже существует' });
    return true;
  }
  if (cause instanceof Prisma.PrismaClientKnownRequestError && cause.code === 'P2034') {
    res.status(409).json({ error: 'Данные изменились одновременно. Повторите действие' });
    return true;
  }
  return false;
};
// Mutations of authenticated company data must not be executable as HTML forms.
workCompanyRouter.use((req: Request, res: Response, next: NextFunction) => {
  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method) && req.method !== 'DELETE' && !req.is('application/json')) {
    res.status(415).json({ error: 'Нужен Content-Type: application/json' });
    return;
  }
  next();
});

workCompanyRouter.get('/:organizationId/workspace', asyncHandler(async (req, res) => {
  const actor = await actorFor(req, res);
  if (!actor) return;
  const organizationId = req.params.organizationId;
  const [organization, members, departments, invitations] = await Promise.all([
    prisma.organization.findUnique({ where: { id: organizationId }, select: orgFields }),
    prisma.organizationMember.findMany({
      where: { organizationId },
      select: { id: true, userId: true, ...permissionFields, departmentId: true, createdAt: true,
        user: { select: { name: true, username: true, email: true,workManagedOrganizationId:true } } },
      orderBy: { createdAt: 'asc' }
    }),
    prisma.organizationDepartment.findMany({ where: { organizationId }, select: { id: true, name: true, createdAt: true }, orderBy: { createdAt: 'asc' } }),
    canManageCustomRoles(actor)
      ? prisma.organizationInvitation.findMany({
          where: { organizationId, purpose:{not:'service'},usedAt: null, revokedAt: null, expiresAt: { gt: new Date() },...(actor.role==='MANAGER'?{createdById:actor.userId}:{}) },
          select: { id: true, role: true, customRoleId:true, customRole:{select:{name:true}}, expiresAt: true, createdAt: true },
          orderBy: { createdAt: 'desc' }
        })
      : Promise.resolve([])
  ]);
  if (!organization) { res.status(404).json({ error: 'Организация не найдена' }); return; }
  res.json({ organization: { ...organization, role: actor.role,...publicWorkAccess(actor) },
    members: members.map(member => ({
      id: member.id, userId: member.userId, role: member.role,...publicWorkAccess(member),
      departmentId: member.departmentId, createdAt: member.createdAt,
      name: member.user.name, username: member.user.username,managed:member.user.workManagedOrganizationId===organizationId,
      ...(canManageOrganization(actor.role) ? { email: member.user.email } : {})
    })),
    departments, invitations:invitations.map(({customRole,...invite})=>({...invite,roleName:customRole?.name??null})) });
}));

// Organization navigation settings do not grant any additional data access.
workCompanyRouter.patch('/:organizationId/tabs',asyncHandler(async(req,res)=>{
  const actor=await actorFor(req,res);if(!actor)return;
  if(!hasWorkPermission(actor,'tabs.manage')){res.status(403).json({error:'Недостаточно прав для настройки вкладок'});return;}
  const hiddenTabs=parseWorkKeys(req.body?.hiddenTabs,WORK_OPTIONAL_TABS);
  if(!hiddenTabs){res.status(400).json({error:'Некорректный список вкладок'});return;}
  const organizationId=req.params.organizationId;
  try{
    const organization=await prisma.$transaction(async tx=>{
      const current=await tx.organizationMember.findUnique({where:{organizationId_userId:{organizationId,userId:actor.userId}},select:permissionFields});
      if(!current||!hasWorkPermission(current,'tabs.manage'))throw new WorkAccessChanged();
      const policy=await tx.organization.findUnique({where:{id:organizationId},select:workPolicyFields});
      if(!policy)throw new WorkAccessChanged();
      if(!policy.enabledModules.includes('ai')&&!hiddenTabs.includes('ai'))hiddenTabs.push('ai');
      const organization=await tx.organization.update({where:{id:organizationId},data:{hiddenTabs},select:orgFields});
      await recordWorkAudit(tx,organizationId,actor.userId,'TABS_UPDATED',organizationId,{hiddenTabs});
      return {...organization,role:current.role,...publicWorkAccess(current)};
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    res.json({organization});
  }catch(error){if(!dbFailure(error,res))throw error;}
}));

// The log is restricted to organization owners/admins, not platform-wide readers.
workCompanyRouter.get('/:organizationId/audit', asyncHandler(async(req,res)=>{
  const actor=await managerFor(req,res);
  if(!actor)return;
  const organizationId=req.params.organizationId,cursor=typeof req.query.cursor==='string'?req.query.cursor:null;
  if(cursor&&!await prisma.organizationAuditEvent.findFirst({where:{id:cursor,organizationId},select:{id:true}})){res.status(400).json({error:'Некорректная страница журнала'});return;}
  const events=await prisma.organizationAuditEvent.findMany({
    where:{organizationId},orderBy:[{createdAt:'desc'},{id:'desc'}],take:101,...(cursor?{cursor:{id:cursor},skip:1}:{}),
    select:{id:true,actorUserId:true,action:true,targetId:true,details:true,createdAt:true}
  });
  res.json({events:events.slice(0,100),nextCursor:events.length>100?events[99].id:null});
}));

workCompanyRouter.patch('/:organizationId', asyncHandler(async (req, res) => {
  const actor = await managerFor(req, res);
  if (!actor) return;
  const name = normalizeOrganizationName(req.body?.name);
  if (!name) { res.status(400).json({ error: 'Название компании должно содержать от 2 до 100 символов' }); return; }
  try {
    const updated=await prisma.$transaction(async tx=>{
      const current=await currentManager(tx,req.params.organizationId,actor.userId);
      const organization=await tx.organization.update({where:{id:req.params.organizationId},data:{name},select:orgFields});
      await recordWorkAudit(tx,organization.id,actor.userId,'ORGANIZATION_RENAMED',organization.id,{name});
      return {...organization,role:current.role};
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    res.json({organization:updated});
  }catch(error){if(!dbFailure(error,res))throw error;}
}));

workCompanyRouter.post('/:organizationId/departments', asyncHandler(async (req, res) => {
  if (!await managerFor(req, res)) return;
  const name = normalizeDepartmentName(req.body?.name);
  if (!name) { res.status(400).json({ error: 'Название подразделения: 2–80 символов' }); return; }
  try {
    const department = await prisma.$transaction(async tx=>{
      const organizationId=req.params.organizationId;
      await currentManager(tx,organizationId,req.user!.id);
      const department=await tx.organizationDepartment.create({
        data:{organizationId,name},select:{id:true,name:true,createdAt:true}
      });
      await recordWorkAudit(tx,organizationId,req.user!.id,'DEPARTMENT_CREATED',department.id,{name});
      return department;
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    res.status(201).json({ department });
  } catch (error) { if (!dbFailure(error, res)) throw error; }
}));
workCompanyRouter.patch('/:organizationId/departments/:departmentId', asyncHandler(async (req, res) => {
  if (!await managerFor(req, res)) return;
  const name = normalizeDepartmentName(req.body?.name);
  if (!name) { res.status(400).json({ error: 'Название подразделения: 2–80 символов' }); return; }
  try {
    const changed = await prisma.$transaction(async tx=>{
      await currentManager(tx,req.params.organizationId,req.user!.id);
      const changed=await tx.organizationDepartment.updateMany({
        where: { id: req.params.departmentId, organizationId: req.params.organizationId }, data: { name }
      });
      if(changed.count)await recordWorkAudit(tx,req.params.organizationId,req.user!.id,'DEPARTMENT_RENAMED',req.params.departmentId,{name});
      return changed;
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    if (!changed.count) { res.status(404).json({ error: 'Подразделение не найдено' }); return; }
    res.json({ department: { id: req.params.departmentId, name } });
  } catch (error) { if (!dbFailure(error, res)) throw error; }
}));
workCompanyRouter.delete('/:organizationId/departments/:departmentId', asyncHandler(async (req, res) => {
  if (!await managerFor(req, res)) return;
  try{
    const changed=await prisma.$transaction(async tx=>{
      await currentManager(tx,req.params.organizationId,req.user!.id);
      const changed=await tx.organizationDepartment.deleteMany({ where: { id: req.params.departmentId, organizationId: req.params.organizationId } });
      if(changed.count)await recordWorkAudit(tx,req.params.organizationId,req.user!.id,'DEPARTMENT_DELETED',req.params.departmentId);
      return changed;
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    if(!changed.count){res.status(404).json({error:'Подразделение не найдено'});return;}
    res.json({ok:true});
  }catch(error){if(!dbFailure(error,res))throw error;}
}));

workCompanyRouter.patch('/:organizationId/members/:memberId', asyncHandler(async (req, res) => {
  const actor = await actorFor(req, res);
  if (!actor) return;
  if(!canManageCustomRoles(actor)){res.status(403).json({error:'Недостаточно прав'});return;}
  const organizationId = req.params.organizationId;
  const changeRole = Object.prototype.hasOwnProperty.call(req.body || {}, 'role');
  const changeCustom=Object.prototype.hasOwnProperty.call(req.body||{},'customRoleId');
  if(changeCustom&&req.body.customRoleId!==null&&(typeof req.body.customRoleId!=='string'||!req.body.customRoleId||req.body.customRoleId.length>128)){res.status(400).json({error:'Некорректная роль'});return;}
  const changeDepartment = Object.prototype.hasOwnProperty.call(req.body || {}, 'departmentId');
  if (!changeRole && !changeDepartment && !changeCustom) { res.status(400).json({ error: 'Не переданы изменения' }); return; }
  if (changeRole && !isWorkRole(req.body.role)) { res.status(400).json({ error: 'Неизвестная роль' }); return; }
  if (changeDepartment && req.body.departmentId !== null &&
      (typeof req.body.departmentId !== 'string' || req.body.departmentId.length > 128 || !req.body.departmentId)) {
    res.status(400).json({ error: 'Некорректное подразделение' }); return;
  }

  try {
    const member = await prisma.$transaction(async tx => {
      const currentActor = await tx.organizationMember.findUnique({
        where: { organizationId_userId: { organizationId, userId: req.user!.id } },include:{customRole:{select:customRoleFields}}
      });
      const current = await tx.organizationMember.findFirst({ where: { id: req.params.memberId, organizationId } });
      if (!currentActor || !canManageCustomRoles(currentActor) || !current) return { kind: 'not-found' as const };
      if(current.userId===workServiceUserId(organizationId))return {kind:'forbidden' as const};
      const nextCustom=changeCustom?req.body.customRoleId as string|null:changeRole?null:current.customRoleId;
      const nextRole=nextCustom?'VIEWER':changeRole?req.body.role as OrganizationRole:current.role;
      if(!canChangeCustomMembership(currentActor,current)||((changeRole||changeCustom)&&!canGrantWorkRole(currentActor,nextRole,nextCustom)))return {kind:'forbidden' as const};
      if(nextCustom&&!await tx.organizationCustomRole.findFirst({where:{id:nextCustom,organizationId,archivedAt:null}}))return {kind:'wrong-role' as const};
      if(current.userId===currentActor.userId&&currentActor.role!=='OWNER'&&(changeRole||changeCustom))return {kind:'forbidden' as const};
      if (changeDepartment && req.body.departmentId) {
        const department = await tx.organizationDepartment.findFirst({ where: { id: req.body.departmentId, organizationId }, select: { id: true } });
        if (!department) return { kind: 'wrong-department' as const };
      }
      if (current.role === 'OWNER' && nextRole !== 'OWNER') {
        const owners = await tx.organizationMember.count({ where: { organizationId, role: 'OWNER',userId:{not:workServiceUserId(organizationId)} } });
        if (owners <= 1) return { kind: 'last-owner' as const };
      }
      const updated = await tx.organizationMember.update({
        where: { id: current.id },
        data: { ...((changeRole||changeCustom) ? { role: nextRole,customRoleId:nextCustom } : {}), ...(changeDepartment ? { departmentId: req.body.departmentId } : {}) },
        select: { id: true, role: true,customRoleId:true, departmentId: true }
      });
      await recordWorkAudit(tx,organizationId,currentActor.userId,'MEMBER_UPDATED',current.id,{previousRole:current.role,role:updated.role,previousCustomRoleId:current.customRoleId,customRoleId:updated.customRoleId,previousDepartmentId:current.departmentId,departmentId:updated.departmentId});
      // Revoked administrators cannot leave usable elevated invitations behind.
      if(current.role!==nextRole && (current.role==='OWNER'||current.role==='ADMIN'||current.role==='MANAGER')){
        await tx.organizationInvitation.updateMany({where:{organizationId,createdById:current.userId,usedAt:null,revokedAt:null},data:{revokedAt:new Date()}});
      }
      return { kind: 'ok' as const, member: updated };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (member.kind !== 'ok') {
      const statuses = { 'not-found': 404, forbidden: 403, 'wrong-department': 400, 'wrong-role':400, 'last-owner': 409 };
      const messages = { 'not-found': 'Участник не найден', forbidden: 'Недостаточно прав для изменения роли', 'wrong-department': 'Подразделение не принадлежит компании','wrong-role':'Роль не принадлежит компании или архивирована', 'last-owner': 'Нельзя снять роль последнего владельца' };
      res.status(statuses[member.kind]).json({ error: messages[member.kind] });
      return;
    }
    res.json({ member: member.member });
  } catch (error) { if (!dbFailure(error, res)) throw error; }
}));

workCompanyRouter.delete('/:organizationId/members/:memberId', asyncHandler(async (req, res) => {
  const actor = await actorFor(req, res);
  if (!actor) return;
  const organizationId = req.params.organizationId;
  try {
    const result = await prisma.$transaction(async tx => {
      const currentActor = await tx.organizationMember.findUnique({ where: { organizationId_userId: { organizationId, userId: req.user!.id } } });
      const target = await tx.organizationMember.findFirst({ where: { id: req.params.memberId, organizationId } });
      if (!currentActor || !target) return 'not-found';
      if(target.userId===workServiceUserId(organizationId))return 'forbidden';
      if (currentActor.userId !== target.userId &&
         (!canManageOrganization(currentActor.role) || !canAssignRole(currentActor.role, target.role, target.role))) return 'forbidden';
      if (target.role === 'OWNER') {
        const owners = await tx.organizationMember.count({ where: { organizationId, role: 'OWNER' } });
        if (owners <= 1) return 'last-owner';
      }
      await tx.organizationInvitation.updateMany({where:{organizationId,createdById:target.userId,usedAt:null,revokedAt:null},data:{revokedAt:new Date()}});
      await recordWorkAudit(tx,organizationId,currentActor.userId,'MEMBER_REMOVED',target.id,{role:target.role});
      await tx.organizationMember.delete({ where: { id: target.id } });
      return 'ok';
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (result !== 'ok') {
      res.status(result === 'not-found' ? 404 : result === 'forbidden' ? 403 : 409).json({
        error: result === 'last-owner' ? 'Последний владелец не может покинуть компанию' : result === 'forbidden' ? 'Недостаточно прав' : 'Участник не найден'
      });
      return;
    }
    res.json({ ok: true });
  } catch (error) { if (!dbFailure(error, res)) throw error; }
}));

workCompanyRouter.post('/:organizationId/invitations', asyncHandler(async (req, res) => {
  const actor = await actorFor(req,res);
  if(!actor)return;
  const customRoleId=req.body?.customRoleId??null;
  if(customRoleId!==null&&(typeof customRoleId!=='string'||!customRoleId||customRoleId.length>128)){res.status(400).json({error:'Некорректная роль'});return;}
  const role = customRoleId?'VIEWER':req.body?.role ?? 'MEMBER';
  if (!isInvitableRole(role) || !canGrantWorkRole(actor,role,customRoleId)) {
    res.status(403).json({ error: 'Недостаточно прав для приглашения на выбранную роль' }); return;
  }
  const organizationId = req.params.organizationId;
  const token=createInvitationToken();
  try{
    const invitation=await prisma.$transaction(async tx=>{
      const current=await tx.organizationMember.findUnique({where:{organizationId_userId:{organizationId,userId:actor.userId}},select:permissionFields});
      if(!current||!canGrantWorkRole(current,role,customRoleId))throw new WorkAccessChanged();
      if(customRoleId&&!await tx.organizationCustomRole.findFirst({where:{id:customRoleId,organizationId,archivedAt:null}}))throw new WorkAccessChanged();
      const recent=await tx.organizationInvitation.count({where:{organizationId,createdAt:{gt:new Date(Date.now()-60*60*1000)}}});
      if(recent>=15)return null;
      const invitation=await tx.organizationInvitation.create({
        data:{organizationId,tokenHash:invitationTokenHash(token),createdById:actor.userId,role,customRoleId,expiresAt:new Date(Date.now()+INVITATION_LIFETIME_MS)},
        select:{id:true,role:true,customRoleId:true,customRole:{select:{name:true}},expiresAt:true,createdAt:true}
      });
      await recordWorkAudit(tx,organizationId,actor.userId,'INVITATION_CREATED',invitation.id,{role,customRoleId});
      return invitation;
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    if(!invitation){res.status(429).json({error:'Лимит приглашений: 15 ссылок за час'});return;}
    res.status(201).json({invitation:{...invitation,roleName:invitation.customRole?.name??null,url:`https://work.planirovych.ru/join/${token}`}});
  }catch(error){if(!dbFailure(error,res))throw error;}
}));
workCompanyRouter.delete('/:organizationId/invitations/:invitationId', asyncHandler(async (req, res) => {
  const actor=await actorFor(req,res);if(!actor)return;
  if(!canManageCustomRoles(actor)){res.status(403).json({error:'Недостаточно прав'});return;}
  try{
    const change=await prisma.$transaction(async tx=>{
      const current=await tx.organizationMember.findUnique({where:{organizationId_userId:{organizationId:req.params.organizationId,userId:req.user!.id}},select:permissionFields});
      if(!current||!canManageCustomRoles(current))throw new WorkAccessChanged();
      const change=await tx.organizationInvitation.updateMany({
        where:{id:req.params.invitationId,organizationId:req.params.organizationId,revokedAt:null,usedAt:null,...(current.role==='MANAGER'?{createdById:req.user!.id}:{})},data:{revokedAt:new Date()}
      });
      if(change.count)await recordWorkAudit(tx,req.params.organizationId,req.user!.id,'INVITATION_REVOKED',req.params.invitationId);
      return change;
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    if(!change.count){res.status(404).json({error:'Активное приглашение не найдено'});return;}
    res.json({ok:true});
  }catch(error){if(!dbFailure(error,res))throw error;}
}));

workCompanyRouter.post('/:organizationId/members/:memberId/credentials',asyncHandler(async(req,res)=>{
 try{const result=await prisma.$transaction(async tx=>{
 const actor=await tx.organizationMember.findUnique({where:{organizationId_userId:{organizationId:req.params.organizationId,userId:req.user!.id}},select:{role:true}});
 if(actor?.role!=='OWNER')return {status:'forbidden' as const};
 return changeManagedCredentials(tx,req.params.organizationId,req.params.memberId,req.user!.id,req.body?.login,req.body?.resetPassword===true);
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 if(result.status!=='ok'){res.status(result.status==='forbidden'?403:result.status==='missing'?404:409).json({error:'Недоступный корпоративный аккаунт или логин (формат work_...)'});return;}
 res.json({login:result.login,password:result.password});
 }catch(e){if(!dbFailure(e,res))throw e;}
}));
