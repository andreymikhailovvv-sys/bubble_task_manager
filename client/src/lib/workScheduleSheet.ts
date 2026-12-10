import type {WorkScheduleEvent} from './api';
import {calendarLocal} from './workScheduleCalendar';
export const SHEET_ROWS=[
 ['title','Название экскурсии'],['customerName','Организация/Ф.И.О.'],['customerPhone','Имя, телефон'],['participantDetails','Кол-во человек'],['paymentItemId','платно/бесплатно'],['paymentComment','Комментарий к оплате'],['transport','Транспорт'],['notes','Другой комментарий'],['guideMemberIds','Экскурсовод'],['recordedByMemberId','Кто записал группу'],['time','Время']
] as const;
export type SheetRow=typeof SHEET_ROWS[number][0];
export type SheetSettings={preset?:'cosmos'|'territory';columns:number;width:number;start:number;end:number;rows:string[];publicRows:boolean;notice:string;orientation:'grid'|'records';labels:Record<string,string>};
export const defaultSheetSettings:SheetSettings={preset:'cosmos',columns:5,width:160,start:11,end:21,rows:SHEET_ROWS.filter(r=>r[0]!=='time').map(r=>r[0]),publicRows:true,notice:'',orientation:'grid',labels:{}};
export const basicSheetSettings:SheetSettings={columns:2,width:160,start:9,end:18,rows:['title','notes'],publicRows:false,notice:'',orientation:'grid',labels:{title:'Название записи',notes:'Примечания'}};
export const territorySheetSettings:SheetSettings={preset:'territory',columns:1,width:200,start:10,end:20,rows:['paymentComment','time','title','participantDetails','guideMemberIds','customerPhone','notes'],publicRows:false,notice:'',orientation:'records',labels:{paymentComment:'Служебная отметка',title:'Название программы',participantDetails:'Фактическое кол-во, Сумма',customerPhone:'Контакт заказчика',notes:'Примечания'}};
export function normalizeSheetSettings(raw:unknown):SheetSettings{
 const v=raw&&typeof raw==='object'?raw as Partial<SheetSettings>&{preset?:string}:{};
 const base=v.preset==='cosmos'?defaultSheetSettings:v.preset==='territory'?territorySheetSettings:basicSheetSettings;
 const number=(x:unknown,min:number,max:number,fallback:number)=>typeof x==='number'&&Number.isInteger(x)&&x>=min&&x<=max?x:fallback;
 const start=number(v.start,0,23,base.start),end=number(v.end,start,23,Math.max(start,base.end));
 return {preset:v.preset==='cosmos'||v.preset==='territory'?v.preset:undefined,columns:number(v.columns,1,12,base.columns),width:number(v.width,100,320,base.width),start,end,rows:Array.isArray(v.rows)?[...new Set([...v.rows.filter(r=>typeof r==='string'),'title'])].slice(0,110):[...base.rows],publicRows:typeof v.publicRows==='boolean'?v.publicRows:base.publicRows,notice:typeof v.notice==='string'?v.notice.slice(0,1000):'',orientation:v.orientation==='records'?'records':v.orientation==='grid'?'grid':base.orientation,labels:{...base.labels,...(v.labels??{})}};
}
export function sheetSlot(event:WorkScheduleEvent){const local=calendarLocal(event.startsAt);return {day:local.slice(0,10),minute:Number(local.slice(11,13))*60+Number(local.slice(14,16))};}
export function sheetSlots(events:WorkScheduleEvent[],settings:SheetSettings){
 const slots=new Set<number>();
 for(let h=settings.start;h<=settings.end;h++){slots.add(h*60);if(settings.publicRows&&h<19&&h<settings.end)slots.add(h*60+30);}
 for(const e of events)slots.add(sheetSlot(e).minute);
 return [...slots].sort((a,b)=>a-b);
}

export const SHEET_ROW_HEIGHT=32;
export const SHEET_FROZEN_WIDTH=230;
export const SHEET_HEADER_HEIGHT=114;
export type SheetWindow={start:number;end:number;before:number;after:number};
/** Pixel window with overscan; items never change the total scroll extent. */
export function sheetWindow(sizes:readonly number[],offset:number,viewport:number,overscan:number):SheetWindow{
 const left=Math.max(0,offset-overscan),right=Math.max(left,offset+Math.max(1,viewport)+overscan);
 let start=0,before=0;while(start<sizes.length&&before+sizes[start]<=left){before+=sizes[start++];}
 let end=start,edge=before;while(end<sizes.length&&edge<right)edge+=sizes[end++];
 const total=sizes.reduce((a,b)=>a+b,0);return {start,end,before,after:Math.max(0,total-edge)};
}
export const SHEET_COLORS=[
 {name:'Без заливки',background:null,foreground:null},
 {name:'Серый',background:'#e7e7e7',foreground:'#36343c'},
 {name:'Красный',background:'#f4cccc',foreground:'#722b3c'},
 {name:'Персиковый',background:'#fce5cd',foreground:'#70431f'},
 {name:'Жёлтый',background:'#ffe599',foreground:'#69510e'},
 {name:'Зелёный',background:'#d9ead3',foreground:'#31563a'},
 {name:'Бирюзовый',background:'#d0ece8',foreground:'#285a54'},
 {name:'Голубой',background:'#cfe2f3',foreground:'#294f79'},
 {name:'Лавандовый',background:'#d9d2e9',foreground:'#4b3873'},
 {name:'Розовый',background:'#ead1dc',foreground:'#743b55'},
] as const;
export const SHEET_TEXT_COLORS=[{name:'По теме',color:null},{name:'Графит',color:'#282432'},{name:'Красный',color:'#a13d56'},{name:'Зелёный',color:'#247653'},{name:'Синий',color:'#3f658e'},{name:'Фиолетовый',color:'#6650a4'},{name:'Коричневый',color:'#955d23'},{name:'Белый',color:'#ffffff'}] as const;

export function resolveChoices(value:string,options:readonly {id:string;label:string}[],multiple=false):string[]|null{
 const norm=(s:string)=>s.trim().toLocaleLowerCase('ru-RU');
 const terms=(multiple?value.split(';'):[value]).map(norm).filter(Boolean);
 const result:string[]=[];
 for(const term of terms){const matches=options.filter(o=>norm(o.label)===term);if(matches.length!==1)return null;if(!result.includes(matches[0].id))result.push(matches[0].id);}
 return result;
}

export function parseSheetTime(day:string,text:string){
 const match=/^\s*(\d{1,2})[.:/](\d{2})(?:\s*[-–—]\s*(\d{1,2})[.:/](\d{2}))?\s*$/.exec(text);
 if(!match)return null;
 const h=Number(match[1]),m=Number(match[2]);if(h>23||m>59)return null;
 const start=h*60+m;let end=start+60;
 if(match[3]){const eh=Number(match[3]),em=Number(match[4]);if(eh>23||em>59)return null;end=eh*60+em;if(end<=start)end+=1440;}
 return {startsAt:new Date(Date.parse(day+'T00:00:00+03:00')+start*60000).toISOString(),endsAt:new Date(Date.parse(day+'T00:00:00+03:00')+end*60000).toISOString()};
}
