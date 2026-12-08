export const SOCIAL_VISUAL_PACKAGE='space-v1';
export const SPACE_NUMBER_TEMPLATE='space-number-v1';
export const SPACE_THREE_TEMPLATE='space-three-v1';
export const SPACE_RUBRIC='Космос в цифрах';
export const THREE_RUBRIC='Три детали';
export const DETAILS_RUBRIC='Интересные детали';
export const THEN_NOW_RUBRIC='Тогда/сейчас';
export const DETAILS_TEMPLATE='space-details-v1';
export const THEN_NOW_TEMPLATE='space-then-now-v1';
export const MAX_VISUAL_PHOTO_LENGTH=600000;
export function normalizeSocialRubric(value:string){return value.trim().replace(/\s+/gu,' ').normalize('NFC');}
export function socialRubricKey(value:string){return normalizeSocialRubric(value).toLocaleLowerCase('ru-RU');}
export function socialVisualBrand(organizationName:string){
 return socialRubricKey(organizationName)==='вднх'?'Центр «Космонавтика и авиация»':'';
}
export function canonicalSocialRubric(rubric:string){return socialRubricKey(rubric)===socialRubricKey(THREE_RUBRIC)?DETAILS_RUBRIC:normalizeSocialRubric(rubric);}
export function socialTemplateFor(rubric:string){const key=socialRubricKey(canonicalSocialRubric(rubric));return key===socialRubricKey(SPACE_RUBRIC)?SPACE_NUMBER_TEMPLATE:key===socialRubricKey(DETAILS_RUBRIC)?DETAILS_TEMPLATE:key===socialRubricKey(THEN_NOW_RUBRIC)?THEN_NOW_TEMPLATE:null;}
type CommonVisual={brand:string;season:'normal'|'winter'};
export type SpaceNumberVisual=CommonVisual&{template:typeof SPACE_NUMBER_TEMPLATE;value:string;unit:string;caption:string};
export type SpaceThreeVisual=CommonVisual&{template:typeof SPACE_THREE_TEMPLATE;title:string;detail1:string;detail2:string;detail3:string};
export type SocialPhotoCrop={zoom:number;x:number;y:number};
export type SocialMarkerStyle='dark'|'light';
export type SocialPhotoDetail={x:number;y:number;name:string;caption:string};
export type SpaceDetailsVisual=CommonVisual&{template:typeof DETAILS_TEMPLATE;photo:string;details:SocialPhotoDetail[];crop?:SocialPhotoCrop;markerStyle?:SocialMarkerStyle};
export type SpaceThenNowVisual=CommonVisual&{template:typeof THEN_NOW_TEMPLATE;thenPhoto:string;nowPhoto:string;thenCrop?:SocialPhotoCrop;nowCrop?:SocialPhotoCrop;thenTitle:string;nowTitle:string;thenCaption:string;nowCaption:string;changed:string;benefit:string};
export type SocialVisual=SpaceNumberVisual|SpaceThreeVisual|SpaceDetailsVisual|SpaceThenNowVisual;
export function isSocialPhoto(value:unknown):value is string{
 if(typeof value!=='string'||value.length>MAX_VISUAL_PHOTO_LENGTH||!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(value))return false;
 const encoded=value.slice(23);if(encoded.length%4!==0)return false;
 const bytes=Buffer.from(encoded,'base64');return bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes[bytes.length-2]===255&&bytes[bytes.length-1]===217&&bytes.toString('base64')===encoded;
}
export function parseSocialPhotoCrop(value:unknown):SocialPhotoCrop|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const {zoom,x,y}=value as Record<string,unknown>;
 if(typeof zoom!=='number'||typeof x!=='number'||typeof y!=='number'||!Number.isFinite(zoom)||!Number.isFinite(x)||!Number.isFinite(y)||zoom<1||zoom>2.5||x<0||x>1||y<0||y>1)return null;
 return {zoom,x,y};
}
export function parseSocialVisual(input:unknown,visualPackage:string,rubric?:string):SocialVisual|null{
 if(visualPackage!==SOCIAL_VISUAL_PACKAGE||!input||typeof input!=='object'||Array.isArray(input))return null;
 const v=input as Record<string,unknown>;
 if(rubric!==undefined&&socialTemplateFor(rubric)!==v.template)return null;
 const season=v.season===undefined?'normal':v.season;
 if(season!=='normal'&&season!=='winter')return null;
 const field=(key:string,max:number,required=false)=>{
  const raw=v[key];if(typeof raw!=='string'||raw.length>max||/[\r\n\t]/.test(raw)||required&&!raw.trim())return null;
  return raw.trim();
 };
 const brand=field('brand',60);
 if(brand===null)return null;
 if(v.template===SPACE_NUMBER_TEMPLATE){
  const value=field('value',14,true),unit=field('unit',48),caption=field('caption',160,true);
  if(value===null||unit===null||caption===null||!/^[-+−≈~]?\s*\d[\d ,.]*$/.test(value))return null;
  return {template:SPACE_NUMBER_TEMPLATE,value,unit,caption,brand,season};
 }
 if(v.template===DETAILS_TEMPLATE){
  if(!isSocialPhoto(v.photo)||!Array.isArray(v.details)||v.details.length<1||v.details.length>5)return null;
  const details:SocialPhotoDetail[]=[];
  for(const item of v.details){
   if(!item||typeof item!=='object'||Array.isArray(item))return null;
   const {x,y,name,caption}=item as Record<string,unknown>;
   if(typeof x!=='number'||typeof y!=='number'||!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>1||y<0||y>1||typeof name!=='string'||!name.trim()||name.length>60||/[\r\n\t]/.test(name)||typeof caption!=='string'||caption.length>90||/[\r\n\t]/.test(caption)||v.details.length>3&&caption.trim())return null;
   details.push({x,y,name:name.trim(),caption:caption.trim()});
  }
  const crop=v.crop===undefined?undefined:parseSocialPhotoCrop(v.crop),markerStyle=v.markerStyle;
  if(crop===null||markerStyle!==undefined&&markerStyle!=='light'&&markerStyle!=='dark')return null;
  return {template:DETAILS_TEMPLATE,photo:v.photo,details,brand,season,...(crop?{crop}:{}),...(markerStyle?{markerStyle}:{})};
 }
 if(v.template===THEN_NOW_TEMPLATE){
  const thenTitle=field('thenTitle',60,true),nowTitle=field('nowTitle',60,true),thenCaption=field('thenCaption',100),nowCaption=field('nowCaption',100),changed=field('changed',150,true),benefit=field('benefit',150,true);
  if(!isSocialPhoto(v.thenPhoto)||!isSocialPhoto(v.nowPhoto)||thenTitle===null||nowTitle===null||thenCaption===null||nowCaption===null||changed===null||benefit===null)return null;
  const thenCrop=v.thenCrop===undefined?undefined:parseSocialPhotoCrop(v.thenCrop),nowCrop=v.nowCrop===undefined?undefined:parseSocialPhotoCrop(v.nowCrop);
  if(thenCrop===null||nowCrop===null)return null;
  return {template:THEN_NOW_TEMPLATE,thenPhoto:v.thenPhoto,nowPhoto:v.nowPhoto,thenTitle,nowTitle,thenCaption,nowCaption,changed,benefit,brand,season,...(thenCrop?{thenCrop}:{}),...(nowCrop?{nowCrop}:{})};
 }
 if(v.template===SPACE_THREE_TEMPLATE){
  const title=field('title',90,true),detail1=field('detail1',130,true),detail2=field('detail2',130,true),detail3=field('detail3',130,true);
  if(title===null||detail1===null||detail2===null||detail3===null)return null;
  return {template:SPACE_THREE_TEMPLATE,title,detail1,detail2,detail3,brand,season};
 }
 return null;
}

/** Image payloads are separated from layout data so the weekly list stays small. */
export function splitSocialVisual(visual:SocialVisual){
 if(visual.template===DETAILS_TEMPLATE)return {visual:{...visual,photo:''},photos:{photo:visual.photo}};
 if(visual.template===THEN_NOW_TEMPLATE)return {visual:{...visual,thenPhoto:'',nowPhoto:''},photos:{thenPhoto:visual.thenPhoto,nowPhoto:visual.nowPhoto}};
 return {visual,photos:null};
}
export function hydrateSocialVisual(visual:unknown,photos:unknown){
 if(!visual||typeof visual!=='object'||Array.isArray(visual)||!photos||typeof photos!=='object'||Array.isArray(photos))return visual;
 const v=visual as Record<string,unknown>,p=photos as Record<string,unknown>;
 if(v.template===DETAILS_TEMPLATE)return {...v,photo:typeof p.photo==='string'?p.photo:''};
 if(v.template===THEN_NOW_TEMPLATE)return {...v,thenPhoto:typeof p.thenPhoto==='string'?p.thenPhoto:'',nowPhoto:typeof p.nowPhoto==='string'?p.nowPhoto:''};
 return visual;
}
