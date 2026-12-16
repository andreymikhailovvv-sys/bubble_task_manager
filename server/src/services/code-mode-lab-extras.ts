import type { Prisma } from '@prisma/client';
import { economicSourceDelta } from '../lib/economic-debt.js';
import { economicAvailableCategories } from '../lib/economic-category-presets.js';
import { parseEconomicToolActions } from './economic-ai-action-validation.service.js';
import { parseFinanceLookupArgs } from './economic-ai-record-search.service.js';
import { buildWordDocumentBuffer } from './word-document.service.js';
import { buildExcelWorkbookBuffer } from './excel-workbook.service.js';
import { parseMailRecipients } from './mail-smtp.service.js';
import { validateTelegramDraftArguments } from './telegram-inline-send-draft.service.js';

const json=(v:unknown)=>JSON.parse(JSON.stringify(v,(_k,x)=>typeof x==='bigint'?x.toString():x));
const compact=(v:unknown)=>{const s=JSON.stringify(v??null);return s.length>6000?{truncated:true,preview:s.slice(0,6000)}:v;};
export async function captureLabExtras(tx:Prisma.TransactionClient,userId:string){
  // Explicit opt-in; SELECT-only within the same snapshot transaction.
  const [accounts,sources,incoming,categories,operations,debts,loans,mail,mailboxes,telegram,files,documents]=await Promise.all([
    tx.economicAccount.findMany({where:{userId},take:101,orderBy:{createdAt:'asc'},select:{id:true,name:true,openingBalanceMinor:true,accountType:true,creditLimitMinor:true,isPrimary:true,updatedAt:true}}),
    tx.economicOperation.groupBy({by:['sourceAccountId','kind'],where:{userId},_sum:{amountMinor:true}}),
    tx.economicOperation.groupBy({by:['targetAccountId'],where:{userId,kind:'TRANSFER',targetAccountId:{not:null}},_sum:{amountMinor:true}}),
    tx.economicCategory.findMany({where:{userId},take:101,orderBy:{createdAt:'desc'},select:{id:true,name:true,kind:true,createdAt:true}}),
    tx.economicOperation.findMany({where:{userId},take:501,orderBy:[{occurredAt:'desc'},{id:'desc'}],select:{id:true,title:true,category:true,kind:true,amountMinor:true,sourceAccountId:true,targetAccountId:true,occurredAt:true,updatedAt:true,debtId:true}}),
    tx.economicDebt.findMany({where:{userId},take:101,orderBy:{updatedAt:'desc'},select:{id:true,counterparty:true,direction:true,amountMinor:true,paidMinor:true,accountId:true,dueAt:true,isClosed:true,updatedAt:true}}),
    tx.economicLoan.findMany({where:{userId},take:101,orderBy:{updatedAt:'desc'},select:{id:true,name:true,lender:true,principalMinor:true,paidMinor:true,annualRateBps:true,termMonths:true,isClosed:true,updatedAt:true}}),
    tx.emailAnalysis.findMany({where:{userId,status:'DONE',mailbox:{userId}},take:201,orderBy:{createdAt:'desc'},select:{id:true,folder:true,subject:true,sender:true,createdAt:true,summary:true,mailbox:{select:{email:true}}}}),
    tx.emailMailbox.findMany({where:{userId},take:51,orderBy:{createdAt:'asc'},select:{email:true}}),
    tx.telegramAiChatPolicy.findMany({where:{userId,isEnabled:true},take:101,orderBy:{updatedAt:'desc'},select:{chatTitle:true,lastSummary:true,lastSummaryAt:true}}),
    tx.taskAttachment.findMany({where:{userId,task:{userId}},take:201,orderBy:{createdAt:'desc'},select:{id:true,name:true,mimeType:true,size:true,taskId:true}}),
    tx.aiGeneratedDocument.findMany({where:{userId},take:201,orderBy:{createdAt:'desc'},select:{id:true,fileName:true,mimeType:true,size:true,taskId:true}})
  ]);
  const balances=new Map(accounts.map(a=>[a.id,a.openingBalanceMinor]));
  for(const r of sources)if(balances.has(r.sourceAccountId))balances.set(r.sourceAccountId,(balances.get(r.sourceAccountId)??0n)+economicSourceDelta(r.kind,r._sum.amountMinor??0n));
  for(const r of incoming)if(r.targetAccountId&&balances.has(r.targetAccountId))balances.set(r.targetAccountId,(balances.get(r.targetAccountId)??0n)+(r._sum.amountMinor??0n));
  return {
    finance:{currency:'RUB',minorUnit:'kopecks',accounts:json(accounts.slice(0,100).map(a=>({...a,balanceMinor:balances.get(a.id)??0n}))) as Record<string,unknown>[],
      categories:json(categories.slice(0,100)) as Record<string,unknown>[],availableCategories:economicAvailableCategories(categories.slice(0,100)),
      operations:json(operations.slice(0,500)) as Record<string,unknown>[],debts:json(debts.slice(0,100)) as Record<string,unknown>[],
      loans:json(loans.slice(0,100)) as Record<string,unknown>[],truncated:accounts.length>100||categories.length>100||operations.length>500||debts.length>100||loans.length>100},
    mail:mail.slice(0,200).map(m=>({...m,summary:compact(m.summary)})),mailboxes:mailboxes.slice(0,50),mailTruncated:mail.length>200,
    telegram:telegram.slice(0,100).map(t=>({...t,lastSummary:compact(t.lastSummary)})),telegramTruncated:telegram.length>100,
    files:[...files.slice(0,200).map(f=>({fileId:'attachment:'+f.id,fileName:f.name,mimeType:f.mimeType,size:f.size,taskId:f.taskId})),
      ...documents.slice(0,200).map(f=>({fileId:'document:'+f.id,fileName:f.fileName,mimeType:f.mimeType,size:f.size,taskId:f.taskId}))],filesTruncated:files.length>200||documents.length>200
  };
}
export type LabExtras=Awaited<ReturnType<typeof captureLabExtras>>;
export const LAB_EXTRA_CATALOG={
  read_economic_overview:'Финансовый обзор из снимка',
  find_economic_records:'Поиск финансовых записей в снимке',
  propose_economic_changes:'Проверяемое предварительное финансовое предложение',
  search_mailbox:'Поиск по сохранённым анализам писем (не живой IMAP)',
  prepare_mail_send:'Предварительный текст письма, не отправка',
  prepare_telegram_send:'Предварительный текст Telegram, не отправка',
  request_telegram_chat_read:'Предварительный запрос согласия, история не читается',
  lab_telegram_summary:'Сохранённые сводки чатов Telegram',
  lab_list_files:'Метаданные собственных файлов (не содержимое)',
  create_word_document:'Сборка Word в памяти',
  create_excel_workbook:'Сборка Excel в памяти'
} as const;
export const LAB_EXTRA_TOOLS=[
  {type:'function',name:'lab_telegram_summary',strict:true,description:'Найти сохранённую сводку подключённого чата. Это не история переписки.',parameters:{type:'object',additionalProperties:false,required:['chat'],properties:{chat:{type:'string'}}}},
  {type:'function',name:'lab_list_files',strict:true,description:'Найти метаданные собственных файлов по имени. Содержимое не загружено.',parameters:{type:'object',additionalProperties:false,required:['query'],properties:{query:{type:'string'}}}}
];
const str=(v:unknown)=>typeof v==='string'?v.trim():'';
const match=(v:unknown,q:string)=>JSON.stringify(v??'').toLocaleLowerCase('ru-RU').includes(q.toLocaleLowerCase('ru-RU'));
const err=(code:string,message:string)=>({ok:false,code,message});
export function createLabExtraAdapter(data:LabExtras){
  const previews:Record<string,unknown>[]=[];
  const observed=new Set<string>();let readFinance=false;
  const isTool=(name:string)=>Object.prototype.hasOwnProperty.call(LAB_EXTRA_CATALOG,name);
  const records=(entity:string):Record<string,unknown>[]=>entity==='account'?data.finance.accounts:entity==='operation'?data.finance.operations:entity==='category'?data.finance.categories:entity==='debt'?data.finance.debts:entity==='loan'?data.finance.loans:[];
  const observe=(entity:string,rows:Record<string,unknown>[])=>{for(const r of rows)if(typeof r.id==='string')observed.add(entity+':'+r.id);};
  const stage=(operation:string,value:Record<string,unknown>)=>{
    const item={operation,...value};
    if(previews.some(x=>JSON.stringify(x)===JSON.stringify(item)))return {ok:true,status:'already_prepared',message:'Такое предложение уже подготовлено.'};
    previews.push(item);return {ok:true,status:'prepared',message:'Тестовое предложение, не сохранено и не отправлено.'};
  };
  async function execute(name:string,raw:unknown):Promise<unknown>{
    if(!isTool(name))return err('LAB_TOOL_DISABLED','Инструмент не подключён к лаборатории.');
    const a=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw as Record<string,unknown>:{};
    try{
      switch(name){
        case 'read_economic_overview':{
          readFinance=true;
          for(const e of ['account','category','debt','loan'])observe(e,records(e));
          const recentOperations=data.finance.operations.slice(0,15);observe('operation',recentOperations);
          const {operations,...overview}=data.finance;
          return {ok:true,overview:{...overview,recentOperations},source:'snapshot'};
        }
        case 'find_economic_records':{
          const {entity,query,exactCategory,offset,limit}=parseFinanceLookupArgs(a);
          const matching=records(entity).filter(r=>exactCategory?String(r.category??'').toLocaleLowerCase('ru-RU')===query.toLocaleLowerCase('ru-RU')&&!r.debtId&&['EXPENSE','INCOME'].includes(String(r.kind)):match(r,query));
          const found=matching.slice(offset,offset+limit);observe(entity,found);
          const hasMore=offset+found.length<matching.length;
          return {ok:true,records:found,total:matching.length,hasMore,nextOffset:hasMore?offset+found.length:null,truncated:data.finance.truncated,source:'snapshot'};
        }
        case 'propose_economic_changes':{
          if(!readFinance)return err('READ_FINANCES_FIRST','Сначала получи финансовый обзор.');
          const actions=parseEconomicToolActions(a.actions_json);
          for(const action of actions){
            if(action.action!=='create'&&!observed.has(action.entity+':'+action.targetId))return err('LAB_FINANCE_TARGET_REQUIRED','Сначала найди финансовую запись.');
            for(const field of ['sourceAccountId','targetAccountId','accountId']){
              const id=action.payload[field];if(typeof id==='string'&&!observed.has('account:'+id))return err('LAB_FINANCE_ACCOUNT_REQUIRED','Сначала найди соответствующий счёт.');
            }
          }
          return stage('economic_preview',{actions});
        }
        case 'search_mailbox':{
          const account=str(a.account).toLowerCase(),q=str(a.query),folder=str(a.folder)||'INBOX',limit=Math.max(1,Math.min(10,Number(a.limit)||5));
          const rows=data.mail.filter(m=>(!account||m.mailbox.email.toLowerCase()===account)&&(folder==='BOTH'||m.folder===folder)&&(!q||match([m.subject,m.sender,m.summary],q)));
          return {ok:true,messages:rows.slice(0,limit),totalMatches:rows.length,truncated:data.mailTruncated,source:'stored_email_analysis',message:'Только ранее сохранённые анализы писем, не полная почта.'};
        }
        case 'prepare_mail_send':{
          const account=str(a.account).toLowerCase(),recipient=str(a.recipient),subject=str(a.subject),text=str(a.text);
          const box=data.mailboxes.find(m=>m.email.toLowerCase()===account)??(!account?data.mailboxes[0]:undefined);
          if(!box)return err('NO_MAILBOX','Ящик не найден в снимке.');
          const recipients=recipient?parseMailRecipients(recipient):[];
          if((recipient&&(!recipients||!recipients.length))||!text||text.length>6000||subject.length>200||/[\r\n\0]/.test(subject))return err('INVALID_DRAFT','Проверь тему и текст.');
          return stage('mail_preview',{sender:box.email,recipient:recipients?.join(', ')??'',subject,text,recipientValidation:'syntax_only'});
        }
        case 'prepare_telegram_send':case 'request_telegram_chat_read':{
          const draft=name==='prepare_telegram_send'?validateTelegramDraftArguments(a):null;
          const chat=draft?draft.recipient:str(a.chat),text=draft?draft.text:'';
          if(!chat||chat.length>120||name==='prepare_telegram_send'&&(!text||text.length>4000))return err('INVALID_DRAFT','Проверь название чата и текст.');
          return stage(name==='prepare_telegram_send'?'telegram_send_preview':'telegram_consent_preview',{chat,text,consentRequired:name==='request_telegram_chat_read',recipientValidation:'not_checked'});
        }
        case 'lab_telegram_summary':{
          const chat=str(a.chat);if(!chat)return err('INVALID_CHAT','Укажи название чата.');
          return {ok:true,chats:data.telegram.filter(t=>match(t.chatTitle,chat)).slice(0,10),truncated:data.telegramTruncated,source:'stored_summary_only',message:'Только сохранённые сводки, не сырые сообщения.'};
        }
        case 'lab_list_files':{
          const q=str(a.query),rows=data.files.filter(f=>!q||match(f.fileName,q));
          return {ok:true,files:rows.slice(0,50),totalMatches:rows.length,truncated:data.filesTruncated||rows.length>50};
        }
        case 'create_word_document':case 'create_excel_workbook':{
          const built=name==='create_word_document'?buildWordDocumentBuffer(a):buildExcelWorkbookBuffer(a);
          const result=stage(name==='create_word_document'?'word_preview':'excel_preview',{spec:built.spec,fileName:built.spec.fileName,size:built.buffer.length});
          return {...result,fileName:built.spec.fileName,size:built.buffer.length,message:'Документ собран в памяти, не сохранён. Спецификация в предложениях лаборатории.'};
        }
      }
      return err('LAB_TOOL_DISABLED','Недоступно.');
    }catch(e){return err('LAB_EXTRA_VALIDATION',e instanceof Error?e.message.slice(0,300):'Проверь параметры.');}
  }
  return {isTool,execute,previews,checkpoint:()=>{const length=previews.length;return()=>{previews.length=length;};}};
}
