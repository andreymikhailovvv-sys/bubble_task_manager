import {useEffect,useMemo,useRef,useState} from 'react';
import {CalendarDays,ChevronLeft,ChevronRight,Plus,RefreshCw,MessageSquareText,UsersRound,FileText,Image as ImageIcon} from 'lucide-react';
import {workSocialApi,type WorkSocialMonth,type WorkSocialStatus,type WorkSocialSummary} from './lib/api';
import {addSocialDays,socialMonday,socialMonthWeeks,socialMonthLabel,socialDateLabel,socialToday,shiftSocialMonth} from './lib/workSocialCalendar';
import WorkSocialPostEditor,{SocialStatus,socialStatuses} from './WorkSocialPostEditor';
import WorkSocialRubric from './WorkSocialRubric';
import WorkSocialWeekDocument from './WorkSocialWeekDocument';
import WorkSocialTeam from './WorkSocialTeam';
import './WorkSocial.css';
const roleLabels={viewer:'Наблюдатель',author:'Автор',editor:'Редактор'};
const dayNames=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
const errorText=(error:unknown)=>error instanceof Error?error.message:'Не удалось выполнить действие';
const sorted=(posts:WorkSocialSummary[])=>[...posts].sort((a,b)=>a.postDate.localeCompare(b.postDate)||a.postTime.localeCompare(b.postTime));
function PostButton({post,onClick}:{post:WorkSocialSummary;onClick:()=>void}){
 return <button type="button" className={'work-social-post '+post.status} onClick={onClick} title={post.title}>
   <span className="work-social-post-heading">{post.postTime&&<small>{post.postTime}</small>}<strong>{post.title}</strong></span>
   <span className="work-social-post-meta"><WorkSocialRubric rubric={post.rubric}/>{post.channel&&<small>{post.channel}</small>}</span><span className="work-social-post-icons"><SocialStatus status={post.status} iconOnly/>{Boolean(post.commentCount)&&<small className="work-social-comment-count" title={'Комментариев: '+post.commentCount}><MessageSquareText size={13}/> {post.commentCount}</small>}</span>
 </button>;
}
export default function WorkSocialView({organizationId,currentUserId}:{organizationId:string;currentUserId:string}){
 const [month,setMonth]=useState(()=>socialToday().slice(0,7)),[week,setWeek]=useState(()=>socialMonday(socialToday()));
 const [mode,setMode]=useState<'month'|'week'>('month');
 const [data,setData]=useState<WorkSocialMonth|null>(null),[loadedMonth,setLoadedMonth]=useState('');
 const [loading,setLoading]=useState(true),[version,setVersion]=useState(0),[error,setError]=useState('');
 const [teamOpen,setTeamOpen]=useState(false);
 const [packageBusy,setPackageBusy]=useState(false);
 const togglePackage=async()=>{if(!data||packageBusy)return;setPackageBusy(true);setError('');try{const result=await workSocialApi.setVisualPackage(organizationId,data.visualPackage?'':'space-v1');setData(old=>old?{...old,visualPackage:result.visualPackage}:old);setVersion(v=>v+1);}catch(e){setError(errorText(e));}finally{setPackageBusy(false);}};
 const [query,setQuery]=useState(''),[filter,setFilter]=useState<WorkSocialStatus|''>('');
 const [editor,setEditor]=useState<{postId?:string;date:string}|null>(null);
 const weeks=useMemo(()=>socialMonthWeeks(month),[month]);
 const todayWeekLink=useRef<HTMLButtonElement>(null),scrollToToday=useRef(true);
 useEffect(()=>{scrollToToday.current=true;},[organizationId]);
 useEffect(()=>{
  if(!scrollToToday.current||mode!=='month'||loading||loadedMonth!==month||month!==socialToday().slice(0,7)||!todayWeekLink.current)return;
  const frame=requestAnimationFrame(()=>{if(!scrollToToday.current)return;scrollToToday.current=false;todayWeekLink.current?.scrollIntoView({block:'start',inline:'nearest',behavior:'auto'});});
  return()=>cancelAnimationFrame(frame);
 },[organizationId,month,mode,loading,loadedMonth,version]);
 useEffect(()=>{
  let live=true;setLoading(true);setError('');
  void workSocialApi.month(organizationId,month).then(result=>{if(live){setData(result);setLoadedMonth(month);}}).catch(e=>{if(live)setError(errorText(e));}).finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;};
 },[organizationId,month,version]);
 const monthPosts=(data?.posts??[]).filter(post=>post.postDate.startsWith(month));
 const weekPosts=(data?.posts??[]).filter(post=>post.postDate>=week&&post.postDate<addSocialDays(week,7));
 
 const visible=useMemo(()=>sorted((data?.posts??[]).filter(post=>(!filter||post.status===filter)&&(!query.trim()||[post.title,post.channel,post.authorName,post.rubric].some(value=>value.toLocaleLowerCase('ru-RU').includes(query.trim().toLocaleLowerCase('ru-RU')))))),[data,filter,query]);
 const byDate=useMemo(()=>{const map=new Map<string,WorkSocialSummary[]>();for(const post of visible){const items=map.get(post.postDate)??[];items.push(post);map.set(post.postDate,items);}return map;},[visible]);
 const changed=(date?:string)=>{if(date&&(mode==='month'||socialMonday(date)!==week)){setMonth(date.slice(0,7));setWeek(socialMonday(date));}setVersion(v=>v+1);};
 const move=(step:number)=>{scrollToToday.current=false;if(mode==='month'){const next=shiftSocialMonth(month,step);setMonth(next);setWeek(socialMonday(next+'-01'));}else{const next=addSocialDays(week,step*7);setWeek(next);setMonth(addSocialDays(next,3).slice(0,7));}};
 const openWeek=(date:string)=>{setWeek(socialMonday(date));setMonth(date.slice(0,7));setMode('week');};
 
 const counts=mode==='month'?monthPosts:weekPosts;
 const newDate=mode==='week'?week:month===socialToday().slice(0,7)?socialToday():month+'-01';
 return <section className="work-social">
  <header className="work-social-hero"><div><div className="work-kicker">КОНТЕНТ И РЕДАКТУРА</div><h2>Социальные сети</h2><p>Планирование, подготовка и согласование публикаций в одном пространстве.</p>{data&&<span className="work-social-role-label">Ваша роль: {roleLabels[data.role]}</span>}{data?.visualPackage&&<span className="work-social-role-label">Макеты: 7 шаблонов</span>}</div><div className="work-social-inline">{data?.canManageRoles&&<button type="button" disabled={packageBusy} onClick={()=>void togglePackage()} title="Пакет шаблонов: «Космос в цифрах», «Интересные детали», «Тогда/сейчас», «Архивный кадр», «Паспорт экспоната», «Угадай по детали», «День рождения»"><ImageIcon size={17}/> {data.visualPackage?'Отключить макеты':'Подключить макеты'}</button>}{data?.canManageRoles&&<button type="button" onClick={()=>setTeamOpen(true)}><UsersRound size={17}/> Авторы и редакторы</button>}{data?.canWrite&&<button type="button" className="work-create-button" onClick={()=>setEditor({date:newDate})}><Plus size={18}/> Создать публикацию</button>}</div></header>
  <div className="work-social-stats">
   {[[counts.length,'Всего публикаций'],[counts.filter(p=>p.status==='in_review').length,'На проверке'],[counts.filter(p=>p.status==='needs_fixes'||p.status==='rejected').length,'На доработке'],[counts.filter(p=>p.status==='approved'||p.status==='published').length,'Согласовано']].map(([value,label])=><div key={label}><span>{label}</span><strong>{loading||loadedMonth!==month?'…':value}</strong></div>)}
  </div>
  <div className="work-social-toolbar"><div className="work-social-inline"><button type="button" onClick={()=>move(-1)} aria-label="Предыдущий период"><ChevronLeft size={18}/></button><h3>{mode==='month'?socialMonthLabel(month):socialDateLabel(week)+' – '+socialDateLabel(addSocialDays(week,6))}</h3><button type="button" onClick={()=>move(1)} aria-label="Следующий период"><ChevronRight size={18}/></button><button type="button" onClick={()=>{const today=socialToday();scrollToToday.current=true;setMonth(today.slice(0,7));setWeek(socialMonday(today));if(month===today.slice(0,7)&&mode==='month'&&todayWeekLink.current){scrollToToday.current=false;todayWeekLink.current.scrollIntoView({block:'start',inline:'nearest',behavior:'auto'});}}}>Сегодня</button></div>
   <div className="work-social-inline"><div className="work-social-segment"><button type="button" aria-pressed={mode==='month'} onClick={()=>setMode('month')}><CalendarDays size={15}/> Месяц</button><button type="button" aria-pressed={mode==='week'} onClick={()=>setMode('week')}><FileText size={15}/> Контент-план</button></div><button type="button" onClick={()=>changed()} disabled={loading} aria-label="Обновить"><RefreshCw size={17}/></button></div>
  </div>
  {mode==='month'&&<div className="work-social-filters"><input aria-label="Поиск публикаций" placeholder="Поиск по теме, автору, каналу, рубрике" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Статус публикации" value={filter} onChange={e=>setFilter(e.target.value as WorkSocialStatus|'')}><option value="">Все статусы</option>{Object.entries(socialStatuses).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div>}
  {error&&<p className="work-company-error" role="alert">{error}</p>}
  {mode==='month'?(loading?<div className="work-company-state" role="status">Загружаем календарь…</div>:data&&loadedMonth===month&&<div className="work-social-calendar-scroll"><div className="work-social-calendar">
   {dayNames.map(name=><div key={name} className="work-social-weekday">{name}</div>)}
   {weeks.map(days=><div className="work-social-calendar-week" key={days[0]}><button type="button" className="work-social-week-link" ref={days.includes(socialToday())?todayWeekLink:undefined} onClick={()=>openWeek(days[0])}><FileText size={15}/> Контент-план · {socialDateLabel(days[0])} – {socialDateLabel(days[6])}<ChevronRight size={15}/></button>{days.map((date,i)=><div key={date} className={'work-social-day'+(!date.startsWith(month)?' outside':'')+(date===socialToday()?' today':'')+(i===6?' end':'')}>
    <div className="work-social-day-head"><button type="button" onClick={()=>openWeek(date)} title="Открыть недельный контент-план">{Number(date.slice(8))}</button>{data.canWrite&&<button type="button" aria-label={'Добавить публикацию на '+date} onClick={()=>setEditor({date})}><Plus size={15}/></button>}</div>
    {(byDate.get(date)??[]).map(post=><PostButton key={post.id} post={post} onClick={()=>setEditor({postId:post.id,date})}/>)}
   </div>)}</div>)}
  </div></div>):<WorkSocialWeekDocument key={week} organizationId={organizationId} currentUserId={currentUserId} week={week} version={version} onChanged={changed} onAdd={date=>setEditor({date})} onBack={()=>setMode('month')}/>}
  {teamOpen&&data?.canManageRoles&&<WorkSocialTeam organizationId={organizationId} onClose={()=>setTeamOpen(false)}/>}
  {editor&&data&&<WorkSocialPostEditor key={editor.postId??editor.date} organizationId={organizationId} currentUserId={currentUserId} postId={editor.postId} date={editor.date} canWrite={data.canWrite} canReview={data.canReview} rubrics={data.rubrics} visualPackage={data.visualPackage} visualBrand={data.visualBrand} onClose={()=>setEditor(null)} onChanged={changed}/>}
 </section>;
}
