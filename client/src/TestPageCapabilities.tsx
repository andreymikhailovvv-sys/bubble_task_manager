import { useTestPageWindowExiting } from './TestPageWindowPresence';
import { lazy, Suspense, useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, Camera, Target, Crown, ShieldCheck, Sparkles, Star, Zap, X } from 'lucide-react';
import { generalGroups, taskGroups } from './components/AiChatWelcome';

// Minimum advertised subscription tier; credit-based access may also exist.
const tierFor=(title:string)=>{
  if(title==='Telegram-ассистент')return {name:'Макс',Icon:Crown,key:'max'};
  if(title==='Изображения'||title==='Почтовый ассистент'||title==='Электронная почта'||title==='Чтение и отправка сообщений')return {name:'Про',Icon:Star,key:'pro'};
  return {name:'Старт',Icon:Zap,key:'start'};
};
const TelegramSettings=lazy(()=>import('./components/TelegramAiAssistantSettings')
  .then(module=>({default:module.TelegramAiAssistantSettings})));
const MailSettings=lazy(()=>import('./components/MailAssistantSettings')
  .then(module=>({default:module.MailAssistantSettings})));

type Props = {
  kind:'task'|'general'|'nutrition';
  theme:'light'|'dark';
  onClose:()=>void;
  onOpenCheckups?:()=>void;
};
export function TestPageCapabilities({kind,theme,onClose,onOpenCheckups}:Props) {
  const titleId=useId();
  const exiting=useTestPageWindowExiting();
  const [integration,setIntegration]=useState<'telegram'|'mail'|null>(null);
  const groups=kind==='task'?taskGroups:generalGroups;
  useEffect(()=>{
    const escape=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){event.stopPropagation();onClose();}
    };
    document.addEventListener('keydown',escape,true);
    return()=>document.removeEventListener('keydown',escape,true);
  },[onClose]);
  const open=(action:'telegram'|'mail'|'checkups')=>{
    if(action==='checkups') { onClose(); onOpenCheckups?.(); }
    else setIntegration(action);
  };
  return <>
    {!integration&&createPortal(<div className={'tp-root tp-capabilities-overlay '+(theme==='light'?'tp-light':'tp-dark')}
      data-theme={theme} data-tp-exiting={exiting?'true':undefined} ref={element=>{if(element)element.toggleAttribute('inert',exiting);}} onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}>
      <section className="tp-capabilities-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header><span className="tp-capabilities-header-icon"><Sparkles size={24}/></span>
          <div><span className="tp-eyebrow">{kind==='nutrition'?'ВОЗМОЖНОСТИ РАЦИОНЫЧА':'ВОЗМОЖНОСТИ ПЛАНИРОВЫЧА'}</span>
            <h2 id={titleId}>{kind==='nutrition'?'Что умеет ИИ в Рационыче':kind==='task'?'Что умеет ИИ в чате задачи':'Что умеет ИИ в общем чате'}</h2>
            <p>Выберите направление или просто опишите свой запрос в чате.</p></div>
          <button type="button" aria-label="Закрыть" onClick={onClose}><X size={20}/></button></header>
        <div className="tp-capabilities-content">
          {kind==='nutrition'?<section className="tp-capabilities-group"><h3>Дневник питания</h3><div className="tp-capabilities-grid"><article className="tp-capability"><span className="tp-capability-icon"><Sparkles size={20}/></span><div><strong>Добавление еды</strong><p>Назовите блюдо и вес или объём выпитой воды. ИИ проверит сохранённые блюда и каталог, предложит запись. Оценочные значения можно уточнить.</p></div></article><article className="tp-capability"><span className="tp-capability-icon"><Camera size={20}/></span><div><strong>Распознавание еды по фото</strong><p>Прикрепите фотографию блюда. ИИ распознает видимые продукты, оценит порцию и КБЖУ, предложит запись. Вес и состав можно уточнить.</p></div></article><article className="tp-capability"><span className="tp-capability-icon"><Target size={20}/></span><div><strong>Составление и проверка дневных целей</strong><p>Укажите желаемые калории, белки, жиры, углеводы и воду или попросите подобрать ориентиры по вашим данным. Цели вступают в силу после принятия чипа. ИИ видит текущие итоги дневника, прогресс и остаток до целей.</p></div></article><article className="tp-capability"><span className="tp-capability-icon"><ShieldCheck size={20}/></span><div><strong>Подтверждение изменений</strong><p>Проверьте розовый чип. Принятие создаёт запись или обновляет цели. Отмена возвращает прежнее состояние, если оно не изменено вручную. Задачи и финансы недоступны в этом чате.</p></div></article></div></section>:groups.map(group=><section className="tp-capabilities-group" key={group.label}>
            <h3>{group.label}</h3>
            <div className="tp-capabilities-grid">{group.items.map(item=>{
              const Icon=item.icon;
              const tier=tierFor(item.title),TierIcon=tier.Icon;
              return <article className="tp-capability" key={item.title}>
                <span className="tp-capability-icon"><Icon size={20}/></span><span className={'tp-capability-tier tp-tier-'+tier.key} title={'В подписке от тарифа «'+tier.name+'»'} aria-label={'От тарифа '+tier.name}><TierIcon size={13}/>{tier.name}</span>
                <div><strong>{item.title}</strong><p>{item.description}</p>
                  {item.action&&(item.action!=='checkups'||onOpenCheckups)&&
                    <button type="button" onClick={()=>open(item.action!)}>{item.action==='checkups'?'Настроить чекапы':'Настроить интеграцию'}<ArrowUpRight size={14}/></button>}
                </div>
              </article>;
            })}</div>
          </section>)}
          <footer><ShieldCheck size={17}/><span>Доступность функций зависит от подключений, тарифных ограничений и разрешений пользователя. Для некоторых действий требуется подтверждение.</span></footer>
        </div>
      </section>
    </div>,document.body)}
    {integration&&<Suspense fallback={<div className="tp-capabilities-loading">Загрузка настроек…</div>}>
      {integration==='telegram'?<TelegramSettings onClose={()=>setIntegration(null)}/>:<MailSettings onClose={()=>setIntegration(null)}/>}
    </Suspense>}
  </>;
}
