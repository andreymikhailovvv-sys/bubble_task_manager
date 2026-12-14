import { useEffect,useRef,useState } from 'react';
import { parseTaskReferencesInLine } from '../lib/aiTaskReferences';
import './PlanikReplySpeech.css';

/** A text-only preview: no task chips, rendered HTML, media or external links. */
export function compactPlanikReply(source:string){
 return parseTaskReferencesInLine(source).map(part=>part.type==='text'?part.value:part.reference.label).join('')
  .replace(/!\[[^\]]*\]\([^)]*\)/g,'')
  .replace(/\[([^\]]+)\]\([^)]*\)/g,'$1')
  .replace(/\[\[task_ref[^\]]*$/g,'')
  .replace(/^\s{0,3}#{1,6}\s+/gm,'')
  .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g,'$1$2')
  .replace(/^`{3}[^\n]*$/gm,'')
  .trim();
}

export function PlanikReplySpeech({active,text,chatVisible,simple=false}:{active:boolean;text:string;chatVisible:boolean;simple?:boolean}){
 const [reply,setReply]=useState('');
 const wasActive=useRef(false);
 const scroll=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(chatVisible){setReply('');wasActive.current=false;return;}
  if(active){wasActive.current=true;setReply(compactPlanikReply(text));return;}
  if(!wasActive.current)return;
  wasActive.current=false;
  if(text)setReply(compactPlanikReply(text));
 },[active,text,chatVisible]);
 useEffect(()=>{
  if(active||chatVisible||!reply)return;
  const timeout=window.setTimeout(()=>setReply(''),10000);
  return()=>window.clearTimeout(timeout);
 },[active,chatVisible,reply]);
 useEffect(()=>{if(scroll.current)scroll.current.scrollTop=scroll.current.scrollHeight;},[reply]);
 if(chatVisible||!reply)return null;
 return <div className={simple?'tp-task-context-speech planik-reply-speech':'planik-reply-speech planik-reply-speech-pro'} aria-label="Ответ Планика"><div ref={scroll} className="planik-reply-speech-text">{reply.slice(-4000)}</div></div>;
}
