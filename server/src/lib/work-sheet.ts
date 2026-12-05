export type SheetRecord={id:string;sheetColumn?:number|null;startsAt:Date|string};
export function assignSheetColumns<T extends SheetRecord>(records:readonly T[]){
 const result=new Map<number,T>(),unpinned:T[]=[];
 const sorted=[...records].sort((a,b)=>new Date(a.startsAt).getTime()-new Date(b.startsAt).getTime()||a.id.localeCompare(b.id));
 for(const row of sorted){if(typeof row.sheetColumn==='number'&&Number.isInteger(row.sheetColumn)&&row.sheetColumn>=0&&!result.has(row.sheetColumn))result.set(row.sheetColumn,row);else unpinned.push(row);}
 let i=0;for(const row of unpinned){while(result.has(i))i++;result.set(i++,row);}
 return result;
}
export function parseSheetStyle(value:unknown){
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const input=value as Record<string,unknown>,result:Record<string,string|boolean|null>={};
 for(const [key,v] of Object.entries(input)){
  if(key==='background'||key==='foreground'){if(v!==null&&(typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v)))return null;result[key]=v;}
  else if(['bold','italic','underline','border'].includes(key)&&typeof v==='boolean')result[key]=v;
  else return null;
 }
 return result;
}
