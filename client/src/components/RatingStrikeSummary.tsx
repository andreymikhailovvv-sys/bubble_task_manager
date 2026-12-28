import { useEffect,useState } from 'react';
import { Check,Flame,Gift } from 'lucide-react';
import { api } from '../lib/api';
import { strikeDayWord,strikeWeekday,type StrikeStatus } from '../lib/strikeMode';
import './RatingCentralNotices.css';

export function RatingStrikeSummary({userId,score}:{userId:string;score:number}){
 const [status,setStatus]=useState<StrikeStatus|null>(null);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
  let alive=true,busy=false;
  const refresh=async()=>{if(busy)return;busy=true;try{const next=await api.getPlannerStrike();if(alive&&next.userId===userId){setStatus(next);setFailed(false);}}catch{if(alive)setFailed(true);}finally{busy=false;}};
  void refresh();const timer=window.setInterval(refresh,15000);window.addEventListener('focus',refresh);
  return()=>{alive=false;window.clearInterval(timer);window.removeEventListener('focus',refresh);};
 },[userId,score]);
 const current=status?.userId===userId?status:null;
 return <section className="rating-strike-summary" aria-label="Ударный режим">
  <header><Flame size={21}/><strong>Ударный режим</strong></header>
  {current?<><p><strong>{current.streak} {strikeDayWord(current.streak)} подряд</strong></p><div className="central-strike-days" aria-label="Серия ударного режима">{current.days.map(day=><div key={day.key} className="central-strike-day" data-current={day.offset===0} data-qualified={day.qualified} data-checkpoint={!!day.checkpoint}><span className="central-strike-circle" aria-label={day.key+(day.qualified?' — ударный день':'')}>{day.qualified?<Check size={17}/>:day.checkpoint?<Gift size={15}/>:null}</span><small>{strikeWeekday(day.key)}</small><b>{day.checkpoint?day.checkpoint+' '+strikeDayWord(day.checkpoint):'\u00a0'}</b></div>)}</div>{current.nextCheckpoint!==null&&current.daysUntil!==null&&<p>До следующей цели: <strong>{current.daysUntil} {strikeDayWord(current.daysUntil)}</strong> (серия {current.nextCheckpoint} {strikeDayWord(current.nextCheckpoint)})</p>}{!current.qualified&&<p>Достигните 85% рейтинга, чтобы засчитать сегодня.</p>}</>:<p role="status">{failed?'Не удалось загрузить серию.':'Загрузка серии…'}</p>}
 </section>;
}
