import { useEffect, useRef, useState } from 'react';
import './CodeModeLabPage.css';
import { labPresetGroups,labPresets,coreRegressionPrompts,type LabPreset } from './code-mode-lab-presets';
type Mode = 'classic' | 'catalog' | 'optimized' | 'code' | 'hybrid';
type Selection=Mode|'both'|'classic-code'|'classic-hybrid'|'all';
const modes:Mode[]=['classic','catalog','optimized','code','hybrid'];
const labels:Record<Mode,string>={classic:'Function Calling',catalog:'Компактный каталог',optimized:'Оптимизированный Function Calling',code:'Code Mode',hybrid:'Hybrid'};
type Quality = {reference:string;expectedCount:number|null;matchedCount:number|null;missingCount:number|null;extraCount:number|null;needsReview:boolean;targetFingerprints:string[];actionFingerprints:string[]};
type Report = {
  quality?:Quality|null;effectiveMode?:Mode;reviewAttempted?:boolean;redundantDiscoveries?:number;finalSchemaRetained?:boolean;
  runId: string; mode: Mode; model: string; outcome: string; error: string | null; durationMs: number;
  inputTokens: number; outputTokens: number; cachedInputTokens: number; reasoningTokens: number;
  providerRequests: number; preflightRequests: number; estimatedCostUsd: number; usageComplete: boolean; previewCount: number;
  snapshotId?:string|null;snapshotMs?:number;snapshotCounts?:Record<string,number>|null;functionalStatus?:string;toolErrors?:number;
  duplicateActions?:number;previewTypes?:Record<string,number>;providerDurationMs?:number;preflightDurationMs?:number;toolDurationMs?:number;
  rounds: Array<{ schemaBytes: number; schemaTokensEstimate?: number; [k: string]: unknown }>;
  tools: Array<{ name: string; status: string; durationMs: number; resultBytes: number; argumentBytes?:number;nested?:boolean }>;
  [k: string]: unknown;
};
type Run = { report: Report; answer: string; preview: unknown[];privateTrace?:unknown[];privateQuality?:unknown;webSources?:{title:string;url:string}[];webCitations?:unknown[] };
type Entry = Run & { prompt: string; rating?: string; comment?: string };
type Status = { phase:number;codeExecution:boolean;budget: { perRunUsd: number; dailyUsd: number; dailyUsedEstimateUsd: number }; configured: boolean; catalog: Record<string,string> };
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch('/api/code-mode/' + path, { credentials: 'same-origin', cache: 'no-store', ...init });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'HTTP ' + res.status);
  return json as T;
}
const fmt = (n: number) => n.toLocaleString('ru-RU');
const usd = (n: number) => '$' + n.toFixed(5);
const elapsed=(r:Report)=>Math.max(0,r.durationMs-(r.snapshotMs??0));
const secs=(ms:number)=>(ms/1000).toFixed(2)+' с';
const delta=(base:number,value:number)=>base?((value/base-1)*100>0?'+':'')+((value/base-1)*100).toFixed(1)+'%':'—';
const statuses:Record<string,string>={technical_error:'Техническая ошибка',review_tool_errors:'Проверьте ошибки инструментов',preview_ready:'Предложения подготовлены',review_no_preview:'Нет предложений — нужна проверка',review_answer:'Ответ требует оценки',review_coverage:'Расхождение выборки — проверить'};
const chosenModes=(selection:Selection):Mode[]=>selection==='all'?[...modes]:selection==='both'?['classic','catalog']:selection==='classic-code'?['classic','code']:selection==='classic-hybrid'?['classic','hybrid']:[selection];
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
  const [mode, setMode] = useState<Selection>('all');
  const [prompt, setPrompt] = useState(labPresets[2].prompt);
  const [batch,setBatch]=useState(false);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [includePrivate, setIncludePrivate] = useState(false);
  const [includeExtras,setIncludeExtras]=useState(false);
  const [includeWeb,setIncludeWeb]=useState(false);
  const addPreset=(p:LabPreset)=>{setPrompt(v=>batch&&v.trim()?v.trimEnd()+'\n'+p.prompt:p.prompt);};
  const [progress,setProgress]=useState('');
  const stop=useRef(false),rotation=useRef(0),running=useRef(false);
  const reload = async () => { try { setStatus(await request<Status>('status')); } catch (e) { setError(e instanceof Error ? e.message : 'Ошибка доступа'); } };
  useEffect(() => { void reload(); }, []);
  const prompts=(batch?prompt.split(/\r?\n/):[prompt]).map(p=>p.trim()).filter(Boolean);
  const selectedModes=chosenModes(mode);
  const planned=prompts.length*selectedModes.length;
  const requiredWeb=prompts.some(p=>labPresets.some(x=>x.prompt===p&&x.web));
  const requiredExtras=prompts.some(p=>labPresets.some(x=>x.prompt===p&&x.extras));
  const valid=prompts.length>0&&prompts.length<=20&&prompts.every(p=>p.length<=12000);
  const run = async () => {
    if(running.current||!valid||!status?.configured)return;
    running.current=true;stop.current=false;setBusy(true);setError('');setProgress('');
    let done=0;
    const timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Moscow';
    try {
      for (let p=0;p<prompts.length&&!stop.current;p++) {
        const comparisonId=crypto.randomUUID(),base=[...selectedModes];
        const offset=rotation.current++%base.length;
        const order=[...base.slice(offset),...base.slice(0,offset)];
        for(const selected of order){
          if(stop.current)break;
          setProgress('Запрос '+(p+1)+'/'+prompts.length+' · '+labels[selected]+' · '+done+'/'+planned+' готово');
          const result = await request<Run>('run', { method: 'POST', headers: { 'Content-Type':'application/json' },
            body: JSON.stringify({ prompt:prompts[p], mode: selected, model, comparisonId, timeZone,includeExtras,includeWeb }) });
          setEntries(previous => [{ ...result, prompt:prompts[p] }, ...previous]);done++;
          setProgress(done+'/'+planned+' готово');
          if(result.report.error==='LAB_BUDGET_EXHAUSTED')throw new Error('Бюджет запуска исчерпан; готовые результаты сохранены. Проверьте лимит лаборатории.');
        }
      }
      setProgress((stop.current?'Остановлено: ':'Завершено: ')+done+'/'+planned);
    } catch (e) { setError(e instanceof Error ? e.message : 'Ошибка запроса');setProgress(done+'/'+planned+' готово; результаты доступны для экспорта'); }
    finally { running.current=false;setBusy(false); await reload(); }
  };
  const rate = (id: string, patch: Partial<Pick<Entry,'rating'|'comment'>>) => setEntries(previous => previous.map(e => e.report.runId === id ? { ...e, ...patch } : e));
  const exportJson = () => download('code-mode-diagnostics.json', JSON.stringify({ version: 4, exportedAt: new Date().toISOString(),
    includesPrivateContent: includePrivate, runs: entries.map(e => ({ report: e.report, rating: e.rating ?? null,
      ...(includePrivate ? { prompt: e.prompt, answer: e.answer, preview: e.preview, comment: e.comment ?? '', privateTrace:e.privateTrace??[],privateQuality:e.privateQuality??null,webSources:e.webSources??[],webCitations:e.webCitations??[] } : {}) })) }, null, 2), 'application/json');
  const exportCsv = () => {
    const columns = ['runId','comparisonId','snapshotId','mode','model','outcome','functionalStatus','error','durationMs','snapshotMs','providerDurationMs','preflightDurationMs','toolDurationMs','inputTokens','outputTokens','cachedInputTokens','reasoningTokens','providerRequests','preflightRequests','estimatedCostUsd','usageComplete','previewCount','toolErrors','duplicateActions','effectiveMode','reviewAttempted','redundantDiscoveries','finalSchemaRetained','extrasEnabled','webEnabled','webSearchCalls','webSearchCostUsd','webSourceCount','schemaBytes','schemaTokensEstimate','rating'];
    const cell = (v: unknown) => '"' + String(v ?? '').replace(/"/g,'""') + '"';
    download('code-mode-results.csv', '\uFEFF' + [columns.join(','), ...entries.map(e => columns.map(c => cell(c === 'rating' ? e.rating : c === 'schemaBytes' || c === 'schemaTokensEstimate' ? e.report.rounds[0]?.[c] : e.report[c])).join(','))].join('\r\n'), 'text/csv;charset=utf-8');
  };
  const latest = entries[0];
  const pair = latest ? entries.filter(e => e.report.comparisonId === latest.report.comparisonId) : [];
  const classic = pair.find(e => e.report.mode === 'classic')?.report;
  const match=(a:string[],b:string[])=>{const left=new Set(a),right=new Set(b);return {common:[...left].filter(x=>right.has(x)).length,onlyClassic:[...left].filter(x=>!right.has(x)).length,onlyMode:[...right].filter(x=>!left.has(x)).length};};
  const comparable=(r:Report)=>!!classic&&classic.snapshotId===r.snapshotId&&!!r.snapshotId&&classic.outcome==='ok'&&r.outcome==='ok'&&classic.usageComplete&&r.usageComplete;
  return <main className="code-lab">
    <header><a href="/">← Планировыч</a><span>EXPERIMENT / PR 4</span></header>
    <h1>Code Mode Lab</h1>
    <p>Пять режимов на одном снимке реальных данных аккаунта. Изменения только предварительные, ни один режим не сохраняет их в Планировыче.</p>
    {error && <div role="alert" className="lab-error">{error}</div>}
    {!status ? <section>Доступ предоставляется только разрешённым аккаунтам. Войдите в Планировыч и проверьте настройки лаборатории.</section> : <>
      <section><h2>Параметры теста</h2>
      <p>Доступный тестовый бюджет: {usd(Math.max(0,status.budget.dailyUsd - status.budget.dailyUsedEstimateUsd))} из {usd(status.budget.dailyUsd)} в сутки; до {usd(status.budget.perRunUsd)} на запуск. Оценка в пределах процесса сервера. Обычные кредиты не списываются.</p>
      {status.phase<4&&<div className="lab-error">Сервер ещё не обновлён до PR 4.</div>}
      <div className="lab-fields">
      <label>Модель<select value={model} disabled={busy} onChange={e=>setModel(e.target.value)}><option value="gpt-6-luna">Luna</option><option value="gpt-6.1-terra">Terra</option><option value="gpt-6.1-sol">Sol</option></select></label>
      <label>Архитектура<select value={mode} disabled={busy} onChange={e=>setMode(e.target.value as Selection)}>
        <option value="all">Сравнить все пять</option><option value="classic-code">Function Calling / Code Mode</option><option value="classic-hybrid">Function Calling / Hybrid</option><option value="both">Function Calling / каталог</option>
        {modes.map(m=><option key={m} value={m}>{labels[m]}</option>)}
      </select></label></div>
      <label className="lab-check"><input type="checkbox" checked={includeExtras} disabled={busy} onChange={e=>setIncludeExtras(e.target.checked)}/> Подключить к тесту Экономыч, сохранённые сводки почты и Telegram, метаданные файлов и создание Word/Excel</label>
      {includeExtras&&<p>Только снимок и предварительные предложения. Никаких отправок, чтения живой переписки, изменений финансов или сохранения файлов. Включайте только для сценариев интеграций.</p>}
      <label className="lab-check"><input type="checkbox" checked={includeWeb} disabled={busy} onChange={e=>setIncludeWeb(e.target.checked)}/> Разрешить реальный поиск в интернете (платные вызовы API; не использовать личные данные в поисковых запросах)</label>
      {includeWeb&&<p>Веб-поиск доступен всем режимам. Источники и стоимость входят в диагностику. Внешние результаты могут различаться между запусками.</p>}
      <label className="lab-check"><input type="checkbox" checked={batch} disabled={busy} onChange={e=>setBatch(e.target.checked)}/> Пакетный запуск (один запрос на строку, до 20)</label>
      <label>Готовые сценарии ({labPresets.length})<select disabled={busy} value="" onChange={e=>{const p=labPresets.find(x=>x.prompt===e.target.value);if(p)addPreset(p);}}><option value="">Выбрать готовый запрос</option>{labPresetGroups.map(g=><optgroup key={g.label} label={g.label}>{g.items.map(p=><option key={p.prompt} value={p.prompt}>{p.web?'🌐 ':''}{p.extras?'↗ ':''}{p.prompt}</option>)}</optgroup>)}</select></label>
      <div className="lab-actions"><button disabled={busy} onClick={()=>{setBatch(true);setPrompt(coreRegressionPrompts.map(p=>p.prompt).join('\n'));}}>Загрузить пакет проверки качества (7)</button><button disabled={busy} onClick={()=>{setBatch(true);setPrompt(labPresetGroups[4].items.map(p=>p.prompt).join('\n'));}}>Пакет веб-поиска (7)</button></div>
      <p>🌐 — требуется разрешить веб-поиск; ↗ — включить дополнительные модули. Пакеты заменяют текст запроса, не меняют разрешения и не запускают тест автоматически.</p>
      <textarea aria-label="Запрос" value={prompt} maxLength={batch?240000:12000} disabled={busy} onChange={e=>setPrompt(e.target.value)} rows={batch?9:5}/>
      <p>Запуски: {planned}. Верхняя оценка бюджета по лимиту на запуск: {usd(planned*status.budget.perRunUsd)} (не прогноз фактических расходов). Порядок режимов циклически меняется. На каждый запрос создаётся один снимок; историей чата режимы не обмениваются.</p>
      {requiredWeb&&!includeWeb&&<p className="lab-error">В выбранных сценариях требуется веб-поиск. Включите его отдельной галочкой для полноценного теста.</p>}
      {requiredExtras&&!includeExtras&&<p className="lab-error">В выбранных сценариях нужны дополнительные модули. Включите их отдельной галочкой для полноценного теста.</p>}
      {!valid&&<p className="lab-error">Введите 1–20 запросов, каждый до 12 000 символов.</p>}
      <div className="lab-actions"><button disabled={busy || !valid || !status.configured || status.phase<4} onClick={()=>void run()}>{busy?'Выполняется тест…':'Запустить тест'}</button>
      {busy&&<button onClick={()=>{stop.current=true;setProgress('Остановка после текущего запуска…');}}>Остановить после текущего</button>}</div>
      {progress&&<p role="status">{progress}</p>}
      <details><summary>Доступные базовые инструменты ({Object.keys(status.catalog).length})</summary>{Object.entries(status.catalog).map(([n,d])=><p key={n}><code>{n}</code> — {d}</p>)}</details></section>
      {!!pair.length&&<section><h2>Последнее сравнение</h2>
      <p>{latest.prompt}</p>
      <p>Время без получения снимка; проценты относительно Function Calling. Совпадение целей и параметров не означает, что Classic прав. Охват рассчитывается только для однозначной просьбы перенести все просроченные обычные задачи. Расхождение не отменяет результат.</p>
      {new Set(pair.map(e=>e.report.snapshotId)).size>1&&<div className="lab-error">Снимки различаются. Сравнение недостоверно.</div>}
      <div className="lab-table"><table><thead><tr><th>Режим</th><th>Время</th><th>Токены</th><th>Стоимость</th><th>Раунды</th><th>Предложения / ошибки</th><th>Совпадение с Classic</th></tr></thead><tbody>
      {[...pair].sort((a,b)=>modes.indexOf(a.report.mode)-modes.indexOf(b.report.mode)).map(e=>{const r=e.report,c=comparable(r)&&r.mode!=='classic'&&classic;return <tr key={r.runId}><td>{labels[r.mode]}<small>{statuses[r.functionalStatus??'']??r.outcome}</small></td>
        <td>{secs(elapsed(r))}{c&&<small>{delta(elapsed(c),elapsed(r))}</small>}</td>
        <td>{fmt(r.inputTokens+r.outputTokens)}{c&&<small>{delta(c.inputTokens+c.outputTokens,r.inputTokens+r.outputTokens)}</small>}</td>
        <td>{usd(r.estimatedCostUsd)}{c&&<small>{delta(c.estimatedCostUsd,r.estimatedCostUsd)}</small>}</td>
        <td>{r.providerRequests}</td><td>{r.previewCount} / {r.toolErrors??0}{r.quality?.expectedCount!=null&&<small>Охват: {r.quality.matchedCount}/{r.quality.expectedCount}; лишних: {r.quality.extraCount}</small>}</td><td>{c&&c.quality&&r.quality&&(c.previewCount>0||r.previewCount>0)?(()=>{const ids=match(c.quality.targetFingerprints,r.quality.targetFingerprints),actions=match(c.quality.actionFingerprints,r.quality.actionFingerprints);return <><small>Общие цели: {ids.common}; только Classic: {ids.onlyClassic}; только режим: {ids.onlyMode}</small><small>Совпавшие параметры: {actions.common}; только Classic: {actions.onlyClassic}; только режим: {actions.onlyMode}</small></>;})():'—'}</td></tr>;})}
      </tbody></table></div></section>}
      <section><h2>История сессии · {entries.length}</h2><div className="lab-actions"><button disabled={!entries.length} onClick={exportJson}>{includePrivate?'Скачать подробный JSON для разработчика':'Скачать технический JSON'}</button><button disabled={!entries.length} onClick={exportCsv}>Скачать CSV</button><button disabled={busy || !entries.length} onClick={()=>setEntries([])}>Очистить</button></div>
      <label className="lab-check"><input type="checkbox" checked={includePrivate} onChange={e=>setIncludePrivate(e.target.checked)}/> Включить в JSON личный запрос, ответы, предложения, код, аргументы/результаты инструментов и комментарии</label><p>По умолчанию экспортируются только технические показатели. При включении галочки проверьте личные данные перед отправкой. История хранится в памяти вкладки до перезагрузки.</p>
      <div className="lab-results">{entries.map(e=>{const r=e.report;return <article key={r.runId}><h3>{labels[r.mode]} · {r.model}</h3>
      <small>{r.runId} · {r.outcome}{r.error?' · '+r.error:''}</small><p className={r.toolErrors||r.outcome==='error'?'lab-error':''}>{statuses[r.functionalStatus??'']??r.outcome}</p><p>{e.prompt}</p>
      <div className="lab-metrics">{Object.entries({'Время всего / без снимка':secs(r.durationMs)+' / '+secs(elapsed(r)),'API / preflight':secs(r.providerDurationMs??0)+' / '+secs(r.preflightDurationMs??0),'Инструменты':secs(r.toolDurationMs??0),'Вход / выход':fmt(r.inputTokens)+' / '+fmt(r.outputTokens),'Кеш / reasoning':fmt(r.cachedInputTokens)+' / '+fmt(r.reasoningTokens),'Раунды / preflight':r.providerRequests+' / '+r.preflightRequests,'Стоимость (оценка)':usd(r.estimatedCostUsd),'Веб-поиск / стоимость':String(r.webSearchCalls??0)+' / '+usd(Number(r.webSearchCostUsd??0)),'Схема, 1-й раунд':(r.rounds[0]?.schemaTokensEstimate ?? '—')+' ток. / '+(r.rounds[0]?.schemaBytes ?? 0)+' B','Предложения / ошибки':r.previewCount+' / '+(r.toolErrors??0),'Учёт':r.usageComplete?'Полный':'Неполный'}).map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>
      <p>Снимок: {r.snapshotId??'—'}{r.snapshotCounts?' · '+Object.entries(r.snapshotCounts).map(([k,v])=>k+': '+v).join(', '):''}</p>
      {!!r.previewTypes&&<p>Типы предложений: {Object.entries(r.previewTypes).map(([k,v])=>k+': '+v).join(', ')||'—'}</p>}
      {r.effectiveMode&&r.mode==='hybrid'&&<p>Маршрут: {labels[r.effectiveMode]}</p>}
      {r.quality?.expectedCount!=null&&<p>Проверка охвата: {r.quality.matchedCount}/{r.quality.expectedCount}, пропущено {r.quality.missingCount}, вне выборки {r.quality.extraCount}. {r.reviewAttempted?'Была попытка уточнить результат.':''} Это рекомендация для проверки, а не блокировка.</p>}
      {!!e.privateQuality&&<details><summary>Объекты расхождения (личные данные)</summary><pre>{JSON.stringify(e.privateQuality,null,2)}</pre></details>}
      {!!e.webSources?.length&&<details><summary>Источники веб-поиска ({e.webSources.length})</summary>{e.webSources.map(s=><p key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a></p>)}</details>}
      <pre className="lab-answer">{e.answer || 'Нет ответа'}</pre>
      <details><summary>Предварительные изменения ({r.previewCount})</summary><pre>{JSON.stringify(e.preview,null,2)}</pre></details>
      <details><summary>Раунды и вызовы инструментов</summary><pre>{JSON.stringify({rounds:r.rounds,tools:r.tools},null,2)}</pre></details>
      <details><summary>Код и аргументы/результаты (личные данные)</summary><pre>{JSON.stringify(e.privateTrace??[],null,2)}</pre></details>
      <label>Оценка<select value={e.rating??''} onChange={x=>rate(r.runId,{rating:x.target.value})}><option value="">Не оценено</option><option value="correct">Корректно</option><option value="partial">Частично</option><option value="incorrect">Некорректно</option></select></label>
      <textarea aria-label="Комментарий к результату" placeholder="Что сработало неправильно?" value={e.comment??''} onChange={x=>rate(r.runId,{comment:x.target.value})}/></article>})}</div>
      </section>
    </>}
  </main>;
}
