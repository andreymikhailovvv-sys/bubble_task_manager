export type StrikeStatus={userId:string;today:string;qualified:boolean;streak:number;best:number;checkpoint:number|null;nextCheckpoint:number|null;daysUntil:number|null;days:{key:string;offset:number;qualified:boolean;checkpoint:number|null}[]};
export function strikeDayWord(n:number){return n%100>=11&&n%100<=14?'дней':n%10===1?'день':n%10>=2&&n%10<=4?'дня':'дней';}
export const strikeWeekday=(key:string)=>new Intl.DateTimeFormat('ru-RU',{weekday:'short',timeZone:'UTC'}).format(new Date(key+'T12:00:00Z'));
