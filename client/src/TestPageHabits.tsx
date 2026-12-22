import { habitRingColor, SIMPLE_HABIT_COLORS } from './lib/simplePlannerPalette';
import { TestPageWindowPresence } from './TestPageWindowPresence';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Check, ChevronDown, ChevronRight, Flame, Loader2, Minus, Plus, Settings2, X } from 'lucide-react';
import { api } from './lib/api';
import { prioritizeHabits } from './lib/habitDashboard';
import { shiftCalendarKey } from './lib/testPageCalendar';
import type { Habit } from './lib/types';
import { MiniAppHabitTracker } from './components/MiniAppHabitTracker';
import { TestPageHabitDialog } from './TestPageHabitDialog';

const dateKey = (timeZone:string, d:Date) => {
  const parts=new Intl.DateTimeFormat('en-US',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'})
    .formatToParts(d);
  const get=(type:string)=>parts.find(p=>p.type===type)?.value||'';
  return get('year')+'-'+get('month')+'-'+get('day');
};
const dayNumber=(key:string)=>Date.parse(key+'T00:00:00Z')/86_400_000;
function scheduled(habit:Habit,key:string,timeZone:string,day:Date) {
  if(habit.isArchived||habit.isAutoCompleted||habit.finishedAt)return false;
  if(habit.createdAt&&key<dateKey(timeZone,new Date(habit.createdAt)))return false;
  if(habit.durationMode==='UNTIL_DATE'&&habit.endDate&&key>habit.endDate.slice(0,10))return false;
  if(habit.durationMode==='REPEAT_COUNT'&&habit.totalRepeatTarget!=null
    && (habit.completedTotal??0)>=habit.totalRepeatTarget)return false;
  if(habit.recurrenceType==='WEEKDAYS') {
    // Convert the calendar date into the requested user's timezone.
    const weekday=new Intl.DateTimeFormat('en-US',{timeZone,weekday:'short'}).format(day);
    const index=({Sun:0,Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6} as Record<string,number>)[weekday];
    return habit.weekdays.includes(index);
  }
  if(habit.recurrenceType==='INTERVAL'){
    const start=habit.createdAt?dateKey(timeZone,new Date(habit.createdAt)):key;
    return (dayNumber(key)-dayNumber(start))%Math.max(1,habit.intervalDays||1)===0;
  }
  return true;
}
function nextHabitWeekday(habit:Habit,key:string,timeZone:string){
  const interval=habit.recurrenceType==='INTERVAL'?Math.max(1,habit.intervalDays||1):7;
  for(let offset=1;offset<=interval;offset++){
    const next=shiftCalendarKey(key,offset),day=new Date(next+'T12:00:00Z');
    if(habit.durationMode==='UNTIL_DATE'&&habit.endDate&&next>habit.endDate.slice(0,10))return '';
    if(habit.recurrenceType==='WEEKDAYS'&&!habit.weekdays.includes(day.getUTCDay()))continue;
    if(habit.recurrenceType==='INTERVAL'&&habit.createdAt){const start=dateKey(timeZone,new Date(habit.createdAt));if((dayNumber(next)-dayNumber(start))%interval!==0)continue;}
    return ['вс','пн','вт','ср','чт','пт','сб'][day.getUTCDay()];
  }return '';
}
const getAmount=(habit:Habit,key:string)=>habit.stats.find(stat=>stat.dateKey===key)?.amount||0;
export function TestPageHabits({timeZone,userId,onProgressChange,compact=false}:{timeZone:string;userId?:string;onProgressChange?:()=>void;compact?:boolean}) {
  const [habits,setHabits]=useState<Habit[]>([]);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState<string|null>(null);
  const [error,setError]=useState('');
  const [selected,setSelected]=useState<Habit|null>(null);
  const [editing,setEditing]=useState<Habit | 'new' | null>(null);
  const [allOpen,setAllOpen]=useState(false);
  const [clock,setClock]=useState(()=>new Date());
  useEffect(()=>{
    let active=true;
    void api.getHabits(true).then(items=>{if(active)setHabits(items);})
      .catch(cause=>{if(active)setError(cause instanceof Error?cause.message:'Не удалось загрузить привычки.');})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[]);
  useEffect(()=>{
    const interval=window.setInterval(()=>setClock(new Date()),60_000);
    return()=>window.clearInterval(interval);
  },[]);
  useEffect(()=>{
    if(!userId)return;
    const complete=(event:Event)=>{
      const detail=(event as CustomEvent<{userId:string;habitId:string;completedAt:string;automatic:boolean}>).detail;
      if(detail.userId!==userId)return;
      const update=(habit:Habit):Habit=>habit.id!==detail.habitId?habit:detail.automatic
        ? {...habit,isAutoCompleted:true,autoCompletedAt:detail.completedAt}
        : {...habit,isArchived:true,finishedAt:detail.completedAt};
      setHabits(current=>current.map(update));setSelected(current=>current?update(current):current);
    };
    window.addEventListener('btm:habit-completed',complete);
    return()=>window.removeEventListener('btm:habit-completed',complete);
  },[userId]);
  useEffect(()=>{
    const open=(event:Event)=>{
      const target=(event as CustomEvent<{kind:string;id:string}>).detail;
      if(target.kind!=='habit')return;event.preventDefault();
      void api.getHabits(true).then(items=>{setHabits(items);const habit=items.find(h=>h.id===target.id);if(habit)setSelected(habit);else setError('Привычка недоступна.');}).catch(cause=>setError(String(cause)));
    };window.addEventListener('btm:proposal-object',open);return()=>window.removeEventListener('btm:proposal-object',open);
  },[]);
  const key=dateKey(timeZone,clock);
  const items=useMemo(()=>habits.filter(h=>!h.isArchived&&!h.finishedAt&&!h.isAutoCompleted),[habits]);
  const eligible=items.filter(h=>scheduled(h,key,timeZone,clock));
  const complete=eligible.filter(h=>getAmount(h,key)>=Math.max(1,h.targetCount)).length;
  const saveHabit=async(payload:Partial<Habit>)=>{
    const updated=editing&&editing!=='new'
      ? await api.updateHabit(editing.id,payload)
      : await api.createHabit(payload);
    setHabits(current=>editing&&editing!=='new'
      ? current.map(h=>h.id===updated.id?updated:h)
      : [...current,updated]);
    setSelected(current=>current?.id===updated.id?updated:current);
    onProgressChange?.();
    setEditing(null);
  };
  const deleteHabit=async()=>{
    if(!editing||editing==='new')return;
    await api.deleteHabit(editing.id);
    setHabits(current=>current.filter(h=>h.id!==editing.id));
    setSelected(null);setEditing(null);
  };
  const finishHabit=async()=>{
    if(!editing||editing==='new')return;
    const finished=await api.finishHabit(editing.id);
    setHabits(current=>current.map(h=>h.id===editing.id?{...h,isArchived:true,finishedAt:finished.finishedAt}:h));
    onProgressChange?.();
    setSelected(null);setEditing(null);
  };
  const change=async(habit:Habit,amount:1|-1)=>{
    if(busy)return;
    setBusy(habit.id);setError('');
    try{
      const updated=amount>0
        ? await api.completeHabit(habit.id,{dateKey:key,amount:1})
        : await api.uncompleteHabit(habit.id,{dateKey:key,amount:1});
      setHabits(current=>current.map(h=>h.id===updated.id?updated:h));
      setSelected(current=>current?.id===updated.id?updated:current);
      onProgressChange?.();
      if(amount>0)void api.recordEfficiencyEvent({delta:1,bucket:'habit'}).catch(()=>undefined);
    }catch(cause){setError(cause instanceof Error?cause.message:'Не удалось изменить выполнение привычки.');}
    finally{setBusy(null);}
  };
  const visibleItems=compact?prioritizeHabits(items,h=>scheduled(h,key,timeZone,clock),h=>getAmount(h,key)>=Math.max(1,h.targetCount)).slice(0,3):items.slice(0,6);
  const renderHabit=(habit:Habit,full=false)=>{
    const amount=getAmount(habit,key), target=Math.max(1,habit.targetCount);
    const progress=Math.min(1,amount/target);
    const isToday=scheduled(habit,key,timeZone,clock);
    const nextDay=isToday?'':nextHabitWeekday(habit,key,timeZone);
    const habitColor=habit.color||SIMPLE_HABIT_COLORS[1];
    const style={'--tp-habit-color':habitColor,'--tp-habit-ring-light':habitRingColor(habitColor,'light'),'--tp-habit-ring-dark':habitRingColor(habitColor,'dark')} as CSSProperties;
    return <article className={'tp-habit-item'+(isToday?'':' tp-habit-not-today')+(amount>=target&&isToday?' is-complete':'')}
      key={habit.id} style={style}>
      <button type="button" className="tp-habit-open" onClick={()=>setSelected(habit)} aria-label={'Статистика привычки '+habit.name}>
        <span className="tp-habit-ring" style={{'--tp-habit-progress':(progress*100)+'%'} as CSSProperties}><span>{habit.icon||'✓'}</span>{isToday&&amount>=target?<span className="tp-habit-completed-badge" aria-label="Выполнено сегодня"><Check size={12} strokeWidth={3}/></span>:nextDay?<span className="tp-habit-next-badge" aria-label={'Следующее выполнение: '+nextDay}>{nextDay}</span>:null}</span>
        <span className="tp-habit-info"><strong title={habit.name}>{habit.name}</strong>
          <small>{isToday?amount+' из '+target+' за сегодня':full?'Сегодня: '+amount+' · Не запланировано':'Не запланировано на сегодня'}</small></span>
        <ChevronRight size={15} className="tp-habit-chevron"/>
      </button>
      {isToday&&<div className="tp-habit-controls">
        {(full||amount>0)&&<button type="button" onClick={()=>void change(habit,-1)} disabled={busy!==null||amount<=0} aria-label={'Уменьшить выполнение '+habit.name}><Minus size={15}/></button>}
        <button type="button" onClick={()=>void change(habit,1)} disabled={busy!==null||amount>=target}
          aria-label={'Отметить выполнение '+habit.name}>
          {busy===habit.id?<Loader2 size={14} className="tp-spin"/>:<Plus size={15}/>}</button>
      </div>}
    </article>;
  };
  return <section className="tp-card tp-habits-card" aria-label="Привычки">
    <div className="tp-card-head tp-habits-heading">
      <div><h2><Flame size={19}/> Мои привычки</h2><p>Выполнение привычек на сегодня</p></div>
      <div className="tp-habits-head-actions">
        <div className="tp-habits-count"><strong>{complete} / {eligible.length}</strong><span>выполнено</span></div>
        <button type="button" className="tp-secondary tp-habit-new" onClick={()=>setEditing('new')}><Plus size={16}/> Создать привычку</button>
      </div>
    </div>
    {loading?<div className="tp-loading tp-habits-loading"><Loader2 className="tp-spin" size={18}/> Загружаем привычки…</div>:
      error&&!items.length?<p className="tp-alert" role="alert">{error}</p>:
      !items.length?<p className="tp-empty">Пока нет привычек. Создайте первую привычку.</p>:<>
        {error&&<p className="tp-alert" role="alert">{error}</p>}
        <div className={"tp-habits-grid"+(compact&&items.length>=3?" tp-habits-grid-dense":"")}>
          {visibleItems.map(habit=>renderHabit(habit))}
        </div>
      </>}
    {!loading&&<button type="button" className="tp-habits-show-more" onClick={()=>setAllOpen(true)}>Посмотреть все привычки ({habits.length})<ChevronDown size={16}/></button>}
    <TestPageWindowPresence>{allOpen&&<div className="tp-overlay tp-all-habits-overlay" onMouseDown={event=>{if(event.target===event.currentTarget)setAllOpen(false);}}>
      <section className="tp-dialog tp-all-habits-dialog" role="dialog" aria-modal="true" aria-label="Все привычки"><header><div><span className="tp-eyebrow">ИСТОРИЯ И ПРОГРЕСС</span><h2>Все привычки</h2></div><button type="button" aria-label="Закрыть" onClick={()=>setAllOpen(false)}><X size={19}/></button></header>
        <div className="tp-dialog-content">{error&&<p className="tp-alert" role="alert">{error}</p>}{[{title:'Активные',items,active:true},{title:'Завершённые',active:false,items:habits.filter(h=>h.isArchived||h.finishedAt||h.isAutoCompleted)}].map(group=><section key={group.title}><h3>{group.title} · {group.items.length}</h3>
          {!group.items.length&&<p className="tp-empty">Нет привычек</p>}
          {group.active?<div className="tp-all-habits-active-grid">{group.items.map(habit=>renderHabit(habit,true))}</div>:group.items.map(habit=><button type="button" key={habit.id} className="tp-all-habit-row" onClick={()=>setSelected(habit)}><span className="tp-all-habit-icon tp-all-habit-icon-finished">{habit.icon||'✓'}</span><span><strong>{habit.name}</strong><small>Выполнений: {habit.completedTotal??0}</small></span><ChevronRight size={16}/></button>)}</section>)}</div>
      </section>
    </div>}</TestPageWindowPresence>
    <TestPageWindowPresence>{selected&&<div className="tp-overlay tp-habit-detail-overlay" onMouseDown={e=>{if(e.currentTarget===e.target)setSelected(null);}}>
      <section className="tp-dialog tp-habit-detail" role="dialog" aria-modal="true" aria-label={'Статистика '+selected.name}>
        <header><div><span className="tp-eyebrow">ПРИВЫЧКА</span><h2>{selected.name}</h2></div>
          <div className="tp-habit-detail-actions">
            {!selected.isArchived&&!selected.finishedAt&&!selected.isAutoCompleted&&<button type="button" className="tp-secondary tp-action-edit" onClick={()=>setEditing(selected)}><Settings2 size={16}/> Настроить привычку</button>}
            <button type="button" onClick={()=>setSelected(null)} aria-label="Закрыть"><X size={19}/></button>
          </div></header>
        <div className="tp-habit-detail-content"><MiniAppHabitTracker habit={selected} readOnly={!!(selected.isArchived||selected.finishedAt||selected.isAutoCompleted)} onHabitChanged={updated=>{
          setSelected(updated);setHabits(current=>current.map(h=>h.id===updated.id?updated:h));
        }}/></div>
      </section>
    </div>}</TestPageWindowPresence>
    <TestPageWindowPresence>{editing&&<TestPageHabitDialog key={editing==='new'?'new':editing.id}
      habit={editing==='new'?undefined:editing}
      onClose={()=>setEditing(null)} onSave={saveHabit}
      onDelete={editing==='new'?undefined:deleteHabit}
      onFinish={editing==='new'?undefined:finishHabit}/>}</TestPageWindowPresence>
  </section>;
}
