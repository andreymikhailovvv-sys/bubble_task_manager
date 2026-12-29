import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { bankNoticeFallback } from '../src/lib/bank-notice-fallback.js';
import { formatAndroidNoticeMessages } from '../src/lib/android-notice-chat-content.js';

const notice = { app: 'Bank', text: 'Покупка 123 ₽', id: 'a'.repeat(64), time: Date.now() };
const money = {
  index: 0,
  operation: 'money',
  kind: 'EXPENSE',
  title: 'Кофе',
  note: 'Покупка в кафе по заказу на вынос',
  category: 'Кафе',
  amountMinor: '12300',
  sourceAccountId: 'bank_12345'
};
const task = { index: 0, operation: 'create_task', title: 'Проверить бюджет', description: 'Проверить, относится ли покупка 123 ₽ к расходам на кафе.' };
let calls = 0;
import { Response } from 'undici';
import type { openAiFetch } from '../src/lib/openai-fetch.js';
const provider: typeof openAiFetch = async (_, options) => {
  calls++;
  const body = JSON.parse(String(options?.body));
  assert.equal(body.store, false);
  assert.equal(body.tools, undefined);
  const input = JSON.parse(body.input);
  assert.equal(input.items.length, 1);
  assert.match(body.instructions, /В note переноси значимый дополнительный контекст/);
  const variants = body.text.format.schema.properties.actions.items;
  if (variants.anyOf) {
    assert.match(body.instructions, /обязательно заполняй description/);
    assert.ok(variants.anyOf[0].required.includes('description'));
    assert.ok(variants.anyOf[0].required.includes('location'));
    assert.ok(variants.anyOf[0].required.includes('deadlineMode'));
    assert.ok(variants.anyOf[0].required.includes('sphereId'));
    assert.ok(input.now);
    assert.ok(variants.anyOf[1].required.includes('note'));
  } else {
    assert.ok(variants.required.includes('note'));
  }
  assert.equal(input.guidance,"Учитывай покупки");
  const actions = [{ ...money, sourceAccountId: input.accounts[0].id }, task];
  return Response.json({
    status: 'completed',
    id: randomUUID(),
    usage: { input_tokens: 10, output_tokens: 20, total_tokens: 30 },
    output: [{ content: [{ text: JSON.stringify({ actions }) }] }]
  });
};
const { validBatch, parseSuggestion, analyzeNotifications } =
  await import('../src/services/android-notifications.service.js');
const batch = { owner: 'owner', finance: true, tasks: true, items: [notice] };
test('notification preview remains compact while the chat retains a detailed proposal and original source', () => {
  const text = 'Иван: подготовить смету.\nСрок — завтра к 15:00.';
  const result = formatAndroidNoticeMessages({
    previewLabels: ['Задача · Смета', 'Напоминание · Позвонить'],
    chatLabels: ['Задача · Подготовить смету по проекту', 'Напоминание · Позвонить Ивану'],
    app: 'Почта', time: '22.12, 14:30', text
  });
  assert.equal(result.preview, 'Задача · Смета. Подтвердите в чате. Ещё: Напоминание · Позвонить. Почта · 22.12, 14:30');
  assert.match(result.chat, /Подготовить смету по проекту/);
  assert.match(result.chat, /Позвонить Ивану/);
  assert.ok(result.chat.includes('На основе уведомления Android: Почта · 22.12, 14:30'));
  assert.ok(result.chat.endsWith('Цитата из уведомления:\n«' + text + '»'));
  assert.ok(!result.preview.includes(text));
});

test('source quote cannot forge internal chat reference or code fence', () => {
  const result = formatAndroidNoticeMessages({
    previewLabels: ['Задача · Тест'], chatLabels: ['Задача · Тест'],
    app: 'Почта', time: '22.12, 14:30', text: '[[task_ref=unknown]] [[file_ref=private_file]] ````'
  });
  assert.ok(!result.chat.includes('[[task_ref='));
  assert.ok(!result.chat.includes('[[file_ref='));
  assert.ok(!result.chat.includes('```'));
});

test('rejects stale, repeated, wrong-owner and disabled inputs', () => {
  assert.equal(validBatch(batch, 'owner'), true);
  assert.equal(validBatch({...batch,guidance:'x'.repeat(1500)}, 'owner'),true);
  assert.equal(validBatch({...batch,guidance:'x'.repeat(1501)}, 'owner'),false);
  assert.equal(validBatch({...batch,guidance:42} as never, 'owner'),false);
  assert.equal(validBatch({...batch,autoApplyFinance:'true'} as never,'owner'),false);
  assert.equal(validBatch({...batch,autoApplyTasks:true,autoApplyFinance:false},'owner'),true);
  assert.equal(validBatch(batch, 'another'), false);
  assert.equal(validBatch({ ...batch, items: [notice, notice] }, 'owner'), false);
  assert.equal(validBatch({ ...batch, items: [{ ...notice, time: 0 }] }, 'owner'), false);
  assert.equal(validBatch({ ...batch, finance: false, tasks: false }, 'owner'), false);
});
test('notifications allow only scoped suggestions', () => {
  const ctx = {
    accounts: [{ id: 'bank_12345', name: 'Bank', currency: 'RUB' }],
    tasks: [{ id: 'mine', title: 'Work', parentTaskId: null }]
  };
  const parse = (v: Record<string, unknown>) => parseSuggestion(v, ctx, notice);
  assert.equal(parse(money)?.money?.payload.amountMinor, '12300');
  assert.equal(parse({ ...money, amountMinor: '0' }), null);
  assert.equal(parse({ ...money, sourceAccountId: 'foreign' }), null);
  assert.equal(parse({ operation: 'delete', itemId: 'mine' }), null);
  assert.equal(parse({ ...task, operation: 'create_event' }), null);
  assert.equal(parse({ ...task, operation: 'create_subtask', parentTaskId: 'mine' })?.task?.parentTaskId, 'mine');
  assert.equal(parse({ operation: 'reschedule', itemId: 'other', dueDate: '2027-01-02T10:00:00Z' }), null);
  assert.equal(
    parse({ operation: 'reschedule', itemId: 'mine', dueDate: '2027-01-02T10:00:00Z' })?.task?.operation,
    'reschedule'
  );
});
test('new objects retain model context, fallback to the original notice and never overwrite existing descriptions', () => {
  const ctx = { accounts: [{ id: 'bank_12345', name: 'Bank', currency: 'RUB' }], tasks: [{ id: 'mine', title: 'Work', parentTaskId: null }] };
  const n = {...notice, text:'Иван: принести подписанный договор завтра в 15:00, офис 3'};
  const description = 'Иван просит принести подписанный договор. Офис 3, завтра в 15:00.';
  for (const operation of ['create_task','create_subtask','create_event','create_reminder']) {
    const raw = {operation, title:'Договор', description, location:'Офис 3', parentTaskId:'mine', dueDate:'2027-01-02T10:00:00Z'};
    const parsed = parseSuggestion(raw,ctx,n)?.task;
    assert.equal(parsed?.description,description);
    assert.equal(parsed?.location,'Офис 3');
    assert.equal(parseSuggestion({...raw,description:null},ctx,n)?.task?.description,n.text);
    assert.equal(parseSuggestion({...raw,description:'x'.repeat(3000)},ctx,n)?.task?.description?.length,2000);
  }
  for(const operation of ['rename','reschedule']) {
    const raw={operation,itemId:'mine',title:'Договор',description,location:'Офис 3',dueDate:'2027-01-02T10:00:00Z'};
    assert.equal(parseSuggestion(raw,ctx,n)?.task?.description,null);
    assert.equal(parseSuggestion(raw,ctx,n)?.task?.location,null);
  }
  assert.equal(parseSuggestion({...task,description:'Код подтверждения 123456'},ctx,n)?.task?.description,n.text);
  assert.equal(parseSuggestion({...money,note:'Заказ на вынос\nКафе'},ctx,notice)?.money?.payload.note,'Заказ на вынос Кафе');
  assert.equal(parseSuggestion({...money,note:'Код подтверждения 123456'},ctx,notice)?.money?.payload.note,null);
  assert.equal(String(parseSuggestion({...money,note:'x'.repeat(700)},ctx,notice)?.money?.payload.note).length,500);
});
test(
  'pending chips survive auto-apply preferences, filter OTP, meter once and replay safely',
  { skip: process.env.RUN_NOTICE_DB !== '1' },
  async () => {
    process.env.OPENAI_API_KEY = 'mock';
    const { prisma } = await import('../src/db/prisma.js');
    const { id: userId } = await prisma.user.create({
      data: {subscriptionPlan:'pro',subscriptionExpiresAt:new Date(Date.now()+86400000), aiPurchasedCreditsMilli: 1000000, username: randomUUID(), aiTaskAutoApply: true, economicAiAutoApply: true }
    });
    try {
      await prisma.economicAccount.create({ data: { userId, name: 'Bank' } });
      const body = {
        ...batch,
        owner: userId,
        guidance: 'Учитывай покупки',
        items: [notice, { ...notice, id: 'b'.repeat(64), text: 'Код подтверждения 123456' }]
      };
      assert.deepEqual(await analyzeNotifications(userId, body, provider), { status: 200, analyzed: 1, proposals: 2 });
      assert.equal((await analyzeNotifications(userId, body, provider)).status, 200);
      assert.equal(calls, 1);
      const where = { userId };
      assert.equal(await prisma.task.count({ where }), 0);
      assert.equal(await prisma.economicOperation.count({ where }), 0);
      assert.equal(await prisma.generalAiMessage.count({ where }), 1);
      assert.equal(await prisma.systemNotification.count({ where }), 1);
      const msg = await prisma.generalAiMessage.findFirstOrThrow({ where });
      const t = await prisma.aiTaskProposal.findFirstOrThrow({ where });
      const f = await prisma.economicAiProposal.findFirstOrThrow({ where });
      assert.match(msg.content!,/^Расход 123 ₽ · Кофе · Кафе. Подтвердите в чате/);
      assert.ok(msg.content.includes('Цитата из уведомления:\n«'+notice.text+'»'));
      assert.ok(msg.content.includes('На основе уведомления Android: Bank'));
      assert.ok(!msg.content.includes('Код подтверждения'));
      const push = await prisma.systemNotification.findFirstOrThrow({ where });
      assert.match(push.content, /^Расход 123 ₽ · Кофе · Кафе. Подтвердите в чате/);
      assert.ok(!push.content.includes('Цитата из уведомления'));
      assert.ok(!push.content.includes(notice.text));
      const economicMessage = await prisma.economicAssistantMessage.findFirstOrThrow({ where });
      assert.equal(economicMessage.content,msg.content);
      const {getCreditUsageStatistics}=await import("../src/services/ai-credit-statistics.service.js");
      const stats=await getCreditUsageStatistics(userId);
      assert.ok(stats.byFeature.some(f=>f.label==="Анализ уведомлений Android" && f.creditsMilli>0));
      assert.equal(msg.aiTaskProposalId, t.id);
      assert.deepEqual(msg.economicProposalIds, [f.id]);
      assert.equal(t.status, 'PENDING');
      assert.equal(f.status, 'PENDING');
      assert.equal(await prisma.aiUsageEvent.count({ where: { userId, feature: 'android_notifications', billingMode: 'CHARGE' } }), 1);
      const { applyTaskProposal } = await import('../src/services/ai-task-proposal.service.js');
      const { applyEconomicProposal } = await import('../src/services/economic-ai-proposals.service.js');
      assert.equal((await applyTaskProposal(userId, t.id)).status, 'APPLIED');
      assert.equal(await prisma.economicOperation.count({ where }), 0);
      assert.equal((await applyEconomicProposal(userId, f.id)).status, 'APPLIED');
      assert.equal(await prisma.task.count({ where }), 1);
      assert.equal(await prisma.economicOperation.count({ where }), 1);
      assert.equal((await prisma.task.findFirstOrThrow({where})).description,task.description);
      assert.equal((await prisma.economicOperation.findFirstOrThrow({where})).note,money.note);
      await prisma.notificationAnalysis.createMany({
        data: Array.from({ length: 95 }, () => ({ id: randomUUID(), batchKey: randomUUID(), userId }))
      });
      assert.equal(
        (await analyzeNotifications(userId, { ...body, items: [{ ...notice, id: 'c'.repeat(64) }] }, provider)).status,
        429
      );
      assert.equal(calls, 1);
    } finally {
      await prisma.user.delete({ where: { id: userId } });
      await prisma.$disconnect();
    }
  }
);

test('finance accepts numeric minor units, explicit binding and primary account fallback',()=>{
  const ctx={tasks:[],accounts:[{id:'bank_11111',currency:'RUB',name:'A'},{id:'bank_22222',name:'B',currency:'RUB',isPrimary:true}]};
  const action={...money,amountMinor:12300,sourceAccountId:null};
  assert.equal(parseSuggestion(action,ctx,notice)?.money?.payload.sourceAccountId,'bank_22222');
  assert.equal(parseSuggestion(action,ctx,{...notice,accountId:'bank_11111'})?.money?.payload.sourceAccountId,'bank_11111');
  assert.equal(parseSuggestion(action,ctx,{...notice,accountId:'foreign'}),null);
  assert.equal(parseSuggestion({...action,amountMinor:3.5},ctx,notice),null);
});

test('same notice can produce independent pending chips with an exhausted task budget',
  {skip:process.env.RUN_NOTICE_DB!=='1'},async()=>{
    process.env.OPENAI_API_KEY='mock';
    const {prisma}=await import('../src/db/prisma.js');
    const {id:userId}=await prisma.user.create({data:{subscriptionPlan:'pro',subscriptionExpiresAt:new Date(Date.now()+86400000),aiPurchasedCreditsMilli:1000000,username:randomUUID(),economicAiAutoApply:true}});
    try{
      const payload={...batch,owner:userId,finance:false,guidance:'Учитывай покупки'};
      const finance={...payload,finance:true,tasks:false};
      assert.equal((await analyzeNotifications(userId,finance,provider)).status,422);
      const account=await prisma.economicAccount.create({data:{userId,name:'Мой банк'}});
      const taskProvider:typeof openAiFetch=async(_,options)=>{
        const request=JSON.parse(String(options?.body));
        assert.match(request.instructions,/конкретная просьба/);
        assert.equal(JSON.parse(request.input).accounts.length,0);
        return Response.json({status:'completed',id:randomUUID(),usage:{input_tokens:10,output_tokens:10,total_tokens:20},
          output:[{content:[{text:JSON.stringify({actions:[task]})}]}]});
      };
      assert.equal((await analyzeNotifications(userId,{...payload,guidance:''},taskProvider)).proposals,1);
      const notification=await prisma.systemNotification.findFirstOrThrow({where:{userId}});
      assert.ok(notification.content.startsWith('Задача · Проверить бюджет. Подтвердите в чате.'));
      await prisma.notificationAnalysis.createMany({data:Array.from({length:95},()=>({id:randomUUID(),batchKey:randomUUID(),userId}))});
      const bound={...finance,items:[{...notice,accountId:account.id}]};
      assert.equal((await analyzeNotifications(userId,bound,provider)).proposals,1);
      assert.equal((await analyzeNotifications(userId,bound,provider)).status,200);
      assert.equal(await prisma.generalAiMessage.count({where:{userId}}),2);
      assert.equal(await prisma.economicAiProposal.count({where:{userId,status:'PENDING'}}),1);
      assert.equal(await prisma.economicOperation.count({where:{userId}}),0);
      assert.equal((await analyzeNotifications(userId,{...finance,items:[{...notice,text:'Без суммы'}]},provider)).analyzed,0);
    }finally{
      await prisma.user.delete({where:{id:userId}});
      await prisma.$disconnect();
    }
  });

test('rejected Luna schema request retries with compatible Luna and minimal reasoning, with a single pending card',
  {skip:process.env.RUN_NOTICE_DB!=='1'},async()=>{
    process.env.OPENAI_API_KEY='mock';
    const {prisma}=await import('../src/db/prisma.js');
    const {id:userId}=await prisma.user.create({data:{subscriptionPlan:'pro',subscriptionExpiresAt:new Date(Date.now()+86400000),aiPurchasedCreditsMilli:1000000,username:randomUUID(),economicAiAutoApply:true}});
    try{
      const account=await prisma.economicAccount.create({data:{userId,name:'Bank'}});
      const body={...batch,owner:userId,tasks:false};
      const requests:string[]=[];
      const mock:typeof openAiFetch=async(_,options)=>{
        const request=JSON.parse(String(options?.body));
        requests.push(request.model);
        assert.equal(request.store,false);
        assert.equal(request.model,'gpt-6-luna');
        assert.deepEqual(request.reasoning,{effort:'none'});
        assert.equal(JSON.parse(request.input).responseFormat,'JSON');
        if(requests.length===1){
          assert.equal(request.text.format.type,'json_schema');
          assert.equal(request.text.format.strict,true);
          assert.deepEqual(request.text.format.schema.properties.actions.items.properties.operation.enum,['money']);
          return Response.json({error:{type:'invalid_request_error',code:null,param:'input',message:'private'}},{status:400});
        }
        assert.equal(request.model,'gpt-6-luna');
        assert.equal(request.text,undefined);
        const actions=[{...money,sourceAccountId:account.id}];
        return Response.json({status:'completed',id:randomUUID(),usage:{input_tokens:10,output_tokens:10,total_tokens:20},
          output:[{content:[{text:JSON.stringify({actions})}]}]});
      };
      // The pre-fix server reserved these 24 calls even though the provider rejected them.
      await prisma.notificationAnalysis.createMany({data:Array.from({length:24},()=>({
        id:randomUUID(),batchKey:'money-notice:'+randomUUID(),userId,createdAt:new Date(Date.now()-600000)
      }))});
      assert.equal((await analyzeNotifications(userId,body,mock)).proposals,1);
      assert.equal((await analyzeNotifications(userId,body,mock)).status,200);
      assert.equal(requests.length,2);
      const where={userId};
      assert.equal(await prisma.generalAiMessage.count({where}),1);
      assert.equal(await prisma.economicAiProposal.count({where:{userId,status:'PENDING'}}),1);
      assert.equal(await prisma.economicOperation.count({where}),0);
      assert.equal((await prisma.aiUsageEvent.findFirstOrThrow({where})).model,'gpt-6-luna');
    }finally{
      await prisma.user.delete({where:{id:userId}});
      await prisma.$disconnect();
    }
  });

test('auth errors do not switch models or acknowledge the notification',
  {skip:process.env.RUN_NOTICE_DB!=='1'},async()=>{
    process.env.OPENAI_API_KEY='mock';
    const {prisma}=await import('../src/db/prisma.js');
    const {id:userId}=await prisma.user.create({data:{subscriptionPlan:'pro',subscriptionExpiresAt:new Date(Date.now()+86400000),aiPurchasedCreditsMilli:1000000,username:randomUUID()}});
    try{
      let calls=0;
      const reject:typeof openAiFetch=async()=>{
        calls++;
        return Response.json({error:{code:'invalid_api_key'}},{status:401});
      };
      const body={...batch,finance:false,owner:userId};
      await assert.rejects(analyzeNotifications(userId,body,reject),/Provider unavailable/);
      assert.equal((await analyzeNotifications(userId,body,reject)).status,409);
      assert.equal(calls,1);
      assert.equal(await prisma.aiUsageEvent.count({where:{userId,billingMode:"CHARGE"}}),0);
      assert.equal(await prisma.notificationAnalysis.count({where:{userId,finished:true}}),0);
    }finally{
      await prisma.user.delete({where:{id:userId}});
      await prisma.$disconnect();
    }
  });

test('incoming transfer respects the receiving app and resolves unique account names',()=>{
  const accounts=[{id:'bank_11111',name:'Т-Банк',currency:'RUB'},{id:'bank_22222',name:'Сбер',currency:'RUB'}];
  const ctx={tasks:[],accounts};
  const action={...money,kind:'TRANSFER',side:'incoming',sourceAccountId:'т банк',targetAccountId:'Сбер'};
  const incoming={...notice,accountId:accounts[1].id};
  const parsed=parseSuggestion(action,ctx,incoming)?.money?.payload;
  assert.equal(parsed?.sourceAccountId,accounts[0].id);
  assert.equal(parsed?.targetAccountId,accounts[1].id);
  assert.equal(parseSuggestion({...action,side:'outgoing'},ctx,incoming),null);
  for(const sourceAccountId of [null,'Сбер','Чужой'])
    assert.equal(parseSuggestion({...action,sourceAccountId},ctx,incoming),null);
  accounts.push({...accounts[0],id:'bank_33333'});
  assert.equal(parseSuggestion(action,ctx,incoming),null);
});

test('two banks produce one pending chip per transfer, including separate batches',
  {skip:process.env.RUN_NOTICE_DB!=='1'},async()=>{
    process.env.OPENAI_API_KEY='mock';
    const {prisma}=await import('../src/db/prisma.js');
    const {id:userId}=await prisma.user.create({data:{subscriptionPlan:'pro',subscriptionExpiresAt:new Date(Date.now()+86400000),username:randomUUID(),aiPurchasedCreditsMilli:1000000}});
    try{
      const from=await prisma.economicAccount.create({data:{userId,name:'Сбер'}});
      const to=await prisma.economicAccount.create({data:{userId,name:'Т-Банк'}});
      async function send(letter:string,incoming:boolean){
        const item={...notice,id:letter.repeat(64),accountId:incoming?to.id:from.id,text:'Перевод себе 123 ₽'};
        const action={...money,kind:'TRANSFER',sourceAccountId:from.id,targetAccountId:to.id,
          side:incoming?'incoming':'outgoing',title:'Перевод себе',category:null};
        return analyzeNotifications(userId,{...batch,owner:userId,tasks:false,items:[item]},async()=>Response.json({
          status:'completed',id:randomUUID(),usage:{input_tokens:100,output_tokens:100,total_tokens:200},
          output:[{content:[{text:JSON.stringify({actions:[action]})}]}]
        }));
      }
      assert.equal((await send('a',true)).proposals,1);
      assert.equal((await send('b',false)).proposals,0);
      assert.equal((await send('c',false)).proposals,1);
      assert.equal((await send('d',true)).proposals,0);
      const messages=await prisma.systemNotification.findMany({where:{userId}});
      assert.equal(messages.length,2);
      assert.match(messages[0].content,/^Перевод 123 ₽ · Сбер → Т-Банк. Подтвердите в чате/);
      assert.equal(await prisma.economicAiProposal.count({where:{userId,status:'PENDING'}}),2);
      assert.equal(await prisma.economicOperation.count({where:{userId}}),0);
    }finally{
      await prisma.user.delete({where:{id:userId}});
      await prisma.$disconnect();
    }
  });

test('free and Start cannot analyze notifications even after topping up credits',
  {skip:process.env.RUN_NOTICE_DB!=='1'},async()=>{
    process.env.OPENAI_API_KEY='mock';
    const {prisma}=await import('../src/db/prisma.js');
    const {id:userId}=await prisma.user.create({data:{username:randomUUID(),subscriptionPlan:'free'}});
    try{
      const payload={...batch,owner:userId,finance:false};
      let attempts=0;
      const mock:typeof openAiFetch=async()=>{
        attempts++;
        return Response.json({status:'completed',id:randomUUID(),usage:{input_tokens:100,output_tokens:50,total_tokens:150},
          output:[{content:[{text:'{"actions":[]}'}]}]});
      };
      assert.equal((await analyzeNotifications(userId,payload,mock)).status,403);
      assert.equal(attempts,0);
      assert.equal(await prisma.notificationAnalysis.count({where:{userId}}),0);
      await prisma.user.update({where:{id:userId},data:{aiPurchasedCreditsMilli:1000000}});
      assert.equal((await analyzeNotifications(userId,payload,mock)).status,403);
      await prisma.user.update({where:{id:userId},data:{subscriptionPlan:'start',subscriptionExpiresAt:new Date(Date.now()+86400000)}});
      assert.equal((await analyzeNotifications(userId,payload,mock)).status,403);
      assert.equal(attempts,0);
    }finally{
      await prisma.user.delete({where:{id:userId}});
      await prisma.$disconnect();
    }
  });

test('event and reminder previews show local time before long titles and source',
  {skip:process.env.RUN_NOTICE_DB!=='1'},async()=>{
    process.env.OPENAI_API_KEY='mock';
    const {prisma}=await import('../src/db/prisma.js');
    const {id:userId}=await prisma.user.create({data:{subscriptionPlan:'pro',subscriptionExpiresAt:new Date(Date.now()+86400000),
      username:randomUUID(),timeZone:'Europe/Moscow',aiPurchasedCreditsMilli:1000000
    }});
    try{
      const items=['a','b'].map(letter=>({...notice,id:letter.repeat(64),app:'Почта',text:'Встреча в 15:00'}));
      const actions=['create_event','create_reminder'].map((operation,index)=>({
        index,operation,title:'Встреча '+ 'с командой '.repeat(10),dueDate:'2030-01-03T12:00:00Z',description:'Встреча в 15:00 по уведомлению из почты',location:null
      }));
      const result=await analyzeNotifications(userId,{...batch,owner:userId,finance:false,items},async()=>Response.json({
        status:'completed',id:randomUUID(),usage:{input_tokens:100,output_tokens:100,total_tokens:200},
        output:[{content:[{text:JSON.stringify({actions})}]}]
      }));
      assert.equal(result.proposals,2);
      const messages=await prisma.systemNotification.findMany({where:{userId}});
      for(const type of ['Событие','Напоминание']){
        const message=messages.find(m=>m.content.startsWith(type+' '));
        assert.ok(message);
        assert.match(message.content,/03\.01,? 15:00 · Встреча .+Подтвердите в чате\. Почта · /);
      }
    }finally{
      await prisma.user.delete({where:{id:userId}});
      await prisma.$disconnect();
    }
  });

test('deadline mode and owned sector survive normalization; subtask inherits its sector',()=>{
  const ctx={accounts:[],tasks:[{id:'mine',title:'Work',parentTaskId:null}],spheres:[{id:'sector_123',name:'Работа'}]};
  const now=Date.parse('2026-12-23T12:00:00Z');
  const raw={...task,deadlineMode:'soon',sphereId:'sector_123'};
  const parsed=parseSuggestion(raw,ctx,notice,{now,occupied:[now+1800000]})?.task;
  assert.equal(parsed?.dueDate,'2026-12-23T13:00:00.000Z');
  assert.equal(parsed?.sphereId,'sector_123');
  assert.equal(parseSuggestion({...raw,sphereId:'foreign'},ctx,notice)?.task?.sphereId,null);
  assert.equal(parseSuggestion({...raw,operation:'create_subtask',parentTaskId:'mine'},ctx,notice)?.task?.sphereId,null);
  assert.equal(parseSuggestion({...raw,deadlineMode:'none',dueDate:'2027-01-02T10:00:00Z'},ctx,notice)?.task?.dueDate,null);
});
test('independent notice opt-ins apply only their selected domain and keep chips in the chat',
  {skip:process.env.RUN_NOTICE_DB!=='1'},async()=>{
    process.env.OPENAI_API_KEY='mock';
    const {prisma}=await import('../src/db/prisma.js');
    const {id:userId}=await prisma.user.create({data:{subscriptionPlan:'pro',subscriptionExpiresAt:new Date(Date.now()+86400000),username:randomUUID(),aiPurchasedCreditsMilli:1000000,aiTaskAutoApply:true,economicAiAutoApply:true}});
    try{
      const account=await prisma.economicAccount.create({data:{userId,name:'Bank'}});
      const sphere=await prisma.sphere.create({data:{userId,name:'Работа'}});
      const mock:typeof openAiFetch=async()=>Response.json({status:'completed',id:randomUUID(),usage:{input_tokens:100,output_tokens:100,total_tokens:200},
        output:[{content:[{text:JSON.stringify({actions:[{...task,sphereId:sphere.id,deadlineMode:'soon'},{...money,sourceAccountId:account.id}]})}]}]});
      const base={...batch,owner:userId};
      assert.equal((await analyzeNotifications(userId,{...base,autoApplyTasks:true,autoApplyFinance:false},mock)).proposals,2);
      assert.equal(await prisma.task.count({where:{userId,sphereId:sphere.id}}),1);
      assert.equal(await prisma.economicOperation.count({where:{userId}}),0);
      assert.equal((await prisma.aiTaskProposal.findFirstOrThrow({where:{userId}})).status,'APPLIED');
      assert.equal((await prisma.economicAiProposal.findFirstOrThrow({where:{userId}})).status,'PENDING');
      assert.equal((await analyzeNotifications(userId,{...base,autoApplyTasks:false,autoApplyFinance:true,items:[{...notice,id:'e'.repeat(64)}]},mock)).proposals,2);
      assert.equal(await prisma.task.count({where:{userId}}),1);
      assert.equal(await prisma.economicOperation.count({where:{userId}}),1);
      assert.equal(await prisma.generalAiMessage.count({where:{userId}}),2);
      assert.equal(await prisma.economicAiProposal.count({where:{userId,status:'APPLIED'}}),1);
      assert.equal(await prisma.aiTaskProposal.count({where:{userId,status:'PENDING'}}),1);
      assert.match((await prisma.systemNotification.findFirstOrThrow({where:{userId,eventKey:{startsWith:'notice:'}},orderBy:{createdAt:'desc'}})).content,/Часть изменений применена/);
    }finally{await prisma.user.delete({where:{id:userId}});await prisma.$disconnect();}
  });


test('bank fallback recognizes a creative payment title and not the account balance',()=>{
  const accounts=[{id:'bank_12345',name:'Сбербанк',currency:'RUB'}];
  const example={app:'СберБанк',text:'Стремительная оплата t2 770 ₽ — У вас ещё: 9 876,54 ₽ Счёт карты МИР •• 0000',accountId:accounts[0].id};
  const fallback=bankNoticeFallback(example,accounts,'');
  assert.equal(fallback?.action.amountMinor,'77000');
  assert.equal(fallback?.action.kind,'EXPENSE');
  assert.equal(fallback?.action.title,'Оплата t2');
  assert.equal(fallback?.allowAutoApply,true);
  assert.equal(bankNoticeFallback({...example,accountId:undefined},accounts,'')?.allowAutoApply,false);
  assert.equal(bankNoticeFallback(example,accounts,'Не учитывать оплату связи'),null);
  assert.equal(bankNoticeFallback({...example,accountId:'foreign'},accounts,''),null);
  assert.equal(bankNoticeFallback({...example,app:'Мессенджер'},accounts,''),null);
  assert.equal(bankNoticeFallback({...example,accountId:undefined},[...accounts,{...accounts[0],id:'bank_67890'}],''),null);
  assert.equal(bankNoticeFallback({...example,text:'Покупка 1 234,56 ₽ — Баланс 8 000 ₽ Карта •• 0000'},accounts,'')?.action.amountMinor,'123456');
  assert.equal(bankNoticeFallback({...example,text:'Оплата t2 1 234,56 ₽ — Баланс 8 000 ₽ Карта •• 0000'},accounts,'')?.action.amountMinor,'123456');
  for(const text of [
    'Оплата 770 ₽ отклонена. Баланс 900 ₽ Карта •• 0000',
    'Предстоящая оплата 770 ₽. Баланс 900 ₽ Карта •• 0000',
    'Оплатите 770 ₽. Баланс 900 ₽ Карта •• 0000',
    'Перевод себе 770 ₽. Баланс 900 ₽ Карта •• 0000',
    'Оплата 770 ₽. Возврат 770 ₽. Баланс 900 ₽ Карта •• 0000',
    'Оплата 770 ₽. Кэшбэк 10 ₽. Баланс 900 ₽ Карта •• 0000',
    'Оплата — баланс 770 ₽ Карта •• 0000',
    'Оплата 770 ₽ и 50 ₽ — Баланс 900 ₽ Карта •• 0000',
    'Оплата 770 ₽ — Баланс 900 ₽ Код подтверждения 123456 Карта •• 0000',
    'Оплата 770 ₽ — Баланс 900 ₽',
    'Оплата 12 34 ₽ — Баланс 900 ₽ Карта •• 0000',
    'Покупка Магазин 24 770 ₽ — Баланс 8 000 ₽ Карта •• 0000',
    'Оплата 770 ₽ — Баланс неизвестен Карта •• 0000',
    'Оплата 770 ₽ в месяц — Баланс 900 ₽ Карта •• 0000',
    'Оплата 770 ₽ будет выполнена — Баланс 900 ₽ Карта •• 0000'
  ])assert.equal(bankNoticeFallback({...example,text},accounts,''),null,text);
});

test('empty financial model output uses the usual proposal path, explicit auto-apply and deduplication',
  {skip:process.env.RUN_NOTICE_DB!=='1'},async()=>{
    process.env.OPENAI_API_KEY='mock';
    const {prisma}=await import('../src/db/prisma.js');
    const {id:userId}=await prisma.user.create({data:{subscriptionPlan:'pro',subscriptionExpiresAt:new Date(Date.now()+86400000),username:randomUUID(),aiPurchasedCreditsMilli:1000000}});
    try{
      const account=await prisma.economicAccount.create({data:{userId,name:'Сбербанк'}});
      let calls=0;
      const mock:typeof openAiFetch=async(_,options)=>{
        calls++;
        const request=JSON.parse(String(options?.body));
        assert.match(request.instructions,/Стремительная оплата/);
        return Response.json({status:'completed',id:randomUUID(),usage:{input_tokens:10,output_tokens:10,total_tokens:20},
          output:[{content:[{text:JSON.stringify({actions:[]})}]}]});
      };
      const item={...notice,app:'СберБанк',text:'Стремительная оплата t2 770 ₽ — У вас ещё: 9 876,54 ₽ Счёт карты МИР •• 0000',accountId:account.id};
      const body={owner:userId,finance:true,tasks:false,autoApplyFinance:true,items:[item]};
      assert.equal((await analyzeNotifications(userId,body,mock)).proposals,1);
      assert.equal((await analyzeNotifications(userId,body,mock)).status,200);
      assert.equal(calls,1);
      assert.equal(await prisma.economicOperation.count({where:{userId}}),1);
      assert.equal(await prisma.economicAiProposal.count({where:{userId,status:'APPLIED'}}),1);
      assert.equal((await analyzeNotifications(userId,{...body,items:[{...item,id:'b'.repeat(64),accountId:undefined}]},mock)).proposals,1);
      assert.equal((await analyzeNotifications(userId,{...body,items:[{...item,id:'c'.repeat(64)}],autoApplyFinance:false},mock)).proposals,1);
      assert.equal(await prisma.economicOperation.count({where:{userId}}),1);
      assert.equal(await prisma.economicAiProposal.count({where:{userId,status:'PENDING'}}),2);
      assert.equal((await analyzeNotifications(userId,{...body,items:[{...item,id:'d'.repeat(64)}],guidance:'Не учитывать оплату связи'},mock)).proposals,0);
      assert.equal(await prisma.economicOperation.count({where:{userId}}),1);
    }finally{await prisma.user.delete({where:{id:userId}});await prisma.$disconnect();}
  });
