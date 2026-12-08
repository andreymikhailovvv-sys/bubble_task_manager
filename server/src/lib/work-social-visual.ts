export const SOCIAL_VISUAL_PACKAGE='space-v1';
export const SPACE_NUMBER_TEMPLATE='space-number-v1';
export const SPACE_THREE_TEMPLATE='space-three-v1';
export const SPACE_RUBRIC='Космос в цифрах';
export const THREE_RUBRIC='Три детали';
export function normalizeSocialRubric(value:string){return value.trim().replace(/\s+/gu,' ').normalize('NFC');}
export function socialRubricKey(value:string){return normalizeSocialRubric(value).toLocaleLowerCase('ru-RU');}
export function socialVisualBrand(organizationName:string){
 return socialRubricKey(organizationName)==='вднх'?'Центр «Космонавтика и авиация»':'';
}
const templates:Record<string,string>={[socialRubricKey(SPACE_RUBRIC)]:SPACE_NUMBER_TEMPLATE,[socialRubricKey(THREE_RUBRIC)]:SPACE_THREE_TEMPLATE};
export function socialTemplateFor(rubric:string){return templates[socialRubricKey(rubric)]??null;}
type CommonVisual={brand:string;season:'normal'|'winter'};
export type SpaceNumberVisual=CommonVisual&{template:typeof SPACE_NUMBER_TEMPLATE;value:string;unit:string;caption:string};
export type SpaceThreeVisual=CommonVisual&{template:typeof SPACE_THREE_TEMPLATE;title:string;detail1:string;detail2:string;detail3:string};
export type SocialVisual=SpaceNumberVisual|SpaceThreeVisual;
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
 if(v.template===SPACE_THREE_TEMPLATE){
  const title=field('title',90,true),detail1=field('detail1',130,true),detail2=field('detail2',130,true),detail3=field('detail3',130,true);
  if(title===null||detail1===null||detail2===null||detail3===null)return null;
  return {template:SPACE_THREE_TEMPLATE,title,detail1,detail2,detail3,brand,season};
 }
 return null;
}
