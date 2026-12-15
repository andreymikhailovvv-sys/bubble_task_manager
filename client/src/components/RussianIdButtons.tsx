import { useEffect, useState } from 'react';
import { api, type CurrentUser } from '../lib/api';
import './RussianIdButtons.css';

type Provider = 'yandex' | 'vk';
const labels: Record<Provider,string> = { yandex:'Яндекс ID', vk:'VK ID' };
export function RussianIdButtons({ user, link = false, consentAccepted }: { user?: CurrentUser | null; link?: boolean; consentAccepted?: boolean }) {
  const [available,setAvailable]=useState<{yandex:boolean;vk:boolean}|null>(null);
  const [consent,setConsent]=useState(false);
  const [busy,setBusy]=useState<Provider|null>(null);
  const [error,setError]=useState('');
  useEffect(()=>{let active=true;void api.getAuthProviders().then(value=>{if(active)setAvailable(value);}).catch(()=>{if(active)setAvailable({yandex:false,vk:false});});return()=>{active=false;};},[]);
  const accepted=consentAccepted ?? consent;
  const start=async(provider:Provider)=>{
    if(!accepted||busy)return;
    setBusy(provider);setError('');
    try{const result=await api.startExternalAuth(provider,link);window.location.assign(result.url);}
    catch(cause){setError(cause instanceof Error?cause.message:'Не удалось начать вход.');setBusy(null);}
  };
  if(!available)return null;
  const providers=(['yandex','vk'] as const).filter(p=>available[p]||(link&&(p==='yandex'?user?.yandexLinked:user?.vkLinked)));
  if(!providers.length)return null;
  const linked=(provider:Provider)=>link&&(provider==='yandex'?user?.yandexLinked:user?.vkLinked);
  const canStart=providers.some(p=>!linked(p));
  return <section className="rid-providers" aria-label={link?'Способы входа':'Вход через сервисы'}>
    <div className="rid-heading">{link?'Способы входа':'Или продолжить через'}</div>
    {canStart&&consentAccepted===undefined&&<label className="rid-consent"><input type="checkbox" checked={consent} onChange={event=>setConsent(event.target.checked)}/><span>Согласен на <a href="/legal/consent" target="_blank" rel="noreferrer">обработку персональных данных</a> и принимаю <a href="/legal/terms" target="_blank" rel="noreferrer">условия сервиса</a>.</span></label>}
    {canStart&&consentAccepted===false&&<small>Для входа через сервис примите согласие выше.</small>}
    {providers.map(provider=><button type="button" className={'rid-provider rid-'+provider} key={provider} disabled={!!busy||!!linked(provider)||!accepted} onClick={()=>void start(provider)}>
      <span className="rid-logo" aria-hidden="true">{provider==='yandex'?'Я':<svg viewBox="0 0 32 32" width="23" height="23"><path fill="currentColor" d="M5 8h5c.4 7 3 11 5 12V8h5v7c3-1 5-4 6-7h5c-1 5-4 8-7 10 3 2 6 5 7 8h-6c-1-3-3-5-5-5v5h-1C10 26 5 19 5 8Z"/></svg>}</span>
      <span>{linked(provider)?labels[provider]+' · подключён':busy===provider?'Подождите…':(link?'Привязать ':'Войти через ')+labels[provider]}</span>
      {linked(provider)&&<span className="rid-check" aria-label="Подключён">✓</span>}
    </button>)}
    {error&&<p role="alert" className="rid-error">{error}</p>}
  </section>;
}
