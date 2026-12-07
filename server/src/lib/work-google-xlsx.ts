import {posix} from 'node:path';
import {readOoxmlArchive} from '../services/ooxml-archive.js';

type Coordinate={row:number;column:number};
const bad=(message:string):never=>{throw new TypeError(message);};
const decode=(s:string)=>s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi,(_,hex:string|undefined,decimal:string|undefined,named:string|undefined)=>{
 if(named)return ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"} as Record<string,string>)[named]??'';
 const n=hex?parseInt(hex,16):Number(decimal);return n>=0&&n<=0x10ffff?String.fromCodePoint(n):'\uFFFD';
});
const attrs=(tag:string)=>Object.fromEntries([...tag.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(m=>[m[1],decode(m[2]??m[3])]));
const tags=(xml:string,name:string)=>xml.matchAll(new RegExp('<(?:[\\w.-]+:)?'+name+'\\b[^>]*>','g'));
const elements=(xml:string,name:string)=>xml.matchAll(new RegExp('<(?:[\\w.-]+:)?'+name+'\\b[^>]*?(?:\\/>|>[\\s\\S]*?<\\/(?:[\\w.-]+:)?'+name+'\\s*>)','g'));
const content=(xml:string,name:string)=>xml.match(new RegExp('<(?:[\\w.-]+:)?'+name+'\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?'+name+'\\s*>'))?.[1]??'';
const opening=(xml:string)=>xml.slice(0,xml.indexOf('>')+1);
const richText=(xml:string)=>[...elements(xml.replace(/<(?:[\w.-]+:)?rPh\b[^>]*>[\s\S]*?<\/(?:[\w.-]+:)?rPh\s*>/g,''),'t')].map(m=>decode(content(m[0],'t'))).join('');
function coordinate(ref:string):Coordinate|null{
 const m=/^\$?([A-Z]{1,3})\$?([1-9]\d{0,6})$/.exec(ref);if(!m)return null;
 const column=[...m[1]].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1,row=Number(m[2])-1;
 return column<16384&&row<1048576?{column,row}:null;
}
type Format='date'|'time'|'datetime'|'number';
function formatKind(id:number,custom:string|undefined):Format{
 if(custom){
  // Ignore quoted/escaped literals and locale/color annotations. Elapsed [h]/[m]/[s] are time.
  const s=custom.split(';')[0].replace(/"[^"]*"|\\.|_.|\*./g,'').replace(/\[(?![hms]+\])[^\]]*\]/gi,'').toLowerCase();
  const day=/[dy]/.test(s),time=/[hs]/.test(s)||/am\/pm|a\/p/.test(s)||/\[m+\]/.test(s);
  if(day&&time)return 'datetime';if(day)return 'date';if(time)return 'time';if(/m/.test(s))return 'date';
 }
 if(id===22)return 'datetime';
 if([18,19,20,21,45,46,47].includes(id))return 'time';
 if([14,15,16,17,27,28,29,30,31,34,35,36,50,51,52,53,54,55,56,57,58].includes(id))return 'date';
 return 'number';
}
function formattedNumber(raw:string,kind:Format,date1904:boolean){
 if(kind==='number'||!raw.trim())return raw;
 const n=Number(raw);if(!Number.isFinite(n)||n<0)return raw;
 const minutes=Math.floor((n-Math.floor(n))*1440+0.00001);
 const clock=String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
 if(kind==='time')return clock;
 if(!date1904&&Math.floor(n)===60)return raw; // Excel's fictitious 1900-02-29.
 const epoch=Date.UTC(date1904?1904:1899,date1904?0:11,date1904?1:31);
 const day=new Date(epoch+(Math.floor(n)-(!date1904&&n>=61?1:0))*86400000);
 if(!Number.isFinite(day.getTime())||day.getUTCFullYear()>9999)return raw;
 const date=day.toISOString().slice(0,10);return kind==='datetime'?date+' '+clock:date;
}
export function readWorkXlsxValues(buffer:Buffer,sheetName:string,range:string):string[][]{
 const parts=new Map(readOoxmlArchive(buffer).map(p=>[p.name,p.data]));
 const xml=(name:string,required=true)=>{
  const part=parts.get(name);if(!part){if(required)return bad('В Excel отсутствует необходимая часть книги.');return '';}
  const s=part.toString('utf8');if(/<!DOCTYPE|<!ENTITY/i.test(s))return bad('Неподдерживаемые XML-объявления в Excel.');return s;
 };
 const book=xml('xl/workbook.xml'),rels=xml('xl/_rels/workbook.xml.rels');
 const relationships=new Map<string,string>();
 for(const m of tags(rels,'Relationship')){
  const a=attrs(m[0]);if(a.TargetMode==='External'||!a.Target||!a.Id||!a.Type?.endsWith('/worksheet'))continue;
  const path=a.Target.startsWith('/')?a.Target.slice(1):posix.normalize('xl/'+a.Target);
  if(path.startsWith('xl/')&&parts.has(path))relationships.set(a.Id,path);
 }
 const sheets=new Map<string,string>();
 for(const m of tags(book,'sheet')){
  const a=attrs(m[0]),id=a['r:id']??Object.entries(a).find(([k])=>k.endsWith(':id'))?.[1];
  const path=id?relationships.get(id):undefined;if(a.name&&path)sheets.set(a.name,path);
 }
 const path=sheets.get(sheetName);if(!path)return bad('Лист «'+sheetName+'» не найден в Excel. Доступные листы: '+[...sheets.keys()].slice(0,25).join(', ').slice(0,500));
 const end=coordinate(range.split(':')[1]??'');if(!range.startsWith('A1:')||!end||end.row>=2000||(end.row+1)*(end.column+1)>100000)return bad('Недопустимый диапазон Excel.');
 const date1904=[...tags(book,'workbookPr')].some(m=>['1','true'].includes(attrs(m[0]).date1904));
 const shared=[...elements(xml('xl/sharedStrings.xml',false),'si')].map(m=>richText(m[0]));
 const styles=xml('xl/styles.xml',false),custom=new Map<number,string>();
 for(const m of tags(styles,'numFmt')){const a=attrs(m[0]);if(a.numFmtId&&a.formatCode)custom.set(Number(a.numFmtId),a.formatCode);}
 const formats=[...tags(content(styles,'cellXfs'),'xf')].map(m=>{const id=Number(attrs(m[0]).numFmtId??0);return formatKind(id,custom.get(id));});
 const sheet=xml(path),data=content(sheet,'sheetData'),rows:string[][]=[];
 if(!data&& !/<(?:[\w.-]+:)?sheetData\b[^>]*\/>/.test(sheet))return bad('В листе Excel отсутствуют данные.');
 for(const m of elements(data,'c')){
  const cell=m[0],a=attrs(opening(cell)),p=coordinate(a.r??'');
  if(!p||p.row>end.row||p.column>end.column)continue;
  const raw=decode(content(cell,'v'));let value='';
  if(a.t==='s'){
   const i=Number(raw);if(raw===''||!Number.isSafeInteger(i)||i<0||i>=shared.length)return bad('Повреждённая таблица общих строк Excel.');value=shared[i];
  }else if(a.t==='inlineStr')value=richText(content(cell,'is'));
  else if(a.t==='e')value=raw||'#ERROR!';
  else if(a.t==='d'){
   const match=/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/.exec(raw);value=match?match[1]+(match[2]?' '+match[2]:''):raw;
  }else if(a.t==='b')value=raw==='1'?'TRUE':'FALSE';
  else if(a.t==='str')value=raw;
  else value=formattedNumber(raw,formats[Number(a.s??0)]??'number',date1904);
  // Cached formula result only; never execute formulas, macros or external links.
  if(!value.trim())continue;
  while(rows.length<=p.row)rows.push([]);
  const row=rows[p.row];while(row.length<=p.column)row.push('');
  if(row[p.column])return bad('Повторяющийся адрес ячейки Excel.');
  row[p.column]=value.trim();
 }
 // Do not fill all merged cells: merged titles would produce duplicate excursions.
 // The existing schedule parser carries dates across empty cells/rows, and times
 // across the parameter block. Keep those original anchor coordinates intact.
 return rows;
}
