import {useEffect,useState} from 'react';
import {NutritionProposalCard,proposalRequest,type NutritionProposal} from './NutritionProposalCard';
export const mealReminderId=(eventKey?:string)=>eventKey?.startsWith('nutrition-meal:')?eventKey.slice('nutrition-meal:'.length):null;
export function NutritionMealReminder({eventKey,onApplied}:{eventKey?:string;onApplied?:()=>void}){
 const id=mealReminderId(eventKey);
 const [proposal,setProposal]=useState<NutritionProposal|null>(null),[error,setError]=useState(false);
 useEffect(()=>{if(!id)return;const abort=new AbortController();setProposal(null);setError(false);void proposalRequest(id,'GET','',undefined,abort.signal).then(p=>{if(!abort.signal.aborted)setProposal(p);}).catch(()=>{if(!abort.signal.aborted)setError(true);});return()=>abort.abort();},[id]);
 if(!id)return null;
 return proposal?<NutritionProposalCard initial={proposal} onApplied={onApplied}/>:<small>{error?'Не удалось загрузить приём пищи':'Загружаем приём пищи…'}</small>;
}
type Notice={id:string;content:string;proposal:NutritionProposal};
export function NutritionMealReminders({revision,onApplied}:{revision:number;onApplied:()=>void}){
 const [notices,setNotices]=useState<Notice[]>([]);
 useEffect(()=>{let alive=true,pending=false;const pull=async()=>{if(pending)return;pending=true;try{const response=await fetch('/api/nutrition/reminders',{credentials:'same-origin',cache:'no-store'});if(!response.ok)return;const body=await response.json();if(alive)setNotices(body.notifications??[]);}catch{}finally{pending=false;}};void pull();const timer=window.setInterval(pull,15000);window.addEventListener('focus',pull);return()=>{alive=false;window.clearInterval(timer);window.removeEventListener('focus',pull);};},[revision]);
 if(!notices.length)return null;
 return <section className="nu-card nu-meal-reminders" aria-label="Системные уведомления"><strong>Системные уведомления</strong>{notices.map(n=><div key={n.id}><p>{n.content}</p><NutritionProposalCard initial={n.proposal} onApplied={onApplied}/></div>)}</section>;
}
