import type { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { EconomicActionError, type EconomicEntity } from './economic-ai-action-validation.service.js';

export function parseFinanceLookupArgs(value:unknown):{entity:EconomicEntity;query:string;exactCategory:boolean;offset:number;limit:number}{
  const row=value&&typeof value==='object'&&!Array.isArray(value)
    ? value as Record<string,unknown>:{};
  if(!['account','operation','debt','loan','category'].includes(String(row.entity)))
    throw new EconomicActionError('Неизвестный тип финансовой записи.');
  if(typeof row.query!=='string'||row.query.trim().length<2||row.query.trim().length>100)
    throw new EconomicActionError('Укажите поисковый запрос длиной от 2 до 100 символов.');
  const exactCategory=row.exactCategory===true;
  const offset=row.offset??0,limit=row.limit??(exactCategory?50:10);
  if((row.exactCategory!=null&&typeof row.exactCategory!=='boolean')||
    typeof offset!=='number'||!Number.isSafeInteger(offset)||offset<0||offset>100000||
    typeof limit!=='number'||!Number.isInteger(limit)||limit<1||limit>50||
    (row.entity!=='operation'&&(exactCategory||offset!==0||limit!==10)))
    throw new EconomicActionError('Неверные параметры финансового поиска.');
  return {entity:row.entity as EconomicEntity,query:row.query.trim(),exactCategory,offset,limit};
}
export type SearchedEconomicRecord={
  id:string;entity:EconomicEntity;title:string;
  amountMinor?:string;kind?:string;accountId?:string|null;
  updatedAt?:string;createdAt?:string;
  categoryName?:string;categoryKind?:string;
  debtLinked?:boolean;category?:string|null;occurredAt?:string;
};
/** Owner-scoped, bounded read-only lookup. Older items stay outside the
 * recurring prompt budget until the model asks for an exact record. */
export async function findEconomicRecords(owner:string,args:unknown):Promise<SearchedEconomicRecord[]>{
  const {entity,query}=parseFinanceLookupArgs(args);
  if(entity==='account'){
    const rows=await prisma.economicAccount.findMany({where:{userId:owner,
      OR:[{name:{contains:query,mode:'insensitive'}},{id:query}]},
      take:10,orderBy:{updatedAt:'desc'}});
    return rows.map(x=>({entity,id:x.id,title:x.name,
      amountMinor:x.openingBalanceMinor.toString(),updatedAt:x.updatedAt.toISOString()}));
  }
  if(entity==='operation'){
    const rows=await prisma.economicOperation.findMany({where:{userId:owner,
      OR:[{title:{contains:query,mode:'insensitive'}},{category:{contains:query,mode:'insensitive'}},{id:query}]},
      take:10,orderBy:{occurredAt:'desc'}});
    return rows.map(x=>({entity,id:x.id,title:x.title,kind:x.kind,
      debtLinked:Boolean(x.debtId||x.loanId),amountMinor:x.amountMinor.toString(),
      accountId:x.sourceAccountId,updatedAt:x.updatedAt.toISOString()}));
  }
  if(entity==='debt'){
    const rows=await prisma.economicDebt.findMany({where:{userId:owner,
      OR:[{counterparty:{contains:query,mode:'insensitive'}},{id:query}]},
      take:10,orderBy:{updatedAt:'desc'}});
    return rows.map(x=>({entity,id:x.id,title:x.counterparty,kind:x.direction,
      amountMinor:x.amountMinor.toString(),accountId:x.accountId,
      updatedAt:x.updatedAt.toISOString()}));
  }
  if(entity==='loan'){
    const rows=await prisma.economicLoan.findMany({where:{userId:owner,
      OR:[{name:{contains:query,mode:'insensitive'}},{lender:{contains:query,mode:'insensitive'}},{id:query}]},
      take:10,orderBy:{updatedAt:'desc'}});
    return rows.map(x=>({entity,id:x.id,title:x.name,
      amountMinor:x.principalMinor.toString(),updatedAt:x.updatedAt.toISOString()}));
  }
  const rows=await prisma.economicCategory.findMany({where:{userId:owner,
    OR:[{name:{contains:query,mode:'insensitive'}},{id:query}]},
    take:10,orderBy:{createdAt:'desc'}});
  return rows.map(x=>({entity,id:x.id,title:x.name,categoryName:x.name,
    categoryKind:x.kind,createdAt:x.createdAt.toISOString()}));
}

/** Exact category lookup and deterministic pagination for production Code Mode. */
export async function findEconomicRecordsPage(owner:string,args:unknown){
  const {entity,query,exactCategory,offset,limit}=parseFinanceLookupArgs(args);
  if(entity!=='operation'){
    const records=await findEconomicRecords(owner,args);
    return {records,total:records.length<10?records.length:null,hasMore:records.length===10?null:false,nextOffset:null};
  }
  const where:Prisma.EconomicOperationWhereInput=exactCategory
    ? {userId:owner,category:{equals:query,mode:'insensitive'},kind:{in:['EXPENSE','INCOME']},debtId:null,loanId:null,isAdjustment:false}
    : {userId:owner,OR:[{title:{contains:query,mode:'insensitive'}},{category:{contains:query,mode:'insensitive'}},{id:query}]};
  const [total,rows]=await prisma.$transaction([
    prisma.economicOperation.count({where}),
    prisma.economicOperation.findMany({where,skip:offset,take:limit,orderBy:[{occurredAt:'desc'},{id:'desc'}],
      select:{id:true,title:true,category:true,kind:true,amountMinor:true,sourceAccountId:true,occurredAt:true,updatedAt:true,debtId:true,loanId:true}})
  ],{isolationLevel:'RepeatableRead'});
  const records:SearchedEconomicRecord[]=rows.map(x=>({entity,id:x.id,title:x.title,category:x.category,kind:x.kind,
    debtLinked:Boolean(x.debtId||x.loanId),amountMinor:x.amountMinor.toString(),accountId:x.sourceAccountId,
    occurredAt:x.occurredAt.toISOString(),updatedAt:x.updatedAt.toISOString()}));
  const hasMore=offset+records.length<total;
  return {records,total,hasMore,nextOffset:hasMore?offset+records.length:null};
}
