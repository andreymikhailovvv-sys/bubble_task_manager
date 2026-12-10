import {AUTH_COOKIE_NAME,DEVICE_COOKIE_NAME,authService} from '../auth/auth.service.js';
import {newWorkLogin,newWorkPassword,workServiceUserId} from '../lib/work-managed-account.js';
import {PERSONAL_DATA_CONSENT_VERSION} from '../services/account-registration.service.js';
import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { isGuestAccount } from '../lib/guest-account.js';
import {permissionFields,canGrantWorkRole,customRoleFields} from '../lib/work-permissions.js';
import {recordWorkAudit} from '../lib/work-audit.js';
import { invitationTokenHash, validInvitationToken } from '../lib/work-company-roles.js';

export const workInvitationRouter = Router();
workInvitationRouter.use((_req, res, next) => { res.setHeader('Cache-Control', 'private, no-store'); next(); });

// Unlike /api/auth/me, this endpoint never silently creates a guest identity.
workInvitationRouter.get('/session', asyncHandler(async (req, res) => {
  if (!req.user?.id) { res.json({ registered: false }); return; }
  const user = await prisma.user.findUnique({ where: { id: req.user.id },
    select: { id: true, deviceId: true, username: true, passwordHash: true, googleSub: true, email: true, telegramChatId: true } });
  res.json({ registered: Boolean(user && !isGuestAccount(user)) });
}));

workInvitationRouter.get('/:token', asyncHandler(async (req, res) => {
  if (!validInvitationToken(req.params.token)) { res.status(404).json({ error: 'Приглашение недействительно' }); return; }
  const invitation = await prisma.organizationInvitation.findUnique({
    where: { tokenHash: invitationTokenHash(req.params.token) },
    select: { purpose:true,role: true, customRoleId:true,customRole:{select:customRoleFields},organizationId:true, expiresAt: true, usedAt: true, revokedAt: true,
      organization: { select: { name: true } } }
  });
  if (!invitation || invitation.purpose==='service'|| invitation.usedAt || invitation.revokedAt || invitation.expiresAt <= new Date()||invitation.customRoleId&&(!invitation.customRole||invitation.customRole.archivedAt||invitation.customRole.organizationId!==invitation.organizationId)) {
    res.status(404).json({ error: 'Приглашение недействительно или истекло' }); return;
  }
  res.json({ invitation: { name: invitation.organization.name, role: invitation.role,roleName:invitation.customRole?.name??null, expiresAt: invitation.expiresAt } });
}));

workInvitationRouter.post('/:token/accept', requireAuth, asyncHandler(async (req, res) => {
  if (!req.is('application/json')) { res.status(415).json({ error: 'Нужен Content-Type: application/json' }); return; }
  if (!validInvitationToken(req.params.token)) { res.status(404).json({ error: 'Приглашение недействительно' }); return; }
  const actor = await prisma.user.findUnique({ where: { id: req.user!.id },
    select: { id: true, deviceId: true, username: true, passwordHash: true, googleSub: true, email: true, telegramChatId: true,workManagedOrganizationId:true } });
  if (!actor || isGuestAccount(actor)) {
    res.status(403).json({ error: 'Для вступления нужен зарегистрированный аккаунт' }); return;
  }
  const tokenHash = invitationTokenHash(req.params.token);
  try {
    const result = await prisma.$transaction(async tx => {
      const invitation = await tx.organizationInvitation.findUnique({
        where: { tokenHash },
        select: { id: true, purpose:true,role: true, customRoleId:true,customRole:{select:customRoleFields}, organizationId: true, createdById:true, expiresAt: true, usedAt: true, revokedAt: true }
      });
      if (!invitation || invitation.purpose!=='member'|| invitation.usedAt || invitation.revokedAt || invitation.expiresAt <= new Date()||actor.workManagedOrganizationId) return { status: 'invalid' as const };
      const issuer=await tx.organizationMember.findUnique({where:{organizationId_userId:{organizationId:invitation.organizationId,userId:invitation.createdById}},select:permissionFields});
      if(!issuer||!canGrantWorkRole(issuer,invitation.role,invitation.customRoleId)||invitation.role==='OWNER'||invitation.customRoleId&&(!invitation.customRole||invitation.customRole.archivedAt||invitation.customRole.organizationId!==invitation.organizationId))return {status:'invalid' as const};
      const member = await tx.organizationMember.findUnique({
        where: { organizationId_userId: { organizationId: invitation.organizationId, userId: actor.id } }, select: { id: true }
      });
      if (member) return { status: 'already' as const, organizationId: invitation.organizationId };
      const updated = await tx.organizationInvitation.updateMany({
        where: { id: invitation.id, usedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() }
      });
      if (updated.count !== 1) return { status: 'invalid' as const };
      const joined=await tx.organizationMember.create({
        data: { organizationId: invitation.organizationId, userId: actor.id, role: invitation.role,customRoleId:invitation.customRoleId }
      });
      await recordWorkAudit(tx,invitation.organizationId,actor.id,'MEMBER_JOINED',joined.id,{role:invitation.role,customRoleId:invitation.customRoleId,invitationId:invitation.id});
      return { status: 'joined' as const, organizationId: invitation.organizationId };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (result.status === 'invalid') { res.status(404).json({ error: 'Приглашение уже использовано или истекло' }); return; }
    if (result.status === 'already') { res.status(409).json({ error: 'Вы уже состоите в компании' }); return; }
    res.status(201).json({ organizationId: result.organizationId });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2034'].includes(error.code)) {
      res.status(409).json({ error: 'Приглашение уже использовано или запрошено одновременно. Обновите страницу' });
      return;
    }
    throw error;
  }
}));

workInvitationRouter.post('/:token/provision',asyncHandler(async(req,res)=>{
 if(!req.is('application/json')){res.status(415).json({error:'Нужен JSON'});return;}
 if(!validInvitationToken(req.params.token)){res.status(404).json({error:'Приглашение недействительно'});return;}
 const name=typeof req.body?.name==='string'?req.body.name.trim():'';
 if(name.length<2||name.length>100||req.body?.consentAccepted!==true){res.status(400).json({error:'Укажите имя и примите условия корпоративного аккаунта'});return;}
 if(process.env.NODE_ENV==='production'&&req.hostname.toLowerCase()!=='work.planirovych.ru'){res.status(403).json({error:'Откройте приглашение на work.planirovych.ru'});return;}
 try{
 const result=await prisma.$transaction(async tx=>{
  const invitation=await tx.organizationInvitation.findUnique({where:{tokenHash:invitationTokenHash(req.params.token)},include:{customRole:{select:customRoleFields}}});
  if(!invitation||invitation.usedAt||invitation.revokedAt||invitation.expiresAt<=new Date()||invitation.purpose==='service')return null;
  const ownerInvite=invitation.purpose==='owner'&&invitation.role==='OWNER'&&invitation.createdById===workServiceUserId(invitation.organizationId)&&!invitation.customRoleId;
  if(!ownerInvite&&(invitation.purpose!=='member'||invitation.role==='OWNER'))return null;
  const issuer=await tx.organizationMember.findUnique({where:{organizationId_userId:{organizationId:invitation.organizationId,userId:invitation.createdById}},select:permissionFields});
  if(!issuer||(!ownerInvite&&!canGrantWorkRole(issuer,invitation.role,invitation.customRoleId))||invitation.customRoleId&&(!invitation.customRole||invitation.customRole.archivedAt||invitation.customRole.organizationId!==invitation.organizationId))return null;
  const used=await tx.organizationInvitation.updateMany({where:{id:invitation.id,usedAt:null,revokedAt:null,expiresAt:{gt:new Date()}},data:{usedAt:new Date()}});if(used.count!==1)return null;
  const login=newWorkLogin(),password=newWorkPassword();
  const user=await tx.user.create({data:{name,username:login,passwordHash:authService.hashPassword(password),workManagedOrganizationId:invitation.organizationId}});
  await tx.userConsent.create({data:{userId:user.id,type:'PERSONAL_DATA_PROCESSING',version:PERSONAL_DATA_CONSENT_VERSION,ipAddress:req.ip}});
  const joined=await tx.organizationMember.create({data:{organizationId:invitation.organizationId,userId:user.id,role:invitation.role,customRoleId:invitation.customRoleId}});
  await recordWorkAudit(tx,invitation.organizationId,user.id,'MEMBER_JOINED',joined.id,{role:invitation.role,invitationId:invitation.id,managed:true});
  return {login,password,userId:user.id,organizationId:invitation.organizationId};
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 if(!result){res.status(404).json({error:'Приглашение уже использовано или истекло'});return;}
 res.cookie(AUTH_COOKIE_NAME,authService.sign({sub:result.userId,authVersion:0,username:result.login,name}),authService.cookieOptions());res.clearCookie(DEVICE_COOKIE_NAME,{...authService.deviceCookieOptions(),maxAge:undefined});
 res.status(201).json({login:result.login,password:result.password,organizationId:result.organizationId});
 }catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034'].includes(e.code)){res.status(409).json({error:'Приглашение уже использовано или запрошено одновременно'});return;}throw e;}
}));

workInvitationRouter.post('/service-session',asyncHandler(async(req,res)=>{
 const token=req.body?.token;
 if(!req.is('application/json')||!validInvitationToken(token)){res.status(404).json({error:'Недействительная ссылка'});return;}
 if(process.env.NODE_ENV==='production'&&req.hostname.toLowerCase()!=='work.planirovych.ru'){res.status(403).json({error:'Откройте ссылку на work.planirovych.ru'});return;}
 try{
 const result=await prisma.$transaction(async tx=>{
  const invitation=await tx.organizationInvitation.findUnique({where:{tokenHash:invitationTokenHash(token)}});
  if(!invitation||invitation.purpose!=='service'||invitation.role!=='OWNER'||invitation.usedAt||invitation.revokedAt||invitation.expiresAt<=new Date()||invitation.createdById!==workServiceUserId(invitation.organizationId))return null;
  const member=await tx.organizationMember.findUnique({where:{organizationId_userId:{organizationId:invitation.organizationId,userId:invitation.createdById}},select:{id:true,role:true,user:{select:{id:true,workManagedOrganizationId:true}}}});
  if(!member||member.role!=='OWNER'||member.user.workManagedOrganizationId!==invitation.organizationId)return null;
  const used=await tx.organizationInvitation.updateMany({where:{id:invitation.id,purpose:'service',usedAt:null,revokedAt:null,expiresAt:{gt:new Date()}},data:{usedAt:new Date()}});if(used.count!==1)return null;
  const user=await tx.user.update({where:{id:member.user.id},data:{authVersion:{increment:1}},select:{id:true,name:true,username:true,authVersion:true}});
  await recordWorkAudit(tx,invitation.organizationId,user.id,'MEMBER_UPDATED',member.id,{action:'service_session'});
  return {user,organizationId:invitation.organizationId};
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 if(!result){res.status(404).json({error:'Ссылка истекла или уже использована'});return;}
 const {user,organizationId}=result;
 res.cookie(AUTH_COOKIE_NAME,authService.sign({sub:user.id,authVersion:user.authVersion,username:user.username??undefined,name:user.name??undefined},'8h'),{...authService.cookieOptions(),maxAge:8*60*60*1000});
 res.clearCookie(DEVICE_COOKIE_NAME,{...authService.deviceCookieOptions(),maxAge:undefined});
 res.json({organizationId});
 }catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034'].includes(e.code)){res.status(409).json({error:'Ссылка уже использована'});return;}throw e;}
}));
