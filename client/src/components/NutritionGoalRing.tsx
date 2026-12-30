import {Check} from 'lucide-react';
export type GoalMetric='calories'|'waterMl';
export function nutritionGoalProgress(value:number,goal:number|null){
 const ratio=goal!==null&&goal>0?Math.max(0,value/goal):null;
 return {percent:ratio===null?null:ratio>=1?Math.round(ratio*100):Math.min(99,Math.round(ratio*100)),arc:ratio===null?0:Math.min(100,ratio*100),complete:ratio!==null&&ratio>=1};
}
export function NutritionGoalRing({metric,value,goal,compact=false}:{metric:GoalMetric;value:number;goal:number|null;compact?:boolean}){
 const {percent,arc,complete}=nutritionGoalProgress(value,goal);
 const name=metric==='calories'?'Калории':'Вода';
 const title=name+': '+(percent===null?'цель не установлена':percent+'% от цели');
 return <span className="nu-goal-orb" data-metric={metric} data-compact={compact} data-complete={complete} role="img" aria-label={title} title={title}>
  <svg viewBox="0 0 40 40" aria-hidden="true"><circle className="nu-goal-orb-track" cx="20" cy="20" r="16"/>{arc>0&&<circle className="nu-goal-orb-value" cx="20" cy="20" r="16" pathLength="100" strokeDasharray={arc+' 100'} strokeLinecap="round" transform="rotate(-90 20 20)"/>}</svg>
  <span aria-hidden="true">{complete?<Check size={compact?10:21} strokeWidth={3}/>:compact?null:percent===null?'—':percent+'%'}</span>
 </span>;
}
