import type { ChatMessage } from './types';
import { orderAiChatMessagesChronologically } from './ai-chat-reconciliation';
export const QUICK_CHAT_ID='quick-ai-requests';
export const SIMPLE_CHAT_LIMIT=50;
/** One-time display reset per account/browser; do not erase shared persisted history. */
export function simpleHistorySince(userId:string,storage?:Pick<Storage,'getItem'|'setItem'>,now=new Date()):string{
 const key='btm:'+userId+':simple-chat-reset-20261209';
 const value=now.toISOString();
 try{const store=storage??window.localStorage;const saved=store.getItem(key);if(saved&&Number.isFinite(Date.parse(saved)))return saved;store.setItem(key,value);}catch{/* restricted storage */}
 return value;
}
export function afterSimpleHistoryReset(messages:ChatMessage[],since:string|null):ChatMessage[]{
 return since?messages.filter(message=>Number.isFinite(Date.parse(message.createdAt||''))&&Date.parse(message.createdAt!)>=Date.parse(since)):messages;
}
const plain=(message:ChatMessage)=>message.content.split('\n\n📎 Файлы: ')[0].trim();
const timestamp=(message:ChatMessage)=>Date.parse(message.createdAt||'');
/**
 * Server IDs are canonical. Only match provisional messages by content and
 * close timestamps, not two independent saved messages with identical text.
 * Preserve unconfirmed local turns and checkups through an incomplete read.
 */
export function reconcileSimpleQuickHistory(local:ChatMessage[],remote:ChatMessage[],optimisticIds:ReadonlySet<string>):ChatMessage[]{
 const incoming=remote.filter(message=>message&&(message.role==='user'||message.role==='assistant')&&typeof message.content==='string');
 const used=new Set<number>();
 const merged=incoming.map(message=>{
   let index=local.findIndex((item,i)=>!used.has(i)&&!!message.id&&item.id===message.id);
   if(index<0)index=local.findIndex((item,i)=>!used.has(i)&&!!item.id&&optimisticIds.has(item.id)&&item.role===message.role&&plain(item)===plain(message)&&Math.abs(timestamp(item)-timestamp(message))<180000);
   if(index<0)return message;
   used.add(index);
   const item=local[index];
   return {...item,...message,content:item.attachmentPreviews?.length&&plain(item)===plain(message)?item.content:message.content};
 });
 const ids=new Set(merged.map(item=>item.id).filter(Boolean));
 // A lagging/empty response must not erase the existing conversation.
 for(const [index,item] of local.entries())if(!used.has(index)&&(!item.id||!ids.has(item.id)))merged.push(item);
 const result=orderAiChatMessagesChronologically(merged).slice(-SIMPLE_CHAT_LIMIT);
 return JSON.stringify(result)===JSON.stringify(local)?local:result;
}
