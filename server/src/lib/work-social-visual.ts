export const SOCIAL_VISUAL_PACKAGE='space-v1';
export const SPACE_NUMBER_TEMPLATE='space-number-v1';
export const SPACE_RUBRIC='Космос в цифрах';
export function normalizeSocialRubric(value:string){return value.trim().replace(/\s+/gu,' ').normalize('NFC');}
export function socialRubricKey(value:string){return normalizeSocialRubric(value).toLocaleLowerCase('ru-RU');}
export type SpaceNumberVisual={template:typeof SPACE_NUMBER_TEMPLATE;value:string;unit:string;caption:string;brand:string};
export function parseSocialVisual(input:unknown,visualPackage:string):SpaceNumberVisual|null{
 if(visualPackage!==SOCIAL_VISUAL_PACKAGE||!input||typeof input!=='object'||Array.isArray(input))return null;
 const v=input as Record<string,unknown>;
 if(v.template!==SPACE_NUMBER_TEMPLATE)return null;
 const field=(key:string,max:number,required=false)=>{
  const raw=v[key];if(typeof raw!=='string'||raw.length>max||/[\r\n\t]/.test(raw)||required&&!raw.trim())return null;
  return raw.trim();
 };
 const value=field('value',14,true),unit=field('unit',24),caption=field('caption',160,true),brand=field('brand',60);
 if(value===null||unit===null||caption===null||brand===null||!/^[-+−≈~]?\s*\d[\d ,.]*$/.test(value))return null;
 return {template:SPACE_NUMBER_TEMPLATE,value,unit,caption,brand};
}
