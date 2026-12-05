import type {WorkScheduleEvent} from './api';
import {calendarLocal} from './workScheduleCalendar';
export const SHEET_ROWS=[
 ['title','Название экскурсии'],['customerName','Организация/Ф.И.О.'],['customerPhone','Имя, телефон'],['participantDetails','Кол-во человек'],['paymentItemId','платно/бесплатно'],['paymentComment','Комментарий к оплате'],['transport','Транспорт'],['notes','Другой комментарий'],['guideMemberIds','Экскурсовод'],['recordedByMemberId','Кто записал группу']
] as const;
export type SheetRow=typeof SHEET_ROWS[number][0];
export type SheetSettings={columns:number;width:number;start:number;end:number;rows:string[];publicRows:boolean;notice:string};
export const defaultSheetSettings:SheetSettings={columns:5,width:160,start:11,end:21,rows:SHEET_ROWS.map(r=>r[0]),publicRows:true,notice:''};
export function normalizeSheetSettings(raw:unknown):SheetSettings{
 const v=raw&&typeof raw==='object'?raw as Partial<SheetSettings>:{};
 const number=(x:unknown,min:number,max:number,fallback:number)=>typeof x==='number'&&Number.isInteger(x)&&x>=min&&x<=max?x:fallback;
 const start=number(v.start,0,23,11),end=number(v.end,start,23,Math.max(start,21));
 return {columns:number(v.columns,1,12,5),width:number(v.width,100,320,160),start,end,rows:Array.isArray(v.rows)?[...new Set(['title',...v.rows.filter(r=>typeof r==='string')])].slice(0,110):[...defaultSheetSettings.rows],publicRows:v.publicRows!==false,notice:typeof v.notice==='string'?v.notice.slice(0,1000):''};
}
export function sheetSlot(event:WorkScheduleEvent){const local=calendarLocal(event.startsAt);return {day:local.slice(0,10),minute:Number(local.slice(11,13))*60+Number(local.slice(14,16))};}
export function sheetSlots(events:WorkScheduleEvent[],settings:SheetSettings){
 const slots=new Set<number>();
 for(let h=settings.start;h<=settings.end;h++){slots.add(h*60);if(settings.publicRows&&h<19&&h<settings.end)slots.add(h*60+30);}
 for(const e of events)slots.add(sheetSlot(e).minute);
 return [...slots].sort((a,b)=>a-b);
}
