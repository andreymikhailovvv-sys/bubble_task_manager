import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import { prisma } from '../src/db/prisma.js';
import { operationRecurrenceData, dispatchEconomicOperationRepeats } from '../src/services/economic-operation-recurrence.service.js';
import { canonicalEconomicAction } from '../src/services/economic-ai-action-validation.service.js';
import { recordEconomicPayment } from '../src/services/economic-obligation-payments.service.js';
import { economicAccountMovementMinor } from '../src/services/economic-account-balance.service.js';
import { applyEconomicProposal, editEconomicProposal, undoEconomicProposal, rejectEconomicProposal, prepareEconomicProposals } from '../src/services/economic-ai-proposals.service.js';

const action=(entity:string,kind:string,payload:Record<string,unknown>,targetId:string|null=null)=>
  canonicalEconomicAction({entity,action:kind,targetId,payload});
test('Economic AI applies and reverses real PostgreSQL ledger changes without crossing user boundaries',async()=>{
  assert.ok(process.env.DATABASE_URL?.startsWith('postgresql://'),'This integration test requires ephemeral PostgreSQL');
  const suffix=randomUUID();
  const [a,b]=await Promise.all([
    prisma.user.create({data:{email:'econ-tester-a-'+suffix+'@example.test'}}),
    prisma.user.create({data:{email:'econ-tester-b-'+suffix+'@example.test'}})
  ]);
  try{
    const account=await prisma.economicAccount.create({data:{
      userId:a.id,name:'Основной',isPrimary:true,openingBalanceMinor:100000n
    }});
    const other=await prisma.economicAccount.create({data:{
      userId:b.id,name:'Чужой',isPrimary:true,openingBalanceMinor:100000n
    }});
    const propose=async(userId:string,input:ReturnType<typeof action>)=>{
      const [prepared]=await prepareEconomicProposals(userId,[input]);
      return prisma.economicAiProposal.create({data:{
        userId,entity:input.entity,action:input.action,targetId:input.targetId,
        payload:input.payload,before:prepared.before??undefined
      }});
    };

    // 1. Create an expense. A second approval cannot duplicate it.
    const expense=await propose(a.id,action('operation','create',{
      kind:'EXPENSE',title:'Бензин',amountMinor:'25000',sourceAccountId:account.id
    }));
    const race=await Promise.allSettled([
      applyEconomicProposal(a.id,expense.id),applyEconomicProposal(a.id,expense.id)
    ]);
    assert.ok(race.some(x=>x.status==='fulfilled'));
    assert.equal(await prisma.economicOperation.count({where:{userId:a.id,title:'Бензин'}}),1);
    assert.equal((await prisma.economicAiProposal.findUniqueOrThrow({where:{id:expense.id}})).status,'APPLIED');
    assert.equal(await economicAccountMovementMinor(prisma,a.id,account.id),-25000n);
    // Correcting an already applied (including auto-applied) chip updates
    // the same row, without double-spending or duplicating the transaction.
    const previousPayload=(await prisma.economicAiProposal.findUniqueOrThrow({
      where:{id:expense.id}})).payload;
    const revised=await editEconomicProposal(a.id,expense.id,{
      expectedPayload:previousPayload,payload:{
        kind:'EXPENSE',title:'Бензин',amountMinor:'30000',sourceAccountId:account.id,
        category:'Транспорт'
      }
    });
    assert.equal(revised.status,'APPLIED');
    assert.equal(await prisma.economicOperation.count({where:{userId:a.id,title:'Бензин'}}),1);
    assert.equal((await prisma.economicOperation.findFirstOrThrow({
      where:{userId:a.id,title:'Бензин'}})).amountMinor,30000n);
    assert.equal(await economicAccountMovementMinor(prisma,a.id,account.id),-30000n);
    await assert.rejects(()=>editEconomicProposal(a.id,expense.id,{
      expectedPayload:previousPayload,payload:{kind:'EXPENSE',title:'Неверно',
        amountMinor:'50000',sourceAccountId:account.id}
    }),/Карточка была изменена/);
    await assert.rejects(()=>editEconomicProposal(b.id,expense.id,{
      expectedPayload:previousPayload,payload:{kind:'EXPENSE',title:'Чужое',
        amountMinor:'50000',sourceAccountId:other.id}
    }),/не найдено/);
    await assert.rejects(()=>undoEconomicProposal(b.id,expense.id),/не найдено/);
    assert.equal((await undoEconomicProposal(a.id,expense.id)).status,'UNDONE');
    assert.equal(await prisma.economicOperation.count({where:{userId:a.id,title:'Бензин'}}),0);

    // Deletion requires explicit approval even with automatic mode.
    const deletionTarget=await prisma.economicOperation.create({data:{userId:a.id,kind:'EXPENSE',title:'Удаляемая запись',amountMinor:4000n,sourceAccountId:account.id}});
    const deletion=await propose(a.id,action('operation','delete',{},deletionTarget.id));
    await assert.rejects(()=>applyEconomicProposal(b.id,deletion.id),/не найден/);
    assert.equal((await applyEconomicProposal(a.id,deletion.id,true)).status,'PENDING');
    assert.equal(await economicAccountMovementMinor(prisma,a.id,account.id),-4000n);
    assert.equal((await applyEconomicProposal(a.id,deletion.id)).status,'APPLIED');
    assert.equal(await prisma.economicOperation.findUnique({where:{id:deletionTarget.id}}),null);
    assert.equal(await economicAccountMovementMinor(prisma,a.id,account.id),0n);
    assert.equal((await undoEconomicProposal(a.id,deletion.id)).status,'UNDONE');
    assert.equal(await economicAccountMovementMinor(prisma,a.id,account.id),-4000n);
    await prisma.economicOperation.delete({where:{id:deletionTarget.id}});

    // Independent payments preserve account history and cannot be duplicated.
    {
    const paymentAccount=await prisma.economicAccount.create({data:{userId:a.id,name:'Для платежей',openingBalanceMinor:100000n}});
    const debt=await prisma.economicDebt.create({data:{userId:a.id,direction:'OWE',counterparty:'Тест',amountMinor:100000n,postedToAccount:false}});
    const paymentId='payment-'+randomUUID();
    await recordEconomicPayment(a.id,'debts',debt.id,paymentAccount.id,20000n,paymentId);
    await recordEconomicPayment(a.id,'debts',debt.id,paymentAccount.id,20000n,paymentId);
    await recordEconomicPayment(a.id,'debts',debt.id,account.id,30000n,'payment-'+randomUUID());
    assert.equal((await prisma.economicDebt.findUniqueOrThrow({where:{id:debt.id}})).paidMinor,50000n);
    assert.equal(await prisma.economicOperation.count({where:{debtId:debt.id}}),2);
    assert.equal(await economicAccountMovementMinor(prisma,a.id,paymentAccount.id),-20000n);
    assert.equal(await economicAccountMovementMinor(prisma,a.id,account.id),-30000n);
    await assert.rejects(()=>recordEconomicPayment(a.id,'debts',debt.id,other.id,100n,'payment-'+randomUUID()),/Счёт не найден/);
    await assert.rejects(()=>recordEconomicPayment(a.id,'debts',debt.id,paymentAccount.id,50001n,'payment-'+randomUUID()),/превышает/);
    const loan=await prisma.economicLoan.create({data:{userId:a.id,name:'Тест кредит',principalMinor:120000n,annualRateBps:0,termMonths:12,startDate:new Date()}});
    await recordEconomicPayment(a.id,'loans',loan.id,paymentAccount.id,10000n,'payment-'+randomUUID());
    assert.equal((await prisma.economicLoan.findUniqueOrThrow({where:{id:loan.id}})).paidMinor,10000n);
    assert.equal(await economicAccountMovementMinor(prisma,a.id,paymentAccount.id),-30000n);
    await prisma.economicOperation.deleteMany({where:{userId:a.id,OR:[{debtId:debt.id},{loanId:loan.id}]}});
    await prisma.economicDebt.delete({where:{id:debt.id}});
    await prisma.economicLoan.delete({where:{id:loan.id}});
    await prisma.economicAccount.delete({where:{id:paymentAccount.id}});
    }

    // Pending chip can be edited before first approval.
    const pending=await propose(a.id,action('operation','create',{
      kind:'EXPENSE',title:'Продукты',amountMinor:'5000',sourceAccountId:account.id
    }));
    await editEconomicProposal(a.id,pending.id,{
      expectedPayload:pending.payload,payload:{
        kind:'EXPENSE',title:'Продукты',amountMinor:'7800',
        sourceAccountId:account.id,category:'Продукты'
      }
    });
    const saved=await applyEconomicProposal(a.id,pending.id);
    const pendingRecord=await prisma.economicOperation.findUniqueOrThrow({
      where:{id:saved.appliedEntityId!}
    });
    assert.equal(pendingRecord.amountMinor,7800n);
    assert.equal(pendingRecord.category,'Продукты');
    const customName='Гольф '+suffix.slice(0,8);
    const custom=await propose(a.id,action('operation','create',{
      kind:'EXPENSE',title:'Тренировка',amountMinor:'1000',sourceAccountId:account.id,category:customName
    }));
    assert.equal(await prisma.economicCategory.count({where:{userId:a.id,name:customName}}),0);
    const customApplied=await applyEconomicProposal(a.id,custom.id);
    const customRow=await prisma.economicOperation.findUniqueOrThrow({where:{id:customApplied.appliedEntityId!}});
    assert.equal(customRow.category,customName);
    assert.equal(await prisma.economicCategory.count({where:{userId:a.id,kind:'EXPENSE',name:customName}}),1);
    assert.equal(await prisma.economicCategory.count({where:{userId:b.id,name:customName}}),0);
    const repeat=await propose(a.id,action('operation','create',{
      kind:'EXPENSE',title:'Тренировка 2',amountMinor:'1000',sourceAccountId:account.id,category:customName.toUpperCase()
    }));
    const repeatApplied=await applyEconomicProposal(a.id,repeat.id);
    assert.equal((await prisma.economicOperation.findUniqueOrThrow({where:{id:repeatApplied.appliedEntityId!}})).category,customName);
    assert.equal(await prisma.economicCategory.count({where:{userId:a.id,kind:'EXPENSE',name:customName}}),1);
    await undoEconomicProposal(a.id,repeat.id);
    await undoEconomicProposal(a.id,custom.id);
    await prisma.economicCategory.deleteMany({where:{userId:a.id,kind:'EXPENSE',name:customName}});
    await undoEconomicProposal(a.id,pending.id);

    // 2. Linked debt cashflow creates FUNDING and SETTLEMENT, then reverts both.
    const debt=await propose(a.id,action('debt','create',{
      direction:'OWE',counterparty:'Друг',amountMinor:'50000',paidMinor:'10000',
      postedToAccount:true,accountId:account.id
    }));
    const appliedDebt=await applyEconomicProposal(a.id,debt.id);
    assert.equal(appliedDebt.status,'APPLIED');
    assert.equal(await prisma.economicOperation.count({where:{userId:a.id,debtId:appliedDebt.appliedEntityId!}}),2);
    const source=await prisma.economicOperation.findMany({where:{userId:a.id,debtId:appliedDebt.appliedEntityId!}});
    assert.equal(source.reduce((n,o)=>n+(o.kind==='DEBT_BORROWED'?o.amountMinor:-o.amountMinor),0n),40000n);
    assert.equal((await undoEconomicProposal(a.id,debt.id)).status,'UNDONE');
    assert.equal(await prisma.economicOperation.count({where:{userId:a.id,debtId:appliedDebt.appliedEntityId!}}),0);

    // 3. Create, update and undo a separate account.
    const created=await propose(a.id,action('account','create',{name:'Накопления',openingBalanceMinor:'123450'}));
    const newAccount=await applyEconomicProposal(a.id,created.id);
    assert.equal((await prisma.economicAccount.findUniqueOrThrow({where:{id:newAccount.appliedEntityId!}})).openingBalanceMinor,123450n);
    await undoEconomicProposal(a.id,created.id);
    assert.equal(await prisma.economicAccount.count({where:{id:newAccount.appliedEntityId!}}),0);

    // Editing the current balance creates a correcting ledger operation,
    // preserving the opening baseline and remaining reversible.
    const grocery=await prisma.economicOperation.create({data:{
      userId:a.id,kind:'EXPENSE',title:'Продукты',amountMinor:25000n,
      sourceAccountId:account.id
    }});
    const currentBalance=await propose(a.id,action('account','update',{balanceMinor:'33000'},account.id));
    assert.equal((await applyEconomicProposal(a.id,currentBalance.id)).status,'APPLIED');
    assert.equal((await prisma.economicAccount.findUniqueOrThrow({where:{id:account.id}})).openingBalanceMinor,100000n);
    assert.equal(await prisma.economicOperation.count({where:{userId:a.id,sourceAccountId:account.id,isAdjustment:true,kind:'EXPENSE',amountMinor:42000n}}),1);
    assert.equal(await prisma.economicOperation.count({where:{id:grocery.id}}),1);
    assert.equal((await undoEconomicProposal(a.id,currentBalance.id)).status,'UNDONE');
    assert.equal((await prisma.economicAccount.findUniqueOrThrow({where:{id:account.id}})).openingBalanceMinor,100000n);
    assert.equal(await prisma.economicOperation.count({where:{userId:a.id,sourceAccountId:account.id,isAdjustment:true,kind:'INCOME',amountMinor:42000n}}),1);
    await prisma.economicOperation.delete({where:{id:grocery.id}});

    // Credit-card accounts store the available limit as a real account balance.
    const cardDraft=await propose(a.id,action('account','create',{
      name:'Кредитная карта',accountType:'CREDIT_CARD',
      creditLimitMinor:'5000000',balanceMinor:'4200000'
    }));
    const cardCreated=await applyEconomicProposal(a.id,cardDraft.id);
    const card=await prisma.economicAccount.findUniqueOrThrow({where:{id:cardCreated.appliedEntityId!}});
    assert.equal(card.accountType,'CREDIT_CARD');
    assert.equal(card.creditLimitMinor,5000000n);
    assert.equal(card.openingBalanceMinor,4200000n);
    const cardExpense=await prisma.economicOperation.create({data:{
      userId:a.id,kind:'EXPENSE',title:'Покупка по кредитке',amountMinor:90000n,
      sourceAccountId:card.id
    }});
    // Spending consumes available credit immediately; refunds restore it.
    assert.equal(card.openingBalanceMinor+
      await prisma.$transaction(tx=>economicAccountMovementMinor(tx,a.id,card.id)),4110000n);
    const refund=await prisma.economicOperation.create({data:{
      userId:a.id,kind:'INCOME',title:'Возврат по кредитке',amountMinor:15000n,
      sourceAccountId:card.id
    }});
    assert.equal(card.openingBalanceMinor+
      await prisma.$transaction(tx=>economicAccountMovementMinor(tx,a.id,card.id)),4125000n);
    await prisma.economicOperation.delete({where:{id:refund.id}});
    const cardEdit=await propose(a.id,action('account','update',{
      balanceMinor:'4150000'
    },card.id));
    await applyEconomicProposal(a.id,cardEdit.id);
    assert.equal(await prisma.economicOperation.count({where:{
      userId:a.id,isAdjustment:true,sourceAccountId:card.id,
      kind:'INCOME',amountMinor:40000n
    }}),1);
    assert.equal((await undoEconomicProposal(a.id,cardEdit.id)).status,'UNDONE');
    assert.equal(await prisma.economicOperation.count({where:{
      userId:a.id,isAdjustment:true,sourceAccountId:card.id,
      kind:'EXPENSE',amountMinor:40000n
    }}),1);
    await prisma.economicOperation.delete({where:{id:cardExpense.id}});
    await prisma.economicOperation.deleteMany({where:{sourceAccountId:card.id,isAdjustment:true}});
    await prisma.economicAccount.delete({where:{id:card.id}});

    // 4. A stale edit must never overwrite a newer manual change.
    const stale=await propose(a.id,action('account','update',{name:'Старое имя'},account.id));
    await prisma.economicAccount.update({where:{id:account.id},data:{name:'Переименовано вручную'}});
    await assert.rejects(()=>applyEconomicProposal(a.id,stale.id),/изменились/);
    assert.equal((await prisma.economicAccount.findUniqueOrThrow({where:{id:account.id}})).name,'Переименовано вручную');

    // 5. Undo refuses to clobber another later edit.
    const rename=await propose(a.id,action('account','update',{name:'Обновлено ИИ'},account.id));
    await applyEconomicProposal(a.id,rename.id);
    await prisma.economicAccount.update({where:{id:account.id},data:{name:'Изменено позже'}});
    await assert.rejects(()=>undoEconomicProposal(a.id,rename.id),/изменена/);
    assert.equal((await prisma.economicAccount.findUniqueOrThrow({where:{id:account.id}})).name,'Изменено позже');

    // 6. Cross-user source-account ID is rejected in real transaction.
    const foreign=await propose(a.id,action('operation','create',{
      kind:'INCOME',title:'Чужая проводка',amountMinor:'9999',sourceAccountId:other.id
    }));
    await assert.rejects(()=>applyEconomicProposal(a.id,foreign.id),/не найден/);
    assert.equal(await prisma.economicOperation.count({where:{userId:b.id}}),0);

    // 7. Categories and loan proposals remain reversible.
    const cat=await propose(a.id,action('category','create',{kind:'EXPENSE',name:'Обучение'}));
    const category=await applyEconomicProposal(a.id,cat.id);
    assert.equal((await undoEconomicProposal(a.id,cat.id)).status,'UNDONE');
    assert.equal(await prisma.economicCategory.count({where:{id:category.appliedEntityId!}}),0);

    const loan=await propose(a.id,action('loan','create',{
      name:'Автокредит',principalMinor:'7000000',annualRateBps:1250,
      termMonths:48,startDate:'2026-11-16',paidMinor:'0'
    }));
    const loanResult=await applyEconomicProposal(a.id,loan.id);
    assert.equal(await prisma.economicLoan.count({where:{id:loanResult.appliedEntityId!}}),1);
    assert.equal((await undoEconomicProposal(a.id,loan.id)).status,'UNDONE');

    // 8. Rejection is final and autoapply is off until user opts in.
    const noChange=await propose(a.id,action('category','create',{kind:'INCOME',name:'Разовое'}));
    assert.equal((await rejectEconomicProposal(a.id,noChange.id)).status,'REJECTED');
    assert.equal((await applyEconomicProposal(a.id,noChange.id)).status,'REJECTED');
    assert.equal(await prisma.economicCategory.count({where:{userId:a.id,name:'Разовое'}}),0);
    assert.equal((await prisma.user.findUniqueOrThrow({where:{id:a.id}})).economicAiAutoApply,false);
    await prisma.user.update({where:{id:a.id},data:{economicAiAutoApply:true}});
    assert.equal((await prisma.user.findUniqueOrThrow({where:{id:a.id}})).economicAiAutoApply,true);

    // Repeat a real operation in the owner's local time; even with auto-apply
    // enabled the worker creates a pending chip, not a ledger mutation.
    const rule = {rrule:'FREQ=DAILY',timezone:'Europe/Moscow',slots:[{time:'09:00'}]};
    const start = new Date('2026-11-27T05:59:00Z');
    const slot = new Date('2026-11-27T06:00:00Z');
    const schedule = operationRecurrenceData(rule,start);
    assert.equal(schedule.nextRepeatAt?.toISOString(),slot.toISOString());
    const template = await prisma.economicOperation.create({data:{
      userId:a.id,kind:'EXPENSE',title:'Подписка повтор',amountMinor:5000n,sourceAccountId:account.id,
      ...schedule
    }});
    const beforeCount = await prisma.economicOperation.count({where:{userId:a.id,title:template.title}});
    assert.equal(await dispatchEconomicOperationRepeats(start),0);
    await Promise.all([dispatchEconomicOperationRepeats(slot),dispatchEconomicOperationRepeats(slot)]);
    assert.equal(await dispatchEconomicOperationRepeats(slot),0);
    const repeats = await prisma.economicAiProposal.findMany({where:{userId:a.id,message:{content:'Повтор операции «'+template.title+'»'}}});
    assert.equal(repeats.length,1);
    assert.equal(repeats[0].status,'PENDING');
    assert.equal(repeats[0].autoApplied,false);
    assert.equal(await prisma.economicOperation.count({where:{userId:a.id,title:template.title}}),beforeCount);
    const general = await prisma.generalAiMessage.findFirstOrThrow({where:{userId:a.id,content:'Повтор операции «'+template.title+'»'}});
    assert.deepEqual(general.economicProposalIds,[repeats[0].id]);
    assert.equal(await prisma.systemNotification.count({where:{userId:a.id,eventKey:'economic-repeat:'+template.id+':'+slot.toISOString()}}),1);
    await assert.rejects(()=>applyEconomicProposal(b.id,repeats[0].id),/не найден/);
    const appliedRepeat = await applyEconomicProposal(a.id,repeats[0].id);
    assert.equal(appliedRepeat.status,'APPLIED');
    assert.equal(await prisma.economicOperation.count({where:{userId:a.id,title:template.title}}),beforeCount+1);
    const copy = await prisma.economicOperation.findUniqueOrThrow({where:{id:appliedRepeat.appliedEntityId!}});
    assert.equal(copy.recurrenceJson,null);
    assert.equal(copy.nextRepeatAt,null);
    await prisma.economicOperation.update({where:{id:template.id},data:operationRecurrenceData(null)});
    assert.equal(await dispatchEconomicOperationRepeats(new Date('2026-11-28T06:00:00Z')),0);
  }finally{
    await prisma.user.deleteMany({where:{id:{in:[a.id,b.id]}}});
    await prisma.$disconnect();
  }
});

test('manual and AI operations may omit or clear a name without changing ledger amounts',async()=>{
  const {economicRouter}=await import('../src/routes/economic.js');
  const owner=await prisma.user.create({data:{email:'optional-operation-'+randomUUID()+'@example.test'}});
  try{
    const account=await prisma.economicAccount.create({data:{userId:owner.id,name:'Карта',isPrimary:true}});
    function request(method:'post'|'patch',body:Record<string,unknown>,id?:string){
      const route=economicRouter.stack.find(layer=>layer.route?.path===(method==='post'?'/operations':'/operations/:id')&&layer.route?.methods[method])!.route!;
      return new Promise<{status:number;body:any}>((resolve,reject)=>{
        let status=200;
        const res={status(code:number){status=code;return res;},json(data:unknown){resolve({status,body:data});}};
        route.stack[0].handle({user:{id:owner.id},body,params:{id}} as any,res as any,reject);
      });
    }
    const created=await request('post',{kind:'EXPENSE',amountMinor:'500',sourceAccountId:account.id});
    assert.equal(created.status,201);
    assert.equal(created.body.operation.title,'Расход');
    const id=created.body.operation.id;
    assert.equal((await request('patch',{title:'Кофе'},id)).status,200);
    assert.equal((await request('patch',{amountMinor:'600'},id)).status,200);
    assert.equal((await prisma.economicOperation.findUniqueOrThrow({where:{id}})).title,'Кофе');
    assert.equal((await request('patch',{title:'  '},id)).status,200);
    assert.equal((await prisma.economicOperation.findUniqueOrThrow({where:{id}})).title,'Расход');
    assert.equal((await request('patch',{title:'а'.repeat(161)},id)).status,400);
    assert.equal(await economicAccountMovementMinor(prisma,owner.id,account.id),-600n);
    const input=action('operation','create',{kind:'INCOME',amountMinor:'800',sourceAccountId:account.id});
    const proposal=await prisma.economicAiProposal.create({data:{userId:owner.id,entity:input.entity,action:input.action,payload:input.payload}});
    const applied=await applyEconomicProposal(owner.id,proposal.id);
    assert.equal(applied.status,'APPLIED');
    assert.equal((await prisma.economicOperation.findUniqueOrThrow({where:{id:applied.appliedEntityId!}})).title,'Доход');
    assert.equal(await economicAccountMovementMinor(prisma,owner.id,account.id),200n);
  }finally{await prisma.user.delete({where:{id:owner.id}});await prisma.$disconnect();}
});
