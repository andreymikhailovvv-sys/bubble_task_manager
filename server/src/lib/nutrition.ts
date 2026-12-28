export const meals = ['breakfast','lunch','dinner','snack'] as const;
export const goalLimits = {calories:20000,protein:2000,fat:2000,carbs:3000,waterMl:30000} as const;
export function isNutritionDay(value: unknown): value is string {
  if(typeof value !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value+'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10)===value;
}
function numeric(value: unknown, max:number, min=0, integer=false): number {
  if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max||(integer&&!Number.isInteger(value))) throw new Error('Проверьте числовые значения');
  return value;
}
export function parseNutritionGoals(body: Record<string,unknown>) {
  const read=(key:keyof typeof goalLimits)=>body[key]===null ? null : numeric(body[key],goalLimits[key],1,true);
  return {calories:read('calories'),protein:read('protein'),fat:read('fat'),carbs:read('carbs'),waterMl:read('waterMl')};
}
export function parseNutritionEntry(body:Record<string,unknown>) {
  if(!isNutritionDay(body.day)) throw new Error('Некорректная дата');
  const day=body.day;
  if(body.kind==='water') return {day,kind:'water',waterMl:numeric(body.waterMl,10000,1,true),meal:null,name:null,grams:null,calories:null,protein:null,fat:null,carbs:null};
  if(body.kind!=='food'||!meals.some(m=>m===body.meal)||typeof body.name!=='string'||!body.name.trim()||body.name.trim().length>150) throw new Error('Укажите название и приём пищи');
  const optional=(key:string,max:number,min=0)=>body[key]===null||body[key]===undefined ? null : numeric(body[key],max,min);
  return {day,kind:'food',meal:body.meal as string,name:body.name.trim(),grams:optional('grams',20000,0.1),calories:optional('calories',20000),protein:optional('protein',2000),fat:optional('fat',2000),carbs:optional('carbs',3000),waterMl:null};
}
export function summarizeNutrition(entries: Array<{calories:number|null;protein:number|null;fat:number|null;carbs:number|null;waterMl:number|null;kind:string}>) {
  const total={calories:0,protein:0,fat:0,carbs:0,waterMl:0};
  const missing={calories:0,protein:0,fat:0,carbs:0};
  for(const entry of entries){
    if(entry.kind==='water'){total.waterMl+=entry.waterMl??0;continue;}
    for(const key of ['calories','protein','fat','carbs'] as const){if(entry[key]===null)missing[key]++;else total[key]+=entry[key]!;}
  }
  return {total,missing};
}
