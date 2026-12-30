import { isAppliedNutritionFood,signalNutritionFoodRecorded } from './lib/nutritionMascotEvents';
import {NutritionMealReminder,mealReminderId} from './components/NutritionMealReminder';
import { TestPageWindowPresence, useTestPageVisibility } from './TestPageWindowPresence';
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowUpRight, Check, ChevronDown, CircleHelp, Copy, Loader2, MessageCircle, Paperclip, Plus, Send, Sparkles, X } from 'lucide-react';
import { api, type AiChatProgressStatus, type TaskAiProgressStatus } from './lib/api';
import { prepareAiChatImageFile } from './lib/ai-image-upload';
import { clipboardImageFiles } from './lib/aiClipboard';
import { AiAttachmentTiles, AiMessageAttachments, splitAiMessageAttachments, makeAiAttachmentPreviews } from './components/AiAttachmentTiles';
import { AiProgress } from './components/AiProgress';
import { AiStreamingMessageBody } from './components/AiStreamingMessageBody';
import type { AiChatModel, ChatAttachmentPayload, ChatMessage, Sphere, Task } from './lib/types';
import { formatCreditsSpent } from './lib/credits';
import { reconcileSimpleQuickHistory, QUICK_CHAT_ID, SIMPLE_CHAT_LIMIT } from './lib/simpleQuickHistory';
import { TelegramMessageQuickShare } from './components/TelegramMessageQuickShare';
import { VoiceInputButton } from './components/VoiceInputButton';
import type { AiTaskReference } from './lib/aiTaskReferences';
import { CollapsibleUserMessage } from './components/CollapsibleUserMessage';
import { WorkAiMessageBody } from './components/WorkAiMessageBody';
import { BulkEconomicCategoryProposals,isBulkEconomicCategoryBatch } from './components/BulkEconomicCategoryProposals';
import { NutritionProposalCard } from './components/NutritionProposalCard';
import { TestPageTaskProposal, TestPageFinanceProposal } from './TestPageProposalCards';
import { TestPageCapabilities } from './TestPageCapabilities';
import { AiGeneratedDocumentButton } from './components/AiGeneratedDocumentButton';
import { WebCitations } from './components/WebCitations';
import { TelegramInlineSendCard } from './components/TelegramInlineSendCard';
import { MailInlineSendCard } from './components/MailInlineSendCard';
import { serializeAiReply, AiReplyPreview, AiReplyAction, type AiReplyTarget } from './components/AiMessageReply';

type SystemNotice={id:string;eventKey?:string;taskId?:string|null;content:string;readAt?:string|null;createdAt:string};
type Props = {
  guest?: boolean;
  nutritionDay?: string;
  historyOwnerId?: string;
  onRegister?: () => void;
  notifications?: SystemNotice[];
  onOpenNotification?: (notification:SystemNotice)=>void;
  onActivityChange?: (activity:{busy:boolean;progress:string|null;reply?:string})=>void;
  contextTask?: Task;
  onSelectContext?: (mode:'task'|'general')=>void;
  task?: Task | null;
  /** Keep task-specific API/history while using the ordinary Planik panel. */
  floatingTask?: boolean;
  visible?: boolean;
  activeSubscription?: boolean;
  theme: 'light' | 'dark';
  onOpenCheckups?: () => void;
  tasks: Task[];
  spheres: Sphere[];
  onClose: () => void;
  onOpenTask: (task: Task) => void;
  onDataChanged: () => void;
  onSuccessfulReply?: (taskId:string)=>void;
  incomingMessage?: ChatMessage | null;
  incomingFiles?: File[] | null;
};
const model: AiChatModel = 'gpt-6-luna';
const messageError=(error:unknown)=>error instanceof Error?error.message:'Не удалось отправить сообщение.';

export function TestPageChat({task,theme,onOpenCheckups,tasks,spheres,onClose,onOpenTask,onDataChanged,incomingMessage,incomingFiles,notifications=[],onOpenNotification,onActivityChange,visible=true,activeSubscription=false,floatingTask=false,guest=false,onRegister,onSuccessfulReply,contextTask,onSelectContext,nutritionDay}:Props) {
  const nutritionMode=nutritionDay!==undefined;
  const [draft,setDraft]=useState('');
  const composerRef=useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(()=>{const node=composerRef.current;if(!node)return;node.style.height='auto';node.style.height=Math.min(130,Math.max(40,node.scrollHeight+2))+'px';},[draft,visible]);
  const [messages,setMessageState]=useState<ChatMessage[]>([]);
  // Limit retained/rendered conversation rows independently of the server's
  // token-based context selection. Never delete persisted conversation data.
  const setMessages=useCallback((update:ChatMessage[]|((current:ChatMessage[])=>ChatMessage[]))=>{
    setMessageState(current=>{
      const next=typeof update==='function'?update(current):update;
      return next.length>SIMPLE_CHAT_LIMIT?next.slice(-SIMPLE_CHAT_LIMIT):next;
    });
  },[]);
  const anchoredTurn=useRef<string|null>(null);
  const openScrollPending=useRef(true);
  const openScrollFrame=useRef<number|null>(null);
  const cancelOpenScroll=useCallback(()=>{
    if(openScrollFrame.current!==null)window.cancelAnimationFrame(openScrollFrame.current);
    openScrollFrame.current=null;
  },[]);
  useLayoutEffect(()=>cancelOpenScroll,[cancelOpenScroll]);
  const preserveScrollTop=useRef<number|null>(null);
  // Notices are display-only: do not send them as assistant/user conversation turns.
  const noticeTimeline=useMemo(()=>{
    const ordered=task?[]:[...new Map(notifications.map(item=>[item.id,item])).values()].sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt)).slice(-SIMPLE_CHAT_LIMIT);
    const buckets:SystemNotice[][]=Array.from({length:messages.length+1},()=>[]);
    let cursor=0;
    messages.forEach((message,index)=>{
      const time=Date.parse(message.createdAt||'');
      if(!Number.isFinite(time))return;
      while(cursor<ordered.length&&Date.parse(ordered[cursor].createdAt)<=time)buckets[index].push(ordered[cursor++]);
    });
    buckets[messages.length].push(...ordered.slice(cursor));
    return {buckets,lastId:ordered[ordered.length-1]?.id};
  },[task,notifications,messages]);
  const optimisticIds=useRef(new Set<string>());
  const historyReady=useRef(false);
  const historyVersion=useRef(0);
  const [busy,setBusy]=useState(false);
  const [progress,setProgress]=useState<AiChatProgressStatus|TaskAiProgressStatus>('analyzing_request');
  const [pendingFiles,setPendingFiles]=useState<File[]>([]);
  const [dragActive,setDragActive]=useState(false);
  const [uploadProgress,setUploadProgress]=useState<number|null>(null);
  const [streamText,setStreamText]=useState('');
  const [streamTurn,setStreamTurn]=useState<{key:string;answer?:string;userId:string;question:string}|null>(null);
  const fileInputRef=useRef<HTMLInputElement|null>(null);
  const [loading,setLoading]=useState(!!task||!guest);
  const [error,setError]=useState('');
  const [replyTo,setReplyTo]=useState<AiReplyTarget|null>(null);
  const [copied,setCopied]=useState<number|null>(null);
  const [capabilitiesOpen,setCapabilitiesOpen]=useState(false);
  const [contextOpen,setContextOpen]=useState(false);
  useEffect(()=>{if(!visible)setContextOpen(false);},[visible]);
  const contextMenuRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(!contextOpen)return;const dismiss=(event:PointerEvent)=>{if(event.target instanceof Node&&!contextMenuRef.current?.contains(event.target))setContextOpen(false);};document.addEventListener('pointerdown',dismiss);return()=>document.removeEventListener('pointerdown',dismiss);},[contextOpen]);
  const listRef=useRef<HTMLDivElement|null>(null);
  const inFlight=useRef(false);
  const compactReply=visible?'':streamTurn?.answer??streamText;
  useEffect(()=>{onActivityChange?.({busy,progress:busy?progress:null,reply:compactReply});},[busy,progress,compactReply,onActivityChange]);
  useEffect(()=>()=>{onActivityChange?.({busy:false,progress:null});},[onActivityChange]);
  const addFiles=(items:File[])=>{
    if(!items.length)return;
    const allowed=items.filter(file=>/\.(pdf|docx|xlsx?|png|jpe?g|webp|gif|txt)$/i.test(file.name)
      || ['application/pdf','image/png','image/jpeg','image/webp','image/gif','text/plain'].includes(file.type));
    if(items.length!==allowed.length)setError('Допустимы PDF, DOCX, XLS/XLSX, TXT и изображения.');
    if(allowed.some(file=>file.size>20*1024*1024)){
      setError('Размер каждого файла не должен превышать 20 МБ.');return;
    }
    setPendingFiles(current=>{
      const next=[...current,...allowed];
      if(next.length>8)setError('Можно прикрепить максимум 8 файлов.');
      return next.slice(0,8);
    });
  };
  const lastIncomingFiles=useRef<File[]|null>(null);
  useEffect(()=>{if(incomingFiles&&incomingFiles!==lastIncomingFiles.current){lastIncomingFiles.current=incomingFiles;addFiles(incomingFiles);}},[incomingFiles]);
  const encodeFile=async(file:File):Promise<ChatAttachmentPayload>=>{
    const source=await prepareAiChatImageFile(file);
    const base64=await new Promise<string>((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>typeof reader.result==='string'?resolve(reader.result.split(',')[1]||''):reject(new Error('Файл не прочитан.'));
      reader.onerror=()=>reject(new Error('Не удалось прочитать файл.'));
      reader.readAsDataURL(source);
    });
    const extension=source.name.split('.').pop()?.toLowerCase()||'';
    const byExt:Record<string,string>={pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      doc:'application/msword',xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      txt:'text/plain',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif'};
    return {name:source.name,mimeType:source.type||byExt[extension]||'application/octet-stream',
      size:source.size,contentBase64:base64};
  };

  useEffect(()=>{
    setDraft('');
    setReplyTo(null);
    setError('');
    if(!task){if(guest)setLoading(false);return;}
    let active=true;
    setMessages([]);setLoading(true);
    void api.getTaskAssistantHistory(task.id).then(({messages})=>{
      if(active)setMessages(messages);
    }).catch(cause=>{if(active)setError(messageError(cause));}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[task?.id,guest]);

  useEffect(()=>{
    if(task||!incomingMessage)return;
    setMessages(current=>current.some(item=>item.id&&item.id===incomingMessage.id)?current:[...current,incomingMessage]);
  },[incomingMessage,task?.id]);
  // Quick requests share the same persisted dialog as classic Planner and Android.
  // Never apply a read started before a send, or replace the transcript on a failed read.
  useEffect(()=>{
    if(task||!visible||guest)return;
    let active=true,pending=false;
    const pull=async()=>{
      if(pending||inFlight.current||document.visibilityState==='hidden')return;
      pending=true;const version=historyVersion.current;
      if(!historyReady.current)setLoading(true);
      try{
        const {messages:remote}=await (nutritionMode?api.getNutritionChatHistory():api.getGeneralAssistantHistory({}));
        if(!active||inFlight.current||version!==historyVersion.current)return;
        setMessages(current=>reconcileSimpleQuickHistory(current,remote,optimisticIds.current));
        historyReady.current=true;
      }catch(cause){if(active&&!historyReady.current)setError(messageError(cause));}
      finally{pending=false;if(active)setLoading(false);}
    };
    void pull();const timer=nutritionMode?undefined:window.setInterval(pull,10000);
    window.addEventListener('focus',pull);
    if(nutritionMode)window.addEventListener('btm:workspace-data-changed',pull);
    return()=>{active=false;if(timer!==undefined)window.clearInterval(timer);window.removeEventListener('focus',pull);window.removeEventListener('btm:workspace-data-changed',pull);};
  },[task?.id,visible,guest,nutritionMode]);

  // Scroll once on opening or submitting a new question. Stream updates,
  // history reconciliation and completion must not follow the bottom or
  // collapse an artificial spacer underneath the reader.
  useLayoutEffect(()=>{
    const list=listRef.current;
    if(!visible){cancelOpenScroll();openScrollPending.current=true;preserveScrollTop.current=null;return;}
    if(!list||loading)return;
    if(openScrollPending.current){
      openScrollPending.current=false;
      anchoredTurn.current=streamTurn?.key??null;
      list.scrollTop=list.scrollHeight;
      // A child layout measurement can mount the long-message toggle after this
      // first scroll. Align again after React commits that measured height.
      // This is a one-shot opening correction, never a streaming scroll follower.
      cancelOpenScroll();
      openScrollFrame.current=window.requestAnimationFrame(()=>{
        openScrollFrame.current=null;
        if(listRef.current===list)list.scrollTop=list.scrollHeight;
      });
      preserveScrollTop.current=null;
      return;
    }
    if(streamTurn&&anchoredTurn.current!==streamTurn.key){
      cancelOpenScroll();
      const anchor=list.querySelector<HTMLElement>('[data-tp-turn-anchor="true"]');
      if(anchor){
        anchoredTurn.current=streamTurn.key;
        list.scrollTop=list.scrollHeight;
      }
    }else if(preserveScrollTop.current!==null){
      // A server snapshot can replace the preview with shorter final markup.
      // Keep the actual reading position, clamped only by the real content.
      const target=preserveScrollTop.current;
      if(Math.abs(list.scrollTop-target)>1)list.scrollTop=target;
    }
    preserveScrollTop.current=null;
  },[visible,loading,task?.id,messages,streamTurn,streamText,busy,progress,noticeTimeline.lastId,cancelOpenScroll]);
  const taskRefs=useMemo(()=>new Map(tasks.map(task=>[task.id,task])),[tasks]);
  const submit=async (message=draft)=>{
    cancelOpenScroll();
    const question=message.trim();
    if((!question&&!pendingFiles.length)||inFlight.current||loading)return;
    if(guest){
      const id=crypto.randomUUID(),createdAt=new Date().toISOString();
      setMessages(old=>[...old,{id,role:'user',createdAt,content:question||'Прикреплённые файлы'},{id:'guest-registration:'+id,role:'assistant',createdAt,content:'Авторизуйтесь, чтобы получить 300 тестовых кредитов. Зарегистрируйтесь и подтвердите почту.'}]);
      setDraft('');setPendingFiles([]);setReplyTo(null);setError('');return;
    }
    inFlight.current=true;historyVersion.current++;setBusy(true);setError('');setProgress('analyzing_request');
    setUploadProgress(null);setStreamText('');setStreamTurn(null);
    const forAi=serializeAiReply(question||(nutritionMode&&pendingFiles.some(file=>file.type.startsWith('image/'))?'Распознай еду на фото и предложи запись в дневник питания.':'Проанализируй прикреплённые файлы.'),replyTo);
    const sendingFiles=[...pendingFiles];setPendingFiles([]);
    setReplyTo(null);setDraft('');
    const previous=messages;
    // Previews are display-only; the original bytes travel in attachments.
    const attachmentsPreview=await makeAiAttachmentPreviews(sendingFiles).catch(()=>[]);
    const names=sendingFiles.map(file=>file.name);
    const requestId=crypto.randomUUID();
    const streamKey='stream:'+requestId;
    setStreamTurn({key:streamKey,userId:requestId,question:forAi+(names.length?'\n\n📎 Файлы: '+names.join(', '):'')});
    let started=false;
    const textStream={onTextDelta:(delta:string)=>{if(!delta)return;const first=!started;started=true;setStreamText(current=>first?delta:current+delta);},
      // Same handoff as professional Planner: retain the introduction until primary text arrives.
      onTextReset:()=>{started=false;}};
    const userMessage:ChatMessage={id:requestId,role:'user',createdAt:new Date().toISOString(),
      content:forAi+(names.length?'\n\n📎 Файлы: '+names.join(', '):''),
      attachmentPreviews:attachmentsPreview};
    setMessages(old=>[...old,userMessage]);
    if(!task)optimisticIds.current.add(requestId);
    try{
      const attachments=sendingFiles.length?await Promise.all(sendingFiles.map(encodeFile)):undefined;
      if(task){
        const answer=await api.askTaskAssistantStreaming(task.id,{
          clientRequestId:requestId, question:forAi, userMessage:userMessage.content, model, clientSurface:'web', interactionContext:'focus',attachments
        },{onStatus:setProgress,onUploadProgress:setUploadProgress,
          ...textStream});
        // The task conversation is owned by the server. Read it back so
        // proposals and replies share the same history as the classic Focus.
        const latest=await api.getTaskAssistantHistory(task.id).catch(()=>null);
        const responseMessage:ChatMessage={id:crypto.randomUUID(),role:'assistant',content:answer.answer,
          creditsSpentMilli:answer.billing?.creditsSpentMilli,taskProposal:answer.taskProposal||null,
          generatedDocument:answer.generatedDocument||undefined,webSearchUsed:answer.webSearchUsed,
          webSources:answer.webSources,webCitations:answer.webCitations,
          telegramSendDraft:answer.telegramSendDraft||undefined,mailSendDraft:answer.mailSendDraft||undefined};
        // Prefer authoritative history only if it includes this turn.
        // Never replace a visible user message with an incomplete snapshot.
        preserveScrollTop.current=listRef.current?.scrollTop??null;
        setStreamTurn(current=>current?.key===streamKey?{...current,answer:answer.answer}:current);
        setStreamText('');
        const lastUser=latest?.messages.reduce((found,message,index)=>message.role==='user'&&(message.id===requestId||message.content===userMessage.content)?index:found,-1)??-1;
        if(latest&&lastUser>=0&&latest.messages.slice(lastUser+1).some(message=>message.role==='assistant'&&message.content===answer.answer)){
          setMessages(latest.messages.map((message,index)=>index===lastUser?{...message,attachmentPreviews:attachmentsPreview}:message));
        }else setMessages(old=>[...old,responseMessage]);
        onSuccessfulReply?.(task.id);
        onDataChanged();
      }else{
        const answer=await api.askAiChatStreaming({clientRequestId:requestId,question:forAi,history:previous,model,chatId:QUICK_CHAT_ID,projectTitle:'Личный проект',chatTitle:'Быстрые запросы',clientSurface:'web',simpleWorkspace:true,attachments,...(nutritionMode?{projectId:'nutrition-web-project',chatId:'nutrition-web-chat',projectTitle:'Рационыч AI',chatTitle:'Питание',nutritionDay}: {})},
          {onStatus:setProgress,onUploadProgress:setUploadProgress,
            ...textStream});
        const responseMessage:ChatMessage={
          id:crypto.randomUUID(),createdAt:new Date().toISOString(),role:'assistant',content:answer.answer,creditsSpentMilli:answer.billing?.creditsSpentMilli,
          taskProposal:answer.taskProposal||null,
          economicProposals:answer.economicProposals,
          nutritionProposals:answer.nutritionProposals,
          generatedDocument:answer.generatedDocument||undefined,
          webSearchUsed:answer.webSearchUsed,
          webSources:answer.webSources,webCitations:answer.webCitations,
          telegramSendDraft:answer.telegramSendDraft||undefined,
          mailSendDraft:answer.mailSendDraft||undefined
        };
        if(responseMessage.id)optimisticIds.current.add(responseMessage.id);
        const latest=await (nutritionMode?api.getNutritionChatHistory():api.getGeneralAssistantHistory({})).catch(()=>null);
        preserveScrollTop.current=listRef.current?.scrollTop??null;
        setStreamTurn(current=>current?.key===streamKey?{...current,answer:answer.answer}:current);
        setStreamText('');
        setMessages(old=>{
          const next=[...old,responseMessage];
          return latest?reconcileSimpleQuickHistory(next,latest.messages,optimisticIds.current):next;
        });
        if(latest)historyReady.current=true;
        if(answer.nutritionProposals?.some(isAppliedNutritionFood))signalNutritionFoodRecorded();
        onDataChanged();
      }
      setPendingFiles([]);
    }catch(cause){setStreamTurn(null);optimisticIds.current.delete(requestId);setMessages(current=>current.filter(item=>item.id!==requestId));setDraft(question);setPendingFiles(sendingFiles);setError(messageError(cause));}
    finally{inFlight.current=false;setBusy(false);setUploadProgress(null);setStreamText('');}
  };
  const copy=useCallback(async(content:string,index:number)=>{
    try{await navigator.clipboard.writeText(content);setCopied(index);}catch{setError('Не удалось скопировать сообщение.');}
  },[]);
  // Match the final server message to the same React key as the preview. Neither
  // preview text nor its UI key is written into the conversation history.
  const anchorIndex=useMemo(()=>streamTurn?messages.reduce((found,message,index)=>message.role==='user'&&(message.id===streamTurn.userId||message.content===streamTurn.question)?index:found,-1):-1,[messages,streamTurn]);
  const finalStreamIndex=useMemo(()=>{
    if(!streamTurn||streamTurn.answer===undefined||anchorIndex<0)return -1;
    return messages.findIndex((message,index)=>index>anchorIndex&&message.role==='assistant'&&message.content===streamTurn.answer);
  },[messages,streamTurn,anchorIndex]);
  const showStream=busy&&!!streamText&&!!streamTurn&&finalStreamIndex<0;
  const renderNotice=(item:SystemNotice)=>mealReminderId(item.eventKey)?<div className="tp-chat-system-notice" key={'notice:'+item.id}><span className="tp-notice-label">⚙️ Системное уведомление</span><strong>{item.content}</strong><NutritionMealReminder eventKey={item.eventKey} onApplied={onDataChanged}/></div>:<button type="button" className="tp-chat-system-notice" key={'notice:'+item.id}
    onClick={()=>onOpenNotification?.(item)} title="Открыть уведомление">
    <span className="tp-notice-label">⚙️ Системное уведомление</span><strong>{item.content}</strong>
    <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'})}</time>
  </button>;
  // Typing and streamed deltas must not re-render Markdown, attachments or
  // proposal controls for all previously rendered messages.
  const renderTaskReference=(reference:AiTaskReference,key:string)=>{
    const task=taskRefs.get(reference.taskId);
    if(!task)return null;
    return <button type="button" key={key} className={'tp-chat-task-reference'+(task.status==='DONE'?' is-done':'')} title={task.title} onClick={()=>onOpenTask(task)}><ArrowUpRight size={12}/><span>{task.title}</span></button>;
  };
  const transcript=useMemo(()=>messages.map((message,index)=><Fragment key={index===finalStreamIndex?streamTurn!.key:message.id||index}>
        {noticeTimeline.buckets[index].map(renderNotice)}
        <div key="reply" className={'tp-chat-turn'+(message.role==='user'?' mine':'')} data-personal-message={message.id} data-personal-document={message.generatedDocument?.id} data-tp-turn-anchor={index===anchorIndex?'true':undefined}><article className={'tp-chat-message '+(message.role==='user'?'mine':'')}>
        <div className="tp-message-top"><span>{message.role==='user'?(task?.isCollaborative&&message.authorName?message.authorName:'Вы'):'ИИ'}{message.role==='user'&&task?.isCollaborative&&message.authorColor&&<i className="tp-chat-author-dot" style={{background:message.authorColor}}/>}</span><button type="button" aria-label="Копировать сообщение" onClick={()=>void copy(message.content,index)}>{copied===index?<Check size={13}/>:<Copy size={13}/>}</button></div>
        <div className="tp-message-body">
          {message.role==='user'?<CollapsibleUserMessage><WorkAiMessageBody content={splitAiMessageAttachments(message.content.trim()).text}/></CollapsibleUserMessage>:<WorkAiMessageBody content={splitAiMessageAttachments(message.content.trim()).text} renderTaskReference={message.role==='assistant'?renderTaskReference:undefined}/>}
          {message.role==='user'&&(()=>{
            const {names}=splitAiMessageAttachments(message.content);
            return names.length?<AiMessageAttachments names={names} previews={message.attachmentPreviews} messageId={message.id}/>:null;
          })()}
        </div>
        {message.role==='assistant'&&message.taskProposal&&
          <TestPageTaskProposal key={message.taskProposal.id} initial={message.taskProposal} spheres={spheres} onApplied={onDataChanged}/>}
        {message.role==='assistant'&&message.economicProposals&&(isBulkEconomicCategoryBatch(message.economicProposals)?<BulkEconomicCategoryProposals proposals={message.economicProposals} onApplied={onDataChanged}/>:message.economicProposals.map(proposal=>
          <TestPageFinanceProposal key={proposal.id} initial={proposal} onApplied={onDataChanged}/>))}
        {message.role==='assistant'&&message.nutritionProposals?.map(proposal=><NutritionProposalCard key={proposal.id} initial={proposal} onApplied={onDataChanged}/>)}
        {message.role==='assistant'&&message.generatedDocument&&<AiGeneratedDocumentButton document={message.generatedDocument}/>}
        {message.role==='assistant'&&message.webSearchUsed&&<WebCitations sources={message.webSources} searched={message.webSearchUsed}/>}
        {message.role==='assistant'&&message.telegramSendDraft&&<TelegramInlineSendCard draft={message.telegramSendDraft}/>}
        {message.role==='assistant'&&message.mailSendDraft&&<MailInlineSendCard draft={message.mailSendDraft}/>}
        {!activeSubscription&&message.role==='assistant'&&message.creditsSpentMilli!=null&&message.creditsSpentMilli>0&&
          <div className="tp-message-credit-cost">{formatCreditsSpent(message.creditsSpentMilli)}</div>}
        {guest&&message.id?.startsWith('guest-registration:')?<button type="button" className="tp-primary" onClick={onRegister}>Зарегистрироваться</button>:null}
      </article>{!guest&&<div className="ai-message-forward-actions tp-message-actions"><AiReplyAction message={message} onReply={setReplyTo}/>
          {!nutritionMode&&<TelegramMessageQuickShare text={message.content} compact testPageMotion initialNoteSphereId={task?.sphereId??null} hideCreditCost={activeSubscription}/>}</div>}
      </div></Fragment>),[messages,noticeTimeline,anchorIndex,finalStreamIndex,streamTurn?.key,guest,task,tasks,spheres,taskRefs,copied,activeSubscription,onRegister,onOpenTask,onDataChanged,onOpenNotification,copy,nutritionMode]);
  const modalTask=!!task&&!floatingTask;
  const title=modalTask?'ИИ по задаче':'Планик AI';
  const visibility=useTestPageVisibility(visible);
  useEffect(()=>{if(!visible||busy)setDragActive(false);},[visible,busy]);
  return <>
    {modalTask&&<div className="tp-chat-modal-backdrop" aria-hidden="true" onMouseDown={onClose}/>}
    <aside hidden={!visibility.present} data-tp-exiting={visibility.exiting?'true':undefined} data-chat-capabilities-open={capabilitiesOpen?'true':undefined} ref={element=>{if(element)element.toggleAttribute('inert',visibility.exiting);}} className={'tp-assistant '+(modalTask?'tp-task-chat':'')} role="dialog" aria-label={title} aria-modal={modalTask}
      onDragOver={event=>{if(!event.dataTransfer.types.includes('Files'))return;event.preventDefault();event.dataTransfer.dropEffect=busy?'none':'copy';if(!busy)setDragActive(true);}}
      onDragLeave={event=>{if(!(event.relatedTarget instanceof Node)||!event.currentTarget.contains(event.relatedTarget))setDragActive(false);}}
      onDrop={event=>{if(!event.dataTransfer.types.includes('Files'))return;event.preventDefault();event.stopPropagation();setDragActive(false);if(!busy)addFiles(Array.from(event.dataTransfer.files));}}>
      {dragActive&&<div className="tp-chat-drop-overlay"><Plus size={32}/>Перетащите файлы, чтобы прикрепить</div>}
      <header><div className="tp-chat-avatar"><MessageCircle size={20}/></div><div className="tp-chat-heading"><strong>{title}</strong>{contextTask&&onSelectContext?<div ref={contextMenuRef} className="tp-chat-context-picker" onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();setContextOpen(false);}}}>
          <button type="button" className="tp-chat-context-trigger" aria-expanded={contextOpen} aria-haspopup="true" title={task?contextTask.title:'Общий чат'} onClick={()=>setContextOpen(open=>!open)}><span>{task?contextTask.title:'Общий чат'}</span><ChevronDown size={14}/></button>
          {contextOpen&&<div className="tp-chat-context-menu" aria-label="Контекст чата"><button type="button" aria-pressed={!!task} title={contextTask.title} onClick={()=>{setContextOpen(false);onSelectContext('task');}}><span>{contextTask.title}</span>{task&&<Check size={15}/>}</button><button type="button" aria-pressed={!task} onClick={()=>{setContextOpen(false);onSelectContext('general');}}><span>Общий чат</span>{!task&&<Check size={15}/>}</button></div>}
        </div>:<small title={task?.title}>{task?task.title:nutritionMode?'Помощник по питанию':'Помощник по задачам'}</small>}</div>
        <button type="button" className="tp-chat-capabilities-button" onClick={()=>setCapabilitiesOpen(true)}
          aria-label="Возможности чата" title="Возможности чата"><CircleHelp size={19}/><span>Возможности чата</span></button>
        <button type="button" className="tp-chat-close" onClick={onClose} aria-label="Закрыть чат"><X size={19}/></button>
      </header>
    <div className="tp-chat-list" ref={listRef} onWheel={cancelOpenScroll} onTouchStart={cancelOpenScroll} onPointerDown={cancelOpenScroll} onKeyDown={cancelOpenScroll}>
      {loading&&<div className="tp-loading"><Loader2 className="tp-spin" size={19}/>Загрузка переписки…</div>}
      {!loading&&!messages.length&&!noticeTimeline.buckets[0].length&&<div className="tp-chat-welcome"><Sparkles size={24}/><strong>{modalTask?'Спросите ИИ об этой задаче':'Чем помочь сегодня?'}</strong>
        <p>{modalTask?'Обсудите выполнение, подзадачи и сроки. Предложения можно проверить перед применением.':nutritionMode?'Расскажите, что вы съели и сколько. Проверьте карточку перед внесением в дневник.':'Обсудите свои задачи, план на день или следующий шаг.'}</p></div>}
      {transcript}
      {noticeTimeline.buckets[messages.length].map(renderNotice)}
      {showStream&&<Fragment key={streamTurn!.key}><div key="reply" className="tp-chat-turn"><article className="tp-chat-message is-streaming" aria-live="off">
        <div className="tp-message-top"><span>ИИ</span></div>
        <div className="tp-message-body"><AiStreamingMessageBody content={streamText}/></div>
      </article></div></Fragment>}
      {busy&&<div className="tp-ai-progress"><AiProgress status={progress}/></div>}
      {error&&<p className="tp-alert" role="alert">{error}</p>}
    </div>
    {replyTo&&<div className="tp-reply-zone"><AiReplyPreview target={replyTo} onDismiss={()=>setReplyTo(null)} compact/></div>}
    {!!pendingFiles.length&&<div className="tp-chat-attachments">
      <AiAttachmentTiles files={pendingFiles} busy={busy} uploadProgress={uploadProgress}
        onRemove={file=>setPendingFiles(old=>old.filter(x=>x!==file))}/>
    </div>}
    <form className="tp-chat-compose" onSubmit={(event:FormEvent)=>{event.preventDefault();void submit();}}>
      <input type="file" ref={fileInputRef} multiple hidden
        accept=".pdf,.docx,.xls,.xlsx,.txt,image/png,image/jpeg,image/webp,image/gif"
        onChange={event=>{addFiles(Array.from(event.target.files||[]));event.target.value='';}}/>
      <button type="button" className="tp-chat-attach-button" disabled={busy} onClick={()=>fileInputRef.current?.click()}
        title="Прикрепить файл" aria-label="Прикрепить файл"><Paperclip size={17}/></button>
      <textarea ref={composerRef} rows={1} aria-label="Сообщение" placeholder="Спросите ИИ…" value={draft} disabled={busy}
        onChange={event=>setDraft(event.target.value)}
        onPaste={event=>{const images=clipboardImageFiles(event.clipboardData);
          if(images.length){event.preventDefault();addFiles(images);}}}
        onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();void submit();}}}/>
      <VoiceInputButton small activationMode="transcription" className="tp-chat-voice-trigger" disabled={busy}
        liveContext={task?{type:'task',taskId:task.id,model}:undefined}
        onTranscript={(text,immediately)=>{if(immediately)void submit([draft,text].filter(Boolean).join(' '));else setDraft(current=>(current?current+' ':'')+text);}}/>
      <button type="submit" disabled={busy||loading||(!draft.trim()&&!pendingFiles.length)} aria-label="Отправить"><Send size={18}/></button>
    </form>
    </aside>
    <TestPageWindowPresence>{visible&&capabilitiesOpen&&(nutritionMode
      ?<TestPageCapabilities kind="nutrition" theme={theme} onClose={()=>setCapabilitiesOpen(false)}/>
      :<TestPageCapabilities kind={task?'task':'general'} theme={theme}
        onOpenCheckups={onOpenCheckups} onClose={()=>setCapabilitiesOpen(false)}/>)}</TestPageWindowPresence>
  </>;
}
