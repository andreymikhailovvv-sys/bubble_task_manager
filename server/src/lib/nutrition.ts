export const meals = ['breakfast','lunch','dinner','snack'] as const;
export const goalLimits = {calories:20000,protein:2000,fat:2000,carbs:3000,waterMl:30000} as const;
export function isNutritionDay(value: unknown): value is string {
  if(typeof value !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value+'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10)===value;
}
export function nutritionLocalTime(zone?:string|null, now=new Date()) {
  const options:Intl.DateTimeFormatOptions={hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:zone||'UTC'};
  try{return new Intl.DateTimeFormat('en-GB',options).format(now);}catch{return new Intl.DateTimeFormat('en-GB',{...options,timeZone:'UTC'}).format(now);}
}
export function parseNutritionMealTime(value:unknown):string|null {
  if(value==null)return null;
  if(typeof value!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))throw new Error('Некорректное время приёма пищи');
  return value;
}
function numeric(value: unknown, max:number, min=0, integer=false): number {
  if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max||(integer&&!Number.isInteger(value))) throw new Error('Проверьте числовые значения');
  return value;
}
export function parseNutritionGoals(body: Record<string,unknown>) {
  const read=(key:keyof typeof goalLimits)=>body[key]===null ? null : numeric(body[key],goalLimits[key],1,true);
  return {calories:read('calories'),protein:read('protein'),fat:read('fat'),carbs:read('carbs'),waterMl:read('waterMl')};
}
export const nutrientKeys=['calories','protein','fat','carbs'] as const;
export type NutritionPosition={name:string;description?:string|null;grams:number;calories:number|null;protein:number|null;fat:number|null;carbs:number|null};
export const roundNutrition=(n:number)=>Math.round(n*1000)/1000;
export const nutritionNameKey=(s:string)=>s.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('ru-RU').replace(/ё/g,'е');
export function nutritionDescription(value:unknown):string|null{
 if(value==null||value==='')return null;
 if(typeof value!=='string'||value.length>4000)throw new Error('Описание: не более 4000 символов');
 return value.trim()||null;
}
export function parseNutritionPositions(value:unknown):NutritionPosition[]{
  if(value===undefined||value===null)return [];
  if(!Array.isArray(value)||value.length>30)throw new Error('Не более 30 позиций в блюде');
  return value.map(raw=>{
    if(!raw||typeof raw!=='object'||Array.isArray(raw)||typeof raw.name!=='string'||!raw.name.trim()||raw.name.trim().length>150)throw new Error('Укажите название каждой позиции');
    const read=(key:string,max:number)=>raw[key]==null?null:numeric(raw[key],max);
    const description=nutritionDescription(raw.description);
    return {name:raw.name.trim(),...(description?{description}:{}),grams:numeric(raw.grams,20000,.1),calories:read('calories',20000),protein:read('protein',2000),fat:read('fat',2000),carbs:read('carbs',3000)};
  });
}
export function sumNutritionPositions(positions:NutritionPosition[]){
  const sum=(key:typeof nutrientKeys[number])=>positions.some(p=>p[key]===null)?null:roundNutrition(positions.reduce((a,p)=>a+(p[key]??0),0));
  return {grams:roundNutrition(positions.reduce((a,p)=>a+p.grams,0)),calories:sum('calories'),protein:sum('protein'),fat:sum('fat'),carbs:sum('carbs')};
}
export function scaleNutritionPortion(reference: Omit<NutritionPosition,'name'>&{positions:unknown},grams:number){
  numeric(grams,20000,.1);
  if(!Number.isFinite(reference.grams)||reference.grams<=0)throw new Error('Вес эталонной порции не указан');
  const ratio=grams/reference.grams;
  const scale=(value:number|null)=>value===null?null:roundNutrition(value*ratio);
  const positions=parseNutritionPositions(reference.positions).map(p=>({...p,grams:scale(p.grams)!,calories:scale(p.calories),protein:scale(p.protein),fat:scale(p.fat),carbs:scale(p.carbs)}));
  return {grams,calories:scale(reference.calories),protein:scale(reference.protein),fat:scale(reference.fat),carbs:scale(reference.carbs),positions};
}
export function parseNutritionEntry(body:Record<string,unknown>) {
  if(!isNutritionDay(body.day)) throw new Error('Некорректная дата');
  const day=body.day;
  if(body.kind==='water') return {day,mealTime:null,kind:'water',description:null,waterMl:numeric(body.waterMl,10000,1,true),positions:[],meal:null,name:null,grams:null,calories:null,protein:null,fat:null,carbs:null};
  if(body.kind!=='food'||!meals.some(m=>m===body.meal)||typeof body.name!=='string'||!body.name.trim()||body.name.trim().length>150) throw new Error('Укажите название и приём пищи');
  const optional=(key:string,max:number,min=0)=>body[key]===null||body[key]===undefined ? null : numeric(body[key],max,min);
  const positions=parseNutritionPositions(body.positions);
  const values=positions.length?sumNutritionPositions(positions):{grams:optional('grams',20000,0.1),calories:optional('calories',20000),protein:optional('protein',2000),fat:optional('fat',2000),carbs:optional('carbs',3000)};
  for(const [key,max] of Object.entries({grams:20000,calories:20000,protein:2000,fat:2000,carbs:3000}))if(values[key as keyof typeof values]!==null)numeric(values[key as keyof typeof values],max);
  return {day,mealTime:parseNutritionMealTime(body.mealTime),kind:'food',meal:body.meal as string,name:body.name.trim(),description:nutritionDescription(body.description),...values,positions,waterMl:null};
}
export function summarizeNutrition(entries: Array<{calories:number|null;protein:number|null;fat:number|null;carbs:number|null;waterMl:number|null;kind:string;plannedAt?:Date|string|null}>) {
  const total={calories:0,protein:0,fat:0,carbs:0,waterMl:0};
  const missing={calories:0,protein:0,fat:0,carbs:0};
  for(const entry of entries){
    if(entry.plannedAt)continue;
    if(entry.kind==='water'){total.waterMl+=entry.waterMl??0;continue;}
    for(const key of ['calories','protein','fat','carbs'] as const){if(entry[key]===null)missing[key]++;else total[key]+=entry[key]!;}
  }
  return {total,missing};
}

/** A diary entry stays intact; remembering it creates separate reusable portions.
 * Repeated equivalent names within one meal are combined, not overwritten.
 * Missing nutrient values stay unknown.
 */
export function nutritionRememberedPositions(data:ReturnType<typeof parseNutritionEntry>):Array<NutritionPosition&{positions:NutritionPosition[]}>{
 if(data.kind!=='food'||!data.name||!data.grams)return [];
 if(!data.positions.length)return [{name:data.name,...(data.description?{description:data.description}:{}),grams:data.grams,calories:data.calories,protein:data.protein,fat:data.fat,carbs:data.carbs,positions:[]}];
 const groups=new Map<string,NutritionPosition[]>();
 for(const position of data.positions){const key=nutritionNameKey(position.name);const rows=groups.get(key)??[];rows.push(position);groups.set(key,rows);}
 return [...groups.values()].map(rows=>({name:rows[0].name,...(rows.find(p=>p.description)?.description?{description:rows.find(p=>p.description)!.description}:{}),...sumNutritionPositions(rows),positions:[]}));
}
/** Aggregate food and drinking water for each local diary day independently. */
export function nutritionCalendarTotals(entries:Array<{day:string;kind:string;calories:number|null;waterMl:number|null;plannedAt?:Date|string|null}>){
 const totals:Record<string,{calories:number;waterMl:number}>={};
 for(const entry of entries){
  if(entry.plannedAt)continue;
  const total=totals[entry.day]??(totals[entry.day]={calories:0,waterMl:0});
  if(entry.kind==='water')total.waterMl+=entry.waterMl??0;
  else if(entry.kind==='food')total.calories+=entry.calories??0;
 }
 return totals;
}

/** Convert an explicitly selected civil time to an instant in the account's zone.
 * Reject missing/nonexistent times (DST gaps); for an overlap choose the first future occurrence.
 */
export function nutritionPlannedAt(day:unknown,time:unknown,zone:string|null|undefined,now=new Date()):Date{
 if(!isNutritionDay(day)||typeof time!=='string'||!parseNutritionMealTime(time))throw new Error('Укажите дату и время приёма пищи');
 let formatter:Intl.DateTimeFormat;
 const options:Intl.DateTimeFormatOptions={year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'};
 try{formatter=new Intl.DateTimeFormat('en-CA',{...options,timeZone:zone||'UTC'});}catch{formatter=new Intl.DateTimeFormat('en-CA',{...options,timeZone:'UTC'});}
 const local=(at:number)=>{const parts=formatter.formatToParts(new Date(at));const get=(type:string)=>parts.find(p=>p.type===type)?.value;return get('year')+'-'+get('month')+'-'+get('day')+'T'+get('hour')+':'+get('minute');};
 const wanted=day+'T'+time, wall=Date.parse(wanted+':00Z');
 const offsets=new Set([-86400000,0,86400000].map(delta=>{const sample=wall+delta;return Date.parse(local(sample)+':00Z')-sample;}));
 const matches=[...offsets].map(offset=>wall-offset).filter(at=>local(at)===wanted).sort((a,b)=>a-b);
 if(!matches.length)throw new Error('Такого местного времени нет из-за перевода часов');
 const future=matches.find(at=>at>now.getTime());
 if(future===undefined)throw new Error('Нельзя запланировать еду в прошлом');
 return new Date(future);
}

/** Textual warning only: hidden ingredients and cross-contact cannot be inferred. */
export function nutritionExclusionMatches(food:{name?:unknown;description?:unknown;positions?:unknown},exclusions:ReadonlyArray<{name:string;reason:string}>){
 const positions=Array.isArray(food.positions)?food.positions:[];
 const texts=[food.name,food.description,...positions.flatMap(p=>p&&typeof p==='object'?[p.name,p.description]:[])].filter((v):v is string=>typeof v==='string');
 const tokens=(value:string)=>nutritionNameKey(value).match(/[\p{L}\p{N}]+/gu)??[];
 const stem=(word:string)=>word.length>=4?word.replace(/(?:ами|ями|ого|ему|ому|ов|ев|ам|ям|ах|ях|ой|ей|ом|ем|ы|и|а|я|у|ю|е|о)$/u,''):word;
 const haystacks=texts.map(text=>tokens(text).map(stem));
 return exclusions.filter(exclusion=>{
  const needle=tokens(exclusion.name).map(stem);
  return needle.length>0&&haystacks.some(words=>words.some((_,index)=>needle.every((word,i)=>word===words[index+i])));
 });
}
