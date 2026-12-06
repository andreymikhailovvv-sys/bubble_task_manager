import type {WorkScheduleGuide,WorkWorkspace} from './api';
export type GuideChoice={id:string;label:string};
export const normalizeGuideName=(value:string)=>value.trim().replace(/\s+/g,' ').toLocaleLowerCase('ru-RU');
export const guideKey=(guide:WorkScheduleGuide)=>guide.memberId??'guide:'+guide.id;
export function guideChoices(guides:readonly WorkScheduleGuide[],members:WorkWorkspace['members'],includeMembers=true):GuideChoice[]{
 const entries=new Map<string,{name:string;suffix:string}>();
 for(const g of guides)entries.set(guideKey(g),{name:g.name,suffix:g.memberId?members.find(m=>m.id===g.memberId)?.username||g.memberId.slice(-8):g.id.slice(-8)});
 if(includeMembers)for(const m of members)if(!entries.has(m.id))entries.set(m.id,{name:m.name||m.username||'Сотрудник',suffix:m.username||m.id.slice(-8)});
 const counts=new Map<string,number>();for(const g of entries.values()){const key=normalizeGuideName(g.name);counts.set(key,(counts.get(key)??0)+1);}
 return [...entries].map(([id,g])=>({id,label:(counts.get(normalizeGuideName(g.name))??0)>1?g.name+' ('+g.suffix+')':g.name})).sort((a,b)=>a.label.localeCompare(b.label,'ru'));
}
export function parseGuideInput(text:string,choices:readonly GuideChoice[]){
 const ids:string[]=[],names:string[]=[];
 for(const raw of text.split(/[;\n]+/)){
  const name=raw.trim().replace(/\s+/g,' ');if(!name)continue;
  const matches=choices.filter(g=>normalizeGuideName(g.label)===normalizeGuideName(name));
  if(matches.length===1){if(!ids.includes(matches[0].id))ids.push(matches[0].id);}else if(!names.some(n=>normalizeGuideName(n)===normalizeGuideName(name)))names.push(name);
 }
 return {ids,freeText:names.join('; ')||null};
}
export function formatGuideInput(ids:readonly string[],freeText:string|null|undefined,choices:readonly GuideChoice[]){
 return [...ids.map(id=>choices.find(g=>g.id===id)?.label??id),...(freeText?[freeText]:[])].join('; ');
}
export function guideSuggestions(text:string,choices:readonly GuideChoice[]){
 const term=normalizeGuideName(text.split(/[;\n]+/).pop()??'');
 return choices.filter(g=>normalizeGuideName(g.label).includes(term)).slice(0,12);
}
export function pickGuide(text:string,label:string){
 return [...text.split(/[;\n]+/).slice(0,-1).map(s=>s.trim()).filter(Boolean),label].join('; ')+'; ';
}
