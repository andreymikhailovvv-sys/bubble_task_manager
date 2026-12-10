import {randomBytes} from 'node:crypto';
import type {Prisma} from '@prisma/client';
import {authService} from '../auth/auth.service.js';
import {recordWorkAudit} from './work-audit.js';
export const newWorkPassword=()=>randomBytes(18).toString('base64url');
export const workServiceUserId=(organizationId:string)=>'work-service-'+organizationId;
export const newWorkLogin=()=> 'work_'+randomBytes(8).toString('hex');
export async function managedMember(tx:Prisma.TransactionClient,organizationId:string,memberId:string,allowOwner=false){
 return tx.organizationMember.findFirst({where:{id:memberId,organizationId,userId:{not:workServiceUserId(organizationId)},...(allowOwner?{}:{role:{not:'OWNER'}}),user:{workManagedOrganizationId:organizationId,email:null,googleSub:null,telegramChatId:null,deviceId:null}},select:{id:true,userId:true,user:{select:{username:true}}}});
}
export async function changeManagedCredentials(tx:Prisma.TransactionClient,organizationId:string,memberId:string,actorId:string,requestedLogin:unknown,reset:boolean){
 const member=await managedMember(tx,organizationId,memberId,actorId==='platform-admin');if(!member)return {status:'missing' as const};
 if(await tx.organizationMember.count({where:{userId:member.userId}})!==1)return {status:'missing' as const};
 const login=requestedLogin===undefined?member.user.username:typeof requestedLogin==='string'?requestedLogin.trim().toLowerCase():'';
 if(!login||!/^work_[a-z0-9._-]{3,48}$/.test(login))return {status:'invalid' as const};
 const duplicate=await tx.user.findFirst({where:{username:login,id:{not:member.userId}},select:{id:true}});if(duplicate)return {status:'taken' as const};
 const password=reset?newWorkPassword():null;
 await tx.user.update({where:{id:member.userId},data:{username:login,authVersion:{increment:1},...(password?{passwordHash:authService.hashPassword(password),passwordChangedAt:new Date()}:{})}});
 await recordWorkAudit(tx,organizationId,actorId,'MEMBER_CREDENTIALS_CHANGED',member.id,{resetPassword:reset});
 return {status:'ok' as const,login,password};
}
