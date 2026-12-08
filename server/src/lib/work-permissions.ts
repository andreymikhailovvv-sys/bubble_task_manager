import type {OrganizationRole} from '@prisma/client';
export const WORK_PERMISSIONS=['projects.read','projects.own.write','projects.manage','ai.use','catalog.manage','tabs.manage','schedule.read','schedule.manage','storage.read','storage.manage','social.read','social.write','social.review','tabs.hide.projects','tabs.hide.team','tabs.hide.schedule','tabs.hide.storage','tabs.hide.social','tabs.hide.ai'] as const;
export type WorkPermission=typeof WORK_PERMISSIONS[number];
export const BUILTIN_PERMISSIONS:Record<OrganizationRole,readonly WorkPermission[]>={
 OWNER:WORK_PERMISSIONS.filter(k=>!k.startsWith('tabs.hide.')),ADMIN:WORK_PERMISSIONS.filter(k=>!k.startsWith('tabs.hide.')),MANAGER:WORK_PERMISSIONS.filter(k=>!k.startsWith('tabs.hide.')),
 MEMBER:['projects.read','projects.own.write','ai.use','schedule.read','social.read','social.write'],
 VIEWER:['projects.read','schedule.read','social.read']
};
export type CustomRoleRef={id:string;organizationId:string;name:string;permissions:string[];archivedAt:Date|null};
export type PermissionSubject={role:OrganizationRole;organizationId:string;customRoleId?:string|null;customRole?:CustomRoleRef|null;socialRole?:string};
export const customRoleFields={id:true,organizationId:true,name:true,permissions:true,archivedAt:true} as const;
export const permissionFields={organizationId:true,role:true,socialRole:true,customRoleId:true,customRole:{select:customRoleFields}} as const;
export function parseWorkPermissions(input:unknown):WorkPermission[]|null{
 if(!Array.isArray(input)||input.length>WORK_PERMISSIONS.length||input.some(k=>typeof k!=='string'||!WORK_PERMISSIONS.includes(k as WorkPermission))||new Set(input).size!==input.length)return null;
 const keys=WORK_PERMISSIONS.filter(k=>input.includes(k));
 if((keys.includes('projects.own.write')||keys.includes('projects.manage'))&&!keys.includes('projects.read'))return null;
 if(keys.includes('schedule.manage')&&!keys.includes('schedule.read'))return null;
 if(keys.includes('storage.manage')&&!keys.includes('storage.read'))return null;
 if((keys.includes('social.write')||keys.includes('social.review'))&&!keys.includes('social.read'))return null;
 if(keys.includes('social.review')&&!keys.includes('social.write'))return null;
 return keys;
}
export function effectiveWorkPermissions(subject:PermissionSubject):readonly WorkPermission[]{
 if(!subject.customRoleId)return BUILTIN_PERMISSIONS[subject.role]??[];
 const custom=subject.customRole;
 if(subject.role!=='VIEWER'||!custom||custom.id!==subject.customRoleId||custom.organizationId!==subject.organizationId||custom.archivedAt)return [];
 const keys=parseWorkPermissions(custom.permissions)??[];
 return keys.filter(k=>!(['projects','schedule','storage','social','ai'] as const).some(tab=>keys.includes(('tabs.hide.'+tab) as WorkPermission)&&k.startsWith(tab+'.')));
}
export function hasWorkPermission(subject:PermissionSubject,key:WorkPermission){return effectiveWorkPermissions(subject).includes(key);}
export function canManageCustomRoles(subject:PermissionSubject){return !subject.customRoleId&&['OWNER','ADMIN','MANAGER'].includes(subject.role);}
export function canGrantWorkRole(subject:PermissionSubject,role:OrganizationRole,customRoleId?:string|null){
 if(!canManageCustomRoles(subject))return false;
 if(customRoleId)return role==='VIEWER';
 if(role==='OWNER'||role==='ADMIN')return subject.role==='OWNER';
 if(role==='MANAGER')return subject.role==='OWNER'||subject.role==='ADMIN';
 return role==='MEMBER'||role==='VIEWER';
}
export function canChangeCustomMembership(subject:PermissionSubject,target:PermissionSubject){
 return canManageCustomRoles(subject)&&(subject.role==='OWNER'||(!['OWNER','ADMIN','MANAGER'].includes(target.role)||subject.role==='ADMIN'&&target.role==='MANAGER'));
}
/** Existing algorithms use bounded capability profiles. Never use projected roles for company administration or ownership. */
export function projectAccessRole(subject:PermissionSubject):OrganizationRole{
 if(!subject.customRoleId)return subject.role;
 if(hasWorkPermission(subject,'projects.manage'))return 'MANAGER';
 if(hasWorkPermission(subject,'projects.own.write'))return 'MEMBER';
 return 'VIEWER';
}
export function aiAccessRole(subject:PermissionSubject):OrganizationRole{
 if(!subject.customRoleId)return subject.role;
 if(hasWorkPermission(subject,'ai.use')&&hasWorkPermission(subject,'projects.manage'))return 'MANAGER';
 return hasWorkPermission(subject,'ai.use')?'MEMBER':'VIEWER';
}
export function publicWorkAccess(subject:PermissionSubject){
 return {socialRole:subject.role==='OWNER'?'editor':subject.socialRole??'viewer',customRoleId:subject.customRoleId??null,roleName:subject.customRole?.name??null,permissions:[...effectiveWorkPermissions(subject)],projectRole:projectAccessRole(subject),aiRole:aiAccessRole(subject)};
}
