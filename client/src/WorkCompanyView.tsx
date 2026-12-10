import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, BriefcaseBusiness, Building2, Check, Copy, Link2, Plus, ShieldCheck, Trash2, UserRoundPlus, UsersRound } from 'lucide-react';
import { api, type WorkDepartment, type WorkInvitation, type WorkOrganization, type WorkRole, type WorkWorkspace, type WorkConfiguration } from './lib/api';
import WorkDirectoryView from './WorkDirectoryView';
import WorkStorageView from './WorkStorageView';
import WorkSocialView from './WorkSocialView';
import WorkScheduleView from './WorkScheduleView';
import WorkProjectsView from './WorkProjectsView';
import WorkOverviewDashboard from './WorkOverviewDashboard';
import WorkAuditLog from './WorkAuditLog';
import {WorkCredentialDialog} from './WorkManagedCredentials';
import WorkCreateDialog from './WorkCreateDialog';
import WorkConfigurationPanel,{WorkRoleEditor,canManageRoles,hasPermission,roleValue,rolePayload} from './WorkConfigurationPanel';
import WorkModuleSettings,{isWorkTabVisible} from './WorkModuleSettings';

export type WorkSection = 'overview' | 'projects' | 'team' | 'schedule' | 'storage' | 'social' | 'data' | 'settings';
const labels: Record<WorkRole,string> = {
  OWNER:'Владелец', ADMIN:'Администратор', MANAGER:'Руководитель', MEMBER:'Сотрудник', VIEWER:'Наблюдатель'
};
const roles: WorkRole[] = ['OWNER','ADMIN','MANAGER','MEMBER','VIEWER'];
const manageable = (role: WorkRole) => role === 'OWNER' || role === 'ADMIN';
const readableError = (error: unknown) => error instanceof Error ? error.message : 'Не удалось выполнить действие';
const displayName = (member: WorkWorkspace['members'][number]) => member.name || member.username || member.email || 'Пользователь';

export default function WorkCompanyView({ id, section, currentUserId, onBack, onRenamed, showCompanyCard=false, onOpenCompanyCard, onOpenProjects, onOpenTeam, onOpenSchedule, policy }:
  { id: string; section: WorkSection; currentUserId: string; onBack: () => void; onRenamed: (organization: WorkOrganization) => void;
    showCompanyCard?:boolean;onOpenCompanyCard:()=>void;onOpenProjects:()=>void;onOpenTeam:()=>void;onOpenSchedule:()=>void;policy:WorkOrganization }) {
  const [data,setData] = useState<WorkWorkspace | null>(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [companyName,setCompanyName] = useState('');
  const [departmentName,setDepartmentName] = useState('');
  const [editingDepartment,setEditingDepartment] = useState<string | null>(null);
  const [editingName,setEditingName] = useState('');
  const [inviteRole,setInviteRole] = useState('MEMBER');
  const [configuration,setConfiguration]=useState<WorkConfiguration>({roles:[],dictionaries:[],fields:[]});
  const [roleEditorOpen,setRoleEditorOpen]=useState(false);
  const [newInvite,setNewInvite] = useState('');
  const [copied,setCopied] = useState(false);
  const [credentialMember,setCredentialMember]=useState<WorkWorkspace['members'][number]|null>(null);
  const [createDialog,setCreateDialog]=useState<'invite'|'department'|null>(null);
  const reload = async () => {
    const [result,config] = await Promise.all([api.getWorkWorkspace(id),api.getWorkConfiguration(id)]);
    setConfiguration(config);
    setData(result);
    onRenamed(result.organization);
    return result;
  };
  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setData(null);
    setError('');
    void Promise.all([api.getWorkWorkspace(id),api.getWorkConfiguration(id)]).then(([value,config]) => {
      if (!mounted) return;
      setData(value);setConfiguration(config);
      onRenamed(value.organization);
      setCompanyName(value.organization.name);
    }).catch(cause => { if (mounted) setError(readableError(cause)); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  },[id]);
  useEffect(()=>{if(section!=='data'&&section!=='schedule')return;let live=true;void api.getWorkConfiguration(id).then(config=>{if(live)setConfiguration(config);}).catch(()=>{});return()=>{live=false;};},[id,section]);
  const act = async (callback: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await callback(); await reload(); }
    catch (cause) { setError(readableError(cause)); }
    finally { setBusy(false); }
  };
  if (loading) return <div className="work-company-state" role="status">Открываем компанию…</div>;
  if (!data) return <div className="work-company-state"><p role="alert">{error || 'Нет доступа к компании'}</p><button type="button" onClick={onBack}>Вернуться к организациям</button></div>;
  const {members,departments,invitations} = data;
  const organization={...data.organization,...policy};
  const workspace={...data,organization};
  const projectVisible=isWorkTabVisible(workspace.organization,'projects');
  const scheduleVisible=isWorkTabVisible(workspace.organization,'schedule');
  const manager = manageable(organization.role);
  const owner = organization.role === 'OWNER';
  const roleManager=canManageRoles(organization);
  const customRoles=configuration.roles;
  const canEditRole = (member: WorkWorkspace['members'][number]) => member.userId!=='work-service-'+organization.id && roleManager && (owner || !['OWNER','ADMIN','MANAGER'].includes(member.role)||organization.role==='ADMIN'&&member.role==='MANAGER') && (owner||member.userId!==currentUserId);
  const roleChoices = roles.filter(role => owner || (organization.role==='ADMIN'&&role==='MANAGER')||['MEMBER','VIEWER'].includes(role));
  const totalDepartments = departments.length;
  const selectDepartment = (member: WorkWorkspace['members'][number], next: string) => void act(() =>
    api.updateWorkMember(id,member.id,{departmentId:next || null}));
  const selectRole = (member: WorkWorkspace['members'][number],next: string) => {
    if (next === 'OWNER' && !window.confirm('Назначить этому сотруднику права владельца компании?')) return;
    void act(() => api.updateWorkMember(id,member.id,rolePayload(next)));
  };
  const remove = (member: WorkWorkspace['members'][number]) => {
    if (!window.confirm(member.userId === currentUserId ? 'Покинуть компанию? Вы потеряете доступ.' : 'Исключить сотрудника из компании?')) return;
    void act(async () => {
      await api.removeWorkMember(id,member.id);
      if (member.userId === currentUserId) window.location.assign('/');
    });
  };
  const makeDepartment = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void act(async()=> { await api.createWorkDepartment(id,departmentName); setDepartmentName(''); setCreateDialog(null); });
  };
  const makeInvite = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void act(async()=> {
      const {invitation} = await api.createWorkInvitation(id,rolePayload(inviteRole).role,rolePayload(inviteRole).customRoleId);
      setNewInvite(invitation.url || '');
      setCopied(false);
    });
  };
  const rename = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void act(async()=> {
      const { organization: updated } = await api.renameWorkOrganization(id,companyName);
      onRenamed(updated);
    });
  };
  const sectionText = section === 'team' ? 'Команда' : section === 'settings' ? 'Настройки' : section === 'projects' ? 'Поручения' : section === 'schedule' ? 'Экскурсионное расписание' : section === 'data' ? 'Данные' : section === 'storage' ? 'Файлы' : section === 'social' ? 'Социальные сети' : 'Обзор';
  return <div className="work-company">
    {showCompanyCard&&<button type="button" className="work-company-back" onClick={onBack}><ArrowLeft size={16}/> Назад к рабочей панели</button>}
    {(section!=='overview'||showCompanyCard)&&<div className="work-company-header">
      <span className="work-company-logo"><Building2 size={26}/></span>
      <div><div className="work-kicker">КОРПОРАТИВНОЕ ПРОСТРАНСТВО</div><h1>{organization.name}</h1><p className="work-lead">{sectionText} · Ваша роль: {currentUserId==='work-service-'+id?'Администратор сервиса':organization.roleName||labels[organization.role]}</p></div>
    </div>}
    {error && <div className="work-company-error" role="alert">{error}<button type="button" onClick={()=>setError('')}>Закрыть</button></div>}
    {section === 'overview'&&scheduleVisible&&<div className="work-company-panel work-schedule-overview-link"><div><h2>Экскурсионное расписание</h2><p>Экскурсии, группы и служебные записи</p></div><button type="button" className="work-create-button" onClick={onOpenSchedule}>Открыть расписание <ArrowRight size={16}/></button></div>}
    {section === 'overview' && (showCompanyCard ? <>
      <div className="work-company-stats">
        <article><UsersRound size={21}/><strong>{members.length}</strong><span>Участников</span></article>
        <article><Building2 size={21}/><strong>{totalDepartments}</strong><span>Подразделений</span></article>
        <article><UserRoundPlus size={21}/><strong>{manager?invitations.length:'—'}</strong><span>Приглашений</span></article>
      </div>
      <div className="work-company-panel">
        <h2>Карточка организации</h2>
        <p>Настройки компании, её сотрудники и корпоративные проекты доступны в соответствующих разделах меню.</p>
        {projectVisible&&<button type="button" className="work-overview-company-link" onClick={onOpenProjects}>Открыть поручения <ArrowRight size={16}/></button>}
      </div>
    </> : <WorkOverviewDashboard organizationId={id} workspace={workspace}
      userId={currentUserId} onOpenCompanyCard={onOpenCompanyCard} onOpenProjects={onOpenProjects}/>)}
    {section === 'team' && <>
      <div className="work-company-panel">
        <div className="work-company-panel-title"><div><h2>Сотрудники</h2><p>Участники текущей компании. Права проверяются сервером.</p></div><div className="work-panel-actions"><span>{members.length} человек</span>{roleManager&&<button className="work-create-button" type="button" onClick={()=>{setError('');setInviteRole('MEMBER');setNewInvite('');setCopied(false);setCreateDialog('invite');}}><UserRoundPlus size={16}/> Добавить сотрудника</button>}</div></div>
        <div className="work-members">
          {members.map(member => <div key={member.id} className="work-member">
            <div className="work-member-avatar">{displayName(member).charAt(0).toUpperCase()}</div>
            <div className="work-member-name"><strong>{displayName(member)} {member.userId === currentUserId && <small>(вы)</small>}</strong><span>{member.userId==='work-service-'+organization.id?'Администратор сервиса':member.username ? '@'+member.username : member.email || 'Аккаунт Планировыча'}</span>{organization.role==='OWNER'&&member.managed&&member.role!=='OWNER'&&<button type="button" className="work-schedule-text-button" onClick={()=>setCredentialMember(member)}>Логин и пароль</button>}</div>
            <label className="work-field"><span>Роль</span><select value={roleValue(member)} disabled={busy || !canEditRole(member)}
              onChange={event=>selectRole(member,event.target.value)}>
                {roles.map(role=><option key={role} value={role} disabled={!roleChoices.includes(role)}>{member.userId==='work-service-'+organization.id&&role==='OWNER'?'Администратор сервиса':labels[role]}</option>)}
                {customRoles.map(role=><option key={role.id} value={'custom:'+role.id}>{role.name}</option>)}
              </select></label>
            <label className="work-field"><span>Подразделение</span><select value={member.departmentId || ''} disabled={!manager || busy || member.userId==='work-service-'+organization.id} onChange={event=>selectDepartment(member,event.target.value)}>
              <option value="">Без отдела</option>{departments.map(dept=><option key={dept.id} value={dept.id}>{dept.name}</option>)}
            </select></label>
            {member.userId!=='work-service-'+organization.id&&((manager&&canEditRole(member)) || member.userId === currentUserId) && <button className="work-icon-danger" type="button" disabled={busy} onClick={()=>remove(member)} title={member.userId === currentUserId ? 'Выйти из компании' : 'Исключить сотрудника'} aria-label={member.userId === currentUserId ? 'Выйти из компании' : 'Исключить сотрудника'}><Trash2 size={16}/></button>}
          </div>)}
        </div>
      </div>
      <div className="work-company-panel">
        <div className="work-company-panel-title"><div><h2>Подразделения</h2><p>Отделы для распределения сотрудников внутри компании.</p></div><div className="work-panel-actions"><span>{totalDepartments}</span>{manager&&<button className="work-create-button" type="button" onClick={()=>{setError('');setDepartmentName('');setCreateDialog('department');}}><Plus size={16}/> Создать подразделение</button>}</div></div>
        <div className="work-departments">{departments.map((dept: WorkDepartment) => <div className="work-department" key={dept.id}>
          {editingDepartment === dept.id ? <form onSubmit={e=>{e.preventDefault();void act(async()=>{ await api.renameWorkDepartment(id,dept.id,editingName); setEditingDepartment(null); });}} className="work-dept-edit">
            <input aria-label="Новое название отдела" autoFocus value={editingName} onChange={e=>setEditingName(e.target.value)} maxLength={80} required/>
            <button type="submit" disabled={busy || editingName.trim().length<2}>Сохранить</button><button type="button" onClick={()=>setEditingDepartment(null)}>Отмена</button>
          </form> : <><span><Building2 size={16}/><strong>{dept.name}</strong><small>{members.filter(m=>m.departmentId===dept.id).length} сотрудников</small></span>
            {manager && <div className="work-department-actions"><button type="button" disabled={busy} onClick={()=>{setEditingDepartment(dept.id);setEditingName(dept.name);}}>Изменить</button><button className="work-delete-action" type="button" disabled={busy} onClick={()=>{if(window.confirm('Удалить подразделение? Сотрудники останутся в компании без отдела.'))void act(()=>api.deleteWorkDepartment(id,dept.id));}}>Удалить</button></div>}</>}
        </div>)}
          {!departments.length && <div className="work-muted">Подразделения ещё не созданы.</div>}
        </div>
        {credentialMember&&<WorkCredentialDialog member={{id:credentialMember.id,name:credentialMember.name,login:credentialMember.username}} onClose={()=>{setCredentialMember(null);void reload();}} onSave={v=>api.changeWorkCredentials(id,credentialMember.id,v)}/>}
        {manager && createDialog==='department'&&<WorkCreateDialog title="Создать подразделение" busy={busy} error={error} onClose={()=>setCreateDialog(null)}><form className="work-company-form" onSubmit={makeDepartment}><label htmlFor="work-new-department">Новое подразделение</label><div><input id="work-new-department" value={departmentName} onChange={event=>setDepartmentName(event.target.value)} placeholder="Например, Отдел продаж" maxLength={80} required/><button type="submit" disabled={busy || departmentName.trim().length<2}><Plus size={16}/> Создать</button></div></form></WorkCreateDialog>}
      </div>
      {roleManager && <div className="work-company-panel">
        <div className="work-company-panel-title"><div><h2>Приглашения</h2><p>Одноразовая ссылка действует 7 дней. Сотрудник может войти или создать аккаунт прямо по приглашению.</p></div><Link2 size={20}/></div>
        {createDialog==='invite'&&<WorkCreateDialog title="Добавить сотрудника" busy={busy} error={error} onClose={()=>{setCreateDialog(null);setNewInvite('');}}>
        {!newInvite&&<form className="work-company-form" onSubmit={makeInvite}>
          <label htmlFor="work-invite-role">Роль приглашённого</label>
          <div><select id="work-invite-role" value={inviteRole} onChange={e=>setInviteRole(e.target.value)}>
            {(['ADMIN','MANAGER','MEMBER','VIEWER'] as WorkRole[]).filter(r=>roleChoices.includes(r)).map(role=><option key={role} value={role}>{labels[role]}</option>)}
            {customRoles.map(role=><option key={role.id} value={'custom:'+role.id}>{role.name}</option>)}
          </select><button type="submit" disabled={busy}><UserRoundPlus size={16}/> Создать ссылку</button></div>
        </form>}
        {!newInvite&&<button className="work-invite-new-role" type="button" disabled={busy} onClick={()=>{setCreateDialog(null);setRoleEditorOpen(true);}}>Создать новую роль</button>}
        {newInvite && <div className="work-invite-created"><p>Ссылка создана. Скопируйте её сейчас: для безопасности она больше не будет показана.</p><div><input aria-label="Ссылка приглашения" readOnly value={newInvite}/><button type="button" onClick={()=>{void navigator.clipboard.writeText(newInvite).then(()=>setCopied(true)).catch(()=>setError('Не удалось скопировать ссылку. Выделите и скопируйте текст вручную.'));}}><Copy size={16}/>{copied?'Скопировано':'Копировать'}</button></div></div>}
        </WorkCreateDialog>}
        {invitations.length>0 && <><h3 className="work-subtitle">Активные приглашения</h3>{invitations.map((invitation:WorkInvitation)=><div className="work-invitation-row" key={invitation.id}><span>{invitation.roleName||labels[invitation.role]} · до {new Date(invitation.expiresAt).toLocaleDateString('ru-RU')}</span><button className="work-delete-action" disabled={busy} type="button" onClick={()=>{if(window.confirm('Отозвать это приглашение?'))void act(()=>api.revokeWorkInvitation(id,invitation.id));}}>Отозвать</button></div>)}</>}
      </div>}
    </>}
    {roleEditorOpen&&roleManager&&<WorkRoleEditor organizationId={id} onClose={()=>{setRoleEditorOpen(false);setCreateDialog('invite');}} onSaved={async(role)=>{await reload();setInviteRole('custom:'+role.id);setRoleEditorOpen(false);setCreateDialog('invite');}}/>}
    {section === 'team'&&roleManager&&<WorkConfigurationPanel organization={organization} configuration={configuration} mode="roles" onReload={reload}/>}
    {section === 'settings' && <><div className="work-company-panel">
      <h2>Настройки организации</h2><p>Название компании видят её участники. Менять его могут владелец и администратор.</p>
      <form className="work-company-form" onSubmit={rename}><label htmlFor="work-company-name">Название компании</label><div><input id="work-company-name" maxLength={100} value={companyName} onChange={e=>setCompanyName(e.target.value)} disabled={!manager || busy} required/><button type="submit" disabled={!manager || busy || companyName.trim().length<2 || companyName===organization.name}>Сохранить <ArrowRight size={15}/></button></div></form>
      <div className="work-company-details"><div>Дата создания <strong>{new Date(organization.createdAt).toLocaleDateString('ru-RU')}</strong></div><div>Твоя роль <strong>{labels[organization.role]}</strong></div></div>
    </div>{hasPermission(organization,'tabs.manage')&&<WorkModuleSettings policy={workspace.organization} onSave={async next=>{
      const result=await api.updateWorkTabs(id,next.hiddenTabs);
      onRenamed(result.organization);setData(previous=>previous?{...previous,organization:result.organization}:previous);
      return result.organization;
    }}/>}
    {roleManager&&!isWorkTabVisible(workspace.organization,'team')&&<div className="work-company-panel"><h2>Команда</h2><p>Вкладка скрыта из меню. Управление сотрудниками остаётся доступным администраторам.</p><button className="work-create-button" type="button" onClick={onOpenTeam}>Открыть команду</button></div>}
    {hasPermission(organization,'catalog.manage')&&<WorkConfigurationPanel organization={organization} configuration={configuration} mode="catalog" onReload={reload}/>}
    {manager&&<WorkAuditLog organizationId={id} members={members}/>}</>}
    {section === 'social'&&isWorkTabVisible(workspace.organization,'social')&&<WorkSocialView organizationId={id} currentUserId={currentUserId}/>}
    {section === 'data'&&isWorkTabVisible(workspace.organization,'data')&&<WorkDirectoryView organizationId={id} configuration={configuration} canCatalog={hasPermission(workspace.organization,'catalog.manage')} onReload={reload} canManage={hasPermission(workspace.organization,'schedule.manage')}/>}
    {section === 'storage'&&isWorkTabVisible(workspace.organization,'storage')&&<WorkStorageView organizationId={id} canManage={hasPermission(workspace.organization,'storage.manage')}/>}
    {section === 'schedule' && scheduleVisible&&<WorkScheduleView organizationId={id} currentUserId={currentUserId} workspace={workspace} configuration={configuration} onConfigurationReload={reload}/>}
    {section === 'projects' && projectVisible&&<WorkProjectsView organizationId={id} workspace={workspace} currentUserId={currentUserId}/>}
  </div>;
}
