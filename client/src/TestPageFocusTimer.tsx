import {useCallback,useEffect,useRef,useState} from 'react';
import {Play,Pause,Square,X} from 'lucide-react';
import {api} from './lib/api';
type RatingResult=Awaited<ReturnType<typeof api.recordEfficiencyEvent>>;
const OPTIONS=[5,7,10,15,20,25,30,35,40];
const INTERVAL=300;
const BONUS=.75;
type Phase='idle'|'running'|'paused'|'finished';
export function useSimpleFocusSession(taskId:string|null,userId:string|undefined,score:number,onScore:(result:RatingResult)=>void){
 const [open,setOpen]=useState(false),[minutes,setMinutes]=useState(25),[remaining,setRemaining]=useState(1500),[phase,setPhase]=useState<Phase>('idle'),[warning,setWarning]=useState(''),[messages,setMessages]=useState<string[]>([]);
 const locked=useRef(false),deadline=useRef(0),remainingRef=useRef(1500),awarded=useRef(0),queue=useRef(Promise.resolve()),owner=useRef(userId),scoreRef=useRef(score),handler=useRef(onScore),generation=useRef(0);
 handler.current=onScore;owner.current=userId;
 const phaseRef=useRef<Phase>(phase);phaseRef.current=phase;
 useEffect(()=>{const before=scoreRef.current;scoreRef.current=score;if(open&&score>before+0.00001)setMessages(old=>['+'+(score-before).toFixed(2)+' рейтинга',...old].slice(0,4));},[score,open]);
 const canExit=useCallback(()=>{if(!locked.current)return true;setWarning('Чтобы выйти из окна задачи, остановите таймер. Пауза не завершает фокус-сессию.');return false;},[]);
 const stop=()=>{if(phaseRef.current==='running')settleElapsed();locked.current=false;phaseRef.current='idle';deadline.current=0;remainingRef.current=minutes*60;setRemaining(remainingRef.current);setPhase('idle');setWarning('');awarded.current=0;};
 const toggle=()=>{if(open&&!canExit())return;setOpen(v=>!v);};
 const award=(delta:number)=>{const account=owner.current,session=generation.current;if(!account)return;
  queue.current=queue.current.then(async()=>{if(owner.current!==account)return;const result=await api.recordEfficiencyEvent({delta,bucket:'focus'});if(owner.current===account)handler.current(result);}).catch(()=>{if(owner.current===account&&session===generation.current)setWarning('Не удалось начислить рейтинг за фокус.');});
 };
 const awardAction=(delta:number)=>{if(phaseRef.current==='running'&&locked.current)award(delta);};
 useEffect(()=>{locked.current=false;deadline.current=0;remainingRef.current=1500;awarded.current=0;generation.current++;setOpen(false);setMinutes(25);setRemaining(1500);setPhase('idle');setWarning('');setMessages([]);},[taskId,userId]);
 useEffect(()=>{const unload=(e:BeforeUnloadEvent)=>{if(locked.current){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',unload);return()=>window.removeEventListener('beforeunload',unload);},[]);
 const select=(value:number)=>{if(locked.current)return;setMinutes(value);remainingRef.current=value*60;setRemaining(value*60);};
 const settleElapsed=()=>{const next=Math.max(0,Math.ceil((deadline.current-Date.now())/1000));remainingRef.current=next;setRemaining(next);const completed=Math.floor((minutes*60-next)/INTERVAL),count=completed-awarded.current;if(count>0){awarded.current=completed;award(BONUS*count);}return next;};
 const play=()=>{if(phaseRef.current==='running'){const next=settleElapsed();if(next===0){locked.current=false;phaseRef.current='finished';setPhase('finished');}else{phaseRef.current='paused';setPhase('paused');}return;}
  if(!locked.current){awarded.current=0;setMessages([]);remainingRef.current=minutes*60;}
  if(remainingRef.current<=0)return;
  locked.current=true;phaseRef.current='running';deadline.current=Date.now()+remainingRef.current*1000;setRemaining(remainingRef.current);setWarning('');setPhase('running');};
 useEffect(()=>{
  if(phase!=='running'||!userId)return;
  const tick=()=>{
   if(phaseRef.current!=='running')return;
   const next=settleElapsed();
   if(next===0){locked.current=false;phaseRef.current='finished';setPhase('finished');setWarning('');}
  };
  tick();const timer=window.setInterval(tick,250);return()=>window.clearInterval(timer);
 },[phase,minutes,userId]);
 return {open,minutes,remaining,phase,warning,messages,toggle,canExit,stop,select,play,awardAction};
}
export function SimpleFocusTimer({session:s}:{session:ReturnType<typeof useSimpleFocusSession>}){
 const time=String(Math.floor(s.remaining/60)).padStart(2,'0')+':'+String(s.remaining%60).padStart(2,'0');
 return <aside className="tp-simple-focus-side" aria-label="Фокус-сессия"><section className="tp-simple-focus-timer"><header><strong>Фокус-сессия</strong><button type="button" aria-label="Закрыть таймер" onClick={s.toggle}><X size={15}/></button></header><div className="tp-simple-focus-clock" role="timer">{time}</div><select aria-label="Длительность фокус-сессии" value={s.minutes} disabled={s.phase==='running'||s.phase==='paused'} onChange={e=>s.select(Number(e.target.value))}>{OPTIONS.map(n=><option key={n} value={n}>{n} мин.</option>)}</select><div className="tp-simple-focus-controls"><button type="button" className="primary" aria-label={s.phase==='running'?'Приостановить таймер':'Запустить таймер'} onClick={s.play}>{s.phase==='running'?<Pause size={18}/>:<Play size={18}/>}</button><button type="button" aria-label="Остановить таймер" disabled={s.phase==='idle'} onClick={s.stop}><Square size={17}/></button></div><p>{s.phase==='finished'?'Фокус-сессия завершена.':'Каждые 5 минут концентрации, выполненные подзадачи и запросы к ИИ дают бонус к рейтингу.'}</p>{s.warning&&<p role="alert">{s.warning}</p>}</section>{s.messages.map((m,i)=><div key={i+':'+m} className="focus-bonus-message focus-bonus-time" role="status">{m}</div>)}</aside>;
}
