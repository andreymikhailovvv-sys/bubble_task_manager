import { api, type PersonalFile } from './api';
import type { ChatMessage } from './types';

export type PersonalFileHistory = {
  file: PersonalFile;
  title: string;
  messages: ChatMessage[];
  recent: boolean;
  recentProfessional: boolean;
};
export type OpenPersonalFileSource = (file: PersonalFile, history?: PersonalFileHistory) => boolean | Promise<boolean>;
const QUICK='quick-ai-requests';

export function findPersonalFileMessage(messages: ChatMessage[], file: PersonalFile): number {
  return messages.findIndex(message =>
    (file.kind==='chat' && !!file.messageId && message.id===file.messageId) ||
    ((file.kind==='image'||file.kind==='document') && message.generatedDocument?.id===file.id)
  );
}

function context(file: PersonalFile, title: string, messages: ChatMessage[], recent=true): PersonalFileHistory|null {
  const index=findPersonalFileMessage(messages,file);
  if(index<0)return null;
  return {file:{...file,messageId:messages[index].id??file.messageId}, title,
    messages:messages.slice(Math.max(0,index-24),index+26),
    recent:recent&&index>=messages.length-50,
    recentProfessional:recent&&(file.taskId!==null||file.chatId!==QUICK||index>=messages.length-20)};
}

type Project = {id:string;title?:string;chats?:{id:string;title?:string;messages?:ChatMessage[]}[]};

/** Read only existing, authenticated histories. Do not copy historical turns
 * into active chat state or send them back to an AI model. */
export async function resolvePersonalFileHistory(file: PersonalFile): Promise<PersonalFileHistory|null> {
  if(file.kind==='task')return null;
  if(file.taskId){
    const {messages}=await api.getTaskAssistantHistory(file.taskId);
    return context(file,file.taskTitle||'Чат задачи',messages);
  }
  if(file.chatId===QUICK || !file.chatId){
    const quickFile={...file,chatId:QUICK};
    const {messages}=await api.getGeneralAssistantHistory();
    const found=context(quickFile,'Быстрые запросы',messages);
    if(found)return found;
    const historical=await api.getPersonalQuickFileContext(file.kind,file.id);
    const old=context(quickFile,'Быстрые запросы',historical.messages,false);
    if(old)return old;
    if(file.chatId===QUICK)return null;
  }
  // Existing projects endpoint applies the account's normal ownership and
  // managed-chat policy filters. It also recovers generated files whose legacy
  // row contains no projectId/chatId.
  const {projects}=await api.getAiChatProjects<Project>();
  for(const project of projects??[]){
    if(file.projectId&&project.id!==file.projectId)continue;
    for(const chat of project.chats??[]){
      if(file.chatId&&chat.id!==file.chatId)continue;
      if(chat.id===QUICK)continue;
      const messages=chat.messages??[];
      const found=context({...file,projectId:project.id,chatId:chat.id},chat.title||project.title||'Чат проекта',messages);
      if(found)return {...found,recentProfessional:findPersonalFileMessage(messages,file)>=Math.max(0,messages.length-300)};
    }
  }
  return null;
}

let revealSequence=0;
/** The real chat/task can mount asynchronously. Retry briefly, never match
 * by filename, never scroll hidden surfaces or an attachment manager row. */
export function revealPersonalFile(file: PersonalFile) {
  const sequence=++revealSequence;
  const selector=file.kind==='task'?'[data-personal-attachment]':file.kind==='chat'?'[data-personal-message]':'[data-personal-document]';
  const id=file.kind==='chat'?file.messageId:file.id;
  if(!id)return;
  const attribute=selector.slice(1,-1);
  let attempts=0;
  let previous:HTMLElement|null=null;
  const tick=()=>{
    if(sequence!==revealSequence)return;
    const nodes=Array.from(document.querySelectorAll<HTMLElement>(selector)).filter(node=>node.getAttribute(attribute)===id&&node.getClientRects().length&&!node.closest('[hidden],[inert]'));
    const target=nodes[nodes.length-1];
    if(target&&target===previous){
      target.scrollIntoView({block:'center',inline:'nearest',behavior:'auto'});
      return;
    }
    previous=target??null;
    if(++attempts<70)window.setTimeout(tick,100);
  };
  window.setTimeout(tick,160);
}
