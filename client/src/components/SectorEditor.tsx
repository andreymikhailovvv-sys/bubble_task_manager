import { SIMPLE_SECTOR_COLORS } from '../lib/simplePlannerPalette';
import { Check, Loader2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { SPHERE_ICON_OPTIONS } from '../lib/sphereIcons';
import type { Sphere } from '../lib/types';

type Props = {
  sphere?: Sphere;
  testPage?: boolean;
  onCancel: () => void;
  onSave: (payload: Partial<Sphere>) => Promise<void>;
};

export const HARMONIOUS_COLORS = ['#3b82f6', '#8b5cf6', '#14b8a6', '#f97316', '#ec4899', '#22c55e'];

export function SectorEditor({ sphere, onCancel, onSave, testPage=false }: Props) {
  const [name, setName] = useState('');
  const palette = testPage ? SIMPLE_SECTOR_COLORS : HARMONIOUS_COLORS;
  const [color, setColor] = useState<string>(sphere?.color ?? palette[0]);
  const [icon, setIcon] = useState('briefcase');
  const [generalPrompt, setGeneralPrompt] = useState('');
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');

  useEffect(() => {
    setName(sphere?.name ?? '');
    setColor(sphere?.color ?? palette[0]);
    setIcon(sphere?.icon ?? 'briefcase');
    setGeneralPrompt(sphere?.generalPrompt ?? '');
  }, [sphere, palette]);

  if(testPage)return <div className="tp-overlay tp-sector-editor-overlay" onMouseDown={event=>{if(event.target===event.currentTarget&&!saving)onCancel();}}>
    <section className="tp-dialog tp-sector-editor-dialog" role="dialog" aria-modal="true" aria-label="Настройка сектора">
      <header><div><span className="tp-eyebrow">РАБОЧЕЕ ПРОСТРАНСТВО</span><h2>{sphere?'Настройка сектора':'Новый сектор'}</h2></div><div className="tp-sector-editor-actions"><button type="submit" form="tp-sector-form" className="tp-save-close" disabled={saving} aria-label="Сохранить и закрыть"><Check size={19}/></button><button type="button" disabled={saving} onClick={onCancel} aria-label="Закрыть"><X size={19}/></button></div></header>
      <form id="tp-sector-form" className="tp-dialog-content tp-sector-editor-form" onSubmit={async event=>{event.preventDefault();if(!name.trim()||saving)return;setSaving(true);setError('');try{await onSave({name:name.trim(),color,icon,generalPrompt:generalPrompt.trim()||null});}catch(cause){setError(cause instanceof Error?cause.message:'Не удалось сохранить сектор');}finally{setSaving(false);}}}>
        <label>Название сектора<input required value={name} onChange={event=>setName(event.target.value)} placeholder="Название"/></label>
        <div><div className="tp-sector-editor-label">Цвет</div><div className="tp-sector-color-options">{Array.from(new Set([...palette,color])).map(item=><button type="button" key={item} aria-label={item} aria-pressed={color===item} style={{background:item}} onClick={()=>setColor(item)}>{color===item&&<Check size={18}/>}</button>)}</div></div>
        <div><div className="tp-sector-editor-label">Иконка</div><div className="tp-sector-icon-options">{SPHERE_ICON_OPTIONS.map(({key,Icon})=><button key={key} type="button" aria-label={key} aria-pressed={icon===key} onClick={()=>setIcon(key)}><Icon size={20}/></button>)}</div></div>
        <label>Общий промпт<span className="tp-sector-editor-hint">Установка для ИИ во всех задачах этого сектора.</span><textarea rows={4} maxLength={4000} value={generalPrompt} onChange={event=>setGeneralPrompt(event.target.value)} placeholder="Например: отвечай кратко и по делу."/></label>
        {error&&<p className="tp-alert" role="alert">{error}</p>}
        <button type="submit" className={sphere?'tp-primary tp-action-complete':'tp-primary tp-action-create'} disabled={saving}>{saving?<><Loader2 size={16} className="tp-spin"/> Сохраняем…</>:<>Сохранить</>}</button>
      </form>
    </section>
  </div>;
  return (
    <div className="modal-backdrop fixed inset-0 z-30 flex items-center justify-center p-4 backdrop-blur-sm" onClick={onCancel}>
      <aside data-planik-sector-editor className="modal-card relative max-h-[calc(100vh-2rem)] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl border p-4" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="surface-muted absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-full text-muted hover:brightness-110" onClick={onCancel} aria-label="Закрыть окно"><X size={16} /></button>
        <h3 className="text-lg font-semibold text-primary">Настройка сектора</h3>
        <input className="form-field w-full rounded border p-2 text-sm" placeholder="Название сектора" value={name} onChange={(e) => setName(e.target.value)} />
        <div>
          <p className="mb-2 text-sm text-muted">Цвет</p>
          <div className="grid grid-cols-6 gap-2">
            {HARMONIOUS_COLORS.map((item) => (
              <button
                key={item}
                className={`h-10 rounded border-2 ${color === item ? 'border-[color:var(--text-primary)] shadow-[0_0_0_3px_var(--focus-ring)]' : 'border-transparent'}`}
                style={{ backgroundColor: item }}
                onClick={() => setColor(item)}
                aria-label={item}
              />
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-sm text-muted">Иконка</p>
          <div className="grid grid-cols-5 gap-2">
            {SPHERE_ICON_OPTIONS.map(({ key, Icon }) => (
              <button
                key={key}
                className={`flex h-11 items-center justify-center rounded border text-primary ${icon === key ? 'bubble-zoom-badge border-[color:var(--accent)]' : 'secondary-button'}`}
                onClick={() => setIcon(key)}
              >
                <Icon size={18} />
              </button>
            ))}
          </div>
        </div>
        <div>
          <label htmlFor="sector-general-prompt" className="mb-2 block text-sm font-medium text-primary">Общий промпт</label>
          <p className="mb-2 text-xs leading-5 text-muted">Общая установка для общения с ИИ по всем задачам в этом секторе.</p>
          <textarea
            id="sector-general-prompt"
            className="form-field min-h-28 w-full resize-y rounded border p-2 text-sm"
            placeholder="Например: отвечай сжато, кратко и по делу."
            value={generalPrompt}
            maxLength={4000}
            onChange={(e) => setGeneralPrompt(e.target.value)}
          />
        </div>
        <button className="primary-button w-full rounded px-3 py-2 text-sm" onClick={() => onSave({ name, color, icon, generalPrompt: generalPrompt.trim() || null })}>Сохранить</button>
      </aside>
    </div>
  );
}
