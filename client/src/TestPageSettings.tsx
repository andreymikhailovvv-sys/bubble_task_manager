import { RussianIdButtons } from './components/RussianIdButtons';
import { AttachmentStorageSettings, AttachmentStorageSummary, useAttachmentStorage } from './components/AttachmentStorageSettings';
import { Paperclip } from 'lucide-react';
import EmailVerificationDialog from './components/EmailVerificationDialog';
import { PlannerModeSwitch } from './components/PlannerNavigation';
import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, BellRing, CalendarClock, Check, ChevronRight, ClipboardList, LayoutDashboard, Loader2, Settings2, Sparkles, UserRound, X } from 'lucide-react';
import { api, type CurrentUser } from './lib/api';
import type { OpenPersonalFileSource } from './lib/personalFileSource';
import type { ChatMessage } from './lib/types';
import { AiCheckupScheduleSettings } from './components/AiCheckupScheduleSettings';
import { CustomSelect } from './components/CustomSelect';
import type { ThemePreference } from './lib/autoTheme';

const ZONES = [
  'Europe/Moscow','Europe/Kaliningrad','Europe/Samara','Asia/Yekaterinburg','Asia/Omsk','Asia/Krasnoyarsk',
  'Asia/Irkutsk','Asia/Yakutsk','Asia/Vladivostok','Asia/Magadan','Asia/Kamchatka','Europe/Riga',
  'Europe/Berlin','Europe/London','Europe/Istanbul','Asia/Dubai','Asia/Almaty',
  'Asia/Tbilisi','Asia/Tashkent','Asia/Tokyo','Asia/Shanghai','America/New_York',
  'America/Chicago','America/Los_Angeles','UTC'
];
const booleanOptions = [{ value: 'enabled', label: 'Включены' }, { value: 'disabled', label: 'Выключены' }];

type Props = {
  user: CurrentUser;
  initialProfileOpen?: boolean;
  initialSection?: 'home'|'checkup';
  themeMode: ThemePreference;
  onThemeMode: (next: ThemePreference) => void;
  onUserUpdated: (user: CurrentUser) => void;
  onCheckup: (message: ChatMessage) => void;
  onClose: () => void;
  onOpenSource?: OpenPersonalFileSource;
  suspended?:boolean;
};

export function TestPageSettings({ user, initialProfileOpen=false, initialSection='home', themeMode, onThemeMode, onUserUpdated, onCheckup, onClose, onOpenSource, suspended=false }: Props) {
  const [section,setSection]=useState<'home'|'account'|'mode'|'theme'|'timezone'|'notifications'|'report'|'checkup'|'attachments'>(initialProfileOpen?'account':initialSection);
  const accountOpen=section==='account';
  const attachmentState=useAttachmentStorage(true);
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  const [checkupBusy, setCheckupBusy] = useState(false);
  const [profileEditing, setProfileEditing] = useState(false);
  const [verifyOpen,setVerifyOpen]=useState(false);
  const [verifyNotice,setVerifyNotice]=useState('');
  const [profile, setProfile] = useState({
    name: user.name || '', email: user.pendingEmail || user.email || '', username: user.username || '',
    currentPassword: '', newPassword: ''
  });

  useEffect(() => setProfile({
    name: user.name || '', email: user.email || '', username: user.username || '',
    currentPassword: '', newPassword: ''
  }), [user.id,user.name,user.email,user.pendingEmail,user.username]);

  const saveSetting = async (key: string, patch: Parameters<typeof api.updateUserSettings>[0]) => {
    setSaving(key); setError('');
    try {
      const response = await api.updateUserSettings(patch);
      onUserUpdated(response.user);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось сохранить настройку.');
    } finally { setSaving(''); }
  };
  const requestPermission = async () => {
    if (typeof Notification === 'undefined') { setError('В этом браузере системные уведомления недоступны.'); return; }
    try {
      const result = await Notification.requestPermission();
      if (result !== 'granted') setError('Разрешите уведомления в настройках браузера.');
      else setError('');
    } catch { setError('Браузер не разрешил включить уведомления.'); }
  };
  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    if(!profileEditing)return;
    setSaving('profile'); setError('');
    try {
      const response = await api.updateProfile({
        name: profile.name.trim(), email: profile.email.trim(), username: profile.username.trim(),
        ...(profile.currentPassword ? { currentPassword: profile.currentPassword } : {}),
        ...(profile.newPassword ? { newPassword: profile.newPassword } : {})
      });
      onUserUpdated(response.user);
      setProfile(current => ({ ...current, currentPassword: '', newPassword: '' }));
      setProfileEditing(false);
      if(response.user.pendingEmail||(!response.user.emailVerified&&response.user.email)){
        setVerifyNotice(response.emailDelivery==='SENT'?'Письмо с кодом и ссылкой отправлено.':'Подтвердите новый адрес электронной почты.');
        setVerifyOpen(true);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось обновить профиль.');
    } finally { setSaving(''); }
  };
  const cancelProfile=()=>{
    setProfile({name:user.name||'',email:user.pendingEmail||user.email||'',username:user.username||'',currentPassword:'',newPassword:''});
    setProfileEditing(false);setError('');
  };
  const openVerification=async()=>{
    setError('');setSaving('verify');
    try{
      const result=await api.requestEmailVerification();
      if(result.status==='ALREADY_VERIFIED'){const me=await api.getMe();onUserUpdated(me.user);return;}
      setVerifyNotice(result.status==='SENT'?'Письмо с кодом и ссылкой отправлено.':'Адрес ожидает подтверждения.');
      setVerifyOpen(true);
    }catch(cause){setVerifyNotice(cause instanceof Error?cause.message:'Не удалось отправить письмо.');setVerifyOpen(true);}
    finally{setSaving('');}
  };
  const runCheckup = async () => {
    setCheckupBusy(true); setError('');
    try { const result = await api.generateAiCheckupNow(); onCheckup(result.message); onClose(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Не удалось сформировать чекап.'); }
    finally { setCheckupBusy(false); }
  };

  return <><div className="tp-overlay" hidden={suspended} inert={suspended||undefined} style={suspended?{display:'none'}:undefined} onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section className={"tp-dialog tp-settings-dialog"+(accountOpen?" tp-account-dialog":"")+(section==='attachments'?" tp-attachments-dialog":"")} role="dialog" aria-label={accountOpen?"Настройки аккаунта":"Настройки Планировыча"} aria-modal="true">
      <header><div className="tp-settings-heading">{section!=='home'&&<button type="button" aria-label="Назад к настройкам" disabled={!!saving} onClick={()=>{cancelProfile();setSection('home');}}><ArrowLeft size={19}/></button>}<div><span className="tp-eyebrow">{accountOpen?'АККАУНТ':'ПРЕДПОЧТЕНИЯ СЕРВИСА'}</span><h2>{accountOpen?'Настройки аккаунта':'Настройки Планировыча'}</h2></div></div><button type="button" onClick={onClose} aria-label="Закрыть"><X size={19}/></button></header>
      <div className="tp-dialog-content tp-settings-content">
        {error && <div className="tp-alert" role="alert">{error}<button type="button" onClick={() => setError('')}><X size={15}/></button></div>}
        {section==='home'&&<div className="tp-settings-index">{([{id:'attachments',title:'Вложения',Icon:Paperclip,color:'#167c91',description:'Хранилище файлов'},{id:'account',title:'Аккаунт',Icon:UserRound,color:'var(--tp-edit)',description:'Личные данные, пароль и выход'},{id:'mode',title:'Режим интерфейса',Icon:LayoutDashboard,color:'var(--tp-create)',description:'Упрощённое или профессиональное пространство'},{id:'theme',title:'Тема интерфейса',Icon:Settings2,color:'#596578',description:'Светлая, тёмная или автоматическая тема'},{id:'timezone',title:'Часовой пояс',Icon:CalendarClock,color:'var(--tp-edit)',description:'Местное время задач и расписаний'},{id:'notifications',title:'Уведомления браузера',Icon:BellRing,color:'var(--tp-feature)',description:'Разрешения и оповещения браузера'},{id:'report',title:'Отчёты о выполнении',Icon:ClipboardList,color:'var(--tp-complete)',description:'Предложения отчётов после выполнения'},{id:'checkup',title:'ИИ-чекап',Icon:Sparkles,color:'var(--tp-create)',description:'Расписание и инструкции для ИИ'}] as const).map(({id,title,Icon,color,description})=><button type="button" key={id} aria-label={title} onClick={()=>{setError('');setSection(id);}}><span className="tp-settings-section-icon" style={{background:color}}><Icon size={19}/></span><span className="tp-settings-section-copy"><strong>{title}</strong>{id==='attachments'?<small><AttachmentStorageSummary storage={attachmentState.storage}/></small>:<small>{description}</small>}</span><ChevronRight size={17}/></button>)}</div>}
        {!accountOpen?<>
        {section==='attachments'&&<AttachmentStorageSettings state={attachmentState} onOpenSource={onOpenSource}/>}
        {section==='mode'&&<div className="tp-setting-row"><div><strong>Режим интерфейса</strong><p>Выбор сохраняется в аккаунте на всех устройствах.</p></div><PlannerModeSwitch mode="simple" className="planner-mode-switch-setting"/></div>}
        {section==='theme'&&<div className="tp-setting-row">
          <div><strong><Settings2 size={16}/> Тема интерфейса</strong><p>Автоматическая тема переключается в 20:00 и 05:00 по выбранному часовому поясу.</p></div>
          <div className="tp-theme-switch" role="group" aria-label="Тема интерфейса">
            {(['light','dark','auto'] as const).map(mode => <button key={mode} type="button"
              aria-pressed={themeMode === mode} className={themeMode === mode ? 'selected' : ''}
              onClick={() => onThemeMode(mode)}>{mode === 'light' ? 'Светлая' : mode === 'dark' ? 'Тёмная' : 'Авто'}</button>)}
          </div>
        </div>}
        {section==='timezone'&&<div className="tp-setting-row"><div><strong><CalendarClock size={16}/> Часовой пояс</strong><p>Используется в расписаниях, уведомлениях и прогрессе за день.</p></div>
          <CustomSelect detachedPopup popupVariant="settings" menuClassName="tp-dropdown-menu" ariaLabel="Часовой пояс" value={user.timeZone || 'Europe/Moscow'}
            options={[...new Set([user.timeZone || 'Europe/Moscow', ...ZONES])].map(value => ({ value, label:value }))}
            onChange={value => void saveSetting('timezone', { timeZone: value })}
            disabled={saving === 'timezone'}/>
          <button className="tp-text-action" type="button" disabled={!!saving} onClick={() => void saveSetting('timezone', { timeZone: 'Europe/Moscow' })}>Сбросить на Москву</button>
        </div>}
        {section==='notifications'&&<div className="tp-setting-row"><div><strong><BellRing size={16}/> Уведомления браузера</strong><p>Показываются, только когда ни один из двух режимов Планировыча не виден в браузере. Браузер должен разрешить отправку.</p></div>
          <CustomSelect detachedPopup popupVariant="settings" menuClassName="tp-dropdown-menu" ariaLabel="Уведомления браузера" value={user.browserNotificationsEnabled === false ? 'disabled' : 'enabled'}
            options={booleanOptions} disabled={saving === 'notifications'}
            onChange={value => void saveSetting('notifications', { browserNotificationsEnabled: value === 'enabled' })}/>
          {user.browserNotificationsEnabled !== false && <button type="button" className="tp-text-action" onClick={() => void requestPermission()}>Разрешить в браузере</button>}
        </div>}
        {section==='report'&&<div className="tp-setting-row"><div><strong><ClipboardList size={16}/> Отчёт о выполнении задачи</strong><p>Предлагать отчёт после закрытия задачи.</p></div>
          <CustomSelect detachedPopup popupVariant="settings" menuClassName="tp-dropdown-menu" ariaLabel="Отчёт о выполнении" value={user.offerTaskCompletionReport === false ? 'disabled' : 'enabled'}
            options={[{value:'enabled',label:'Включено'},{value:'disabled',label:'Выключено'}]}
            disabled={saving === 'taskReport'}
            onChange={value => void saveSetting('taskReport', { offerTaskCompletionReport: value === 'enabled' })}/>
        </div>}
        {section==='checkup'&&<div className="tp-setting-row">
          <AiCheckupScheduleSettings user={user} onUserUpdated={onUserUpdated} alwaysExpanded>
            <button className="tp-secondary tp-action-create" type="button" onClick={() => void runCheckup()} disabled={checkupBusy}>
              {checkupBusy ? <Loader2 size={15} className="tp-spin"/> : <Check size={15}/>}
              Сформировать чекап сейчас
            </button>
            <p className="tp-hint">ИИ-чекап использует реальные задачи и списывает кредиты за фактическое использование модели.</p>
          </AiCheckupScheduleSettings>
        </div>}
        </>:<div className="tp-setting-row tp-profile-priority">
          <div className="tp-account-heading"><strong><UserRound size={17}/> Данные профиля</strong>
            {!profileEditing&&<button type="button" className="tp-secondary tp-account-edit" disabled={!!saving} onClick={()=>{if(window.confirm('Изменение логина, почты или пароля влияет на вход в аккаунт. Убедитесь, что у вас есть доступ к указанной почте. Продолжить?')){setProfileEditing(true);setError('');}}}>Изменить</button>}
          </div>
          <form className="tp-profile-form" onSubmit={event => void saveProfile(event)}>
            <label>Имя<input value={profile.name} readOnly={!profileEditing} required onChange={e => setProfile(p => ({...p,name:e.target.value}))}/></label>
            <label>Логин<input value={profile.username} readOnly={!profileEditing} required onChange={e => setProfile(p => ({...p,username:e.target.value}))}/></label>
            <label>Email<input type="email" value={profile.email} readOnly={!profileEditing} onChange={e => setProfile(p => ({...p,email:e.target.value}))}/></label>
            {!user.isGuest&&<div className="tp-account-verification">
              <span>{user.pendingEmail?'Ожидает подтверждения: '+user.pendingEmail:user.emailVerified?'Почта подтверждена':'Почта не подтверждена'}</span>
              {(user.pendingEmail||(!user.emailVerified&&user.email))&&<button type="button" className="tp-text-action" disabled={!!saving} onClick={()=>void openVerification()}>Подтвердить почту</button>}
            </div>}
            {profileEditing?<><label>Текущий пароль<input type="password" autoComplete="current-password" value={profile.currentPassword} onChange={e => setProfile(p => ({...p,currentPassword:e.target.value}))}/></label>
            <label>Новый пароль<input type="password" autoComplete="new-password" value={profile.newPassword} onChange={e => setProfile(p => ({...p,newPassword:e.target.value}))}/></label>
            <div className="tp-account-edit-actions"><button type="submit" className="tp-primary" disabled={saving === 'profile'}>{saving === 'profile' ? 'Сохраняем…' : 'Сохранить профиль'}</button><button type="button" className="tp-secondary" disabled={!!saving} onClick={cancelProfile}>Отмена</button></div></>:<label>Пароль<input readOnly type="password" value={user.hasPassword===false?'':'••••••••'} placeholder="Пароль не задан" autoComplete="off"/></label>}
          </form>
          {!user.isGuest&&<RussianIdButtons user={user} link/>}
          {!user.isGuest&&<button type="button" className="tp-secondary tp-account-logout" disabled={!!saving} onClick={()=>{setSaving('logout');void api.logout().then(()=>window.location.assign('/')).catch(cause=>{setError(cause instanceof Error?cause.message:'Не удалось выйти из аккаунта.');setSaving('');});}}>Выйти из аккаунта</button>}
        </div>}
      </div>
    </section>
  </div>
  {accountOpen&&<EmailVerificationDialog open={verifyOpen} email={user.pendingEmail||user.email||''} initialNotice={verifyNotice} onClose={()=>setVerifyOpen(false)} onVerified={async()=>{const me=await api.getMe();onUserUpdated(me.user);setVerifyOpen(false);}}/>}
  </>;
}
