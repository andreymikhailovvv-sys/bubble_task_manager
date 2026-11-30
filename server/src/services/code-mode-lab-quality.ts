import { createHmac, randomBytes } from 'node:crypto';
import type { LabSnapshot } from './code-mode-lab-snapshot.js';
import { selectLabTasks } from './code-mode-lab-compact.js';

const keys=new WeakMap<LabSnapshot,Buffer>();
function digest(s:LabSnapshot,value:unknown){
  let key=keys.get(s);if(!key){key=randomBytes(32);keys.set(s,key);}
  return createHmac('sha256',key).update(JSON.stringify(value)).digest('hex');
}
function canonical(v:unknown):unknown{
  if(Array.isArray(v))return v.map(canonical);
  if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)]));
  return v;
}
/** Only very clear broad requests get a reference set. Other requests are
 * intentionally unscored rather than assuming the user's intent from keywords.
 * The reference is advisory, never an authorization or mutation trigger. */
export function broadOverdueIntent(prompt:string){
  const q=prompt.toLocaleLowerCase('ru-RU').replace(/ё/g,'е').trim();
  return /^(?:пожалуйста[, ]+)?(?:перенеси|перенести|перенесите|перенос всех)\s+(?:мне\s+)?все\s+просроченные\s+(?:обычные\s+)?задачи\s+на\s+(?:завтра|сегодня|\d{4}-\d{2}-\d{2})(?:[.! ]*(?:события и напоминания не переноси|без событий и напоминаний|сохрани время|с сохранением времени))*[.! ]*$/.test(q);
}
export function assessLabPreview(snapshot:LabSnapshot,prompt:string,preview:unknown[]){
  const rows=preview.filter((v):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v));
  const targets=rows.flatMap(a=>{const id=a.itemId??a.habitId??a.id??a.targetId;return typeof id==='string'?[digest(snapshot,[a.operation,id])]:[];}).sort();
  const actionFingerprints=rows.map(a=>{
    const normalized=Object.fromEntries(Object.entries(a).filter(([,v])=>v!==null&&v!==undefined));
    if(typeof normalized.dueDate==='string'&&Number.isFinite(Date.parse(normalized.dueDate)))normalized.dueDate=new Date(normalized.dueDate).toISOString();
    return digest(snapshot,canonical(normalized));
  }).sort();
  const reference=broadOverdueIntent(prompt)?selectLabTasks(snapshot,{day:'overdue',types:['TASK']}):null;
  const actual=new Set(rows.filter(a=>a.operation==='reschedule'&&typeof a.itemId==='string').map(a=>a.itemId as string));
  const expected=reference?new Set(reference.map(t=>t.id)):null;
  const missing=reference?.filter(t=>!actual.has(t.id))??[];
  const extra=expected?[...actual].filter(id=>!expected.has(id)):[];
  return {reference:expected?'all_overdue_ordinary_tasks':'not_inferred',expectedCount:expected?.size??null,
    matchedCount:expected?expected.size-missing.length:null,missingCount:expected?missing.length:null,
    extraCount:expected?extra.length:null,needsReview:!!expected&&(missing.length>0||extra.length>0),
    targetFingerprints:[...new Set(targets)],actionFingerprints,
    // These are private and must not enter the default report or server log.
    missing:missing.map(t=>({id:t.id,title:t.title,dueDate:t.dueDate?.toISOString()??null})),extra};
}
export function labHybridRoute(prompt:string):'optimized'|'code'{
  const q=prompt.toLocaleLowerCase('ru-RU');
  // Semantic ambiguity is handled by the model's normal tools, not by a
  // second paid classification request. Code is reserved for computation.
  if(/(?:сгруппируй|агрегируй|посчитай|рассчитай|вычисли|сравни|распредели|проанализируй).*(?:по сектор|по дн|по недел|по категор|сумм|процент|статистик|нагрузк|задач|операци|привыч)/s.test(q)
      && !/(?:почт|письм|telegram|телеграм|файл|word|excel|интернет|веб)/.test(q))return 'code';
  return 'optimized';
}
