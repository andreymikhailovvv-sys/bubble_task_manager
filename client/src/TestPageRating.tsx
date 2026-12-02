import { BrainCircuit, CheckCircle2, Flame, RefreshCw, Sparkles, Star } from 'lucide-react';
import type { CurrentUser } from './lib/api';
import { useState, type CSSProperties } from 'react';
import { TestPageLocalDetails } from './TestPageLocalDetails';

const clamp = (value: number) => Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
const format = (value: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 })
  .format(Math.max(0, Number.isFinite(value) ? value : 0));

/** The rating is the *server-supplied* efficiency score, not task completion %. */
export function TestPageRating({ user, onRefresh }: { user: CurrentUser; onRefresh: () => void }) {
  const score = clamp(user.efficiencyScore ?? 0);
  const [replay,setReplay]=useState(0);
  const grade = score < 30 ? 'Средний' : score < 70 ? 'Хороший' : 'Отличный';
  const details = [
    { key:'tasks', name: 'Задачи', score: user.efficiencyTaskScore ?? 0, Icon: CheckCircle2, actions:[['Создание задачи','+1'],['Завершение основной задачи','+4'],['Завершение подзадачи','+1,2']] },
    { key:'habits', name: 'Привычки', score: user.efficiencyHabitScore ?? 0, Icon: Flame, actions:[['Отметка выполнения здесь','+1'],['В основном пространстве: создание','+3,35'],['Выполнение привычки','+3'],['Завершение курса привычки','+20,1']] },
    { key:'ai', name: 'Работа с ИИ', score: user.efficiencyAiScore ?? 0, Icon: BrainCircuit, actions:[['Успешный запрос к ИИ','+0,1']] },
    { key:'focus', name: 'Концентрация', score: user.efficiencyFocusScore ?? 0, Icon: Sparkles, actions:[['Каждые 5 минут активного режима фокуса','+0,75'],['Завершение задачи в фокусе','+4'],['Завершение подзадачи в фокусе','+1,2'],['Запрос к ИИ в фокусе','+0,1']] }
  ];
  return <section className="tp-card tp-rating-card" aria-label="Рейтинг эффективности">
    <div className="tp-rating-title-row">
      <div className="tp-card-eyebrow"><Star size={17}/> Рейтинг эффективности</div>
      <button type="button" aria-label="Обновить рейтинг" title="Обновить рейтинг"
        className="tp-rating-refresh" onClick={onRefresh}><RefreshCw size={17}/></button>
    </div>
    <div className="tp-rating-content">
      <div className="tp-rating-summary">
        <div className="tp-rating-gauge" role="progressbar" aria-label="Рейтинг"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={score} onPointerEnter={event=>{if(event.pointerType==='mouse')setReplay(v=>v+1);}}>
          <svg viewBox="0 0 140 140" aria-hidden="true">
            <circle className="tp-rating-track" cx="70" cy="70" r="57"/>
            <circle key={replay} className={'tp-rating-fill'+(replay?' tp-rating-replay':'')} cx="70" cy="70" r="57"
              pathLength="100" strokeDasharray={`${score} 100`} transform="rotate(-90 70 70)"/>
          </svg>
          {replay>0&&<div className="tp-rating-confetti" key={'confetti-'+replay} aria-hidden="true">{Array.from({length:12},(_,i)=>{const a=i*Math.PI/6;return <i key={i} style={{'--confetti-x':Math.cos(a)*(61+i%3*9)+'px','--confetti-y':Math.sin(a)*(61+i%3*9)+'px','--confetti-color':['#a899e8','#5ab9a6','#e6ba71','#b7c8df'][i%4],'--confetti-rotate':(i%2?1:-1)*95+'deg'} as CSSProperties}/>;})}</div>}
          <div className="tp-rating-gauge-value"><strong>{format(score)}</strong><span>из 100</span></div>
        </div>
        <div><strong className="tp-rating-grade">{grade} рейтинг</strong>
          <p>Рейтинг растёт благодаря завершённым задачам, привычкам, работе с ИИ и концентрации.</p></div>
      </div>
      <div className="tp-rating-details">
        {details.map(({key,name,score:points,Icon,actions})=><TestPageLocalDetails key={key} label={name} className={'tp-rating-local tp-rating-'+key} buttonClassName="tp-rating-detail"
          trigger={<><span className="tp-rating-detail-label"><Icon size={16}/><span>{name}</span></span><strong>+{format(points)}</strong></>}>
          <div className="tp-local-balance"><span>Вклад в рейтинг</span><strong>+{format(points)}</strong></div>
          <ul className="tp-local-action-list">{actions.map(([action,bonus])=><li key={action}><span>{action}</span><b>{bonus}</b></li>)}</ul>
          <p>{key==='focus'?'Бонусы активного режима фокуса в основном пространстве. ':''}Начисления ограничены общим рейтингом 100.</p>
        </TestPageLocalDetails>)}
      </div>
    </div>
  </section>;
}
