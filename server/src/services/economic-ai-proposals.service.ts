import { proposalPreviewText } from '../lib/proposal-preview-text.js';
import { normalizeEconomicPositions, normalizeEconomicCalculation, economicOperationTitle } from '../lib/economic-operation-details.js';
import { Prisma } from '@prisma/client';
import { ECONOMIC_BASE_CATEGORIES } from '../lib/economic-category-presets.js';
import { prisma } from '../db/prisma.js';
import { economicAccountMovementMinor, recordEconomicBalanceAdjustment } from './economic-account-balance.service.js';
import { debtOperationKind, debtOperationTitle, type EconomicDebtDirection } from '../lib/economic-debt.js';
import { assertEconomicActionBatch, isEconomicCategoryOnlyUpdate, canonicalEconomicAction, EconomicActionError, type EconomicAction, type EconomicEntity } from './economic-ai-action-validation.service.js';

type Tx = Prisma.TransactionClient;
type Snapshot = Record<string,string|number|boolean|null>;
function no(message:string,status=409):never { throw new EconomicActionError(message,status); }
const iso=(d:Date|null)=>d?.toISOString()??null;
const snapshot = (entity:EconomicEntity,row:any):Snapshot => {
  if(entity==='account')return {id:row.id,name:row.name,accountType:row.accountType,creditLimitMinor:row.creditLimitMinor?.toString()??null,openingBalanceMinor:row.openingBalanceMinor.toString(),updatedAt:iso(row.updatedAt)};
  if(entity==='operation')return {id:row.id,kind:row.kind,amountMinor:row.amountMinor.toString(),
    sourceAccountId:row.sourceAccountId,targetAccountId:row.targetAccountId,category:row.category,
    title:row.title,note:row.note,occurredAt:iso(row.occurredAt),updatedAt:iso(row.updatedAt),
    ...(row.positionsJson && row.positionsJson !== '[]' ? { positionsJson: row.positionsJson } : {}),
    ...(row.calculation ? { calculation: row.calculation } : {})};
  if(entity==='category')return {id:row.id,kind:row.kind,name:row.name,createdAt:iso(row.createdAt)};
  if(entity==='debt')return {id:row.id,direction:row.direction,counterparty:row.counterparty,amountMinor:row.amountMinor.toString(),
    paidMinor:row.paidMinor.toString(),note:row.note,dueAt:iso(row.dueAt),
    postedToAccount:row.postedToAccount,accountId:row.accountId,updatedAt:iso(row.updatedAt)};
  return {id:row.id,name:row.name,lender:row.lender,principalMinor:row.principalMinor.toString(),
    paidMinor:row.paidMinor.toString(),annualRateBps:row.annualRateBps,termMonths:row.termMonths,
    startDate:iso(row.startDate),monthlyPaymentOverrideMinor:row.monthlyPaymentOverrideMinor?.toString()??null,
    paymentDate:iso(row.paymentDate),remindersEnabled:row.remindersEnabled,
    isClosed:row.isClosed,updatedAt:iso(row.updatedAt)};
};
// PostgreSQL JSONB normalizes object key order. A byte-for-byte JSON.stringify
// comparison falsely reports conflicts after a successful write. Compare the
// canonical structure, not the insertion order of the snapshot's properties.
function stable(value:unknown):string{
  if(Array.isArray(value))return '['+value.map(stable).join(',')+']';
  if(value!==null&&typeof value==='object'){
    const obj=value as Record<string,unknown>;
    return '{'+Object.keys(obj).sort()
      .map(key=>JSON.stringify(key)+':'+stable(obj[key])).join(',')+'}';
  }
  return JSON.stringify(value);
}
const same=(a:unknown,b:unknown)=>stable(a)===stable(b);
const owned=async(tx:Tx,owner:string,ids:string[])=>{
  const unique=[...new Set(ids)];
  if(unique.length!==ids.length)no('Счета операции должны различаться.');
  const rows=await tx.economicAccount.findMany({where:{userId:owner,id:{in:unique}},select:{id:true,currency:true}});
  if(rows.length!==unique.length||rows.some(x=>x.currency!=='RUB'))no('Счёт не найден или не принадлежит пользователю.');
};
export async function readEconomicEntity(tx:Tx,owner:string,entity:EconomicEntity,id:string):Promise<Snapshot|null>{
  if(entity==='account'){
    const row=await tx.economicAccount.findFirst({where:{id,userId:owner}});
    if(!row)return null;
    return {...snapshot(entity,row), balanceMinor:
      (row.openingBalanceMinor + await economicAccountMovementMinor(tx,owner,row.id)).toString()};
  }
  if(entity==='operation'){const row=await tx.economicOperation.findFirst({where:{id,userId:owner}});
    if(row?.debtId||row?.loanId||row?.isAdjustment)no('Связанную с обязательством или корректирующую операцию меняйте вручную.');
    return row?snapshot(entity,row):null;}
  if(entity==='category'){const row=await tx.economicCategory.findFirst({where:{id,userId:owner}});return row?snapshot(entity,row):null;}
  if(entity==='debt'){const row=await tx.economicDebt.findFirst({where:{id,userId:owner}});return row?snapshot(entity,row):null;}
  const row=await tx.economicLoan.findFirst({where:{id,userId:owner}});return row?snapshot(entity,row):null;
}
// Deletions preserve the full ledger row, including its recurrence template.
async function deletableOperationSnapshot(tx:Tx,owner:string,id:string):Promise<Snapshot>{
  const row=await tx.economicOperation.findFirst({where:{id,userId:owner}});
  if(!row||row.debtId||row.loanId||row.isAdjustment||!['INCOME','EXPENSE','TRANSFER'].includes(row.kind))
    no('Удаление через ИИ доступно только для обычных операций без связанного обязательства или корректировки.');
  return {...snapshot('operation',row),createdAt:iso(row.createdAt),
    recurrenceJson:row.recurrenceJson==null?null:JSON.stringify(row.recurrenceJson),nextRepeatAt:iso(row.nextRepeatAt)};
}
const without=(data:Record<string,unknown>,keys:string[]):EconomicAction['payload'] =>
  Object.fromEntries(Object.entries(data).filter(([key])=>keys.includes(key))) as EconomicAction['payload'];
const dates=(input:unknown)=>input===null||input===undefined?null:new Date(String(input));
function checkLoan(body:Record<string,unknown>){
  const amount=BigInt(String(body.principalMinor));
  const rate=Number(body.annualRateBps)/10000/12;
  const term=Number(body.termMonths);
  const monthly=rate?Number(amount)*rate/(1-Math.pow(1+rate,-term)):Number(amount)/term;
  const total=BigInt(Math.round(monthly))*BigInt(term);
  if(BigInt(String(body.paidMinor??'0'))>(total>amount?total:amount))
    no('Сумма погашения превышает стоимость кредита.');
  if(body.remindersEnabled && !body.paymentDate)no('Для напоминаний нужна дата платежа.');
}
async function checkReminders(tx:Tx,owner:string,body:Record<string,unknown>){
  if(body.remindersEnabled && !await tx.user.count({where:{id:owner,telegramChatId:{not:null}}}))
    no('Для напоминаний подключите Telegram-бот Планировыча.');
}
const primary=async(tx:Tx,owner:string)=>{
  const row=await tx.economicAccount.findFirst({where:{userId:owner},orderBy:[{isPrimary:'desc'},{createdAt:'asc'}]});
  if(!row)no('Сначала создайте счёт.');
  return row.id;
};
async function mutateDebt(tx:Tx,owner:string,targetId:string|null,body:Record<string,unknown>):Promise<string>{
  const posted=body.postedToAccount===true;
  if(targetId&&await tx.economicOperation.count({where:{userId:owner,debtId:targetId,debtPhase:{startsWith:'PAYMENT:'}}}))no('Долг с отдельными платежами редактируйте вручную, чтобы сохранить историю.');
  const account=posted ? (typeof body.accountId==='string'?body.accountId:await primary(tx,owner)) : null;
  if(account)await owned(tx,owner,[account]);
  const amountMinor=BigInt(String(body.amountMinor));
  const paidMinor=BigInt(String(body.paidMinor??'0'));
  if(paidMinor>amountMinor)no('Погашение превышает сумму долга.');
  const direction=String(body.direction) as EconomicDebtDirection;
  const counterparty=String(body.counterparty);
  const data={
    direction,counterparty,amountMinor,paidMinor,note:body.note===undefined?null:body.note as string|null,
    dueAt:dates(body.dueAt),postedToAccount:posted,accountId:account,isClosed:paidMinor===amountMinor
  };
  const debt=targetId
    ? await tx.economicDebt.update({where:{id:targetId,userId:owner},data})
    : await tx.economicDebt.create({data:{userId:owner,...data}});
  if(!account){
    await tx.economicOperation.deleteMany({where:{userId:owner,debtId:debt.id}});
    return debt.id;
  }
  const funding=await tx.economicOperation.findFirst({where:{userId:owner,debtId:debt.id,debtPhase:'FUNDING'}});
  const fundingData={sourceAccountId:account,kind:debtOperationKind(direction,'FUNDING'),amountMinor,
    title:debtOperationTitle(direction,'FUNDING',counterparty)};
  if(funding)await tx.economicOperation.update({where:{id:funding.id},data:fundingData});
  else await tx.economicOperation.create({data:{
    ...fundingData,userId:owner,debtId:debt.id,debtPhase:'FUNDING',
    category:'Долги',occurredAt:debt.createdAt
  }});
  const settlement=await tx.economicOperation.findFirst({where:{userId:owner,debtId:debt.id,debtPhase:'SETTLEMENT'}});
  if(paidMinor>0n){
    const settleData={sourceAccountId:account,kind:debtOperationKind(direction,'SETTLEMENT'),
      amountMinor:paidMinor,title:debtOperationTitle(direction,'SETTLEMENT',counterparty)};
    if(settlement)await tx.economicOperation.update({where:{id:settlement.id},data:settleData});
    else await tx.economicOperation.create({data:{
      ...settleData,userId:owner,debtId:debt.id,debtPhase:'SETTLEMENT',category:'Долги'
    }});
  }else if(settlement)await tx.economicOperation.delete({where:{id:settlement.id}});
  return debt.id;
}
async function mutate(tx:Tx,owner:string,action:EconomicAction,record:Snapshot|null):Promise<string>{
  const d={...record,...action.payload} as Record<string,unknown>;
  if(action.entity==='account'){
    if(typeof d.name!=='string'||!d.name.trim())no('Укажите название счёта.');
    const initial = action.payload.balanceMinor ?? d.openingBalanceMinor ?? '0';
    const accountType=String(d.accountType??'STANDARD');
    if(!['STANDARD','CREDIT_CARD'].includes(accountType))no('Неизвестный тип счёта.');
    const creditLimitMinor=accountType==='CREDIT_CARD' && d.creditLimitMinor!=null
      ? BigInt(String(d.creditLimitMinor)) : null;
    if(accountType==='CREDIT_CARD' && (!creditLimitMinor || creditLimitMinor<=0n))
      no('Для кредитной карты требуется кредитный лимит.');
    if(action.action==='create'){
      const balance=BigInt(String(initial));
      if(accountType==='CREDIT_CARD' && (balance<0n||balance>creditLimitMinor!))
        no('Доступный остаток должен быть в пределах кредитного лимита.');
      return (await tx.economicAccount.create({data:{
        userId:owner,name:d.name as string,openingBalanceMinor:balance,
        accountType,creditLimitMinor
      }})).id;
    }
    const row=await tx.economicAccount.findFirst({where:{id:action.targetId!,userId:owner}});
    if(!row)no('Счёт не найден.',404);
    if(row.accountType!==accountType){
      if(row.isPrimary && accountType==='CREDIT_CARD')
        no('Основной денежный счёт нельзя преобразовать в кредитную карту.');
      const operations=await tx.economicOperation.count({
        where:{userId:owner,OR:[{sourceAccountId:row.id},{targetAccountId:row.id}]}
      });
      if(operations)no('Тип счёта с операциями изменить нельзя.');
    }
    const oldCurrent=row.openingBalanceMinor+await economicAccountMovementMinor(tx,owner,row.id);
    const targetBalance=action.payload.balanceMinor !== undefined
      ? BigInt(String(action.payload.balanceMinor)) : oldCurrent;
    if(accountType==='CREDIT_CARD' && (targetBalance<0n||targetBalance>creditLimitMinor!))
      no('Доступный остаток должен быть в пределах кредитного лимита.');
    await tx.economicAccount.update({where:{id:action.targetId!,userId:owner},data:{
      name:d.name as string,accountType,creditLimitMinor
    }});
    if(action.payload.balanceMinor !== undefined)
      await recordEconomicBalanceAdjustment(tx,owner,row.id,row.openingBalanceMinor,targetBalance);
    return action.targetId!;
  }
  if(action.entity==='category'){
    if(!['INCOME','EXPENSE'].includes(String(d.kind))||typeof d.name!=='string')no('Некорректная категория.');
    const values={name:d.name as string,kind:String(d.kind)};
    if(action.action==='create')return (await tx.economicCategory.create({data:{userId:owner,...values}})).id;
    await tx.economicCategory.update({where:{id:action.targetId!,userId:owner},
      data:{name:values.name}});return action.targetId!;
  }
  if(action.entity==='operation'){
    if(!['INCOME','EXPENSE','TRANSFER'].includes(String(d.kind)))no('Недопустимый тип операции.');
    if(typeof d.sourceAccountId!=='string'||!d.amountMinor)no('Укажите счёт и сумму.');
    const title=economicOperationTitle(d.title,d.kind);
    if(title===null)no('Некорректное название операции.');
    const transferred=d.kind==='TRANSFER';
    const target=transferred?String(d.targetAccountId??''):null;
    if(transferred&&!target)no('Для перевода нужен счёт получателя.');
    const sourceAccountId=d.sourceAccountId as string;
    await owned(tx,owner,[sourceAccountId,...(target?[target]:[])]);
    // Resolve or create the named category in the same serializable transaction
    // as the approved operation, never during unconfirmed AI preparation.
    let category: string | null = transferred || d.category == null ? null : String(d.category).trim();
    if(category && (d.kind==='INCOME'||d.kind==='EXPENSE')){
      const kind=String(d.kind);
      const normalized=category.toLocaleLowerCase('ru-RU');
      const preset=ECONOMIC_BASE_CATEGORIES[d.kind].find(name=>name.toLocaleLowerCase('ru-RU')===normalized);
      if(preset)category=preset;
      else {
        const existing=await tx.economicCategory.findFirst({where:{userId:owner,kind,name:{equals:category,mode:'insensitive'}},orderBy:{createdAt:'asc'}});
        if(existing)category=existing.name;
        else {
          if(category.length>60)no('Название новой категории не должно превышать 60 символов.');
          const created=await tx.economicCategory.upsert({
            where:{userId_kind_name:{userId:owner,kind,name:category}},
            create:{userId:owner,kind,name:category},update:{}
          });
          category=created.name;
        }
      }
    }
    // Category-only edits must not rewrite financial amounts, positions or dates.
    if(isEconomicCategoryOnlyUpdate(action)){
      if(transferred)no('У перевода между счетами нет категории.');
      await tx.economicOperation.update({where:{id:action.targetId!,userId:owner},data:{category}});
      return action.targetId!;
    }
    const values={
      kind:String(d.kind),sourceAccountId,targetAccountId:target,
      amountMinor:BigInt(String(d.amountMinor)),title:title!,
      note:d.note==null?null:String(d.note),category,
      positionsJson:normalizeEconomicPositions(d.positionsJson), calculation: (()=>{
        if(action.payload.amountMinor!==undefined&&record?.amountMinor!==action.payload.amountMinor&&action.payload.calculation===undefined)return null;
        try{return normalizeEconomicCalculation(d.calculation,BigInt(String(d.amountMinor)));}catch(cause){throw new EconomicActionError((cause as Error).message);}
      })(),
      occurredAt:dates(d.occurredAt)??new Date()
    };
    if(action.action==='create')return (await tx.economicOperation.create({data:{userId:owner,...values}})).id;
    await tx.economicOperation.update({where:{id:action.targetId!,userId:owner},data:values});
    return action.targetId!;
  }
  if(action.entity==='debt'){
    if(!['OWE','OWED_TO_ME'].includes(String(d.direction))||!d.counterparty||!d.amountMinor)no('Некорректный долг.');
    return mutateDebt(tx,owner,action.targetId,d);
  }
  if(!d.name||!d.startDate||!d.principalMinor||d.annualRateBps===undefined||d.termMonths===undefined)
    no('Недостаточно параметров кредита.');
  checkLoan(d);await checkReminders(tx,owner,d);
  const values={
    name:String(d.name),lender:d.lender==null?null:String(d.lender),
    principalMinor:BigInt(String(d.principalMinor)),
    paidMinor:BigInt(String(d.paidMinor??'0')),annualRateBps:Number(d.annualRateBps),
    termMonths:Number(d.termMonths),startDate:dates(d.startDate)!,
    monthlyPaymentOverrideMinor:d.monthlyPaymentOverrideMinor==null?null:BigInt(String(d.monthlyPaymentOverrideMinor)),
    paymentDate:dates(d.paymentDate),remindersEnabled:d.remindersEnabled===true,
    isClosed:d.isClosed===true
  };
  if(action.action==='create')return (await tx.economicLoan.create({data:{userId:owner,...values}})).id;
  if(record?.paidMinor!==values.paidMinor.toString()&&await tx.economicOperation.count({where:{userId:owner,loanId:action.targetId!}}))no('Сумму погашения исправляйте через отдельные платежи.');
  await tx.economicLoan.update({where:{id:action.targetId!,userId:owner},data:values});
  return action.targetId!;
}
const TITLES:Record<EconomicEntity,string>={
  account:'счёта',operation:'операции',debt:'долга',loan:'кредита',category:'категории'
};
export function economicProposalView(row:{
  id:string;messageId:string|null;entity:string;action:string;targetId:string|null;
  payload:unknown;before:unknown;after:unknown;status:string;autoApplied:boolean;error:string|null;
  createdAt:Date;appliedEntityId:string|null;
},accountNames:ReadonlyMap<string,string>=new Map()){
  const d=(row.payload&&typeof row.payload==='object'?row.payload:{}) as Record<string,unknown>;
  const old=(row.before&&typeof row.before==='object'?row.before:{}) as Record<string,unknown>;
  const name=String(d.name??d.title??d.counterparty??old.name??old.title??old.counterparty??'');
  const value=d.amountMinor??d.principalMinor??d.balanceMinor??d.openingBalanceMinor??d.paidMinor??(row.action==='delete'?old.amountMinor:undefined);
  const amount=typeof value==='string'&&/^-?\d+$/.test(value)
    ? (Number(BigInt(value))/100).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽' : null;
  const description=[proposalPreviewText(name),amount].filter(Boolean).join(' · ');
  const fieldNames:Record<string,string>={
    name:'Название',title:'Название',counterparty:'Контрагент',
    kind:'Тип',direction:'Направление',balanceMinor:'Баланс',openingBalanceMinor:'Баланс',
    amountMinor:'Сумма',principalMinor:'Сумма кредита',paidMinor:'Выплачено',
    category:'Категория',sourceAccountId:'Счёт',targetAccountId:'Счёт получения',accountId:'Счёт долга',note:'Примечание',dueAt:'Срок возврата',
    annualRateBps:'Ставка (б.п.)',termMonths:'Срок (месяцев)',startDate:'Дата начала',
    positionsJson:'Позиции',calculation:'Калькуляция',occurredAt:'Дата операции',lender:'Кредитор',paymentDate:'Дата платежа',
    postedToAccount:'Проводка по счёту',remindersEnabled:'Напоминания',isClosed:'Закрыт'
  };
  const display=(key:string,value:unknown)=>{
    if(key==='positionsJson')return normalizeEconomicPositions(value)==='[]'?'нет':(JSON.parse(normalizeEconomicPositions(value)) as unknown[]).length+' поз.';
    if(value===null)return 'не указано';
    if(['sourceAccountId','targetAccountId','accountId'].includes(key))
      return accountNames.get(String(value)) ?? 'Выбранный счёт';
    if(typeof value==='boolean')return value?'да':'нет';
    // The user-facing financial chip must never display EXPENSE / INCOME enums.
    if(key==='kind'){
      if(row.entity==='operation')return 'Финансовая операция';
      const localized:Record<string,string>={INCOME:'Доход',EXPENSE:'Расход',TRANSFER:'Перевод'};
      return localized[String(value)]??String(value);
    }
    if(key.endsWith('Minor')&&typeof value==='string'&&/^-?\d+$/.test(value))
      return (Number(BigInt(value))/100).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽';
    return String(value);
  };
  const accountKeys = ['sourceAccountId','targetAccountId','accountId'];
  const fields = { ...(row.action==='delete'?old:d) };
  if (row.action==='update') {
    for (const key of accountKeys) if (!(key in fields) && old[key] != null) fields[key] = old[key];
  }
  const details=Object.entries(fields).filter(([k])=>fieldNames[k])
    .filter(([key],index)=>index<8 || accountKeys.includes(key)).map(([key,value])=>
    (fieldNames[key]??key)+': '+
      (row.action==='update'&&old[key]!==undefined&&old[key]!==value?display(key,old[key])+' → ':'')+
      display(key,value)
  ).map(proposalPreviewText);
  return {id:row.id,messageId:row.messageId,entity:row.entity,action:row.action,
    status:row.status,autoApplied:row.autoApplied,error:row.error,description,
    payload:d,before:old,
    title:(row.action==='create'?'Создание ':row.action==='delete'?'Удаление ':'Изменение ')+(TITLES[row.entity as EconomicEntity]??'данных'),details,
    createdAt:row.createdAt.toISOString(),targetId:row.targetId,appliedEntityId:row.appliedEntityId};
}
export async function economicAccountNames(owner:string,db:Tx=prisma){
  const accounts=await db.economicAccount.findMany({where:{userId:owner},select:{id:true,name:true}});
  return new Map(accounts.map(account=>[account.id,account.name]));
}
export type PreparedEconomicProposal={action:EconomicAction;before:Snapshot|null};
export async function prepareEconomicProposals(owner:string,actions:EconomicAction[]):Promise<PreparedEconomicProposal[]>{
  assertEconomicActionBatch(actions);
  // Bulk recategorization reads snapshots in one owner-scoped query, not N queries.
  if(actions.length>5){
    const rows=await prisma.economicOperation.findMany({where:{userId:owner,id:{in:actions.map(a=>a.targetId!)},debtId:null,loanId:null,isAdjustment:false,kind:{in:['EXPENSE','INCOME']}}});
    const byId=new Map(rows.map(row=>[row.id,row]));
    return actions.map(action=>{
      const row=byId.get(action.targetId!);
      if(!row)no('Операция недоступна или её категория не может быть изменена.');
      return {action,before:snapshot('operation',row)};
    });
  }
  const result:PreparedEconomicProposal[]=[];
  for(const action of actions){
    const before=action.action==='delete'?await deletableOperationSnapshot(prisma,owner,action.targetId!):action.action==='update'?await readEconomicEntity(prisma,owner,action.entity,action.targetId!):null;
    if(action.action!=='create'&&!before)no('Запись не найдена или недоступна.');
    if(action.action==='update'&&action.entity==='operation'&&!before)no('Нельзя редактировать долговую операцию.');
    result.push({action,before});
  }
  return result;
}
export async function saveEconomicProposals(tx:Tx,owner:string,messageId:string,prepared:PreparedEconomicProposal[]){
  if(prepared.length>5){
    await tx.economicAiProposal.createMany({data:prepared.map(item=>({
      userId:owner,messageId,entity:item.action.entity,action:item.action.action,
      targetId:item.action.targetId,payload:item.action.payload as Prisma.InputJsonValue,
      ...(item.before?{before:item.before as Prisma.InputJsonValue}:{})
    }))});
    const rows=await tx.economicAiProposal.findMany({where:{userId:owner,messageId},orderBy:[{createdAt:'asc'},{id:'asc'}]});
    const names=await economicAccountNames(owner,tx);
    return rows.map(row=>economicProposalView(row,names));
  }
  const rows=[];
  for(const item of prepared){
    rows.push(await tx.economicAiProposal.create({
      data:{
        userId:owner,messageId,entity:item.action.entity,action:item.action.action,
        targetId:item.action.targetId,payload:item.action.payload as Prisma.InputJsonValue,
        ...(item.before?{before:item.before as Prisma.InputJsonValue}:{})
      }
    }));
  }
  const names=await economicAccountNames(owner,tx);
  return rows.map(row=>economicProposalView(row,names));
}
export async function listEconomicProposalViews(owner:string,messageId:string){
  const rows=await prisma.economicAiProposal.findMany({
    where:{userId:owner,messageId},orderBy:{createdAt:'asc'}
  });
  const names=await economicAccountNames(owner);
  return rows.map(row=>economicProposalView(row,names));
}
export async function getEconomicProposalView(owner:string,id:string){
  const row=await prisma.economicAiProposal.findFirst({where:{userId:owner,id}});
  if(!row)no('Предложение не найдено.',404);
  return economicProposalView(row,await economicAccountNames(owner));
}
/** Select options are owner-scoped and fetched by both React and native Android. */
export async function economicProposalOptions(owner:string){
  const [accounts,categories]=await Promise.all([
    prisma.economicAccount.findMany({where:{userId:owner},orderBy:[{isPrimary:'desc'},{createdAt:'asc'}],
      select:{id:true,name:true,isPrimary:true,currency:true}}),
    prisma.economicCategory.findMany({where:{userId:owner},orderBy:{createdAt:'asc'},
      select:{name:true,kind:true}})
  ]);
  return {accounts,categories};
}

/** Update a chip's editable fields. Pending suggestions stay pending until approved;
 * already applied suggestions edit the SAME persisted entity in a serializable
 * transaction. Stale cards cannot overwrite later changes or another user's data. */
export async function editEconomicProposal(owner:string,id:string,input:unknown){
  if(!input||typeof input!=='object'||Array.isArray(input))no('Недопустимые данные чипа.',400);
  const submitted=input as Record<string,unknown>;
  return prisma.$transaction(async tx=>{
    const row=await tx.economicAiProposal.findFirst({where:{id,userId:owner}});
    if(!row)no('Предложение не найдено.',404);
    if(!['PENDING','APPLIED'].includes(row.status))no('Это предложение нельзя изменить.');
    if(row.action==='delete'){
      if(same(submitted.expectedPayload,row.payload)&&same(submitted.payload,row.payload))return economicProposalView(row,await economicAccountNames(owner,tx));
      no('Предложение удаления не редактируется. Его можно подтвердить или отклонить.');
    }
    if(!same(submitted.expectedPayload,row.payload))
      no('Карточка была изменена в другом окне. Обновите её перед редактированием.');
    const action=canonicalEconomicAction({
      entity:row.entity,action:row.action,targetId:row.targetId,payload:submitted.payload
    });
    if(same(action.payload,row.payload))return economicProposalView(row,await economicAccountNames(owner,tx));
    if(row.status==='PENDING'){
      const changed=await tx.economicAiProposal.update({
        where:{id},data:{payload:action.payload as Prisma.InputJsonValue,error:null}
      });
      return economicProposalView(changed,await economicAccountNames(owner,tx));
    }
    if(!row.appliedEntityId)no('Не найден ID применённой записи.');
    const current=await readEconomicEntity(tx,owner,action.entity,row.appliedEntityId);
    if(!current||!same(current,row.after))
      no('Запись уже изменена после применения. Обновите финансовые данные.');
    if(action.entity==='category'&&action.action==='create'){
      // A newly created category is owned by this proposal. Both its name and
      // its income/expense type remain editable after auto-application.
      await tx.economicCategory.update({
        where:{id:row.appliedEntityId,userId:owner},
        data:{name:String(action.payload.name),kind:String(action.payload.kind)}
      });
    }else{
      const updatedAction=canonicalEconomicAction({
        entity:action.entity,action:'update',targetId:row.appliedEntityId,payload:action.payload
      });
      await mutate(tx,owner,updatedAction,current);
    }
    const after=await readEconomicEntity(tx,owner,action.entity,row.appliedEntityId);
    if(!after)no('Не удалось проверить обновлённую запись.');
    const changed=await tx.economicAiProposal.update({
      where:{id},data:{payload:action.payload as Prisma.InputJsonValue,
        after:after as Prisma.InputJsonValue,error:null}
    });
    return economicProposalView(changed,await economicAccountNames(owner,tx));
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
}

function requireExpectedCategory(row:{entity:string;action:string;targetId:string|null;payload:unknown},expectedCategory:string|undefined){
  if(expectedCategory===undefined)return;
  const action=canonicalEconomicAction(row);
  if(!isEconomicCategoryOnlyUpdate(action)||action.payload.category!==expectedCategory)
    no('Категория предложения изменилась. Обновите список перед подтверждением.');
}
export async function applyEconomicProposal(owner:string,id:string,auto=false,expectedCategory?:string){
  return prisma.$transaction(async tx=>{
    const row=await tx.economicAiProposal.findFirst({where:{id,userId:owner}});
    if(!row)no('Предложение не найдено.',404);
    requireExpectedCategory(row,expectedCategory);
    if(row.status!=='PENDING'||(auto&&row.action==='delete'))return economicProposalView(row,await economicAccountNames(owner,tx));
    const claim=await tx.economicAiProposal.updateMany({
      where:{id,userId:owner,status:'PENDING'},data:{status:'APPLYING'}
    });
    if(claim.count!==1)no('Предложение уже обрабатывается.');
    const action=canonicalEconomicAction({
      entity:row.entity,action:row.action,targetId:row.targetId,payload:row.payload
    });
    const before=action.action==='delete'?await deletableOperationSnapshot(tx,owner,action.targetId!):action.action==='update'
      ? await readEconomicEntity(tx,owner,action.entity,action.targetId!):null;
    if(action.action!=='create'&&(!before||!same(before,row.before)))
      no('Данные изменились после предложения. Обновите запрос, чтобы избежать перезаписи.');
    if(action.action==='delete'){
      const op=await tx.economicOperation.delete({where:{id:action.targetId!,userId:owner}});
      const updated=await tx.economicAiProposal.update({where:{id},data:{status:'APPLIED',after:Prisma.JsonNull,appliedEntityId:op.id,autoApplied:false,appliedAt:new Date(),error:null}});
      return economicProposalView(updated,await economicAccountNames(owner,tx));
    }
    const entityId=await mutate(tx,owner,action,before);
    const after=await readEconomicEntity(tx,owner,action.entity,entityId);
    if(!after)no('Не удалось проверить результат применения.');
    const updated=await tx.economicAiProposal.update({
      where:{id},data:{status:'APPLIED',before:before as Prisma.InputJsonValue ?? Prisma.JsonNull,
        after:after as Prisma.InputJsonValue,appliedEntityId:entityId,
        autoApplied:auto,appliedAt:new Date(),error:null}
    });
    return economicProposalView(updated,await economicAccountNames(owner,tx));
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
}
export async function rejectEconomicProposal(owner:string,id:string,expectedCategory?:string){
  const row=await prisma.economicAiProposal.findFirst({where:{id,userId:owner}});
  if(!row)no('Предложение не найдено.',404);
  requireExpectedCategory(row,expectedCategory);
  if(row.status==='PENDING'){
    await prisma.economicAiProposal.updateMany({where:{id,userId:owner,status:'PENDING'},data:{status:'REJECTED'}});
  }
  return getEconomicProposalView(owner,id);
}
export async function undoEconomicProposal(owner:string,id:string,expectedCategory?:string){
  return prisma.$transaction(async tx=>{
    const row=await tx.economicAiProposal.findFirst({where:{id,userId:owner}});
    if(!row)no('Предложение не найдено.',404);
    requireExpectedCategory(row,expectedCategory);
    if(row.status!=='APPLIED')return economicProposalView(row,await economicAccountNames(owner,tx));
    const claim=await tx.economicAiProposal.updateMany({
      where:{id,userId:owner,status:'APPLIED'},data:{status:'UNDOING'}
    });
    if(claim.count!==1)no('Предложение уже обрабатывается.');
    const action=canonicalEconomicAction({
      entity:row.entity,action:row.action,targetId:row.targetId,payload:row.payload
    });
    const entityId=row.appliedEntityId;
    if(!entityId)no('Нельзя восстановить запись: нет ID результата.');
    if(action.action==='delete'){
      if(await tx.economicOperation.findUnique({where:{id:entityId}}))no('Запись уже существует.');
      const old=row.before as Snapshot|null;
      if(!old||typeof old.sourceAccountId!=='string'||typeof old.amountMinor!=='string'||typeof old.kind!=='string'||typeof old.title!=='string')no('Нет сохранённой версии операции.');
      const target=typeof old.targetAccountId==='string'?old.targetAccountId:null;
      await owned(tx,owner,[old.sourceAccountId,...(target?[target]:[])]);
      await tx.economicOperation.create({data:{id:entityId,userId:owner,sourceAccountId:old.sourceAccountId,targetAccountId:target,kind:old.kind,amountMinor:BigInt(old.amountMinor),title:old.title,note:typeof old.note==='string'?old.note:null,category:typeof old.category==='string'?old.category:null,occurredAt:new Date(String(old.occurredAt)),positionsJson:normalizeEconomicPositions(old.positionsJson),calculation:typeof old.calculation==='string'?old.calculation:null,createdAt:old.createdAt?new Date(String(old.createdAt)):undefined,recurrenceJson:typeof old.recurrenceJson==='string'?JSON.parse(old.recurrenceJson) as Prisma.InputJsonValue:Prisma.DbNull,nextRepeatAt:old.nextRepeatAt?new Date(String(old.nextRepeatAt)):null}});
      const updated=await tx.economicAiProposal.update({where:{id},data:{status:'UNDONE',undoneAt:new Date(),error:null}});
      return economicProposalView(updated,await economicAccountNames(owner,tx));
    }
    const current=await readEconomicEntity(tx,owner,action.entity,entityId);
    if(!current||!same(current,row.after))
      no('Запись уже изменена после действия ИИ. Отмена перезаписала бы новые изменения.');
    if(action.action==='create'){
      if(action.entity==='account'){
        const operations=await tx.economicOperation.count({where:{userId:owner,OR:[{sourceAccountId:entityId},{targetAccountId:entityId}]}});
        const debts=await tx.economicDebt.count({where:{userId:owner,accountId:entityId}});
        if(operations||debts)no('Счёт уже используется. Удаление отменено.');
        await tx.economicAccount.delete({where:{id:entityId,userId:owner,isPrimary:false}});
      }else if(action.entity==='operation')
        await tx.economicOperation.delete({where:{id:entityId,userId:owner,debtId:null}});
      else if(action.entity==='debt')
        await tx.economicDebt.delete({where:{id:entityId,userId:owner}});
      else if(action.entity==='loan')
        await tx.economicLoan.delete({where:{id:entityId,userId:owner}});
      else await tx.economicCategory.delete({where:{id:entityId,userId:owner}});
    }else{
      if(!row.before||typeof row.before!=='object'||Array.isArray(row.before))
        no('Нет предыдущей версии записи для отмены.');
      const before=row.before as Record<string,unknown>;
      const revertFields:Record<EconomicEntity,string[]>={
        account:['name','balanceMinor','accountType','creditLimitMinor'],
        operation:['kind','amountMinor','sourceAccountId','targetAccountId','category','title','note','occurredAt','positionsJson','calculation'],
        debt:['direction','counterparty','amountMinor','paidMinor','note','dueAt','postedToAccount','accountId'],
        loan:['name','lender','principalMinor','paidMinor','annualRateBps','termMonths',
          'startDate','monthlyPaymentOverrideMinor','paymentDate','remindersEnabled','isClosed'],
        category:['name']
      };
      await mutate(tx,owner,{entity:action.entity,action:'update',targetId:entityId,
        payload:{...(action.entity==='operation'?{positionsJson:'[]',calculation:null}:{}),...without(before,revertFields[action.entity])} as EconomicAction['payload']},current);
    }
    const updated=await tx.economicAiProposal.update({
      where:{id},data:{status:'UNDONE',undoneAt:new Date(),error:null}
    });
    return economicProposalView(updated,await economicAccountNames(owner,tx));
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
}

/** A single authenticated request for a reviewed group of category proposals.
 * Each operation still goes through its original serializable approval/undo.
 * Return authoritative individual outcomes, including conflicts; never claim all applied.
 */
export async function mutateEconomicCategoryBatch(owner:string,messageId:string,raw:unknown){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))no('Неверный пакет категорий.',400);
  const input=raw as {action?:unknown;items?:unknown};
  if(input.action!=='approve'&&input.action!=='reject'&&input.action!=='undo')no('Неизвестное действие.',400);
  if(!Array.isArray(input.items)||!input.items.length||input.items.length>100)no('Допускается от 1 до 100 предложений.',400);
  const items=input.items.map(value=>{
    if(!value||typeof value!=='object'||Array.isArray(value))no('Неверное предложение.',400);
    const item=value as {id?:unknown;category?:unknown};
    if(typeof item.id!=='string'||!/^[A-Za-z0-9_-]{8,128}$/.test(item.id)||typeof item.category!=='string'||!item.category.trim()||item.category.length>60)
      no('Неверное предложение.',400);
    return {id:item.id,category:item.category};
  });
  const ids=items.map(x=>x.id);
  if(new Set(ids).size!==ids.length)no('Повторяющиеся предложения.',400);
  const rows=await prisma.economicAiProposal.findMany({where:{userId:owner,messageId,id:{in:ids}}});
  if(rows.length!==items.length)no('Предложения не найдены.',404);
  const byId=new Map(rows.map(row=>[row.id,row]));
  // Check all members before any mutation. Recheck inside each apply/undo transaction.
  for(const item of items)requireExpectedCategory(byId.get(item.id)!,item.category);
  const failures:Array<{id:string;error:string}>=[];
  for(const item of items){
    try{
      const view=input.action==='approve'?await applyEconomicProposal(owner,item.id,false,item.category)
        :input.action==='undo'?await undoEconomicProposal(owner,item.id,item.category)
        :await rejectEconomicProposal(owner,item.id,item.category);
      const expected=input.action==='approve'?'APPLIED':input.action==='undo'?'UNDONE':'REJECTED';
      if(view.status!==expected)failures.push({id:item.id,error:'Статус изменился, действие не выполнено.'});
    }catch(cause){failures.push({id:item.id,error:cause instanceof EconomicActionError?cause.message:'Не удалось обработать запись.'});}
  }
  return {proposals:await listEconomicProposalViews(owner,messageId),failures};
}
