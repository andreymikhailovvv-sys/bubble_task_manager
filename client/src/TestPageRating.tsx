import { BrainCircuit, CheckCircle2, Flame, Sparkles, Star, X, ChevronRight } from 'lucide-react';
import type { CurrentUser } from './lib/api';
import { useId, useRef } from 'react';
import {AchievementRoadmap} from './components/AchievementRoadmap';
import type {AchievementProgress,AchievementReward} from './lib/achievementChanges';

const clamp = (value: number) => Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
const format = (value: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 })
  .format(Math.max(0, Number.isFinite(value) ? value : 0));

/** The rating is the *server-supplied* efficiency score, not task completion %. */
export function TestPageRating({ user,achievementProgress,onReward }: { user: CurrentUser;achievementProgress?:AchievementProgress|null;onReward?:(reward:AchievementReward)=>void }) {
  const score = clamp(user.efficiencyScore ?? 0);
  const dialog=useRef<HTMLDialogElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const gradient=useId();
  const grade = score < 30 ? 'Средний' : score < 70 ? 'Хороший' : 'Отличный';
  const details = [
    { key:'tasks', name: 'Задачи', score: user.efficiencyTaskScore ?? 0, Icon: CheckCircle2, actions:[['Создание задачи','+1'],['Завершение основной задачи','+4'],['Завершение подзадачи','+1,2']] },
    { key:'habits', name: 'Привычки', score: user.efficiencyHabitScore ?? 0, Icon: Flame, actions:[['Отметка выполнения здесь','+1'],['В основном пространстве: создание','+3,35'],['Выполнение привычки','+3'],['Завершение курса привычки','+20,1']] },
    { key:'ai', name: 'Работа с ИИ', score: user.efficiencyAiScore ?? 0, Icon: BrainCircuit, actions:[['Успешный запрос к ИИ','+0,1']] },
    { key:'focus', name: 'Концентрация', score: user.efficiencyFocusScore ?? 0, Icon: Sparkles, actions:[['Каждые 5 минут активного режима фокуса','+0,75'],['Завершение задачи в фокусе','+4'],['Завершение подзадачи в фокусе','+1,2'],['Запрос к ИИ в фокусе','+0,1']] }
  ];
  return <section className="tp-card tp-rating-card" aria-label="Рейтинг эффективности">
    <div className="tp-rating-title-row tp-card-head tp-rating-heading">
      <h2><Star size={21}/> Рейтинг эффективности</h2>
      <ChevronRight className="tp-rating-arrow" size={18} aria-hidden="true"/>
    </div>
    <div className="tp-rating-content">
      <div className="tp-rating-summary">
        <div className="tp-rating-gauge" role="progressbar" aria-label="Рейтинг"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={score}>
          <svg viewBox="0 0 140 140" aria-hidden="true">
            <defs><linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#42d4b5"/><stop offset="50%" stopColor="#17a87e"/><stop offset="100%" stopColor="#08734e"/></linearGradient></defs>
            <circle className="tp-rating-track" cx="70" cy="70" r="57"/>
            <circle className="tp-rating-fill" cx="70" cy="70" r="57" style={{stroke:'url(#'+gradient+')'}}
              pathLength="100" strokeDasharray={`${score} 100`} transform="rotate(-90 70 70)"/>
          </svg>
          <div className="tp-rating-gauge-value"><strong>{format(score)}</strong><span>из 100</span></div>
        </div>
        <div className="tp-rating-copy"><strong className="tp-rating-grade">{grade} рейтинг</strong>
          <p>Рейтинг растёт благодаря завершённым задачам, привычкам, работе с ИИ и концентрации.</p></div>
        <div className="tp-rating-art" aria-hidden="true"><i/><i/><i/></div>
      </div>
    </div>
    <button ref={trigger} type="button" className="tp-rating-open" aria-label="Подробнее о рейтинге эффективности" aria-haspopup="dialog"
      onClick={()=>dialog.current?.showModal()}/>
    <dialog ref={dialog} className="tp-rating-modal" aria-label="Подробности рейтинга эффективности"
      onClose={()=>trigger.current?.focus({preventScroll:true})}
      onClick={event=>{if(event.target===event.currentTarget)dialog.current?.close();}}>
      <div className="tp-rating-modal-inner">
        <header><div><h2>Рейтинг эффективности</h2><p>{format(score)} из 100 · {grade} рейтинг</p></div>
          <button type="button" aria-label="Закрыть" onClick={()=>dialog.current?.close()}><X size={20}/></button></header>
        <div className="tp-rating-modal-details">
          {details.map(({key,name,score:points,Icon,actions})=><section key={key} className={'tp-rating-breakdown tp-rating-'+key}>
            <div className="tp-rating-breakdown-head"><Icon size={20}/><h3>{name}</h3><strong>+{format(points)}</strong></div>
            <ul className="tp-local-action-list">{actions.map(([action,bonus])=><li key={action}><span>{action}</span><b>{bonus}</b></li>)}</ul>
            {key==='focus'&&<p>Бонусы активного режима фокуса в основном пространстве.</p>}
          </section>)}
        </div>
        <AchievementRoadmap progress={achievementProgress??null} onReward={onReward?reward=>{dialog.current?.close();onReward(reward);}:undefined}/>
        <footer>Начисления ограничены общим рейтингом 100.</footer>
      </div>
    </dialog>
  </section>;
}
