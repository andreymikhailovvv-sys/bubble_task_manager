import type {Prisma} from '@prisma/client';
const allowedRows=['title','customerName','customerPhone','participantDetails','paymentItemId','paymentComment','transport','notes','guideMemberIds','recordedByMemberId','time'];
export const cosmosLayout={preset:'cosmos',orientation:'grid',columns:5,width:160,start:11,end:21,publicRows:true,rows:allowedRows.filter(k=>k!=='time'),notice:''};
export const territoryLayout={preset:'territory',orientation:'records',columns:1,width:200,start:10,end:20,publicRows:false,rows:['paymentComment','time','title','participantDetails','guideMemberIds','customerPhone','notes'],notice:'',labels:{paymentComment:'Служебная отметка',title:'Название программы',participantDetails:'Фактическое кол-во, Сумма',customerPhone:'Контакт заказчика',notes:'Примечания'}};
export function jsonObject(value:unknown):Record<string,unknown>{return value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};}
export function parseScheduleLayout(value:unknown){
 const b=jsonObject(value),int=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max;
 if(!['grid','records'].includes(String(b.orientation))||!int(b.columns,1,12)||!int(b.width,100,320)||!int(b.start,0,23)||!int(b.end,0,23)||Number(b.start)>Number(b.end)||typeof b.publicRows!=='boolean'||typeof b.notice!=='string'||b.notice.length>1000||!Array.isArray(b.rows)||b.rows.length>110||!b.rows.includes('title'))return null;
 const rows=[...new Set(b.rows)];if(rows.some(k=>typeof k!=='string'||(!allowedRows.includes(k)&&!/^custom:[a-zA-Z0-9_-]{1,128}$/.test(k))))return null;
 const labels:Record<string,string>={};for(const [key,val] of Object.entries(jsonObject(b.labels))){if(!rows.includes(key)||typeof val!=='string'||val.length>120)return null;labels[key]=val;}
 return {...(b.preset==='cosmos'||b.preset==='territory'?{preset:b.preset}:{}),orientation:b.orientation as string,columns:b.columns as number,width:b.width as number,start:b.start as number,end:b.end as number,publicRows:b.publicRows,notice:b.notice,rows:rows as string[],labels};
}
export const excursionTemplate=[
 {code:'venues',name:'Площадки',items:['Космос','Слово','Буран']},
 {code:'excursion_types',name:'Виды экскурсий',items:['Групповая','Сборная','Индивидуальная','VIP']},
 {code:'payment_types',name:'Способы оплаты',items:['бесплатно, ждем письмо','бесплатно, есть письмо','бесплатно, по гостевым','бесплатно, по гостевым (но есть письмо)','платно, безнал','платно, в кассе','платно, в кассе или на сайте','бесплатно, по регистрации на таймпад']},
 {code:'booking_sources',name:'Источники записи',items:['Телефон','Сайт','Электронная почта','На месте']}
];
export async function applySchedulePreset(tx:Prisma.TransactionClient,organizationId:string,preset:'cosmos'|'territory'){
 const org=await tx.organization.findUniqueOrThrow({where:{id:organizationId},select:{scheduleLayouts:true}});
 const entries=preset==='cosmos'?excursionTemplate:[{code:'venues',name:'Площадки',items:['Территория']}];
 const layouts=jsonObject(org.scheduleLayouts);
 for(const entry of entries){
  let dictionary=await tx.organizationDictionary.findUnique({where:{organizationId_code:{organizationId,code:entry.code}}});
  const wasMissing=!dictionary;
  if(!dictionary)dictionary=await tx.organizationDictionary.create({data:{organizationId,code:entry.code,name:entry.name}});
  if(dictionary.archivedAt)continue;
  for(const label of entry.items){
   let item=await tx.organizationDictionaryItem.findFirst({where:{dictionaryId:dictionary.id,label:{equals:label,mode:'insensitive'}}});
   if(!item&& (entry.code==='venues'||wasMissing))item=await tx.organizationDictionaryItem.create({data:{dictionaryId:dictionary.id,label,sortOrder:await tx.organizationDictionaryItem.count({where:{dictionaryId:dictionary.id}})}});
   if(item&&!item.archivedAt&&entry.code==='venues'){const current=jsonObject(layouts[item.id]);layouts[item.id]=Object.keys(current).length?{...current,preset}:preset==='cosmos'?cosmosLayout:territoryLayout;}
  }
 }
 await tx.organization.update({where:{id:organizationId},data:{scheduleLayouts:layouts as Prisma.InputJsonObject}});
}
export function mergeSheetText(previous:unknown,incoming:unknown,validKeys:readonly string[]){
 const result:Record<string,string>={};for(const [k,v] of Object.entries(jsonObject(previous)))if(typeof v==='string')result[k]=v;
 if(incoming===undefined)return result;
 if(!incoming||typeof incoming!=='object'||Array.isArray(incoming))return null;
 for(const [k,v] of Object.entries(jsonObject(incoming))){if(!validKeys.includes(k)||!(v===null||typeof v==='string'&&v.length<=20000))return null;if(v===null||v==='')delete result[k];else result[k]=v;}
 return result;
}
