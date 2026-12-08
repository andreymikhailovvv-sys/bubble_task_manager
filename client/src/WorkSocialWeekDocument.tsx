import {useEffect,useState} from 'react';
import {ArrowLeft,Plus,Send,CheckCircle2} from 'lucide-react';
import {workSocialApi,type WorkSocialWeek} from './lib/api';
import {addSocialDays,socialDateLabel} from './lib/workSocialCalendar';
import WorkSocialRubric from './WorkSocialRubric';
import WorkSocialPostEditor,{SocialStatus} from './WorkSocialPostEditor';
const dayNames=['Понедельник','Вторник','Среда','Четверг','Пятница','Суббота','Воскресенье'];
const planStatuses={draft:'В работе',ready_for_review:'Готов к проверке',reviewed:'Проверен'};
export default function WorkSocialWeekDocument({organizationId,currentUserId,week,version,onChanged,onAdd,onBack}:{organizationId:string;currentUserId:string;week:string;version:number;onChanged:(date?:string)=>void;onAdd:(date:string)=>void;onBack:()=>void}){
 const [data,setData]=useState<WorkSocialWeek|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const days=Array.from({length:7},(_,i)=>addSocialDays(week,i));
 useEffect(()=>{
  let live=true;setLoading(true);setError('');
  void workSocialApi.weekDetail(organizationId,week).then(result=>{if(live)setData(result);}).catch(e=>{if(live)setError(e instanceof Error?e.message:'Не удалось загрузить документ');}).finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;};
 },[organizationId,week,version]);
 const action=async(kind:'submit'|'review')=>{
  if(busy)return;setBusy(true);setError('');
  try{await workSocialApi.week(organizationId,week,kind);onChanged();}catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить статус');}finally{setBusy(false);}
 };
 const posts=data?.posts??[];
 const canSubmit=posts.some(p=>p.status==='draft')||(data?.plan?.status!=='ready_for_review'&&posts.some(p=>p.status==='in_review'));
 const pending=posts.filter(p=>p.status==='draft'||p.status==='in_review').length;
 const canFinish=posts.length>0&&posts.every(p=>p.status!=='draft'&&p.status!=='in_review');
 const jump=(id:string)=>document.getElementById(id)?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
 return <section className="work-social-document">
  <div className="work-social-plan"><div><button type="button" onClick={onBack}><ArrowLeft size={16}/> К календарю</button><h3>Контент-план недели</h3><span>{socialDateLabel(week)} – {socialDateLabel(days[6])} · {data?.plan?planStatuses[data.plan.status]:'В работе'} · {posts.length} публикаций</span></div>
   <div className="work-social-inline">
    {data?.canWrite&&(data.role==='author'||data.canManageRoles)&&<button type="button" className="work-create-button" disabled={busy||loading||!canSubmit} onClick={()=>void action('submit')}><Send size={16}/> Отправить неделю на проверку</button>}
    {data?.canReview&&data.plan?.status!=='reviewed'&&<button type="button" className="work-create-button" disabled={busy||loading||!canFinish} onClick={()=>void action('review')}><CheckCircle2 size={16}/> Завершить проверку</button>}{data?.canReview&&pending>0&&<small>Осталось проверить: {pending}</small>}
   </div>
  </div>
  {error&&<p role="alert" className="work-company-error">{error}</p>}
  {!data?<p role="status">{loading?'Загружаем документ…':'Документ недоступен'}</p>:<div className="work-social-document-layout">
   <nav className="work-social-outline" aria-label="Оглавление контент-плана"><strong>Оглавление</strong>{days.map((day,i)=><div key={day}><button type="button" onClick={()=>jump('social-day-'+day)}>{dayNames[i]} · {socialDateLabel(day)}</button>{posts.filter(p=>p.postDate===day).map(p=><button type="button" className="work-social-outline-post" key={p.id} onClick={()=>jump('social-post-'+p.id)}><span>{p.title}</span><SocialStatus status={p.status}/><WorkSocialRubric rubric={p.rubric}/></button>)}</div>)}</nav>
   <div className="work-social-document-paper">
    <p className="work-social-muted">Публикации сгруппированы по дням. Выделите текст, чтобы оставить комментарий к фрагменту. Статусы меняются прямо в блоках публикаций.</p>
    {days.map((day,i)=><section className="work-social-document-day" id={'social-day-'+day} key={day}><div className="work-social-day-head"><div className="work-social-day-title"><h3>{dayNames[i]} · {socialDateLabel(day)}</h3><span className="work-social-day-count">Постов: {posts.filter(p=>p.postDate===day).length}</span></div>{data.canWrite&&<button type="button" onClick={()=>onAdd(day)}><Plus size={17}/> Добавить пост</button>}</div>
     {posts.filter(p=>p.postDate===day).map(post=><article className="work-social-document-block" key={post.id} id={'social-post-'+post.id}><WorkSocialPostEditor inline initialPost={post} organizationId={organizationId} currentUserId={currentUserId} postId={post.id} date={day} canWrite={data.canWrite} canReview={data.canReview} rubrics={data.rubrics} visualPackage={data.visualPackage} visualBrand={data.visualBrand} onChanged={onChanged} onClose={()=>{}}/></article>)}
     {!posts.some(p=>p.postDate===day)&&<p className="work-social-muted">Нет публикаций</p>}
    </section>)}
   </div>
  </div>}
 </section>;
}
