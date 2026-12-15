import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { LockKeyhole, X } from 'lucide-react';
import { api, type CurrentUser } from '../lib/api';
import { RussianIdButtons } from './RussianIdButtons';
import EmailVerificationDialog from './EmailVerificationDialog';

export default function GuestRegistrationNotice() {
  const [open,setOpen]=useState(false);
  const [attachmentLimit,setAttachmentLimit]=useState(false);
  const [user,setUser]=useState<CurrentUser|null>(null);
  const [verify,setVerify]=useState(false);
  const [status,setStatus]=useState('');
  useEffect(()=>{
    const show=(event:Event)=>{setAttachmentLimit((event as CustomEvent).detail?.kind==='attachments');setStatus('');setUser(null);setOpen(true);void api.getMe().then(({user})=>setUser(user)).catch(()=>{});};
    window.addEventListener('btm:guest-creation-limit',show);
    const url=new URL(window.location.href);
    const result=url.searchParams.get('externalAuth');
    if(result){
      url.searchParams.delete('externalAuth');
      window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
      if(result!=='success'){
        const message=result==='email_conflict'?'Эта почта уже связана с другим аккаунтом. Войдите в него прежним способом и подключите сервис в настройках.':result==='account_conflict'?'Этот способ входа уже связан с другим аккаунтом. Аккаунты не объединяются автоматически.':result==='session_changed'||result==='invalid_state'?'Сессия входа истекла. Повторите попытку.':'Не удалось выполнить вход. Попробуйте ещё раз.';
        setStatus(message);
        setOpen(true);
        void api.getMe().then(({user})=>setUser(user)).catch(()=>{});
      }
    }
    return()=>window.removeEventListener('btm:guest-creation-limit',show);
  },[]);
  useEffect(()=>{if(!open)return;const close=(event:KeyboardEvent)=>{if(event.key==='Escape')setOpen(false);};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[open]);
  const auth=(mode:'login'|'register')=>{setOpen(false);window.dispatchEvent(new CustomEvent('btm:open-auth',{detail:mode}));};
  if(verify&&user)return createPortal(<EmailVerificationDialog open email={user.pendingEmail||user.email||''} onClose={()=>setVerify(false)} onVerified={()=>{setVerify(false);window.location.reload();}}/>,document.body);
  if(!open)return null;
  return createPortal(<div className="rid-overlay" onMouseDown={event=>{if(event.target===event.currentTarget)setOpen(false);}}><section className="rid-dialog" role="dialog" aria-modal="true" aria-labelledby="rid-dialog-title">
    <div className="rid-title-row"><span className="rid-icon"><LockKeyhole size={23}/></span><button type="button" className="rid-close" onClick={()=>setOpen(false)} aria-label="Закрыть"><X size={21}/></button></div>
    <h2 id="rid-dialog-title">{status?'Не удалось войти':user?.registrationPending?'Подтвердите аккаунт':'Продолжите с аккаунтом'}</h2>
    <p>{status||(attachmentLimit?'Вы достигли лимита вложений пробного режима. Создайте аккаунт или войдите, чтобы получить больше места для файлов.':'Вы достигли лимита пробного режима. Создайте аккаунт или войдите, чтобы продолжить планирование без этих ограничений.')}</p>
    {!status&&!attachmentLimit&&<div className="rid-limits"><div><strong>5</strong><small>задач</small></div><div><strong>20</strong><small>подзадач</small></div><div><strong>1</strong><small>привычка</small></div></div>}
    {user?.registrationPending?<><button className="rid-action" type="button" onClick={()=>{setOpen(false);setVerify(true);}}>Подтвердить почту</button><RussianIdButtons user={user} link/></>:user?.isGuest||!user?<><button className="rid-action" type="button" onClick={()=>auth('register')}>Создать аккаунт по почте</button><button className="rid-action rid-action-alt" type="button" onClick={()=>auth('login')}>Уже есть аккаунт? Войти</button><RussianIdButtons/></>:<RussianIdButtons user={user} link/>}
    {!status&&<p>При создании нового аккаунта из гостевой сессии ваши данные сохранятся.</p>}
  </section></div>,document.body);
}
