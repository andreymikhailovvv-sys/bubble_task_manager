export const SOCIAL_VISUAL_PACKAGE='space-v1';
export const SPACE_NUMBER_TEMPLATE='space-number-v1';
export const SPACE_THREE_TEMPLATE='space-three-v1';
export const SPACE_RUBRIC='Космос в цифрах';
export const THREE_RUBRIC='Три детали';
export const DETAILS_RUBRIC='Интересные детали';
export const THEN_NOW_RUBRIC='Тогда/сейчас';
export const DETAILS_TEMPLATE='space-details-v1';
export const THEN_NOW_TEMPLATE='space-then-now-v1';
export const ARCHIVE_TEMPLATE='space-archive-v1';
export const ARCHIVE_RUBRIC='Архивный кадр';
export const PASSPORT_TEMPLATE='space-passport-v1';
export const BIRTHDAY_TEMPLATE='space-birthday-v1';
export const BIRTHDAY_RUBRIC='День рождения';
export const PASSPORT_RUBRIC='Паспорт экспоната';
export const QUESTION_TEMPLATE='space-question-v1';
export const UNIVERSAL_TEMPLATE='space-universal-v1';
export const GUESS_TEMPLATE='space-guess-v1';
export const GUESS_RUBRIC='Угадай по детали';
export const GUESS_ICONS=['rocket','ship','station','suit','satellite','engine','rover','telescope','capsule','antenna','planet','moon','astronaut','module','shuttle','probe','dish','solar','orbit','meteor','none'] as const;
export const PASSPORT_ICONS=['calendar','weight','ruler','rocket','globe','clock','gauge','user','star','info'] as const;
export const MAX_VISUAL_PHOTO_LENGTH=600000;
export function normalizeSocialRubric(value:string){return value.trim().replace(/\s+/gu,' ').normalize('NFC');}
export function socialRubricKey(value:string){return normalizeSocialRubric(value).toLocaleLowerCase('ru-RU');}
export function socialVisualBrand(organizationName:string){
 return /(?:^|[^\p{L}\p{N}])вднх(?:$|[^\p{L}\p{N}])/u.test(socialRubricKey(organizationName))?'Центр «Космонавтика и авиация»':'';
}
export function canonicalSocialRubric(rubric:string){return socialRubricKey(rubric)===socialRubricKey(THREE_RUBRIC)?DETAILS_RUBRIC:normalizeSocialRubric(rubric);}
export function socialTemplateFor(rubric:string){const key=socialRubricKey(canonicalSocialRubric(rubric));return key===socialRubricKey(SPACE_RUBRIC)?SPACE_NUMBER_TEMPLATE:key===socialRubricKey(DETAILS_RUBRIC)?DETAILS_TEMPLATE:key===socialRubricKey(THEN_NOW_RUBRIC)?THEN_NOW_TEMPLATE:key===socialRubricKey(ARCHIVE_RUBRIC)?ARCHIVE_TEMPLATE:key===socialRubricKey(PASSPORT_RUBRIC)?PASSPORT_TEMPLATE:key===socialRubricKey(BIRTHDAY_RUBRIC)?BIRTHDAY_TEMPLATE:key===socialRubricKey(GUESS_RUBRIC)?GUESS_TEMPLATE:key==='вопрос от посетителя'?QUESTION_TEMPLATE:key==='универсальная'?UNIVERSAL_TEMPLATE:null;}
export const SPACE_BRAND='Центр «Космонавтика и авиация»';
export const MAX_VISUAL_LOGO_LENGTH=160000;
export function isSocialLogo(value:unknown):value is string{
 if(typeof value!=='string'||value.length>MAX_VISUAL_LOGO_LENGTH||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))return false;
 const encoded=value.slice(22),bytes=Buffer.from(encoded,'base64');
 if(bytes.length<45||bytes.toString('base64')!==encoded||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||bytes.readUInt32BE(8)!==13||bytes.toString('ascii',12,16)!=='IHDR'||bytes.toString('ascii',bytes.length-8,bytes.length-4)!=='IEND')return false;
 const w=bytes.readUInt32BE(16),h=bytes.readUInt32BE(20);return w>0&&h>0&&w<=512&&h<=512;
}
export function isSocialLogoScale(value:unknown):value is number{return typeof value==='number'&&Number.isInteger(value)&&value>=50&&value<=155;}
export const MAX_SOCIAL_LOGOS=12;
export type SocialSavedLogo={id:string;name:string;logo:string;scale:number};
export function parseSocialLogoLibrary(raw:unknown):SocialSavedLogo[]|null{
 if(!Array.isArray(raw)||raw.length>MAX_SOCIAL_LOGOS)return null;
 const result:SocialSavedLogo[]=[],ids=new Set<string>(),images=new Set<string>();
 for(const item of raw){
  if(!item||typeof item!=='object'||Array.isArray(item))return null;
  const {id,name,logo,scale}=item as Record<string,unknown>;
  if(typeof id!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(id)||ids.has(id)||typeof name!=='string'||!name.trim()||name.trim().length>80||/[\r\n\t]/.test(name)||!isSocialLogo(logo)||images.has(logo)||!isSocialLogoScale(scale))return null;
  ids.add(id);images.add(logo);result.push({id,name:name.trim(),logo,scale});
 }
 return result;
}
// Make the previous single organization logo available in the library without a migration.
export function socialLogoLibrary(raw:unknown,defaultLogo:string,defaultScale=120){
 const logos=parseSocialLogoLibrary(raw)??[];
 if(isSocialLogo(defaultLogo)&&!logos.some(item=>item.logo===defaultLogo)&&logos.length<MAX_SOCIAL_LOGOS){
  let id='legacy-default';while(logos.some(item=>item.id===id))id+='-1';
  logos.unshift({id,name:'Основной логотип',logo:defaultLogo,scale:defaultScale});
 }
 return logos;
}
export function socialBranding(raw:unknown){const v=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw as Record<string,unknown>:{};return {brand:typeof v.brand==='string'&&v.brand.length<=60?v.brand:'',logo:isSocialLogo(v.logo)?v.logo:'',...(isSocialLogoScale(v.logoScale)?{logoScale:v.logoScale}:{})};}
export const MAX_SOCIAL_FONT_BYTES=2*1024*1024;
type SocialFont={name:string;data:string};
export type SocialFonts={regular?:SocialFont;bold?:SocialFont};
export function parseSocialFonts(raw:unknown):SocialFonts|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const result:SocialFonts={},object=raw as Record<string,unknown>;
 if(Object.keys(object).some(key=>key!=='regular'&&key!=='bold'))return null;
 for(const role of ['regular','bold'] as const){
  if(object[role]===undefined)continue;
  const item=object[role];if(!item||typeof item!=='object'||Array.isArray(item))return null;
  const {name,data}=item as Record<string,unknown>;
  if(typeof name!=='string'||!name.trim()||name.length>120||/[\x00-\x1f\x7f]/.test(name)||!/\.(ttf|otf|woff2?)$/i.test(name)||typeof data!=='string'||data.length>Math.ceil(MAX_SOCIAL_FONT_BYTES/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))return null;
  const buf=Buffer.from(data,'base64');if(buf.length<12||buf.length>MAX_SOCIAL_FONT_BYTES||buf.toString('base64')!==data)return null;
  const tag=buf.toString('ascii',0,4),sfnt=buf.readUInt32BE(0)===0x00010000||tag==='OTTO';
  if(sfnt){const n=buf.readUInt16BE(4);if(!n||12+n*16>buf.length)return null;}
  else if(tag==='wOFF'||tag==='wOF2'){if(buf.length<(tag==='wOFF'?44:48)||buf.readUInt32BE(8)!==buf.length||!buf.readUInt16BE(12))return null;}
  else return null;
  result[role]={name,data};
 }
 return result;
}
type CommonVisual={brand:string;season:'normal'|'winter';logo?:string;logoScale?:number;logoMode?:'custom'|'none'};
export type SpaceNumberVisual=CommonVisual&{template:typeof SPACE_NUMBER_TEMPLATE;cards?:SocialCard[];value:string;unit:string;caption:string};
export type SpaceThreeVisual=CommonVisual&{template:typeof SPACE_THREE_TEMPLATE;title:string;detail1:string;detail2:string;detail3:string};
export type SocialPhotoCrop={zoom:number;x:number;y:number};
export type SocialMarkerStyle='dark'|'light';
export type SocialPhotoDetail={x:number;y:number;markerX?:number;markerY?:number;name:string;caption:string};
export type SpaceDetailsVisual=CommonVisual&{template:typeof DETAILS_TEMPLATE;photo:string;title?:string;details:SocialPhotoDetail[];crop?:SocialPhotoCrop;markerStyle?:SocialMarkerStyle};
type SocialCard={photo?:string;crop?:SocialPhotoCrop;caption:string};
export type SpaceThenNowVisual=CommonVisual&{template:typeof THEN_NOW_TEMPLATE;thenPhoto:string;nowPhoto:string;thenCrop?:SocialPhotoCrop;nowCrop?:SocialPhotoCrop;thenCardCrop?:SocialPhotoCrop;nowCardCrop?:SocialPhotoCrop;thenTitle:string;nowTitle:string;thenCaption:string;nowCaption:string;thenYear?:string;nowYear?:string;changed:string;benefit:string;conclusions?:string[]};
export type SocialArchiveCallout={text:string;x:number;y:number;targetX:number;targetY:number};
export type SpaceArchiveVisual=CommonVisual&{template:typeof ARCHIVE_TEMPLATE;photo:string;crop?:SocialPhotoCrop;title:string;year:string;callouts:SocialArchiveCallout[];description:string};
export type SocialPassportIcon=typeof PASSPORT_ICONS[number];
export type SpacePassportVisual=CommonVisual&{template:typeof PASSPORT_TEMPLATE|typeof BIRTHDAY_TEMPLATE;cards?:SocialCard[];photo:string;crop?:SocialPhotoCrop;title:string;items:{icon:SocialPassportIcon;label:string;value:string}[];facts:string[]};
export type SpaceGuessVisual=CommonVisual&{template:typeof GUESS_TEMPLATE;photo:string;crop?:SocialPhotoCrop;ripple?:boolean;question:string;options:{icon:typeof GUESS_ICONS[number];label:string}[]};
type QuestionVisual=CommonVisual&{template:typeof QUESTION_TEMPLATE;photo?:string;crop?:SocialPhotoCrop;question:string;slides:{icon:typeof GUESS_ICONS[number];text:string}[]};
type UniversalVisual=CommonVisual&{template:typeof UNIVERSAL_TEMPLATE;cards?:SocialCard[];photo?:string;crop?:SocialPhotoCrop;title:string;caption:string};
export type SocialVisual=QuestionVisual|UniversalVisual|SpaceGuessVisual|SpaceNumberVisual|SpaceThreeVisual|SpaceDetailsVisual|SpaceThenNowVisual|SpaceArchiveVisual|SpacePassportVisual;
export function isSocialPhoto(value:unknown):value is string{
 if(typeof value!=='string'||value.length>MAX_VISUAL_PHOTO_LENGTH||!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(value))return false;
 const encoded=value.slice(23);if(encoded.length%4!==0)return false;
 const bytes=Buffer.from(encoded,'base64');return bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes[bytes.length-2]===255&&bytes[bytes.length-1]===217&&bytes.toString('base64')===encoded;
}
export function parseSocialPhotoCrop(value:unknown,maxZoom=2.5):SocialPhotoCrop|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const {zoom,x,y}=value as Record<string,unknown>;
 if(typeof zoom!=='number'||typeof x!=='number'||typeof y!=='number'||!Number.isFinite(zoom)||!Number.isFinite(x)||!Number.isFinite(y)||zoom<1||zoom>maxZoom||x<0||x>1||y<0||y>1)return null;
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
 const optional=(key:string,max:number)=>v[key]===undefined?undefined:field(key,max);
 const brand=field('brand',60);
 if(brand===null||v.logo!==undefined&&v.logo!==''&&!isSocialLogo(v.logo)||v.logoScale!==undefined&&!isSocialLogoScale(v.logoScale)||v.logoMode!==undefined&&v.logoMode!=='custom'&&v.logoMode!=='none'||v.logoMode==='custom'&&!isSocialLogo(v.logo)||v.logoMode==='none'&&!!v.logo)return null;
 const common={brand,season,...(typeof v.logo==='string'&&v.logo?{logo:v.logo}:{}),...(isSocialLogoScale(v.logoScale)?{logoScale:v.logoScale}:{}),...(v.logoMode==='custom'||v.logoMode==='none'?{logoMode:v.logoMode}:{})} as CommonVisual;
 const cards:SocialCard[]=[];
 if(v.cards!==undefined){
  if((v.template!==BIRTHDAY_TEMPLATE&&v.template!==UNIVERSAL_TEMPLATE&&v.template!==SPACE_NUMBER_TEMPLATE)||!Array.isArray(v.cards)||v.cards.length>19)return null;
  for(const item of v.cards){
   if(!item||typeof item!=='object'||Array.isArray(item))return null;
   const {photo,caption}=item,crop=item.crop===undefined?undefined:parseSocialPhotoCrop(item.crop);
   if(typeof caption!=='string'||caption.length>300||/[\r\n\t]/.test(caption)||(!caption.trim()&&!photo)||crop===null||
      (photo!==undefined&&!isSocialPhoto(photo)))return null;
   cards.push({caption:caption.trim(),...(photo?{photo,...(crop?{crop}:{})}:{})});
  }
 }
 const extra=v.cards===undefined?{}:{cards};
 if(v.template===QUESTION_TEMPLATE){
  const crop=v.crop===undefined?undefined:parseSocialPhotoCrop(v.crop);
  if(crop===null||v.photo!==undefined&&!isSocialPhoto(v.photo))return null;
  const question=field('question',180,true);
  if(!question||!Array.isArray(v.slides)||!v.slides.length||v.slides.length>19)return null;
  const slides:QuestionVisual['slides']=[];
  for(const item of v.slides){
   if(!item||typeof item!=='object'||Array.isArray(item))return null;
   const {icon,text}=item;
   if(!GUESS_ICONS.includes(icon)||typeof text!=='string'||!text.trim()||text.length>300||/[\r\n\t]/.test(text))return null;
   slides.push({icon,text:text.trim()});
  }
  return {template:QUESTION_TEMPLATE,question,slides,...common,...(v.photo?{photo:v.photo,...(crop?{crop}:{})}:{})};
 }
 if(v.template===UNIVERSAL_TEMPLATE){
  const title=field('title',65),caption=field('caption',120);
  const crop=v.crop===undefined?undefined:parseSocialPhotoCrop(v.crop);
  if((v.photo!==undefined&&!isSocialPhoto(v.photo))||title===null||caption===null||(!caption&&!v.photo&&!title)||crop===null)return null;
  return {template:UNIVERSAL_TEMPLATE,...extra,...(v.photo?{photo:v.photo}:{}),title,caption,...common,...(crop?{crop}:{})};
 }
 if(v.template===SPACE_NUMBER_TEMPLATE){
  const value=field('value',14,true),unit=field('unit',48),caption=field('caption',160);
  if(value===null||unit===null||caption===null||!/^(?=.*\d)[\p{L}\p{N} \u00a0\u202f.,+\-−–—≈~≤≥×·*/^%°:]+$/u.test(value))return null;
  return {template:SPACE_NUMBER_TEMPLATE,...extra,value,unit,caption,...common};
 }
 if(v.template===DETAILS_TEMPLATE){
  if(!isSocialPhoto(v.photo)||!Array.isArray(v.details)||v.details.length<1||v.details.length>5)return null;
  const details:SocialPhotoDetail[]=[];
  for(const item of v.details){
   if(!item||typeof item!=='object'||Array.isArray(item))return null;
   const {x,y,name,caption,markerX,markerY}=item as Record<string,unknown>;
   if(typeof x!=='number'||typeof y!=='number'||!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>1||y<0||y>1||typeof name!=='string'||!name.trim()||name.length>60||/[\r\n\t]/.test(name)||typeof caption!=='string'||caption.length>90||/[\r\n\t]/.test(caption))return null;
   const coord=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1;
   if((markerX!==undefined||markerY!==undefined)&&(!coord(markerX)||!coord(markerY)))return null;
   details.push({x,y,name:name.trim(),caption:caption.trim(),...(coord(markerX)&&coord(markerY)?{markerX,markerY}:{})});
  }
  const crop=v.crop===undefined?undefined:parseSocialPhotoCrop(v.crop),markerStyle=v.markerStyle;
  const title=optional('title',90);
  if(title===null||crop===null||markerStyle!==undefined&&markerStyle!=='light'&&markerStyle!=='dark')return null;
  return {template:DETAILS_TEMPLATE,photo:v.photo,details,...common,...(title!==undefined?{title}:{}),...(crop?{crop}:{}),...(markerStyle?{markerStyle}:{})};
 }
 if(v.template===THEN_NOW_TEMPLATE){
  const thenTitle=field('thenTitle',60,true),nowTitle=field('nowTitle',60,true),thenCaption=field('thenCaption',300),nowCaption=field('nowCaption',300),changed=field('changed',150,true),benefit=field('benefit',150,true);
  if(!isSocialPhoto(v.thenPhoto)||!isSocialPhoto(v.nowPhoto)||thenTitle===null||nowTitle===null||thenCaption===null||nowCaption===null||changed===null||benefit===null)return null;
  const thenCrop=v.thenCrop===undefined?undefined:parseSocialPhotoCrop(v.thenCrop),nowCrop=v.nowCrop===undefined?undefined:parseSocialPhotoCrop(v.nowCrop);
  const thenCardCrop=v.thenCardCrop===undefined?undefined:parseSocialPhotoCrop(v.thenCardCrop),nowCardCrop=v.nowCardCrop===undefined?undefined:parseSocialPhotoCrop(v.nowCardCrop);
  const thenYear=optional('thenYear',16),nowYear=optional('nowYear',16);
  if(thenCrop===null||nowCrop===null||thenCardCrop===null||nowCardCrop===null||thenYear===null||nowYear===null)return null;
  const conclusions=v.conclusions;
  if(conclusions!==undefined&&(!Array.isArray(conclusions)||!conclusions.length||conclusions.length>6||
   !conclusions.every(c=>typeof c==='string'&&c.trim()&&c.length<=150&&!/[\r\n\t]/.test(c))))return null;
  return {template:THEN_NOW_TEMPLATE,...(Array.isArray(conclusions)?{conclusions:conclusions.map(c=>c.trim())}:{}),thenPhoto:v.thenPhoto,nowPhoto:v.nowPhoto,thenTitle,nowTitle,thenCaption,nowCaption,changed,benefit,...common,...(thenYear!==undefined?{thenYear}:{}),...(nowYear!==undefined?{nowYear}:{}),...(thenCrop?{thenCrop}:{}),...(nowCrop?{nowCrop}:{}),...(thenCardCrop?{thenCardCrop}:{}),...(nowCardCrop?{nowCardCrop}:{})};
 }
 if(v.template===ARCHIVE_TEMPLATE){
  const title=field('title',90,true),year=field('year',16,true),description=field('description',300,true),crop=v.crop===undefined?undefined:parseSocialPhotoCrop(v.crop);
  if(!isSocialPhoto(v.photo)||title===null||year===null||description===null||crop===null||!Array.isArray(v.callouts)||v.callouts.length>3)return null;
  const callouts:SocialArchiveCallout[]=[];
  const coord=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1;
  for(const item of v.callouts){
   if(!item||typeof item!=='object'||Array.isArray(item))return null;
   const {text,x,y,targetX,targetY}=item as Record<string,unknown>;
   if(typeof text!=='string'||!text.trim()||text.length>90||/[\r\n\t]/.test(text)||!coord(x)||!coord(y)||!coord(targetX)||!coord(targetY))return null;
   callouts.push({text:text.trim(),x,y,targetX,targetY});
  }
  return {template:ARCHIVE_TEMPLATE,photo:v.photo,title,year,description,callouts,...common,...(crop?{crop}:{})};
 }
 if(v.template===GUESS_TEMPLATE){
  const question=field('question',90,true),crop=v.crop===undefined?undefined:parseSocialPhotoCrop(v.crop,7),ripple=v.ripple===undefined?true:v.ripple;
  if(question===null||crop===null||typeof ripple!=='boolean'||!isSocialPhoto(v.photo)||!Array.isArray(v.options)||v.options.length!==3)return null;
  const options:SpaceGuessVisual['options']=[];
  for(const item of v.options){
   if(!item||typeof item!=='object'||Array.isArray(item))return null;
   const {icon,label}=item as Record<string,unknown>;
   if(typeof icon!=='string'||!GUESS_ICONS.includes(icon as typeof GUESS_ICONS[number])||typeof label!=='string'||!label.trim()||label.length>48||/[\r\n\t]/.test(label))return null;
   options.push({icon:icon as typeof GUESS_ICONS[number],label:label.trim()});
  }
  return {template:GUESS_TEMPLATE,photo:v.photo,question,options,...common,...(typeof v.ripple==='boolean'?{ripple}:{}),...(crop?{crop}:{})};
 }
 if(v.template===PASSPORT_TEMPLATE||v.template===BIRTHDAY_TEMPLATE){
  const title=field('title',v.template===BIRTHDAY_TEMPLATE?120:90,true),crop=v.crop===undefined?undefined:parseSocialPhotoCrop(v.crop);
  if(title===null||crop===null||!isSocialPhoto(v.photo)||!Array.isArray(v.items)||(v.template!==BIRTHDAY_TEMPLATE&&v.items.length<3)||v.items.length>6||!Array.isArray(v.facts)||(v.template!==BIRTHDAY_TEMPLATE&&v.facts.length<1)||v.facts.length>3)return null;
  const items:SpacePassportVisual['items']=[];
  const validText=(value:unknown,max:number):value is string=>typeof value==='string'&&value.length<=max&&!!value.trim()&&!/[\r\n\t]/.test(value);
  for(const item of v.items){
   if(!item||typeof item!=='object'||Array.isArray(item))return null;
   const {icon,label,value}=item as Record<string,unknown>;
   if(typeof icon!=='string'||!PASSPORT_ICONS.includes(icon as SocialPassportIcon)||!validText(label,48)||!validText(value,90))return null;
   items.push({icon:icon as SocialPassportIcon,label:label.trim(),value:value.trim()});
  }
  if(!v.facts.every(f=>validText(f,150)))return null;
  return {template:v.template,...extra,photo:v.photo,title,items,facts:(v.facts as string[]).map(f=>f.trim()),...common,...(crop?{crop}:{})};
 }
 if(v.template===SPACE_THREE_TEMPLATE){
  const title=field('title',90,true),detail1=field('detail1',130,true),detail2=field('detail2',130,true),detail3=field('detail3',130,true);
  if(title===null||detail1===null||detail2===null||detail3===null)return null;
  return {template:SPACE_THREE_TEMPLATE,title,detail1,detail2,detail3,...common};
 }
 return null;
}

/** Image payloads are separated from layout data so the weekly list stays small. */

export function splitSocialVisual(input:SocialVisual){
 const media:Record<string,string>={};
 function separate<T extends {photo?:string}>(item:T,key:string){
  if(!item.photo)return item;
  media[key]=item.photo;
  return {...item,photo:''};
 }
 let visual={...input};
 if(input.logo){media.logo=input.logo;visual.logo='';}
 if('cards' in visual&&visual.cards)visual.cards=visual.cards.map((c,i)=>separate(c,'card'+i));
 if('photo' in visual)visual=separate(visual,'photo');
 if(visual.template===THEN_NOW_TEMPLATE){
  media.thenPhoto=visual.thenPhoto;media.nowPhoto=visual.nowPhoto;
  visual.thenPhoto='';visual.nowPhoto='';
 }
 return {visual,photos:Object.keys(media).length?media:null};
}
export function hydrateSocialVisual(visual:unknown,photos:unknown){
 if(!visual||typeof visual!=='object'||Array.isArray(visual)||!photos||typeof photos!=='object'||Array.isArray(photos))return visual;
 const v={...visual} as Record<string,unknown>,p=photos as Record<string,unknown>;
 if(isSocialLogo(p.logo))v.logo=p.logo;
 for(const key of ['photo','thenPhoto','nowPhoto'])if(v[key]===''&&typeof p[key]==='string')v[key]=p[key];
 if(Array.isArray(v.cards))v.cards=v.cards.map((c,i)=>c?.photo===''&&typeof p['card'+i]==='string'?{...c,photo:p['card'+i]}:c);
 return v;
}
