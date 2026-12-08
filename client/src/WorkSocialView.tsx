import {useEffect,useMemo,useState} from 'react';
import {CalendarDays,ChevronLeft,ChevronRight,Plus,RefreshCw,Send,CheckCircle2} from 'lucide-react';
import {workSocialApi,type WorkSocialMonth,type WorkSocialStatus,type WorkSocialSummary} from './lib/api';
import {addSocialDays,socialMonday,socialMonthWeeks,socialMonthLabel,socialDateLabel,socialToday,shiftSocialMonth} from './lib/workSocialCalendar';
import WorkSocialPostEditor,{SocialStatus,socialStatuses} from './WorkSocialPostEditor';
import './WorkSocial.css';
const planStatuses={draft:'В работе',ready_for_review:'Готов к проверке',reviewed:'Проверен'};
const dayNames=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
const errorText=(error:unknown)=>error instanceof Error?error.message:'Не удалось выполнить действие';
const sorted=(posts:WorkSocialSummary[])=>[...posts].sort((a,b)=>a.postDate.localeCompare(b.postDate)||a.postTime.localeCompare(b.postTime));
function PostButton({post,onClick}:{post:WorkSocialSummary;onClick:()=>void}){
 return <button type="button" className={'work-social-post '+post.status} onClick={onClick} title={post.title}>
   <span className="work-social-post-heading">{post.postTime&&<small>{post.postTime}</small>}<strong>{post.title}</strong></span>
   <span className="work-social-post-meta"><SocialStatus status={post.status}/>{post.channel&&<small>{post.channel}</small>}</span>
 </button>;
}
export default function WorkSocialView({organizationId,currentUserId}:{organizationId:string;currentUserId:string}){
 const [month,setMonth]=useState(()=>socialToday().slice(0,7)),[week,setWeek]=useState(()=>socialMonday(socialToday()));
 const [mode,setMode]=useState<'month'|'week'>('month');
 const [data,setData]=useState<WorkSocialMonth|null>(null),[loadedMonth,setLoadedMonth]=useState('');
 const [loading,setLoading]=useState(true),[version,setVersion]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [query,setQuery]=useState(''),[filter,setFilter]=useState<WorkSocialStatus|''>('');
 const [editor,setEditor]=useState<{postId?:string;date:string}|null>(null);
 const weeks=useMemo(()=>socialMonthWeeks(month),[month]);
 useEffect(()=>{
  let live=true;setLoading(true);setError('');
  void workSocialApi.month(organizationId,month).then(result=>{if(live){setData(result);setLoadedMonth(month);}}).catch(e=>{if(live)setError(errorText(e));}).finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;};
 },[organizationId,month,version]);
 const monthPosts=(data?.posts??[]).filter(post=>post.postDate.startsWith(month));
 const weekPosts=(data?.posts??[]).filter(post=>post.postDate>=week&&post.postDate<addSocialDays(week,7));
 const plan=data?.plans.find(item=>item.weekStart===week);
 const visible=useMemo(()=>sorted((data?.posts??[]).filter(post=>(!filter||post.status===filter)&&(!query.trim()||[post.title,post.channel,post.authorName].some(value=>value.toLocaleLowerCase('ru-RU').includes(query.trim().toLocaleLowerCase('ru-RU')))))),[data,filter,query]);
 const byDate=useMemo(()=>{const map=new Map<string,WorkSocialSummary[]>();for(const post of visible){const items=map.get(post.postDate)??[];items.push(post);map.set(post.postDate,items);}return map;},[visible]);
 const changed=(date?:string)=>{if(date){setMonth(date.slice(0,7));setWeek(socialMonday(date));}setVersion(v=>v+1);};
 const move=(step:number)=>{if(mode==='month'){const next=shiftSocialMonth(month,step);setMonth(next);setWeek(socialMonday(next+'-01'));}else{const next=addSocialDays(week,step*7);setWeek(next);setMonth(addSocialDays(next,3).slice(0,7));}};
 const openWeek=(date:string)=>{setWeek(socialMonday(date));setMonth(date.slice(0,7));setMode('week');};
 const weekAction=async(action:'submit'|'review')=>{if(busy)return;setBusy(true);setError('');try{await workSocialApi.week(organizationId,week,action);changed();}catch(e){setError(errorText(e));}finally{setBusy(false);}};
 const counts=mode==='month'?monthPosts:weekPosts;
 const newDate=mode==='week'?week:month===socialToday().slice(0,7)?socialToday():month+'-01';
 return <section className="work-social">
  <header className="work-social-hero"><div><div className="work-kicker">КОНТЕНТ И РЕДАКТУРА</div><h2>Социальные сети</h2><p>Планирование, подготовка и согласование публикаций в одном пространстве.</p></div>{data?.canWrite&&<button type="button" className="work-create-button" onClick={()=>setEditor({date:newDate})}><Plus size={18}/> Создать публикацию</button>}</header>
  <div className="work-social-stats">
   {[[counts.length,'Всего публикаций'],[counts.filter(p=>p.status==='in_review').length,'На проверке'],[counts.filter(p=>p.status==='needs_fixes'||p.status==='rejected').length,'На доработке'],[counts.filter(p=>p.status==='approved'||p.status==='published').length,'Согласовано']].map(([value,label])=><div key={label}><span>{label}</span><strong>{loading||loadedMonth!==month?'…':value}</strong></div>)}
  </div>
  <div className="work-social-toolbar"><div className="work-social-inline"><button type="button" onClick={()=>move(-1)} disabled={busy} aria-label="Предыдущий период"><ChevronLeft size={18}/></button><h3>{mode==='month'?socialMonthLabel(month):socialDateLabel(week)+' – '+socialDateLabel(addSocialDays(week,6))}</h3><button type="button" onClick={()=>move(1)} disabled={busy} aria-label="Следующий период"><ChevronRight size={18}/></button><button type="button" disabled={busy} onClick={()=>{const today=socialToday();setMonth(today.slice(0,7));setWeek(socialMonday(today));}}>Сегодня</button></div>
   <div className="work-social-inline"><div className="work-social-segment"><button type="button" aria-pressed={mode==='month'} onClick={()=>setMode('month')}><CalendarDays size={15}/> Месяц</button><button type="button" aria-pressed={mode==='week'} onClick={()=>setMode('week')}>Неделя</button></div><button type="button" onClick={()=>changed()} disabled={loading||busy} aria-label="Обновить"><RefreshCw size={17}/></button></div>
  </div>
  <div className="work-social-filters"><input aria-label="Поиск публикаций" placeholder="Поиск по теме, автору, каналу" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Статус публикации" value={filter} onChange={e=>setFilter(e.target.value as WorkSocialStatus|'')}><option value="">Все статусы</option>{Object.entries(socialStatuses).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div>
  {error&&<p className="work-company-error" role="alert">{error}</p>}
  {loading?<div className="work-company-state" role="status">Загружаем контент-план…</div>:data&&loadedMonth===month&&<>
  {mode==='month'?<div className="work-social-calendar-scroll"><div className="work-social-calendar">
   {dayNames.map(name=><div key={name} className="work-social-weekday">{name}</div>)}
   {weeks.flat().map(date=><div key={date} className={'work-social-day'+(!date.startsWith(month)?' outside':'')+(date===socialToday()?' today':'')}>
    <div className="work-social-day-head"><button type="button" onClick={()=>openWeek(date)} title="Открыть недельный контент-план">{Number(date.slice(8))}</button>{data.canWrite&&<button type="button" aria-label={'Добавить публикацию на '+date} onClick={()=>setEditor({date})}><Plus size={15}/></button>}</div>
    {(byDate.get(date)??[]).map(post=><PostButton key={post.id} post={post} onClick={()=>setEditor({postId:post.id,date})}/>)}
   </div>)}
  </div></div>:<>
   <div className="work-social-plan"><div><h3>Контент-план недели</h3><span>{plan?planStatuses[plan.status]:'План ещё не создан'} · {weekPosts.length} публикаций</span></div>
    <div className="work-social-inline">
     {data.canWrite&&plan?.status!=='ready_for_review'&&weekPosts.some(p=>p.status==='draft'||p.status==='in_review')&&<button type="button" className="work-create-button" disabled={busy} onClick={()=>void weekAction('submit')}><Send size={16}/> На проверку</button>}
     {data.canReview&&plan?.status==='ready_for_review'&&<button type="button" className="work-create-button" disabled={busy||weekPosts.some(p=>p.status==='draft'||p.status==='in_review')} onClick={()=>void weekAction('review')}><CheckCircle2 size={16}/> Завершить проверку</button>}
    </div>
   </div>
   <div className="work-social-week">{Array.from({length:7},(_,i)=>addSocialDays(week,i)).map((date,i)=><section key={date} className="work-social-week-day">
    <div className="work-social-day-head"><h3>{dayNames[i]} · {socialDateLabel(date)}</h3>{data.canWrite&&<button type="button" onClick={()=>setEditor({date})} aria-label={'Добавить публикацию на '+date}><Plus size={17}/></button>}</div>
    {(byDate.get(date)??[]).length?(byDate.get(date)??[]).map(post=><PostButton key={post.id} post={post} onClick={()=>setEditor({postId:post.id,date})}/>):<p className="work-social-muted">Нет публикаций</p>}
   </section>)}</div>
  </>}
  </>}
  {editor&&data&&<WorkSocialPostEditor key={editor.postId??editor.date} organizationId={organizationId} currentUserId={currentUserId} postId={editor.postId} date={editor.date} canWrite={data.canWrite} canReview={data.canReview} onClose={()=>setEditor(null)} onChanged={changed}/>}
 </section>;
}
