import {useCallback,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Play,Pause,Square,X} from 'lucide-react';
import {api} from './lib/api';
import {useAchievementFocusClock} from './hooks/useAchievementFocusClock';

type RatingResult=Awaited<ReturnType<typeof api.recordEfficiencyEvent>>;
const OPTIONS=[5,7,10,15,20,25,30,35,40];
const INTERVAL=300;
const BONUS=.75;
type Phase='idle'|'running'|'paused'|'finished';
type BonusKind='time'|'subtask'|'ai';
type BonusNotice={id:number;kind:BonusKind;text:string};
export type FocusWarning={id:number;anchor:HTMLElement|null;text:string};
const NOTICE_MS=4400;
const WARNING_MS=3800;
const EXIT_WARNING='Чтобы выйти из окна задачи, остановите таймер. Пауза не завершает фокус-сессию.';

// Use the same phrasing as the professional concentration panel.
function bonusMessage(kind:BonusKind,delta:number){
 const value=delta.toFixed(2).replace(/0+$/,'').replace(/\.$/,'');
 if(kind==='ai')return `+${value} рейтинга за точные запросы к ИИ — ускоряемся красиво!`;
 if(kind==='subtask')return `Фокус даёт результат: подзадачи приносят уже +${value} рейтинга.`;
 return `Таймер работает на вас: уже +${value} рейтинга за время в фокусе.`;
}
export function useSimpleFocusSession(taskId:string|null,userId:string|undefined,focusScore:number,onScore:(result:RatingResult)=>void){
 const [open,setOpen]=useState(false),[minutes,setMinutes]=useState(25),[remaining,setRemaining]=useState(1500),[phase,setPhase]=useState<Phase>('idle');
 useAchievementFocusClock(userId,phase==='running');
 const [warning,setWarning]=useState<FocusWarning|null>(null),[messages,setMessages]=useState<BonusNotice[]>([]);
 const locked=useRef(false),deadline=useRef(0),remainingRef=useRef(1500),awarded=useRef(0),queue=useRef(Promise.resolve()),owner=useRef(userId),scoreRef=useRef(focusScore),handler=useRef(onScore),generation=useRef(0),sequence=useRef(0),openRef=useRef(false);
 handler.current=onScore;owner.current=userId;
 const phaseRef=useRef<Phase>(phase);phaseRef.current=phase;
 useEffect(()=>{scoreRef.current=focusScore;},[focusScore,userId]);
 const warn=useCallback((text:string,anchor?:HTMLElement|null)=>{
  const fallback=document.querySelector<HTMLElement>('.tp-focus-dialog button[aria-label="Закрыть"]');
  setWarning({id:++sequence.current,text,anchor:anchor?.isConnected?anchor:fallback});
 },[]);
 const canExit=useCallback((anchor?:HTMLElement|null)=>{if(!locked.current)return true;warn(EXIT_WARNING,anchor);return false;},[warn]);
 const dismissMessage=useCallback((id:number)=>setMessages(old=>old.filter(item=>item.id!==id)),[]);
 useEffect(()=>{if(!warning)return;const timeout=window.setTimeout(()=>setWarning(current=>current?.id===warning.id?null:current),WARNING_MS);return()=>window.clearTimeout(timeout);},[warning]);
 const award=(delta:number,kind:BonusKind)=>{const account=owner.current,session=generation.current;if(!account)return;
  queue.current=queue.current.then(async()=>{
   if(owner.current!==account)return;
   const before=scoreRef.current;
   const result=await api.recordEfficiencyEvent({delta,bucket:'focus'});
   if(owner.current!==account)return;
   const after=result.efficiencyFocusScore??before;
   scoreRef.current=after;handler.current(result);
   const credited=Math.min(delta*.847,after-before);
   if(openRef.current&&session===generation.current&&credited>0.00001){
    const notice={id:++sequence.current,kind,text:bonusMessage(kind,credited)};
    setMessages(old=>[...old,notice].slice(-3));
   }
  }).catch(()=>{if(owner.current===account&&session===generation.current&&openRef.current)warn('Не удалось начислить рейтинг за фокус.',document.querySelector<HTMLElement>('.tp-simple-focus-controls'));});
 };
 const awardAction=(delta:number,kind:Exclude<BonusKind,'time'>)=>{if(phaseRef.current==='running'&&locked.current)award(delta,kind);};
 const settleElapsed=()=>{const next=Math.max(0,Math.ceil((deadline.current-Date.now())/1000));remainingRef.current=next;setRemaining(next);const completed=Math.floor((minutes*60-next)/INTERVAL),count=completed-awarded.current;if(count>0){awarded.current=completed;award(BONUS*count,'time');}if(next===0&&phaseRef.current==='running')award(BONUS*1.5,'time');return next;};
 const stop=()=>{if(phaseRef.current==='running')settleElapsed();locked.current=false;phaseRef.current='idle';deadline.current=0;remainingRef.current=minutes*60;setRemaining(remainingRef.current);setPhase('idle');setWarning(null);awarded.current=0;};
 const close=()=>{stop();openRef.current=false;generation.current++;setOpen(false);setMessages([]);};
 const toggle=(anchor?:HTMLElement)=>{if(openRef.current){if(canExit(anchor))close();return;}openRef.current=true;setOpen(true);};
 useEffect(()=>{locked.current=false;deadline.current=0;remainingRef.current=1500;awarded.current=0;generation.current++;openRef.current=false;setOpen(false);setMinutes(25);setRemaining(1500);setPhase('idle');setWarning(null);setMessages([]);},[taskId,userId]);
 useEffect(()=>{const unload=(e:BeforeUnloadEvent)=>{if(locked.current){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',unload);return()=>window.removeEventListener('beforeunload',unload);},[]);
 const select=(value:number)=>{if(locked.current)return;setMinutes(value);remainingRef.current=value*60;setRemaining(value*60);};
 const play=()=>{if(phaseRef.current==='running'){const next=settleElapsed();if(next===0){locked.current=false;phaseRef.current='finished';setPhase('finished');}else{phaseRef.current='paused';setPhase('paused');}return;}
  if(!locked.current){generation.current++;awarded.current=0;setMessages([]);remainingRef.current=minutes*60;}
  if(remainingRef.current<=0)return;
  locked.current=true;phaseRef.current='running';deadline.current=Date.now()+remainingRef.current*1000;setRemaining(remainingRef.current);setWarning(null);setPhase('running');};
 useEffect(()=>{
  if(phase!=='running'||!userId)return;
  const tick=()=>{if(phaseRef.current!=='running')return;const next=settleElapsed();if(next===0){locked.current=false;phaseRef.current='finished';setPhase('finished');setWarning(null);}};
  tick();const interval=window.setInterval(tick,250);return()=>window.clearInterval(interval);
 },[phase,minutes,userId]);
 return {open,minutes,remaining,phase,warning,messages,toggle,close,canExit,stop,select,play,awardAction,dismissMessage};
}

function BonusToast({notice,onDismiss}:{notice:BonusNotice;onDismiss:(id:number)=>void}){
 useEffect(()=>{const timeout=window.setTimeout(()=>onDismiss(notice.id),NOTICE_MS);return()=>window.clearTimeout(timeout);},[notice.id,onDismiss]);
 return <div className={'focus-bonus-message focus-bonus-'+notice.kind+' tp-focus-bonus-toast'} role="status"><span>{notice.text}</span></div>;
}

export function ExitWarning({warning,theme}:{warning:FocusWarning;theme:'light'|'dark'}){
 const [position,setPosition]=useState<{left:number;top:number;above:boolean}|null>(null);
 useEffect(()=>{
  const place=()=>{
   const rect=warning.anchor?.isConnected?warning.anchor.getBoundingClientRect():null;
   const width=Math.min(286,window.innerWidth-24),half=width/2;
   const left=Math.max(12+half,Math.min(window.innerWidth-12-half,rect?rect.left+rect.width/2:window.innerWidth/2));
   const above=!!rect&&rect.bottom+116>window.innerHeight&&rect.top>116;
   const top=rect?(above?rect.top-8:rect.bottom+8):Math.max(12,window.innerHeight/2-50);
   setPosition({left,top,above});
  };
  place();window.addEventListener('resize',place);window.addEventListener('scroll',place,true);
  return()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);};
 },[warning]);
 return position?createPortal(<div className={'tp-root tp-floating-layer tp-'+theme}><div role="alert" className={'tp-focus-exit-warning'+(position.above?' is-above':'')} style={{left:position.left,top:position.top}}>{warning.text}</div></div>,document.body):null;
}
export function SimpleFocusTimer({session:s,theme}:{session:ReturnType<typeof useSimpleFocusSession>;theme:'light'|'dark'}){
 const time=String(Math.floor(s.remaining/60)).padStart(2,'0')+':'+String(s.remaining%60).padStart(2,'0');
 return <aside className="tp-simple-focus-side" aria-label="Фокус-сессия">
  <section className="tp-simple-focus-timer"><header><strong>Фокус-сессия</strong><button type="button" aria-label="Закрыть таймер" onClick={s.close}><X size={19}/></button></header>
   <div className="tp-simple-focus-clock" role="timer">{time}</div>
   <select aria-label="Длительность фокус-сессии" value={s.minutes} disabled={s.phase==='running'||s.phase==='paused'} onChange={e=>s.select(Number(e.target.value))}>{OPTIONS.map(n=><option key={n} value={n}>{n} мин.</option>)}</select>
   <div className="tp-simple-focus-controls"><button type="button" className="primary" aria-label={s.phase==='running'?'Приостановить таймер':'Запустить таймер'} onClick={s.play}>{s.phase==='running'?<Pause size={18}/>:<Play size={18}/>}</button><button type="button" aria-label="Остановить таймер" disabled={s.phase==='idle'} onClick={s.stop}><Square size={17}/></button></div>
   <p>{s.phase==='finished'?'Фокус-сессия завершена.':'Каждые 5 минут концентрации, выполненные подзадачи и запросы к ИИ дают бонус к рейтингу.'}</p>
  </section>
  <div className="tp-focus-bonus-notices">{s.messages.map(notice=><BonusToast key={notice.id} notice={notice} onDismiss={s.dismissMessage}/>)}</div>
  {s.warning&&<ExitWarning key={s.warning.id} warning={s.warning} theme={theme}/>}
 </aside>;
}
