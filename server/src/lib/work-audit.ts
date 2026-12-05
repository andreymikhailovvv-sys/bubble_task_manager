import type {Prisma} from '@prisma/client';
export type WorkAuditAction = 'ORGANIZATION_CREATED'|'ORGANIZATION_RENAMED'|'DEPARTMENT_CREATED'|'DEPARTMENT_RENAMED'|'DEPARTMENT_DELETED'|'MEMBER_UPDATED'|'MEMBER_REMOVED'|'MEMBER_JOINED'|'INVITATION_CREATED'|'INVITATION_REVOKED'|'ACCOUNT_REMOVED'|'MODULES_UPDATED'|'TABS_UPDATED';
/** No raw tokens, passwords, emails or personal task content. Audit lives with the tenant. */
export async function recordWorkAudit(tx:Prisma.TransactionClient, organizationId:string,actorUserId:string,action:WorkAuditAction,targetId?:string,details?:Prisma.InputJsonObject){
 await tx.organizationAuditEvent.create({data:{organizationId,actorUserId,action,targetId,details}});
}
