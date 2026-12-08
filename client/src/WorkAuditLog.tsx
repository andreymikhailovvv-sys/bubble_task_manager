import {useEffect,useState} from 'react';
import WorkCreateDialog from './WorkCreateDialog';
import {History,RefreshCw} from 'lucide-react';
import {api,type WorkAuditEvent,type WorkMember} from './lib/api';

const labels:Record<string,string>={
 ORGANIZATION_CREATED:'Создана организация',ORGANIZATION_RENAMED:'Изменено название организации',
 DEPARTMENT_CREATED:'Создано подразделение',DEPARTMENT_RENAMED:'Переименовано подразделение',DEPARTMENT_DELETED:'Удалено подразделение',
 MEMBER_UPDATED:'Изменены права или отдел сотрудника',MEMBER_REMOVED:'Сотрудник исключён или вышел',MEMBER_JOINED:'Сотрудник присоединился',
 INVITATION_CREATED:'Создано приглашение',INVITATION_REVOKED:'Отозвано приглашение',ACCOUNT_REMOVED:'Удалён аккаунт сотрудника',MODULES_UPDATED:'Изменены доступные модули',TABS_UPDATED:'Изменена видимость вкладок',ROLE_CREATED:'Создана роль',ROLE_UPDATED:'Изменены права роли',ROLE_ARCHIVED:'Роль архивирована',DICTIONARY_UPDATED:'Изменён справочник',DICTIONARY_ITEM_UPDATED:'Изменено значение справочника',FIELD_UPDATED:'Изменено поле',CATALOG_TEMPLATE_APPLIED:'Добавлен экскурсионный шаблон',SCHEDULE_RESOURCE_UPDATED:'Изменён ресурс расписания',SCHEDULE_CREATED:'Создана запись расписания',SCHEDULE_UPDATED:'Изменена запись расписания',SCHEDULE_CANCELLED:'Отменена запись расписания',SCHEDULE_MOVED:'Перенесена запись расписания',SHIFT_UPDATED:'Изменён график сотрудника',CUSTOMER_UPDATED:'Изменён заказчик',SHEET_UPDATED:'Изменена таблица',SCHEDULE_LINK_UPDATED:'Изменена связь с поручением',STORAGE_UPDATED:'Изменено хранилище',MEMBER_CREDENTIALS_CHANGED:'Изменены данные корпоративного входа',SOCIAL_PLAN_UPDATED:'Изменён контент-план',SOCIAL_POST_UPDATED:'Изменена публикация',SOCIAL_COMMENT_UPDATED:'Изменён комментарий к публикации',SOCIAL_ROLE_UPDATED:'Изменена роль в социальных сетях',SOCIAL_VISUAL_UPDATED:'Изменён визуальный контент'
};
const roles:Record<string,string>={OWNER:'Владелец',ADMIN:'Администратор',MANAGER:'Руководитель',MEMBER:'Сотрудник',VIEWER:'Наблюдатель'};
export default function WorkAuditLog({organizationId,members}:{organizationId:string;members:WorkMember[]}){
 const [events,setEvents]=useState<WorkAuditEvent[]>([]);
 const [revision,setRevision]=useState(0),[full,setFull]=useState(false),[cursor,setCursor]=useState<string|null>(null),[moreBusy,setMoreBusy]=useState(false);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 useEffect(()=>{
   let live=true;setLoading(true);setError('');setEvents([]);
   void api.getWorkAudit(organizationId).then(result=>{if(live){setEvents(result.events);setCursor(result.nextCursor??null);}})
    .catch(cause=>{if(live)setError(cause instanceof Error?cause.message:'Не удалось загрузить журнал');})
    .finally(()=>{if(live)setLoading(false);});
   return()=>{live=false;};
 },[organizationId,revision]);
 const loadMore=async()=>{if(!cursor||moreBusy)return;setMoreBusy(true);try{const r=await api.getWorkAudit(organizationId,cursor);setEvents(old=>[...old,...r.events.filter(e=>!old.some(x=>x.id===e.id))]);setCursor(r.nextCursor??null);}catch(e){setError(e instanceof Error?e.message:'Ошибка загрузки');}finally{setMoreBusy(false);}};
 const render=(items:WorkAuditEvent[])=> <div className="work-audit-list">
   {items.map(event=>{
     const actor=members.find(member=>member.userId===event.actorUserId);
     const target=members.find(member=>member.id===event.targetId);
     const detail=event.details;
     return <article key={event.id} className="work-audit-row"><div><strong>{labels[event.action]||event.action}</strong>
       <small>{event.actorUserId==='platform-admin'?'Администратор сервиса':actor?.name||actor?.username||'Бывший участник'}{target?' · '+(target.name||target.username||'Сотрудник'):''}{typeof detail?.role==='string'?' · '+(roles[detail.role]||detail.role):''}{typeof detail?.name==='string'?' · '+detail.name:''}</small></div>
       <time dateTime={event.createdAt}>{new Date(event.createdAt).toLocaleString('ru-RU')}</time></article>;
   })}
  </div>;
 return <section className="work-company-panel">  <div className="work-company-panel-title"><div><h2><History size={17}/> Журнал действий</h2><p>Последние 10 действий.</p></div><button type="button" className="work-audit-refresh" disabled={loading} onClick={()=>setRevision(n=>n+1)} aria-label="Обновить журнал"><RefreshCw size={17}/></button></div>{loading?<p>Загружаем журнал…</p>:error?<p role="alert">{error}</p>:!events.length?<p>Событий пока нет.</p>:render(events.slice(0,10))}<button type="button" className="work-schedule-secondary" onClick={()=>setFull(true)}>Посмотреть все записи</button>{full&&<WorkCreateDialog title="Журнал действий" onClose={()=>setFull(false)}><div className="work-audit-full">{render(events)}{cursor&&<button type="button" disabled={moreBusy} className="work-schedule-secondary" onClick={()=>void loadMore()}>Загрузить ещё</button>}{error&&<p role="alert">{error}</p>}</div></WorkCreateDialog>}</section>;
}
