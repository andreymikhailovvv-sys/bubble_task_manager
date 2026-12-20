import { test } from 'node:test';
import assert from 'node:assert/strict';
import { economicRouter } from '../src/routes/economic.js';
import { prisma } from '../src/db/prisma.js';
import { economicProposalView } from '../src/services/economic-ai-proposals.service.js';

const start = '2026-12-01T00:00:00.000Z', end = '2027-01-01T00:00:00.000Z';
const query = { start, end, kind:'EXPENSE', category:'Без категории' };
function request(params:Record<string,string>) {
  const handler = economicRouter.stack.find(layer => layer.route?.path === '/report/operations')!.route!.stack[0].handle;
  return new Promise<any>((resolve,reject) => {
    const res = { status(code:number){ return {json:()=>resolve(code)}; }, json:resolve };
    handler({user:{id:'owner'},query:params} as any,res as any,reject);
  });
}

test('only report kinds and valid ranges are accepted',async()=>{
  for (const invalid of [{kind:'TRANSFER'},{kind:'DEBT'},{end:start},{category:' '}])
    assert.equal(await request({...query,...invalid}),400);
});

test('report detail matches owner, UTC bounds, normalized category and stable page boundary',async t=>{
  const original = {...prisma.economicOperation};
  t.after(()=>{for(const key of ["groupBy","findMany","findFirst"] as const) (prisma.economicOperation as any)[key]=original[key];});
  const scope={userId:'owner',isAdjustment:false,kind:'EXPENSE',occurredAt:{gte:new Date(start),lt:new Date(end)}};
  const groups=[null,' ', 'Без категории','Рестораны'].map(category=>({category}));
  (prisma.economicOperation as any).groupBy = (async ({where}:any)=>{
    assert.deepEqual(where,scope);
    return groups;
  });
  const selected={...scope,OR:groups.slice(0,3)};
  (prisma.economicOperation as any).findMany = (async ({where,take,orderBy}:any)=>{
    assert.deepEqual(where,selected);
    assert.deepEqual(orderBy,[{occurredAt:'desc'},{id:'desc'}]);
    assert.equal(take,51);
    return Array.from({length:51},(_,i)=>({id:String(i),title:'Кофе',amountMinor:101n,occurredAt:start,sourceAccount:{name:'Карта'}}));
  });
  (prisma.economicOperation as any).findFirst = (async ({where}:any)=>{
    assert.deepEqual(where,{...selected,id:'other'});
    return null;
  });
  const page=await request(query);
  assert.equal(page.nextCursor,'49');
  assert.equal(page.operations.length,50);
  assert.equal(page.operations[0].accountName,'Карта');
  assert.equal(page.operations.reduce((n:bigint,row:any)=>n+BigInt(row.amountMinor),0n),5050n);
  assert.equal(await request({...query,cursor:'other'}),409);
});

test('financial proposal retains both transfer accounts and hides unknown IDs',()=>{
  const {details}=economicProposalView({
    id:'1',messageId:null,entity:'operation',action:'update',targetId:'2',
    payload:{sourceAccountId:'new'},before:{sourceAccountId:'old',targetAccountId:'missing-id'},
    after:null,status:'PENDING',autoApplied:false,error:null,createdAt:new Date(),appliedEntityId:null
  },new Map([['old','Карта'],['new','Вклад']]));
  assert.deepEqual(details,['Счёт: Карта → Вклад','Счёт получения: Выбранный счёт']);
});
