import { useEffect, useState } from 'react';
import './CodeModeLabPage.css';
type Mode = 'classic' | 'catalog';
type Report = {
  runId: string; mode: Mode; model: string; outcome: string; error: string | null; durationMs: number;
  inputTokens: number; outputTokens: number; cachedInputTokens: number; reasoningTokens: number;
  providerRequests: number; preflightRequests: number; estimatedCostUsd: number; usageComplete: boolean; previewCount: number;
  rounds: Array<{ schemaBytes: number; schemaTokensEstimate?: number; [k: string]: unknown }>;
  tools: Array<{ name: string; status: string; durationMs: number; resultBytes: number }>;
  [k: string]: unknown;
};
type Run = { report: Report; answer: string; preview: unknown[] };
type Entry = Run & { prompt: string; rating?: string; comment?: string };
type Status = { budget: { perRunUsd: number; dailyUsd: number; dailyUsedEstimateUsd: number }; configured: boolean; catalog: Record<string,string> };
const presets = [
  'Привет! Что ты умеешь?',
  'Найди задачу Планировыч и перечисли её подзадачи.',
  'Покажи все просроченные задачи и сгруппируй по секторам.',
  'Найди в задачах и заметках информацию о публикации приложения.',
  'Подготовь перенос всех просроченных рабочих задач на завтра.',
  'Подготовь создание задачи «Позвонить клиенту» на завтра в 15:00.',
  'Найди задачу, которой не существует: LAB-NOT-FOUND-7842.'
];
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch('/api/code-mode/' + path, { credentials: 'same-origin', cache: 'no-store', ...init });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'HTTP ' + res.status);
  return json as T;
}
const fmt = (n: number) => n.toLocaleString('ru-RU');
const usd = (n: number) => '$' + n.toFixed(5);
function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export default function CodeModeLabPage() {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [model, setModel] = useState('gpt-6.1-terra');
  const [mode, setMode] = useState<Mode | 'both'>('both');
  const [prompt, setPrompt] = useState(presets[1]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [includePrivate, setIncludePrivate] = useState(false);
  const [reverse, setReverse] = useState(false);
  const reload = async () => { try { setStatus(await request<Status>('status')); } catch (e) { setError(e instanceof Error ? e.message : 'Ошибка доступа'); } };
  useEffect(() => { void reload(); }, []);
  const run = async () => {
    if (busy || !prompt.trim()) return;
    setBusy(true); setError('');
    const comparisonId = crypto.randomUUID();
    const order: Mode[] = mode === 'both' ? (reverse ? ['catalog','classic'] : ['classic','catalog']) : [mode];
    try {
      for (const selected of order) {
        const result = await request<Run>('run', { method: 'POST', headers: { 'Content-Type':'application/json' },
          body: JSON.stringify({ prompt, mode: selected, model, comparisonId, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Moscow' }) });
        setEntries(previous => [{ ...result, prompt }, ...previous]);
      }
      if (mode === 'both') setReverse(v => !v);
    } catch (e) { setError(e instanceof Error ? e.message : 'Ошибка запроса'); }
    finally { setBusy(false); await reload(); }
  };
  const rate = (id: string, patch: Partial<Pick<Entry,'rating'|'comment'>>) => setEntries(previous => previous.map(e => e.report.runId === id ? { ...e, ...patch } : e));
  const exportJson = () => download('code-mode-diagnostics.json', JSON.stringify({ version: 1, exportedAt: new Date().toISOString(),
    includesPrivateContent: includePrivate, runs: entries.map(e => ({ report: e.report, rating: e.rating ?? null,
      ...(includePrivate ? { prompt: e.prompt, answer: e.answer, preview: e.preview, comment: e.comment ?? '' } : {}) })) }, null, 2), 'application/json');
  const exportCsv = () => {
    const columns = ['runId','comparisonId','mode','model','outcome','error','durationMs','inputTokens','outputTokens','cachedInputTokens','reasoningTokens','providerRequests','preflightRequests','estimatedCostUsd','usageComplete','previewCount','schemaBytes','schemaTokensEstimate','rating'];
    const cell = (v: unknown) => '"' + String(v ?? '').replace(/"/g,'""') + '"';
    download('code-mode-results.csv', '\uFEFF' + [columns.join(','), ...entries.map(e => columns.map(c => cell(c === 'rating' ? e.rating : c === 'schemaBytes' || c === 'schemaTokensEstimate' ? e.report.rounds[0]?.[c] : e.report[c])).join(','))].join('\r\n'), 'text/csv;charset=utf-8');
  };
  const latest = entries[0];
  const pair = latest ? entries.filter(e => e.report.comparisonId === latest.report.comparisonId) : [];
  const classic = pair.find(e => e.report.mode === 'classic')?.report, catalog = pair.find(e => e.report.mode === 'catalog')?.report;
  const delta = (a: number,b: number) => a ? ((a-b)/a*100).toFixed(1)+'%' : '—';
  return <main className="code-lab">
    <header><a href="/">← Планировыч</a><span>EXPERIMENT / PR 1</span></header>
    <h1>Code Mode Lab</h1>
    <p>Реальные задачи и заметки аккаунта. Изменения только предварительные. Исполнение кода появится во втором PR.</p>
    {error && <div role="alert" className="lab-error">{error}</div>}
    {!status ? <section>Доступ предоставляется только разрешённым аккаунтам. Войдите в Планировыч и проверьте настройки лаборатории.</section> : <>
      <section><h2>Параметры теста</h2>
      <p>Доступный тестовый бюджет: {usd(status.budget.dailyUsd - status.budget.dailyUsedEstimateUsd)} из {usd(status.budget.dailyUsd)} в сутки; до {usd(status.budget.perRunUsd)} на запуск. Оценка в пределах процесса сервера. Обычные кредиты не списываются.</p>
      <div className="lab-fields">
      <label>Модель<select value={model} disabled={busy} onChange={e=>setModel(e.target.value)}><option value="gpt-6-luna">Luna</option><option value="gpt-6.1-terra">Terra</option><option value="gpt-6.1-sol">Sol</option></select></label>
      <label>Архитектура<select value={mode} disabled={busy} onChange={e=>setMode(e.target.value as Mode|'both')}><option value="both">Сравнить оба</option><option value="classic">Function Calling (полные схемы)</option><option value="catalog">Компактный каталог (lazy discovery)</option></select></label></div>
      <label>Сценарий<select disabled={busy} value="" onChange={e=>setPrompt(e.target.value)}><option value="">Выбрать готовый запрос</option>{presets.map(p=><option key={p}>{p}</option>)}</select></label>
      <textarea aria-label="Запрос" value={prompt} maxLength={12000} disabled={busy} onChange={e=>setPrompt(e.target.value)} rows={5}/>
      <p>Сравнение выполняется последовательно, на живой базе, без общей истории; порядок чередуется. Не изменяйте задачи между запусками. Полный каталог соответствует штатному набору схем, но неподдерживаемые инструменты заблокированы в обоих режимах.</p>
      <button disabled={busy || !prompt.trim() || !status.configured} onClick={()=>void run()}>{busy?'Выполняется тест…':'Запустить тест'}</button>
      <details><summary>Доступные инструменты ({Object.keys(status.catalog).length})</summary>{Object.entries(status.catalog).map(([n,d])=><p key={n}><code>{n}</code> — {d}</p>)}</details></section>
      {classic && catalog && <section><h2>Последняя пара</h2><p>{classic.outcome === 'ok' && catalog.outcome === 'ok' && classic.usageComplete && catalog.usageComplete ? 'Снижение: время '+delta(classic.durationMs,catalog.durationMs)+', токены '+delta(classic.inputTokens+classic.outputTokens,catalog.inputTokens+catalog.outputTokens)+', стоимость '+delta(classic.estimatedCostUsd,catalog.estimatedCostUsd) : 'Один из запусков завершился ошибкой или неполным учётом. Сравнение экономии недостоверно.'}</p></section>}
      <section><h2>История сессии · {entries.length}</h2><div className="lab-actions"><button disabled={!entries.length} onClick={exportJson}>Скачать JSON для разработчика</button><button disabled={!entries.length} onClick={exportCsv}>Скачать CSV</button><button disabled={busy || !entries.length} onClick={()=>setEntries([])}>Очистить</button></div>
      <label className="lab-check"><input type="checkbox" checked={includePrivate} onChange={e=>setIncludePrivate(e.target.checked)}/> Включить в JSON личный запрос, ответы, предложения и комментарии</label><p>По умолчанию экспортируются только технические показатели. История хранится в памяти вкладки до перезагрузки.</p>
      <div className="lab-results">{entries.map(e=>{const r=e.report;return <article key={r.runId}><h3>{r.mode==='classic'?'Function Calling':'Компактный каталог'} · {r.model}</h3>
      <small>{r.runId} · {r.outcome}{r.error?' · '+r.error:''}</small><p>{e.prompt}</p>
      <div className="lab-metrics">{Object.entries({'Время':(r.durationMs/1000).toFixed(2)+' с','Вход / выход':fmt(r.inputTokens)+' / '+fmt(r.outputTokens),'Кеш / reasoning':fmt(r.cachedInputTokens)+' / '+fmt(r.reasoningTokens),'Раунды / preflight':r.providerRequests+' / '+r.preflightRequests,'Стоимость (оценка)':usd(r.estimatedCostUsd),'Схема, 1-й раунд':(r.rounds[0]?.schemaTokensEstimate ?? '—')+' ток. / '+(r.rounds[0]?.schemaBytes ?? 0)+' B','Предложения':r.previewCount,'Учёт':r.usageComplete?'Полный':'Неполный'}).map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>
      <pre className="lab-answer">{e.answer || 'Нет ответа'}</pre>
      <details><summary>Предварительные изменения ({r.previewCount})</summary><pre>{JSON.stringify(e.preview,null,2)}</pre></details>
      <details><summary>Раунды и вызовы инструментов</summary><pre>{JSON.stringify({rounds:r.rounds,tools:r.tools},null,2)}</pre></details>
      <label>Оценка<select value={e.rating??''} onChange={x=>rate(r.runId,{rating:x.target.value})}><option value="">Не оценено</option><option value="correct">Корректно</option><option value="partial">Частично</option><option value="incorrect">Некорректно</option></select></label>
      <textarea aria-label="Комментарий к результату" placeholder="Что сработало неправильно?" value={e.comment??''} onChange={x=>rate(r.runId,{comment:x.target.value})}/></article>})}</div>
      </section>
    </>}
  </main>;
}
