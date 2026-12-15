import { useEffect, useId, useState } from 'react';
import { Check } from 'lucide-react';
import { api, type CurrentUser } from '../lib/api';
import './RussianIdButtons.css';

type Provider = 'yandex' | 'vk';
const labels: Record<Provider,string> = { yandex:'Яндекс ID', vk:'VK ID' };
const CONSENT_REQUIRED = 'Необходимо согласиться на обработку персональных данных и принять условия сервиса.';
export function RussianIdButtons({ user, link = false, consentAccepted }: { user?: CurrentUser | null; link?: boolean; consentAccepted?: boolean }) {
  const [available,setAvailable]=useState<{yandex:boolean;vk:boolean}|null>(null);
  const [consent,setConsent]=useState(false);
  const [busy,setBusy]=useState<Provider|null>(null);
  const [error,setError]=useState('');
  const [consentError,setConsentError]=useState(false);
  const consentErrorId=useId();
  useEffect(()=>{let active=true;void api.getAuthProviders().then(value=>{if(active)setAvailable(value);}).catch(()=>{if(active)setAvailable({yandex:false,vk:false});});return()=>{active=false;};},[]);
  const accepted=consentAccepted ?? consent;
  useEffect(()=>{if(accepted)setConsentError(false);},[accepted]);
  const start=async(provider:Provider)=>{
    if(busy)return;
    setError('');
    if(!accepted){setConsentError(true);return;}
    setConsentError(false);
    setBusy(provider);
    try{const result=await api.startExternalAuth(provider,link);window.location.assign(result.url);}
    catch(cause){setError(cause instanceof Error?cause.message:'Не удалось начать вход.');setBusy(null);}
  };
  if(!available)return null;
  const providers=(['yandex','vk'] as const).filter(p=>available[p]||(link&&(p==='yandex'?user?.yandexLinked:user?.vkLinked)));
  if(!providers.length)return null;
  const linked=(provider:Provider)=>link&&(provider==='yandex'?user?.yandexLinked:user?.vkLinked);
  const canStart=providers.some(p=>!linked(p));
  return <section className={'rid-providers'+(link?' rid-link-providers':' rid-login-providers')} aria-label={link?'Способы входа':'Вход через сервисы'}>
    <div className="rid-heading">{link?'Способы входа':'Войти с помощью'}</div>
    {canStart&&consentAccepted===undefined&&<label className={'rid-consent'+(consentError?' rid-consent-invalid':'')}><input type="checkbox" checked={consent} aria-invalid={consentError||undefined} aria-describedby={consentError?consentErrorId:undefined} onChange={event=>setConsent(event.target.checked)}/><span>Согласен на <a href="/legal/consent" target="_blank" rel="noreferrer">обработку персональных данных</a> и принимаю <a href="/legal/terms" target="_blank" rel="noreferrer">условия сервиса</a>.</span></label>}
    {consentError&&canStart&&<p id={consentErrorId} role="alert" className="rid-error">{CONSENT_REQUIRED}</p>}
    <div className="rid-provider-list">
    {providers.map(provider=><button type="button" className={'rid-provider rid-'+provider+(linked(provider)?' rid-linked':'')} key={provider} disabled={!!busy||!!linked(provider)} aria-describedby={consentError&&!linked(provider)?consentErrorId:undefined} onClick={()=>void start(provider)}>
      <span className="rid-provider-content">
        <span className="rid-logo" aria-hidden="true"><img src={'/auth-icons/'+provider+'.svg'} alt="" width="26" height="26" draggable={false}/></span>
        <span className="rid-provider-label">{linked(provider)?labels[provider]+' · подключён':busy===provider?'Подождите…':(link?'Привязать ':'Войти через ')+labels[provider]}</span>
      </span>
      {linked(provider)&&<span className="rid-check" aria-label="Подключён"><Check size={17} strokeWidth={2.5}/></span>}
    </button>)}
    </div>
    {error&&<p role="alert" className="rid-error">{error}</p>}
  </section>;
}
