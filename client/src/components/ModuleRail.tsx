import { CircleDollarSign, ListTodo, Utensils } from 'lucide-react';
import './ModuleRail.css';
import { plannerModuleHref } from '../lib/plannerWorkspaceMode';

/** Always-visible module icons. Labels appear only when hovered or keyboard-focused. */
export default function ModuleRail({ active }: { active: 'planner' | 'economic' | 'nutrition' }) {
  return (
    <nav className="module-rail" aria-label="Переключение модулей">
      <a href={plannerModuleHref} className={'module-rail-link module-rail-planner ' + (active === 'planner' ? 'is-active' : '')}
        aria-label="Планировыч AI" aria-current={active === 'planner' ? 'page' : undefined}>
        <ListTodo size={21} strokeWidth={2} aria-hidden="true"/>
        <span className="module-rail-label" aria-hidden="true">Планировыч AI</span>
      </a>
      <a href="/economic" className={'module-rail-link module-rail-economic ' + (active === 'economic' ? 'is-active' : '')}
        aria-label="Экономыч AI" aria-current={active === 'economic' ? 'page' : undefined}>
        <CircleDollarSign size={22} strokeWidth={1.9} aria-hidden="true"/>
        <span className="module-rail-label" aria-hidden="true">Экономыч AI</span>
      </a>
      <a href="/nutrition" className={'module-rail-link module-rail-nutrition ' + (active === 'nutrition' ? 'is-active' : '')}
        aria-label="Рационыч AI, бета" aria-current={active === 'nutrition' ? 'page' : undefined}>
        <Utensils size={21} strokeWidth={2} aria-hidden="true"/>
        <span className="module-rail-label" aria-hidden="true">Рационыч AI <span className="module-beta">Бета</span></span>
      </a>
    </nav>
  );
}
