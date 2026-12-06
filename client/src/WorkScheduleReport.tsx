import {useEffect,useState} from 'react';
import {BarChart3,Download,Printer,RefreshCw} from 'lucide-react';
import {api,type WorkConfiguration,type WorkWorkspace,type WorkScheduleGuide,type WorkReportFilters,type WorkScheduleReport as ReportData,type WorkReportDimension,type WorkReportMetrics} from './lib/api';
import WorkCreateDialog from './WorkCreateDialog';
import {guideChoices} from './lib/workGuideDirectory';
import {dictionaryItems} from './WorkScheduleEditor';
import {calendarDate} from './lib/workScheduleCalendar';

const dimensions:Record<WorkReportDimension,string>={day:'По дням',venue:'Площадки',type:'Виды экскурсий',payment:'Оплата',guide:'Экскурсоводы'};
const columns=['Группа','Запланировано','Проведено','Отменено','Перенесено','План, чел.','Факт, чел.','С планом','С фактом'];
const values=(m:WorkReportMetrics)=>[m.scheduled,m.held,m.cancelled,m.moved,m.plannedParticipants,m.actualParticipants,m.plannedKnown,m.actualKnown];
const number=(n:number)=>n.toLocaleString('ru-RU');
const caveat='План: запланированные и проведённые экскурсии; факт: только проведённые с указанным количеством. Черновики и служебные записи исключены. Переносы и отмены не включены в посещаемость. У одного мероприятия может быть несколько экскурсоводов, поэтому суммы по ним могут повторяться. Суммы денежных поступлений не рассчитываются.';
function printReport(report:ReportData){
 const win=window.open('','_blank');if(!win)throw Error('Разрешите открытие окна печати.');
 win.opener=null;
 const doc=win.document;doc.title='Отчёт по экскурсиям';
 doc.documentElement.lang='ru';
 const style=doc.createElement('style');style.textContent='@page{size:A4 landscape;margin:12mm}body{font-family:Arial,sans-serif;color:#25232b;margin:24px;font-size:12px}h1{font-size:23px}h2{font-size:15px;margin-top:24px}table{border-collapse:collapse;width:100%;margin-bottom:20px}th,td{border:1px solid #d5d3dc;padding:6px;text-align:right}th{background:#ede9f4}th:first-child,td:first-child{text-align:left}thead{display:table-header-group}tr{break-inside:avoid}button{padding:10px 15px}@media print{button{display:none}body{margin:0}}';doc.head.append(style);
 const add=(tag:string,text:string)=>{const el=doc.createElement(tag);el.textContent=text;doc.body.append(el);return el;};
 add('h1','Планировыч.Work · Отчёт по экскурсиям');add('p',report.from+' — '+report.to+' · '+report.filtersLabel+' · МСК');add('p',caveat);
 const button=doc.createElement('button');button.textContent='Печать / Сохранить как PDF';button.onclick=()=>win.print();doc.body.append(button);
 const table=(title:string,rows:Array<{label:string;metrics:WorkReportMetrics}>)=>{add('h2',title);const t=doc.createElement('table'),h=t.createTHead().insertRow();for(const c of columns){const th=doc.createElement('th');th.textContent=c;h.append(th);}const body=t.createTBody();for(const row of rows){const tr=body.insertRow();for(const val of [row.label,...values(row.metrics).map(number)])tr.insertCell().textContent=val;}doc.body.append(t);};
 table('Итоги',[{label:'Всего',metrics:report.totals}]);for(const d of Object.keys(dimensions) as WorkReportDimension[])table(dimensions[d],report.groups[d].map(r=>({label:r.label,metrics:r})));
}
export default function WorkScheduleReport({organizationId,workspace,configuration,guides=[],initialDay,initialVenue,onClose}:{organizationId:string;guides?:WorkScheduleGuide[];workspace:WorkWorkspace;configuration:WorkConfiguration;initialDay:string;initialVenue:string;onClose:()=>void}){
 const [filters,setFilters]=useState<WorkReportFilters>(()=>({from:initialDay.slice(0,7)+'-01',to:initialDay,venueItemId:initialVenue}));
 const [applied,setApplied]=useState<WorkReportFilters|null>(null),[report,setReport]=useState<ReportData|null>(null),[dimension,setDimension]=useState<WorkReportDimension>('day');
 const [busy,setBusy]=useState(false),[exporting,setExporting]=useState(false),[error,setError]=useState(''),[revision,setRevision]=useState(0);
 useEffect(()=>{let live=true;if(!applied)return;setBusy(true);setError('');setReport(null);void api.getWorkScheduleReport(organizationId,applied).then(r=>{if(live)setReport(r);}).catch(e=>{if(live)setError(e instanceof Error?e.message:'Не удалось сформировать отчёт');}).finally(()=>{if(live)setBusy(false);});return()=>{live=false;};},[organizationId,applied,revision]);
 const dirty=!applied||JSON.stringify(applied)!==JSON.stringify(filters);
 const excel=async()=>{if(!applied||!report||exporting)return;setExporting(true);setError('');try{const res=await fetch(api.getWorkScheduleReportExcelUrl(organizationId,applied),{credentials:'include',cache:'no-store'});if(!res.ok){const payload=await res.json().catch(()=>({}));throw Error(payload.error||'Не удалось скачать Excel');}const url=URL.createObjectURL(await res.blob());const link=document.createElement('a');link.href=url;link.download='work-schedule-report-'+report.from+'-'+report.to+'.xlsx';document.body.append(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setError(e instanceof Error?e.message:'Ошибка экспорта');}finally{setExporting(false);}};
 return <WorkCreateDialog title="Отчёты и аналитика" busy={exporting} error={error} onClose={onClose}>
 <div className="work-schedule-form work-report"><form className="work-schedule-form" onSubmit={e=>{e.preventDefault();setApplied({...filters});setRevision(v=>v+1);}}>
 <div className="work-schedule-fields-2"><label className="work-schedule-field"><span>С даты</span><input type="date" required value={filters.from} max={filters.to} onChange={e=>setFilters({...filters,from:e.target.value})}/></label><label className="work-schedule-field"><span>По дату включительно</span><input type="date" required min={filters.from} value={filters.to} onChange={e=>setFilters({...filters,to:e.target.value})}/></label>
 {([['venueItemId','Площадка','venues'],['typeItemId','Вид экскурсии','excursion_types'],['paymentItemId','Способ оплаты','payment_types']] as const).map(([key,label,code])=><label className="work-schedule-field" key={key}><span>{label}</span><select value={filters[key]??''} onChange={e=>setFilters({...filters,[key]:e.target.value})}><option value="">Все</option>{dictionaryItems(configuration,code).map(i=><option key={i.id} value={i.id}>{i.label}</option>)}</select></label>)}
 <label className="work-schedule-field"><span>Экскурсовод</span><select value={filters.guide??''} onChange={e=>setFilters({...filters,guide:e.target.value})}><option value="">Все</option>{guideChoices(guides,workspace.members).map(g=><option key={g.id} value={g.id}>{g.label}</option>)}</select></label></div>
 <div className="work-schedule-editor-actions"><button type="button" className="work-schedule-secondary" onClick={()=>{const today=calendarDate(new Date());setFilters({from:today.slice(0,7)+'-01',to:today});}}>Текущий месяц</button><button type="submit" className="work-create-button" disabled={busy}><RefreshCw size={15}/> Сформировать</button></div></form>
 {busy?<p role="status">Формируем отчёт…</p>:report?<><p className="work-report-subtitle">{report.from} — {report.to} · {report.filtersLabel}{dirty?' · фильтры изменены, сформируйте заново':''}</p>
 <div className="work-report-metrics">{([['Запланировано',report.totals.scheduled],['Проведено',report.totals.held],['Отменено',report.totals.cancelled],['Перенесено',report.totals.moved],['Участники (план)',report.totals.plannedKnown?report.totals.plannedParticipants:null],['Участники (факт)',report.totals.actualKnown?report.totals.actualParticipants:null]] as const).map(([label,n])=><div key={label}><span>{label}</span><strong>{n===null?'—':number(n)}</strong></div>)}</div>
 <div className="work-report-coverage">Количество известно: план {report.totals.plannedKnown} из {report.totals.scheduled+report.totals.held}; факт {report.totals.actualKnown} из {report.totals.held} проведённых.</div>
 <div className="work-schedule-segment work-report-segment">{(Object.keys(dimensions) as WorkReportDimension[]).map(d=><button type="button" key={d} aria-pressed={dimension===d} onClick={()=>setDimension(d)}>{dimensions[d]}</button>)}</div>
 <div className="work-report-table-wrap"><table className="work-report-table"><thead><tr>{columns.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{report.groups[dimension].map(r=><tr key={r.key}><th>{r.label}</th>{values(r).map((v,i)=><td key={i}>{number(v)}</td>)}</tr>)}</tbody></table>{!report.groups[dimension].length&&<p>Нет записей за период.</p>}</div>
 <p className="work-report-coverage">{caveat}</p>
 <div className="work-schedule-editor-actions"><button type="button" className="work-schedule-secondary" disabled={dirty||exporting} onClick={()=>void excel()}><Download size={15}/> Excel (.xlsx)</button><button type="button" className="work-schedule-secondary" disabled={dirty} onClick={()=>{try{printReport(report);}catch(e){setError(e instanceof Error?e.message:'Ошибка печати');}}}><Printer size={15}/> PDF / печать</button></div>
 </>:<p className="work-report-coverage"><BarChart3 size={15}/> Выберите период и сформируйте отчёт.</p>}</div>
 </WorkCreateDialog>;
}
