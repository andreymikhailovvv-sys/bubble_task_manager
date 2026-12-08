export function socialToday(now=new Date()){
 return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
}
export function addSocialDays(value:string,days:number){
 const date=new Date(value+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10);
}
export function socialMonday(value:string){
 return addSocialDays(value,-((new Date(value+'T00:00:00Z').getUTCDay()+6)%7));
}
export function shiftSocialMonth(month:string,step:number){
 const date=new Date(month+'-01T00:00:00Z');date.setUTCMonth(date.getUTCMonth()+step);return date.toISOString().slice(0,7);
}
export function socialMonthWeeks(month:string){
 const first=socialMonday(month+'-01'),last=addSocialDays(shiftSocialMonth(month,1)+'-01',-1);
 const weeks:string[][]=[];
 for(let start=first;start<=last;start=addSocialDays(start,7))weeks.push(Array.from({length:7},(_,i)=>addSocialDays(start,i)));
 return weeks;
}
export function socialDateLabel(day:string){
 return new Date(day+'T00:00:00Z').toLocaleDateString('ru-RU',{timeZone:'UTC',day:'numeric',month:'long'});
}
export function socialMonthLabel(month:string){
 return new Date(month+'-01T00:00:00Z').toLocaleDateString('ru-RU',{timeZone:'UTC',month:'long',year:'numeric'});
}
