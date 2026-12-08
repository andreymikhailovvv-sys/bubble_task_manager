export const SOCIAL_REVIEW_RESULTS=['approved','needs_fixes','rejected'] as const;
export type SocialReviewResult=typeof SOCIAL_REVIEW_RESULTS[number];
export const SOCIAL_POST_STATUSES=['draft','in_review',...SOCIAL_REVIEW_RESULTS,'published'] as const;
export function socialDate(value:unknown):string|null{
 if(typeof value!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(value))return null;
 const date=new Date(value+'T00:00:00Z');
 return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value?value:null;
}
export function socialAddDays(value:string,days:number){
 const date=new Date(value+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+days);
 return date.toISOString().slice(0,10);
}
export function socialWeek(value:string){
 const date=new Date(value+'T00:00:00Z');return socialAddDays(value,-((date.getUTCDay()+6)%7));
}
export function socialMonth(value:unknown){
 if(typeof value!=='string'||!/^20\d{2}-\d{2}$/.test(value))return null;
 const first=socialDate(value+'-01');if(!first)return null;
 const next=new Date(first+'T00:00:00Z');next.setUTCMonth(next.getUTCMonth()+1);
 const end=next.toISOString().slice(0,10);
 return {start:socialWeek(first),end:socialAddDays(socialWeek(socialAddDays(end,-1)),7)};
}
export function validSocialAnchor(body:string,start:unknown,end:unknown,quote:unknown){
 return typeof start==='number'&&typeof end==='number'&&Number.isInteger(start)&&Number.isInteger(end)&&start>=0&&end>start&&end<=body.length&&typeof quote==='string'&&quote.trim().length>0&&quote.length<=4000&&body.slice(start,end)===quote;
}
export function canSocialReview(from:string,to:string){
 return (from!=='published'&&SOCIAL_POST_STATUSES.includes(from as typeof SOCIAL_POST_STATUSES[number])&&SOCIAL_REVIEW_RESULTS.includes(to as SocialReviewResult));
}

export const SOCIAL_ROLES=['viewer','author','editor'] as const;
export type SocialRole=typeof SOCIAL_ROLES[number];
export function socialRoleFor(subject:{role:string;socialRole?:string|null}):SocialRole{
 if(subject.role==='OWNER')return 'editor';
 return subject.socialRole==='author'||subject.socialRole==='editor'?subject.socialRole:'viewer';
}
export function socialAccess(subject:{role:string;socialRole?:string|null},legacyRead:boolean){
 const role=socialRoleFor(subject);
 return {role,canRead:legacyRead||role!=='viewer',canWrite:role!=='viewer',canReview:role==='editor',canManageRoles:subject.role==='OWNER'};
}

export function socialStatusAfterEdit(status:string){return status==='needs_fixes'?'needs_fixes':'draft';}
export function canSocialResubmit(status:string){return status==='needs_fixes';}

export function canSubmitSocialWeek(statuses:readonly string[],planStatus:string){return statuses.includes('draft')||(planStatus!=='ready_for_review'&&statuses.includes('in_review'));}
export function canFinishSocialWeek(statuses:readonly string[],planStatus:string){return planStatus!=='reviewed'&&statuses.length>0&&statuses.every(s=>s==='published'||SOCIAL_REVIEW_RESULTS.includes(s as SocialReviewResult));}
