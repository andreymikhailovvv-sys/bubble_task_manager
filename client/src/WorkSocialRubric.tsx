export function rubricColor(rubric:string){
 const key=rubric.trim().replace(/\s+/gu,' ').normalize('NFC').toLocaleLowerCase('ru-RU');
 const known=['космос в цифрах','интересные детали','тогда/сейчас','архивный кадр','паспорт экспоната'];
 if(key==='три детали')return 1;
 const index=known.indexOf(key);if(index>=0)return index;
 let hash=0;for(const c of key)hash=(Math.imul(hash,31)+c.charCodeAt(0))>>>0;
 return [5,6,7,8,9][hash%5];
}
export default function WorkSocialRubric({rubric}:{rubric:string}){return rubric?<span className="work-social-rubric-chip" data-color={rubricColor(rubric)} title={rubric}>{rubric}</span>:null;}
