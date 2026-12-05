import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, BriefcaseBusiness, LockKeyhole, ShieldCheck } from 'lucide-react';
import { api, type WorkInvitePreview, type WorkRole } from './lib/api';
import './BusinessApp.css';
import {WorkThemeToggle} from './WorkTheme';

const roleLabels: Record<WorkRole,string> = { OWNER:'Владелец', ADMIN:'Администратор', MANAGER:'Руководитель', MEMBER:'Сотрудник', VIEWER:'Наблюдатель' };
export default function WorkInvitationJoin({ token }: { token:string }) {
  const [invite,setInvite] = useState<WorkInvitePreview|null>(null);
  const [loading,setLoading] = useState(true);
  const [authenticated,setAuthenticated] = useState(false);
  const [login,setLogin] = useState('');
  const [password,setPassword] = useState('');
  const [busy,setBusy] = useState(false);
  const [registering,setRegistering]=useState(false);
  const [name,setName]=useState('');
  const [email,setEmail]=useState('');
  const [consent,setConsent]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError] = useState('');
  useEffect(() => {
    document.documentElement.classList.remove('work-workspace-preload');
    document.title = 'Приглашение в Планировыч.Work';
    let active = true;
    void Promise.allSettled([api.previewWorkInvitation(token), api.getWorkInviteSession()]).then(results => {
      if (!active) return;
      if (results[0].status === 'fulfilled') setInvite(results[0].value.invitation);
      else setError(results[0].reason instanceof Error ? results[0].reason.message : 'Недействительное приглашение');
      setAuthenticated(results[1].status === 'fulfilled' && results[1].value.registered);
      setLoading(false);
    });
    return () => { active = false; };
  },[token]);
  const accept = async () => {
    const { organizationId } = await api.acceptWorkInvitation(token);
    // Force bootstrap to re-read the freshly created membership.
    window.location.assign('/organizations/'+encodeURIComponent(organizationId));
  };
  const signInAndAccept = async(event:FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if(busy)return;
    setBusy(true);setError('');
    try { await api.login({ login:login.trim(), password }); setPassword(''); await accept(); }
    catch(cause) {setError(cause instanceof Error?cause.message:'Не удалось войти');setBusy(false);}
  };
  const register=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if(busy||!consent||!invite)return;
    setBusy(true);setError('');setNotice('');
    try{
      // Reuse ordinary account registration, including consent, email and rate limits.
      // Registration and explicit acceptance are distinct: a failed invite never
      // hides the fact that a new account already exists.
      await api.previewWorkInvitation(token);
      const result=await api.register({name:name.trim(),login:login.trim(),email:email.trim(),password,consentAccepted:consent});
      setPassword('');setAuthenticated(true);setRegistering(false);
      setNotice(result.emailDelivery==='FAILED'?'Аккаунт создан. Письмо подтверждения не отправилось; его можно запросить позже в личном кабинете. Примите приглашение ниже.':'Аккаунт создан. Подтвердите почту по письму и примите приглашение ниже.');
    }catch(cause){setError(cause instanceof Error?cause.message:'Не удалось зарегистрироваться');}
    finally{setBusy(false);}
  };
  return <div className="work-root work-auth work-join">
    <div className="work-join-card">
      <WorkThemeToggle/>
      <div className="work-lock"><BriefcaseBusiness size={22}/></div><div className="work-kicker"><ShieldCheck size={15}/> ПЛАНИРОВЫЧ.WORK</div>
      <h1>Приглашение в компанию</h1>
      {loading?<p>Проверяем приглашение…</p>:invite?<><h2>{invite.name}</h2><p>Вас приглашают присоединиться к корпоративному пространству на роль «{(invite.roleName||roleLabels[invite.role])}». Приглашение действует до {new Date(invite.expiresAt).toLocaleDateString('ru-RU')}.</p>
        {notice&&<p role="status">{notice}</p>}
        {authenticated ? <button type="button" className="work-primary" disabled={busy} onClick={()=>{setBusy(true);setError('');void accept().catch(cause=>{setBusy(false);setError(cause instanceof Error?cause.message:'Не удалось принять приглашение');});}}>{busy?'Присоединяем…':'Присоединиться'} <ArrowRight size={17}/></button>
          : <><p className="work-join-notice">Войдите в существующий аккаунт или зарегистрируйте новый. Для каждого сотрудника нужен отдельный аккаунт.</p>
            <div className="work-project-switch">
              <button type="button" className={!registering?'selected':''} aria-pressed={!registering} disabled={busy} onClick={()=>{setRegistering(false);setError('');setPassword('');}}>Вход</button>
              <button type="button" className={registering?'selected':''} aria-pressed={registering} disabled={busy} onClick={()=>{setRegistering(true);setError('');setPassword('');}}>Регистрация</button>
            </div>
            <form className="work-login-form" onSubmit={registering?register:signInAndAccept}>
              {registering&&<><label htmlFor="work-join-name">Имя</label><input id="work-join-name" autoComplete="name" value={name} onChange={e=>setName(e.target.value)} maxLength={100} required disabled={busy}/>
              <label htmlFor="work-join-email">Электронная почта</label><input id="work-join-email" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required disabled={busy}/></>}
              <label htmlFor="work-join-login">Логин</label><input id="work-join-login" autoComplete="username" value={login} onChange={e=>setLogin(e.target.value)} required minLength={registering?3:undefined} disabled={busy}/>
              <label htmlFor="work-join-password">Пароль</label><input id="work-join-password" type="password" autoComplete={registering?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)} minLength={registering?6:undefined} required disabled={busy}/>
              {registering&&<label className="work-join-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} required disabled={busy}/><span>Согласен на <a href="https://planirovych.ru/legal/consent" target="_blank" rel="noreferrer">обработку персональных данных</a> и принимаю <a href="https://planirovych.ru/legal/terms" target="_blank" rel="noreferrer">пользовательское соглашение</a>.</span></label>}
              <button className="work-primary" type="submit" disabled={busy||(registering&&!consent)}><LockKeyhole size={16}/>{busy?'Обрабатываем…':registering?'Создать аккаунт':'Войти и присоединиться'}</button>
            </form></>}
      </>:<p>Проверьте ссылку у администратора компании. Возможно, она уже использована или истекла.</p>}
      {error && <p role="alert" className="work-company-error">{error}</p>}
      <a href="/" className="work-join-home">На главную Планировыч.Work <ArrowRight size={14}/></a>
    </div>
  </div>;
}
