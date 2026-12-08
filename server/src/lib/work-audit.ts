import type {Prisma} from '@prisma/client';
export type WorkAuditAction = 'ORGANIZATION_CREATED'|'ORGANIZATION_RENAMED'|'DEPARTMENT_CREATED'|'DEPARTMENT_RENAMED'|'DEPARTMENT_DELETED'|'MEMBER_UPDATED'|'MEMBER_REMOVED'|'MEMBER_JOINED'|'INVITATION_CREATED'|'INVITATION_REVOKED'|'ACCOUNT_REMOVED'|'MODULES_UPDATED'|'TABS_UPDATED'|'ROLE_CREATED'|'ROLE_UPDATED'|'ROLE_ARCHIVED'|'DICTIONARY_UPDATED'|'DICTIONARY_ITEM_UPDATED'|'FIELD_UPDATED'|'CATALOG_TEMPLATE_APPLIED'|'SCHEDULE_RESOURCE_UPDATED'|'SCHEDULE_CREATED'|'SCHEDULE_UPDATED'|'SCHEDULE_CANCELLED'|'SCHEDULE_MOVED'|'SHIFT_UPDATED'|'CUSTOMER_UPDATED'|'SHEET_UPDATED'|'SCHEDULE_LINK_UPDATED'|'STORAGE_UPDATED'|'MEMBER_CREDENTIALS_CHANGED'|'SOCIAL_PLAN_UPDATED'|'SOCIAL_POST_UPDATED'|'SOCIAL_COMMENT_UPDATED';
/** No raw tokens, passwords, emails or personal task content. Audit lives with the tenant. */
export async function recordWorkAudit(tx:Prisma.TransactionClient, organizationId:string,actorUserId:string,action:WorkAuditAction,targetId?:string,details?:Prisma.InputJsonObject){
 await tx.organizationAuditEvent.create({data:{organizationId,actorUserId,action,targetId,details}});
}
