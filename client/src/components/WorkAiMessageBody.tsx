import type {ReactNode} from 'react';
import {parseTaskReferencesInLine,type AiTaskReference} from '../lib/aiTaskReferences';
import {AiInlineMarkup} from './AiInlineMarkup';
import {renderAiContentBlocks} from './AiCodeBlocks';
import {AiReplyMessageBody} from './AiMessageReply';

/** Reuse the exact personal chat renderer (tables, fenced code, bold,
 * clickable links and reply previews) for all Work AI surfaces. */
export function WorkAiMessageBody({content,renderTaskReference}:{content:string;renderTaskReference?:(reference:AiTaskReference,key:string)=>ReactNode}){
 return <AiReplyMessageBody content={content} renderBody={body=>
   renderAiContentBlocks(body,(part,key)=><div key={key} className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
     {renderTaskReference?part.split(/\r?\n/).map((line,index)=>{
       const chunks=parseTaskReferencesInLine(line);
       const references=chunks.filter(chunk=>chunk.type==='taskRef');
       return <div key={index} className="min-h-[1em]">{chunks.map((chunk,i)=>chunk.type==='text'?<AiInlineMarkup key={i} content={chunk.value} strongClassName="ai-inline-strong"/>:null)}{references.length>0&&<div className="tp-task-references">{references.map((chunk,i)=>chunk.type==='taskRef'?renderTaskReference(chunk.reference,index+':'+i):null)}</div>}</div>;
     }):<AiInlineMarkup content={part} strongClassName="ai-inline-strong"/>}
   </div>)
 }/>;
}
