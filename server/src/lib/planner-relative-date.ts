/** Russian conversational convention requested by product: after midnight,
 * "tomorrow" usually means the upcoming daytime, until 05:00 local time. */
export function plannerRelativeDateRule(now:Date,timeZone:string):string{
 let parts:Intl.DateTimeFormatPart[];
 try{parts=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(now);}
 catch{parts=new Intl.DateTimeFormat('en-CA',{timeZone:'UTC',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(now);}
 const get=(kind:string)=>parts.find(part=>part.type===kind)?.value??'';
 const today=get('year')+'-'+get('month')+'-'+get('day');
 const night=Number(get('hour'))<5;
 const tomorrow=new Date(today+'T12:00:00Z');tomorrow.setUTCDate(tomorrow.getUTCDate()+1);
 const intended=night?today:tomorrow.toISOString().slice(0,10);
 return 'Правило календарных дат: с 00:00 до 04:59 по локальному времени пользователя слово «завтра» в просьбах назначить задачу, напоминание, событие или отложенное действие означает наступивший календарный день (сегодня), после 05:00 — следующий календарный день. Для этого запроса «сегодня» = '+today+', «завтра» в таком действии = '+intended+'. Явная дата, уточнение «следующий календарный день» или «через 24 часа» всегда имеют приоритет. Не назначай уже прошедшее время: если указанный час прошёл, уточни. При подтверждении покажи фактическую дату.';
}
