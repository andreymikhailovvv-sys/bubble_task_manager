import {Router,type Request,type Response} from 'express';
import {Prisma} from '@prisma/client';
import {prisma} from '../db/prisma.js';
import {requireAuth} from '../middleware/auth.js';
import {asyncHandler} from '../middleware/async-handler.js';
import {permissionFields,hasWorkPermission,type WorkPermission} from '../lib/work-permissions.js';
import {workModuleEnabled} from '../lib/work-modules.js';
import {SOCIAL_VISUAL_PACKAGE,parseSocialVisual,normalizeSocialRubric,socialRubricKey,socialVisualBrand,canonicalSocialRubric,splitSocialVisual,hydrateSocialVisual,isSocialLogo,isSocialLogoScale,parseSocialFonts,parseSocialLogoLibrary,socialLogoLibrary,socialBranding,SPACE_BRAND,type SocialVisual} from '../lib/work-social-visual.js';
import {recordWorkAudit} from '../lib/work-audit.js';
import {uploadSocialData,readSocialData,removeSocialData} from '../lib/work-social-s3.js';
import {WorkS3Error} from '../lib/work-s3.js';
import {socialDate,socialWeek,socialMonth,socialAddDays,validSocialAnchor,canSocialReview,socialStatusAfterEdit,canSocialResubmit,canSubmitSocialWeek,canFinishSocialWeek,socialAccess,SOCIAL_ROLES,type SocialRole} from '../lib/work-social.js';

export const workSocialRouter=Router();
const root='/:organizationId/social';
workSocialRouter.use(root,requireAuth,(_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
class SocialError extends Error{constructor(public status:number,message:string){super(message);}}
const fail=(status:number,message:string):never=>{throw new SocialError(status,message);};
const missing=()=>fail(404,'Запись не найдена');
const conflict=()=>fail(409,'Данные изменились. Обновите контент-план.');
const string=(v:unknown,max:number,required=false,trim=true)=>{
 if(typeof v!=='string'||v.length>max||required&&!v.trim())return fail(400,'Некорректное текстовое поле');
 return trim?v.trim():v;
};
async function access(tx:Prisma.TransactionClient,req:Request,permission:WorkPermission){
 const actor=await tx.organizationMember.findUnique({where:{organizationId_userId:{organizationId:req.params.organizationId,userId:req.user!.id}},select:{...permissionFields,userId:true,user:{select:{name:true,username:true}},organization:{select:{enabledModules:true,socialVisualPackage:true,name:true}}}});
 if(!actor)return fail(404,'Организация не найдена');
 const editorial=socialAccess(actor,hasWorkPermission(actor,'social.read'));
 if(hasWorkPermission(actor,'tabs.hide.social')||!workModuleEnabled(actor.organization.enabledModules,'social')||!(permission==='social.read'?editorial.canRead:permission==='social.write'?editorial.canWrite:permission==='social.review'&&editorial.canReview))return fail(403,'Недостаточно прав на социальные сети');
 return {...actor,editorial};
}
type Actor=Awaited<ReturnType<typeof access>>;
const author=(actor:Actor)=>({authorUserId:actor.userId,authorName:actor.user.name||actor.user.username||'Сотрудник'});
const handle=(fn:(req:Request,res:Response)=>Promise<void>)=>asyncHandler(async(req,res)=>{
 try{await fn(req,res);}catch(e){
  if(e instanceof SocialError){res.status(e.status).json({error:e.message});return;}
  if(e instanceof WorkS3Error){res.status(503).json({error:'Хранилище S3 недоступно. Проверьте подключение.'});return;}
  if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034','P2025'].includes(e.code)){res.status(409).json({error:'Данные изменились. Обновите контент-план.'});return;}
  throw e;
 }
});
function referenceId(raw:Prisma.JsonValue){return raw&&typeof raw==='object'&&!Array.isArray(raw)&&typeof (raw as Record<string,unknown>).fileId==='string'?(raw as {fileId:string}).fileId:null;}
type SocialStagedFiles={planFileId?:string;visualFileId?:string};
function write(permission:WorkPermission,fn:(tx:Prisma.TransactionClient,req:Request,actor:Actor,staged:SocialStagedFiles)=>Promise<unknown>){
 return handle(async(req,res)=>{
  if(!req.is('application/json')){res.status(415).json({error:'Нужен Content-Type: application/json'});return;}
  const organizationId=req.params.organizationId,staged:SocialStagedFiles={},uploaded:string[]=[];
  const old=req.params.postId?await prisma.organizationSocialPost.findFirst({where:{organizationId,id:req.params.postId},select:{contentFileId:true,visualPhotos:true,rubric:true}}):null;
  let committed=false;
  try{
   const needsContent=(req.method==='POST'&&!req.params.postId&&req.path.endsWith('/posts'))||
    (req.method==='PATCH'&&!!req.params.postId&&!req.path.endsWith('/visual'));
   const needsVisual=req.body?.visual!==undefined&&req.body?.visual!==null;
   if(needsContent||needsVisual){
    const actor=await access(prisma,req,permission);
    if(needsVisual){
     const rubric=needsContent?string(req.body?.rubric,100,true):old?.rubric;
     if(!rubric)return fail(400,'Неизвестная рубрика');
     const visual=parseSocialVisual(req.body.visual,actor.organization.socialVisualPackage,rubric);
     if(!visual)return fail(400,'Проверьте поля и рубрику макета');
     const photoPayload=splitSocialVisual(visual).photos;
     if(photoPayload){
      const file=await uploadSocialData(organizationId,'visuals','Визуал публикации.json',photoPayload,req.user!.id);
      staged.visualFileId=file.id;uploaded.push(file.id);
     }
    }
    if(needsContent){
     const input=postInput(req.body??{});
     const file=await uploadSocialData(organizationId,'plans','Публикация '+input.postDate+'.json',input,req.user!.id);
     staged.planFileId=file.id;uploaded.push(file.id);
    }
   }
   const result=await prisma.$transaction(async tx=>fn(tx,req,await access(tx,req,permission),staged),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
   committed=true;
   if(result&&typeof result==='object'&&'post' in result){
    const returned=(result as {post?:unknown}).post;
    if(returned&&typeof returned==='object'&&'id' in returned){
     const id=(returned as {id:string}).id;
     const final=await prisma.organizationSocialPost.findFirst({where:{id,organizationId}});
     if(final){
      const media=referenceId(final.visualPhotos);
      const oldMedia=old?referenceId(old.visualPhotos):null;
      if(oldMedia&&oldMedia!==media)await removeSocialData(organizationId,oldMedia).catch(()=>{});
      if(old?.contentFileId&&old.contentFileId!==final.contentFileId)await removeSocialData(organizationId,old.contentFileId).catch(()=>{});
      res.json({...result,post:await socialPost(final)});return;
     }
    }
   }
   if(req.method==='DELETE'&&req.params.postId&&old){
    const media=referenceId(old.visualPhotos);
    if(media)await removeSocialData(organizationId,media).catch(()=>{});
    if(old.contentFileId)await removeSocialData(organizationId,old.contentFileId).catch(()=>{});
   }
   res.json(result);
  }catch(e){
   if(!committed)for(const id of uploaded)await removeSocialData(organizationId,id).catch(()=>{});
   throw e;
  }
 });
}
async function postFor(tx:Prisma.TransactionClient,req:Request){
 const post=await tx.organizationSocialPost.findFirst({where:{id:req.params.postId,organizationId:req.params.organizationId}});
 if(!post)return missing();return post;
}
async function ensurePlan(tx:Prisma.TransactionClient,organizationId:string,weekStart:string){
 return tx.organizationSocialPlan.upsert({where:{organizationId_weekStart:{organizationId,weekStart}},create:{organizationId,weekStart},update:{}});
}
async function resetPlan(tx:Prisma.TransactionClient,organizationId:string,planId:string){
 await tx.organizationSocialPlan.update({where:{organizationId_id:{organizationId,id:planId}},data:{status:'draft'}});
}
const audit=(tx:Prisma.TransactionClient,req:Request,action:'SOCIAL_PLAN_UPDATED'|'SOCIAL_POST_UPDATED'|'SOCIAL_COMMENT_UPDATED'|'SOCIAL_ROLE_UPDATED'|'SOCIAL_VISUAL_UPDATED',id:string,operation:string)=>recordWorkAudit(tx,req.params.organizationId,req.user!.id,action,id,{operation});
function postInput(input:Record<string,unknown>){
 const postDate=socialDate(input.postDate);if(!postDate)return fail(400,'Укажите корректную дату публикации');
 const postTime=string(input.postTime??'',5);
 if(postTime&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(postTime))return fail(400,'Некорректное время');
 return {postDate,postTime,title:string(input.title,200,true),body:string(input.body??'',30000,false,false),source:string(input.source??'',4000),channel:string(input.channel??'',100),rubric:normalizeSocialRubric(string(input.rubric??'',100))};
}
function storedVisual(value:SocialVisual){const {visual,photos}=splitSocialVisual(value);return {visual:visual as Prisma.InputJsonObject,visualPhotos:photos?photos as Prisma.InputJsonObject:Prisma.DbNull};}
function publicSocialPost<T extends {visual:Prisma.JsonValue;visualPhotos:Prisma.JsonValue}>(post:T){const {visualPhotos,...rest}=post;return {...rest,visual:hydrateSocialVisual(post.visual,visualPhotos)};}
async function socialVisual(post:{organizationId:string;visual:Prisma.JsonValue;visualPhotos:Prisma.JsonValue}){const ref=post.visualPhotos;if(ref&&typeof ref==='object'&&!Array.isArray(ref)&&typeof (ref as Record<string,unknown>).fileId==='string'){const payload=await readSocialData(post.organizationId,(ref as {fileId:string}).fileId);return hydrateSocialVisual(post.visual,payload);}return hydrateSocialVisual(post.visual,post.visualPhotos);}
async function socialPost<T extends {organizationId:string;visual:Prisma.JsonValue;visualPhotos:Prisma.JsonValue}>(post:T){const {visualPhotos,...rest}=post;return {...rest,visual:await socialVisual(post)};}
function visualInput(raw:unknown,actor:Actor,rubric:string,visualFileId?:string){
 if(raw===undefined)return {};
 if(raw===null)return {visual:Prisma.DbNull,visualPhotos:Prisma.DbNull};
 const visual=parseSocialVisual(raw,actor.organization.socialVisualPackage,rubric);
 if(!visual)return fail(400,'Проверьте поля и рубрику макета');
 const data=storedVisual(visual);
 return visualFileId&&data.visualPhotos!==Prisma.DbNull?{...data,visualPhotos:{fileId:visualFileId}}:data;
}
async function rememberRubric(tx:Prisma.TransactionClient,organizationId:string,rubric:string,visualPackage:string){
 if(!rubric)return '';
 if(visualPackage===SOCIAL_VISUAL_PACKAGE)rubric=canonicalSocialRubric(rubric);
 const key=socialRubricKey(rubric);
 const row=await tx.organizationSocialRubric.upsert({where:{organizationId_key:{organizationId,key}},create:{organizationId,key,name:rubric},update:{}});
 return row.name;
}
async function brandFor(organizationId:string,name:string){const row=await prisma.organization.findUniqueOrThrow({where:{id:organizationId},select:{socialVisualBranding:true}});return socialBranding(row.socialVisualBranding).brand||socialVisualBrand(name);}
async function rubricsFor(organizationId:string){return (await prisma.organizationSocialRubric.findMany({where:{organizationId},select:{name:true},orderBy:{name:'asc'},take:500})).map(row=>row.name);}
async function storedBranding(organizationId:string){
 const row=await prisma.organization.findUniqueOrThrow({where:{id:organizationId},select:{socialVisualBranding:true}});
 const saved=socialBranding(row.socialVisualBranding);
 const raw=row.socialVisualBranding&&typeof row.socialVisualBranding==='object'&&!Array.isArray(row.socialVisualBranding)?row.socialVisualBranding as Record<string,unknown>:{};
 if(typeof raw.logoFileId==='string'){
  const media=await readSocialData(organizationId,raw.logoFileId);
  const logo=media&&typeof media==='object'&&!Array.isArray(media)?(media as Record<string,unknown>).logo:undefined;
  if(isSocialLogo(logo))saved.logo=logo;
 }
 const fonts=typeof raw.fontsFileId==='string'?parseSocialFonts(await readSocialData(organizationId,raw.fontsFileId)):null;
 const logos=typeof raw.logosFileId==='string'?await readSocialData(organizationId,raw.logosFileId):[];
 return {...saved,fonts:fonts??{},logos:socialLogoLibrary(logos,saved.logo,saved.logoScale),logosVersion:typeof raw.logosFileId==='string'?raw.logosFileId:null,logoConfigured:raw.logoConfigured===true||typeof raw.logoFileId==='string'||!!saved.logo};
}
workSocialRouter.get(root+'/visual-branding',handle(async(req,res)=>{
 const actor=await access(prisma,req,'social.read');
 if(actor.organization.socialVisualPackage!==SOCIAL_VISUAL_PACKAGE)return fail(409,'Макеты не подключены');
 res.json({...await storedBranding(actor.organizationId),suggestion:socialVisualBrand(actor.organization.name)||SPACE_BRAND});
}));
workSocialRouter.patch(root+'/visual-branding',handle(async(req,res)=>{
 const actor=await access(prisma,req,'social.write');
 if(actor.organization.socialVisualPackage!==SOCIAL_VISUAL_PACKAGE)return fail(409,'Макеты не подключены');
 const row=await prisma.organization.findUniqueOrThrow({where:{id:actor.organizationId},select:{socialVisualBranding:true}}),saved=socialBranding(row.socialVisualBranding);
 const raw=row.socialVisualBranding&&typeof row.socialVisualBranding==='object'&&!Array.isArray(row.socialVisualBranding)?row.socialVisualBranding as Record<string,unknown>:{};
 const oldFileId=typeof raw.logoFileId==='string'?raw.logoFileId:null;
 const oldFontsFileId=typeof raw.fontsFileId==='string'?raw.fontsFileId:null;
 const oldLogosFileId=typeof raw.logosFileId==='string'?raw.logosFileId:null;
 let nextFileId=oldFileId,nextFontsFileId=oldFontsFileId,nextLogosFileId=oldLogosFileId;
 const logos=req.body?.logos===undefined?undefined:parseSocialLogoLibrary(req.body.logos);
 if(logos===null)return fail(400,'Некорректная библиотека логотипов (до 12 изображений)');
 if(logos!==undefined&&req.body?.logosVersion!==oldLogosFileId)return fail(409,'Библиотека логотипов изменилась. Откройте настройки заново.');
 const fonts=req.body?.fonts===undefined?undefined:parseSocialFonts(req.body.fonts);
 if(fonts===null)return fail(400,'Некорректный файл шрифта (TTF, OTF, WOFF или WOFF2, до 2 МБ)');
 if(req.body?.brand!==undefined){const brand=string(req.body.brand,60);if(/[\\r\\n\\t]/.test(brand))return fail(400,'Некорректная подпись');saved.brand=brand;}
 if(req.body?.logoScale!==undefined){if(!isSocialLogoScale(req.body.logoScale))return fail(400,'Некорректный размер логотипа');saved.logoScale=req.body.logoScale;}
 if(req.body?.logo!==undefined&&req.body.logo!==''&&!isSocialLogo(req.body.logo))return fail(400,'Некорректный логотип');
 try{
 if(req.body?.logo!==undefined){
  if(req.body.logo==='')nextFileId=null;
  else {const file=await uploadSocialData(actor.organizationId,'visuals','Логотип организации.json',{logo:req.body.logo},req.user!.id);nextFileId=file.id;}
 }
 if(fonts!==undefined){
  if(!fonts.regular&&!fonts.bold)nextFontsFileId=null;
  else nextFontsFileId=(await uploadSocialData(actor.organizationId,'visuals','Шрифты организации.json',fonts,req.user!.id)).id;
 }
 if(logos!==undefined){
  nextLogosFileId=logos.length?(await uploadSocialData(actor.organizationId,'visuals','Библиотека логотипов.json',logos,req.user!.id)).id:null;
 }
  await prisma.$transaction(async tx=>{
   // Recheck stored branding after staging S3 objects to avoid losing another editor's settings.
   const latest=await tx.organization.findUniqueOrThrow({where:{id:actor.organizationId},select:{socialVisualBranding:true}});
   if(JSON.stringify(latest.socialVisualBranding)!==JSON.stringify(row.socialVisualBranding))return fail(409,'Настройки изменились. Откройте их заново.');
   await tx.organization.update({where:{id:actor.organizationId},data:{socialVisualBranding:{brand:saved.brand,...(nextFileId?{logoFileId:nextFileId}:req.body?.logo===undefined&&saved.logo?{logo:saved.logo}:{}),...(nextLogosFileId?{logosFileId:nextLogosFileId}:{}),...((req.body?.logo!==undefined||oldFileId||raw.logoConfigured===true)?{logoConfigured:true}:{}),...(nextFontsFileId?{fontsFileId:nextFontsFileId}:{}),...(saved.logoScale!==undefined?{logoScale:saved.logoScale}:{})}}});
   await audit(tx,req,'SOCIAL_VISUAL_UPDATED',actor.organizationId,'branding');
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }catch(e){if(nextFileId&&nextFileId!==oldFileId)await removeSocialData(actor.organizationId,nextFileId).catch(()=>{});if(nextFontsFileId&&nextFontsFileId!==oldFontsFileId)await removeSocialData(actor.organizationId,nextFontsFileId).catch(()=>{});if(nextLogosFileId&&nextLogosFileId!==oldLogosFileId)await removeSocialData(actor.organizationId,nextLogosFileId).catch(()=>{});throw e;}
 if(oldFileId&&oldFileId!==nextFileId)await removeSocialData(actor.organizationId,oldFileId).catch(()=>{});
 if(oldFontsFileId&&oldFontsFileId!==nextFontsFileId)await removeSocialData(actor.organizationId,oldFontsFileId).catch(()=>{});
 if(oldLogosFileId&&oldLogosFileId!==nextLogosFileId)await removeSocialData(actor.organizationId,oldLogosFileId).catch(()=>{});
 res.json({...await storedBranding(actor.organizationId),suggestion:socialVisualBrand(actor.organization.name)||SPACE_BRAND});
}));
// Saved rubric presets are stored as S3 files. PostgreSQL retains only file references.
workSocialRouter.get(root+'/visual-template',handle(async(req,res)=>{
 const actor=await access(prisma,req,'social.read'),rubric=string(req.query.rubric,100,true);
 const row=await prisma.organization.findUniqueOrThrow({where:{id:actor.organizationId},select:{socialVisualTemplates:true}});
 const presets=row.socialVisualTemplates&&typeof row.socialVisualTemplates==='object'&&!Array.isArray(row.socialVisualTemplates)?row.socialVisualTemplates as Record<string,unknown>:{};
 const raw=presets[socialRubricKey(rubric)];
 const payload=raw&&typeof raw==='object'&&!Array.isArray(raw)&&typeof (raw as Record<string,unknown>).fileId==='string'
  ?await readSocialData(actor.organizationId,(raw as {fileId:string}).fileId):raw;
 const visual=payload&&typeof payload==='object'&&!Array.isArray(payload)?parseSocialVisual(payload,actor.organization.socialVisualPackage,rubric):null;
 res.json({rubric,visual});
}));
workSocialRouter.put(root+'/visual-template',handle(async(req,res)=>{
 const actor=await access(prisma,req,'social.write'),rubric=string(req.body?.rubric,100,true);
 const visual=parseSocialVisual(req.body?.visual,actor.organization.socialVisualPackage,rubric);
 if(!visual)return fail(400,'Некорректный шаблон рубрики');
 const uploaded=await uploadSocialData(actor.organizationId,'visuals','Шаблон '+rubric+'.json',visual,req.user!.id);
 let previous:string|undefined;
 try{
  previous=await prisma.$transaction(async tx=>{
   const row=await tx.organization.findUniqueOrThrow({where:{id:actor.organizationId},select:{socialVisualTemplates:true}});
   const presets=row.socialVisualTemplates&&typeof row.socialVisualTemplates==='object'&&!Array.isArray(row.socialVisualTemplates)?{...row.socialVisualTemplates as Record<string,unknown>}:{};
   const old=presets[socialRubricKey(rubric)] as {fileId?:string}|undefined;
   presets[socialRubricKey(rubric)]={fileId:uploaded.id};
   await tx.organization.update({where:{id:actor.organizationId},data:{socialVisualTemplates:presets as Prisma.InputJsonObject}});
   await audit(tx,req,'SOCIAL_VISUAL_UPDATED',actor.organizationId,'template_saved');
   return old?.fileId;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 }catch(e){await removeSocialData(actor.organizationId,uploaded.id).catch(()=>{});throw e;}
 if(previous&&previous!==uploaded.id)await removeSocialData(actor.organizationId,previous).catch(()=>{});
 res.json({ok:true});
}));
workSocialRouter.delete(root+'/visual-template',handle(async(req,res)=>{
 const actor=await access(prisma,req,'social.write'),rubric=string(req.body?.rubric,100,true);
 const previous=await prisma.$transaction(async tx=>{
  const row=await tx.organization.findUniqueOrThrow({where:{id:actor.organizationId},select:{socialVisualTemplates:true}});
  const presets=row.socialVisualTemplates&&typeof row.socialVisualTemplates==='object'&&!Array.isArray(row.socialVisualTemplates)?{...row.socialVisualTemplates as Record<string,unknown>}:{};
  const old=presets[socialRubricKey(rubric)] as {fileId?:string}|undefined;
  delete presets[socialRubricKey(rubric)];
  await tx.organization.update({where:{id:actor.organizationId},data:{socialVisualTemplates:presets as Prisma.InputJsonObject}});
  await audit(tx,req,'SOCIAL_VISUAL_UPDATED',actor.organizationId,'template_deleted');
  return old?.fileId;
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 if(previous)await removeSocialData(actor.organizationId,previous).catch(()=>{});
 res.json({ok:true});
}));
workSocialRouter.get(root,handle(async(req,res)=>{
 const actor=await access(prisma,req,'social.read'),organizationId=actor.organizationId;
 const range=socialMonth(req.query.month);if(!range)return fail(400,'Укажите месяц в формате ГГГГ-ММ');
 const plans=await prisma.organizationSocialPlan.findMany({where:{organizationId,weekStart:{gte:range.start,lt:range.end}},select:{id:true,weekStart:true,status:true},orderBy:{weekStart:'asc'}});
 const posts=await prisma.organizationSocialPost.findMany({where:{organizationId,postDate:{gte:range.start,lt:range.end}},select:{id:true,planId:true,postDate:true,postTime:true,title:true,status:true,channel:true,rubric:true,authorName:true,revision:true,_count:{select:{comments:true}}},orderBy:[{postDate:'asc'},{postTime:'asc'},{createdAt:'asc'}],take:2001});
 if(posts.length>2000)return fail(409,'Слишком много публикаций за период');
 res.json({plans,posts:posts.map(({_count,...post})=>({...post,commentCount:_count.comments})),rubrics:await rubricsFor(organizationId),visualPackage:actor.organization.socialVisualPackage,visualBrand:await brandFor(organizationId,actor.organization.name),...actor.editorial});
}));
workSocialRouter.get(root+'/posts/:postId',handle(async(req,res)=>{
 await access(prisma,req,'social.read');
 const post=await postFor(prisma,req);
 const comments=await prisma.organizationSocialComment.findMany({where:{organizationId:post.organizationId,postId:post.id},orderBy:[{createdAt:'asc'},{id:'asc'}],take:1000});
 res.json({post:await socialPost(post),comments});
}));
workSocialRouter.post(root+'/posts',write('social.write',async(tx,req,actor,staged)=>{
 const input=postInput(req.body??{}),organizationId=actor.organizationId,weekStart=socialWeek(input.postDate);
 const plan=await ensurePlan(tx,organizationId,weekStart);
 if(await tx.organizationSocialPost.count({where:{organizationId,planId:plan.id}})>=300)return fail(409,'Лимит 300 публикаций в неделю');
 input.rubric=await rememberRubric(tx,organizationId,input.rubric,actor.organization.socialVisualPackage);
 const post=await tx.organizationSocialPost.create({data:{organizationId,planId:plan.id,...author(actor),...input,...(staged.planFileId?{contentFileId:staged.planFileId}:{}),...visualInput(req.body?.visual,actor,input.rubric,staged.visualFileId)}});
 await resetPlan(tx,organizationId,plan.id);await audit(tx,req,'SOCIAL_POST_UPDATED',post.id,'created');return {post:publicSocialPost(post)};
}));
workSocialRouter.patch(root+'/posts/:postId',write('social.write',async(tx,req,actor,staged)=>{
 const old=await postFor(tx,req);if(old.revision!==req.body?.revision)return conflict();
 if(old.status==='published')return fail(409,'Опубликованный материал нельзя менять');
 const input=postInput(req.body??{}),plan=await ensurePlan(tx,old.organizationId,socialWeek(input.postDate));
 if(plan.id!==old.planId&&await tx.organizationSocialPost.count({where:{organizationId:old.organizationId,planId:plan.id}})>=300)return fail(409,'Лимит 300 публикаций в неделю');
 input.rubric=await rememberRubric(tx,old.organizationId,input.rubric,actor.organization.socialVisualPackage);
 const post=await tx.organizationSocialPost.update({where:{organizationId_id:{organizationId:old.organizationId,id:old.id}},data:{...input,...(staged.planFileId?{contentFileId:staged.planFileId}:{}),...visualInput(req.body?.visual,actor,input.rubric,staged.visualFileId),planId:plan.id,status:socialStatusAfterEdit(old.status),revision:{increment:1},...(old.body!==input.body?{contentRevision:{increment:1}}:{})}});
 await resetPlan(tx,old.organizationId,old.planId);
 if(plan.id!==old.planId)await resetPlan(tx,old.organizationId,plan.id);
 await audit(tx,req,'SOCIAL_POST_UPDATED',post.id,'edited');return {post:publicSocialPost(post)};
}));
workSocialRouter.delete(root+'/posts/:postId',write('social.write',async(tx,req)=>{
 const post=await postFor(tx,req);if(post.revision!==req.body?.revision)return conflict();
 if(post.status==='published')return fail(409,'Опубликованный материал нельзя удалить');
 await tx.organizationSocialPost.delete({where:{organizationId_id:{organizationId:post.organizationId,id:post.id}}});
 await resetPlan(tx,post.organizationId,post.planId);await audit(tx,req,'SOCIAL_POST_UPDATED',post.id,'deleted');return {ok:true};
}));
workSocialRouter.post(root+'/weeks/:weekStart/submit',write('social.write',async(tx,req,actor)=>{
 const weekStart=socialDate(req.params.weekStart);
 if(!weekStart||socialWeek(weekStart)!==weekStart)return fail(400,'Укажите понедельник');
 const organizationId=actor.organizationId;
 const plan=await tx.organizationSocialPlan.findUnique({where:{organizationId_weekStart:{organizationId,weekStart}}});
 if(!plan)return missing();
 if(actor.editorial.role!=='author'&&!actor.editorial.canManageRoles)return fail(403,'Неделю отправляет автор');
 const posts=await tx.organizationSocialPost.findMany({where:{organizationId,planId:plan.id},select:{status:true,body:true}});
 if(!canSubmitSocialWeek(posts.map(p=>p.status),plan.status))return fail(409,'Нет новых публикаций для проверки');
 await tx.organizationSocialPost.updateMany({where:{organizationId,planId:plan.id,status:'draft'},data:{status:'in_review',revision:{increment:1}}});
 await tx.organizationSocialPlan.update({where:{id:plan.id},data:{status:'ready_for_review'}});
 await audit(tx,req,'SOCIAL_PLAN_UPDATED',plan.id,'submitted');return {ok:true};
}));
workSocialRouter.post(root+'/posts/:postId/review',write('social.review',async(tx,req)=>{
 const old=await postFor(tx,req);if(old.revision!==req.body?.revision)return conflict();
 const status=string(req.body?.status,30,true);
 if(!canSocialReview(old.status,status))return fail(409,'Недопустимый переход статуса');
 const post=await tx.organizationSocialPost.update({where:{organizationId_id:{organizationId:old.organizationId,id:old.id}},data:{status,revision:{increment:1}}});
 await tx.organizationSocialPlan.updateMany({where:{organizationId:old.organizationId,id:old.planId,status:'reviewed'},data:{status:'draft'}});
 await audit(tx,req,'SOCIAL_POST_UPDATED',post.id,status);return {post:publicSocialPost(post)};
}));
workSocialRouter.post(root+'/weeks/:weekStart/review',write('social.review',async(tx,req,actor)=>{
 const weekStart=socialDate(req.params.weekStart);
 if(!weekStart||socialWeek(weekStart)!==weekStart)return fail(400,'Укажите понедельник');
 const plan=await tx.organizationSocialPlan.findUnique({where:{organizationId_weekStart:{organizationId:actor.organizationId,weekStart}}});
 if(!plan)return missing();
 const posts=await tx.organizationSocialPost.findMany({where:{organizationId:actor.organizationId,planId:plan.id},select:{status:true}});
 if(!canFinishSocialWeek(posts.map(p=>p.status),plan.status))return fail(409,'Сначала проверьте все материалы недели');
 await tx.organizationSocialPlan.update({where:{id:plan.id},data:{status:'reviewed'}});
 await audit(tx,req,'SOCIAL_PLAN_UPDATED',plan.id,'reviewed');return {ok:true};
}));
workSocialRouter.post(root+'/posts/:postId/comments',write('social.write',async(tx,req,actor)=>{
 const post=await postFor(tx,req),input=req.body??{};
 const text=string(input.text,4000,true);
 if(await tx.organizationSocialComment.count({where:{organizationId:post.organizationId,postId:post.id}})>=1000)return fail(409,'Лимит комментариев');
 let parentId:string|null=null,selectedText='',selectionStart:number|null=null,selectionEnd:number|null=null,contentRevision=post.contentRevision;
 if(input.parentId){
  parentId=string(input.parentId,128,true);
  const parent=await tx.organizationSocialComment.findFirst({where:{organizationId:post.organizationId,postId:post.id,id:parentId}});
  if(!parent)return missing();
  // Replies stay in a single thread, even when replying to another reply.
  parentId=parent.parentId||parent.id;selectedText=parent.selectedText;selectionStart=parent.selectionStart;selectionEnd=parent.selectionEnd;contentRevision=parent.contentRevision;
 }else if(input.selectedText||input.selectionStart!=null||input.selectionEnd!=null){
  if(input.contentRevision!==post.contentRevision)return conflict();
  if(!validSocialAnchor(post.body,input.selectionStart,input.selectionEnd,input.selectedText))return fail(400,'Выделенный фрагмент изменился');
  selectedText=input.selectedText;selectionStart=input.selectionStart;selectionEnd=input.selectionEnd;
 }
 const comment=await tx.organizationSocialComment.create({data:{organizationId:post.organizationId,postId:post.id,...author(actor),text,parentId,selectedText,selectionStart,selectionEnd,contentRevision}});
 await audit(tx,req,'SOCIAL_COMMENT_UPDATED',comment.id,'created');return {comment};
}));
workSocialRouter.delete(root+'/posts/:postId/comments/:commentId',write('social.write',async(tx,req,actor)=>{
 const post=await postFor(tx,req);
 const comment=await tx.organizationSocialComment.findFirst({where:{organizationId:post.organizationId,postId:post.id,id:req.params.commentId}});
 if(!comment)return missing();
 if(comment.authorUserId!==actor.userId&&!actor.editorial.canReview)return fail(403,'Недостаточно прав');
 if(await tx.organizationSocialComment.count({where:{organizationId:post.organizationId,postId:post.id,parentId:comment.id}}))return fail(409,'Нельзя удалить комментарий с ответами');
 await tx.organizationSocialComment.delete({where:{id:comment.id}});
 await audit(tx,req,'SOCIAL_COMMENT_UPDATED',comment.id,'deleted');return {ok:true};
}));

workSocialRouter.get(root+'/weeks/:weekStart',handle(async(req,res)=>{
 const actor=await access(prisma,req,'social.read'),organizationId=actor.organizationId;
 const weekStart=socialDate(req.params.weekStart);
 if(!weekStart||socialWeek(weekStart)!==weekStart)return fail(400,'Укажите понедельник');
 const [plan,posts]=await Promise.all([
  prisma.organizationSocialPlan.findUnique({where:{organizationId_weekStart:{organizationId,weekStart}},select:{id:true,weekStart:true,status:true}}),
  prisma.organizationSocialPost.findMany({where:{organizationId,postDate:{gte:weekStart,lt:socialAddDays(weekStart,7)}},select:{id:true,organizationId:true,planId:true,authorUserId:true,authorName:true,postDate:true,postTime:true,title:true,body:true,source:true,channel:true,rubric:true,visual:true,status:true,revision:true,contentRevision:true,createdAt:true,updatedAt:true,_count:{select:{comments:true}}},orderBy:[{postDate:'asc'},{postTime:'asc'},{createdAt:'asc'}],take:301})
 ]);
 if(posts.length>300)return fail(409,'Слишком много публикаций за неделю');
 res.json({plan,posts:posts.map(({_count,...post})=>({...post,commentCount:_count.comments})),rubrics:await rubricsFor(organizationId),visualPackage:actor.organization.socialVisualPackage,visualBrand:await brandFor(organizationId,actor.organization.name),...actor.editorial});
}));
workSocialRouter.get(root+'/team',handle(async(req,res)=>{
 const actor=await access(prisma,req,'social.read');
 if(!actor.editorial.canManageRoles)return fail(403,'Роли назначает только владелец организации');
 const rows=await prisma.organizationMember.findMany({where:{organizationId:actor.organizationId},select:{id:true,role:true,socialRole:true,user:{select:{name:true,username:true}}},orderBy:{createdAt:'asc'}});
 res.json({members:rows.map(row=>({id:row.id,name:row.user.name||row.user.username||'Сотрудник',isOwner:row.role==='OWNER',role:row.role==='OWNER'?'editor':row.socialRole}))});
}));
workSocialRouter.patch(root+'/team/:memberId',write('social.read',async(tx,req,actor)=>{
 if(!actor.editorial.canManageRoles)return fail(403,'Роли назначает только владелец организации');
 const role=req.body?.role;
 if(typeof role!=='string'||!SOCIAL_ROLES.includes(role as SocialRole))return fail(400,'Некорректная роль');
 const target=await tx.organizationMember.findFirst({where:{id:req.params.memberId,organizationId:actor.organizationId},select:{id:true,role:true}});
 if(!target)return missing();
 if(target.role==='OWNER')return fail(409,'Владелец всегда имеет права редактора');
 await tx.organizationMember.update({where:{id:target.id},data:{socialRole:role}});
 await audit(tx,req,'SOCIAL_ROLE_UPDATED',target.id,role);
 return {ok:true};
}));
workSocialRouter.post(root+'/posts/:postId/submit',write('social.write',async(tx,req,actor)=>{
 if(actor.editorial.role!=='author')return fail(403,'На повторную проверку отправляет автор');
 const old=await postFor(tx,req);
 if(old.revision!==req.body?.revision)return conflict();
 if(!canSocialResubmit(old.status))return fail(409,'Повторная проверка доступна только для поста на доработке');
 const post=await tx.organizationSocialPost.update({where:{organizationId_id:{organizationId:old.organizationId,id:old.id}},data:{status:'in_review',revision:{increment:1}}});
 await tx.organizationSocialPlan.update({where:{id:old.planId},data:{status:'ready_for_review'}});
 await audit(tx,req,'SOCIAL_POST_UPDATED',post.id,'resubmitted');return {post:publicSocialPost(post)};
}));

workSocialRouter.patch(root+'/visual-package',write('social.read',async(tx,req,actor)=>{
 if(!actor.editorial.canManageRoles)return fail(403,'Пакет шаблонов подключает только владелец');
 const value=req.body?.visualPackage;
 if(value!==''&&value!==SOCIAL_VISUAL_PACKAGE)return fail(400,'Неизвестный пакет шаблонов');
 await tx.organization.update({where:{id:actor.organizationId},data:{socialVisualPackage:value}});
 await audit(tx,req,'SOCIAL_VISUAL_UPDATED',actor.organizationId,value?'package_enabled':'package_disabled');
 return {visualPackage:value};
}));
workSocialRouter.patch(root+'/posts/:postId/visual',write('social.write',async(tx,req,actor,staged)=>{
 const old=await postFor(tx,req);
 if(old.revision!==req.body?.revision)return conflict();
 if(old.status==='published')return fail(409,'Опубликованный материал нельзя менять');
 const visual=parseSocialVisual(req.body?.visual,actor.organization.socialVisualPackage,old.rubric);
 if(!visual)return fail(400,'Проверьте поля и подключение шаблона');
 const post=await tx.organizationSocialPost.update({where:{organizationId_id:{organizationId:old.organizationId,id:old.id}},data:{...visualInput(req.body?.visual,actor,old.rubric,staged.visualFileId),revision:{increment:1}}});
 await audit(tx,req,'SOCIAL_VISUAL_UPDATED',post.id,'saved');
 return {post:publicSocialPost(post)};
}));
