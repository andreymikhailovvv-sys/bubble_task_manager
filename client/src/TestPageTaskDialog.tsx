import { TestPageTimelinePick } from './TestPageTimelinePick';
import { TestPageWindowPresence } from './TestPageWindowPresence';
import { useEffect, useState, type FormEvent } from 'react';
import { api } from './lib/api';
import { Download, BellRing, Check, Clock3, Loader2, Plus, Trash2, X, Pencil, FileText, FolderKanban, CalendarDays, Flag, Users, Sparkles, Repeat, CircleHelp } from 'lucide-react';
import type { Task, Sphere } from './lib/types';
import { TaskDescriptionInput } from './components/TaskDescriptionInput';
import { calendarInstant, calendarLocalValue } from './lib/testPageCalendar';
import { ExitWarning, type FocusWarning } from './TestPageFocusTimer';
import { TestPageDraftAttachments } from './TestPageFocusAttachments';
import { NotesEditor } from './components/NotesEditor';
import { buildManualRecurrence, defaultRecurrenceSlots, loadManualRecurrence, recurrenceWeekdays, type RecurrencePeriod, type RecurrenceSlot } from './lib/recurrenceSchedule';

type Props = {
  task?: Task;
  initialDueDate?: string;
  lockedSphereId?:string|null;
  parentTask?: Task;
  spheres: Sphere[];
  tasks?: Task[];
  timeZone: string;
  monitoringAllowed?:boolean;
  theme?:'light'|'dark';
  onClose: () => void;
  onSave: (payload: Partial<Task> & { collaborationScope?: 'me' | 'all' },files?:File[]) => Promise<void>;
  onDelete?: () => Promise<void>;
  onOpenCollaboration?:()=>void;
};
const levels = [1, 2, 3, 4, 5];
const reminders = [
  {value:'',label:'Без напоминания'}, {value:'0',label:'В момент срока'},
  {value:'5',label:'За 5 минут'}, {value:'15',label:'За 15 минут'},
  {value:'30',label:'За 30 минут'}, {value:'60',label:'За час'},
  {value:'180',label:'За 3 часа'}, {value:'1440',label:'За день'}
];
const periods: Array<{value:RecurrencePeriod;label:string}> = [
  {value:'DAILY',label:'Каждый день'},
  {value:'WEEKLY',label:'Каждую неделю'},
  {value:'MONTHLY',label:'Каждый месяц'}, {value:'YEARLY',label:'Каждый год'}
];
function localDate(value?:string|null) {
  if(!value)return '';
  const d=new Date(value);
  if(!Number.isFinite(d.getTime()))return '';
  const pad=(n:number)=>String(n).padStart(2,'0');
  return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes());
}
function toIso(value:string) {
  if(!value)return null;
  const date=new Date(value);
  if(!Number.isFinite(date.getTime()))throw new Error('Проверьте дату и время.');
  return date.toISOString();
}
export function TestPageTaskDialog({task,initialDueDate,parentTask,spheres,tasks,timeZone,onSave,onClose,onDelete,onOpenCollaboration,lockedSphereId,monitoringAllowed=false,theme='light'}:Props) {
  const isSubtask=Boolean(parentTask||task?.parentTaskId);
  const [title,setTitle]=useState(task?.title||'');
  const [description,setDescription]=useState(task?.description||'');
  const [notesOpen,setNotesOpen]=useState(false);
  const [draftFiles,setDraftFiles]=useState<File[]>([]);
  const [dueDate,setDueDate]=useState(task?.dueDate?calendarLocalValue(task.dueDate,timeZone):initialDueDate||'');
  const [importance,setImportance]=useState(task?.importance??3);
  const [sphereId,setSphereId]=useState(lockedSphereId!==undefined?lockedSphereId??'':task?.sphereId??parentTask?.sphereId??'');
  const [reminder,setReminder]=useState(!task?'0':task.notifyBeforeMinutes==null?'':String(task.notifyBeforeMinutes));
  const [monitoring,setMonitoring]=useState(Boolean(task?.aiMonitoringEnabled));
  const [monitorWarning,setMonitorWarning]=useState<FocusWarning|null>(null);
  const [monitorHelp,setMonitorHelp]=useState(false);
  useEffect(()=>{if(!monitorWarning)return;const timeout=window.setTimeout(()=>setMonitorWarning(null),3800);return()=>window.clearTimeout(timeout);},[monitorWarning]);
  const [recurring,setRecurring]=useState(Boolean(task?.isRecurring));
  const [recurrenceUntil,setRecurrenceUntil]=useState(localDate(task?.recurrenceUntil));
  const parsed=loadManualRecurrence(task?.recurrenceJson);
  const [period,setPeriod]=useState<RecurrencePeriod>(parsed?.period||'DAILY');
  const [slots,setSlots]=useState<RecurrenceSlot[]>(parsed?.slots||defaultRecurrenceSlots());
  const [ruleChanged,setRuleChanged]=useState(false);
  const [scope,setScope]=useState<'me'|'all'>('me');
  const [busy,setBusy]=useState(false);
  const [exportHelp,setExportHelp]=useState(false);
  const [exporting,setExporting]=useState(false);
  async function downloadTask() {
    if (!task || exporting) return;
    setExporting(true);
    setError('');
    try {
      const file = await api.exportTaskWord(task.id);
      const url = URL.createObjectURL(file);
      const anchor = document.createElement('a');
      anchor.download = (task.title.replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 70) || 'Задача') + '.docx';
      anchor.href = url;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось выгрузить задачу.');
    } finally {
      setExporting(false);
    }
  }
  const [error,setError]=useState('');

  const editSlot=(index:number,patch:Partial<RecurrenceSlot>)=>{
    setRuleChanged(true);
    setSlots(items=>items.map((item,i)=>i===index?{...item,...patch}:item));
  };
  const submit=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if(!title.trim()) {setError('Введите название.');return;}
    setBusy(true);setError('');
    try {
      // Only send fields that this dialog actually exposes. Hidden properties
      // (urgency, status, collaboration, location, AI notifications) survive.
      const payload:Partial<Task> & {collaborationScope?:'me'|'all'}={
        title:title.trim(), description,
        dueDate:dueDate?calendarInstant(dueDate,timeZone):null,
        importance,
        notifyBeforeMinutes:reminder===''?null:Number(reminder)
      };
      if(isSubtask){
        if(!task&&parentTask)payload.parentTaskId=parentTask.id;
      }else{
        payload.sphereId=sphereId||null;
        payload.aiMonitoringEnabled=monitoring;
        if(monitoring&&!task?.aiMonitoringEnabled)payload.aiMonitoringModel='gpt-6-luna';
        if(recurring){
          payload.isRecurring=true;
          if(ruleChanged||!task?.recurrenceJson){
            const rule=buildManualRecurrence(period,slots,timeZone);
            payload.recurrenceJson=rule.schedule;
            payload.recurrenceText=rule.summary;
            payload.recurrenceSummary=rule.summary;
          }
          payload.recurrenceUntil=toIso(recurrenceUntil);
          // A changed recurrence rule recomputes the next occurrence. An explicit date edit moves only the current occurrence.
          if(ruleChanged||!task?.isRecurring||!task?.recurrenceJson)payload.dueDate=null;
          else if(!dueDate)delete payload.dueDate;
          else if(task.dueDate&&dueDate===calendarLocalValue(task.dueDate,timeZone)){
            delete payload.dueDate;delete payload.isRecurring;
          }
        } else if(task?.isRecurring){
          Object.assign(payload,{isRecurring:false,recurrenceJson:null,recurrenceText:null,recurrenceSummary:null,recurrenceUntil:null});
        }
        if(task?.isCollaborative&&task.collaborationOwner)payload.collaborationScope=scope;
      }
      await onSave(payload,draftFiles);
    }catch(cause){
      setError(cause instanceof Error?cause.message:'Не удалось сохранить задачу.');
    }finally{setBusy(false);}
  };
  return <div className="tp-overlay tp-task-settings-overlay" onMouseDown={event=>{if(event.currentTarget===event.target)onClose();}}>
    <section className="tp-dialog tp-task-settings-dialog" role="dialog" aria-modal="true"
      aria-label={isSubtask?'Настройки подзадачи':'Настройки задачи'}>
      <header><div><span className="tp-eyebrow">{isSubtask?'ПОДЗАДАЧА':'ЗАДАЧА'}</span>
        <h2>{task?'Настроить '+(isSubtask?'подзадачу':'задачу'):isSubtask?'Новая подзадача':'Новая задача'}</h2>
        {isSubtask&&<p className="tp-settings-parent">{parentTask?.title||'Параметры подзадачи'}</p>}</div>
        <div className="tp-settings-header-actions">
          {task&&<button type="submit" form="tp-task-settings-form" className="tp-save-close" disabled={busy} title="Сохранить и закрыть" aria-label="Сохранить и закрыть"><Check size={19}/></button>}
          <button type="button" onClick={onClose} aria-label="Закрыть" disabled={busy}><X size={19}/></button>
        </div></header>
      <form id="tp-task-settings-form" className="tp-task-settings-form" onSubmit={event=>void submit(event)}>
        {error&&<p className="tp-alert" role="alert">{error}</p>}
        <div className="tp-task-settings-row"><label htmlFor="tp-task-name"><span className="tp-task-field-icon" style={{background:'var(--tp-edit)'}} aria-hidden="true"><Pencil size={15}/></span>Название</label>
          <input id="tp-task-name" value={title} maxLength={180} required autoFocus onChange={e=>setTitle(e.target.value)}
            placeholder={isSubtask?'Что нужно сделать?':'Название задачи'}/></div>
        <div className="tp-task-settings-row tp-task-description-row"><label><span className="tp-task-field-icon" style={{background:'#596578'}} aria-hidden="true"><FileText size={15}/></span>Описание</label>
          <TaskDescriptionInput className="tp-task-settings-description" value={description}
            onChange={setDescription} richInlineEditing enterCreatesLineBreak placeholder="Краткое описание или заметки к задаче…"/>
          <div className="tp-task-description-attachments"><button type="button" className="tp-description-notes-button" onClick={()=>setNotesOpen(true)}>Редактировать описание</button>{!task&&<TestPageDraftAttachments files={draftFiles} onChange={setDraftFiles} disabled={busy}/>} </div>
        </div>
        {!isSubtask&&<div className="tp-task-settings-row"><label htmlFor="tp-task-sphere"><span className="tp-task-field-icon" style={{background:'var(--tp-create)'}} aria-hidden="true"><FolderKanban size={15}/></span>Сектор</label>
          <select id="tp-task-sphere" className="tp-task-native-select" value={sphereId||''} disabled={lockedSphereId!==undefined}
            onChange={e=>setSphereId(e.target.value)}>
            <option value="">Без сектора</option>{spheres.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
          </select></div>}
        <div className="tp-task-settings-row"><label htmlFor="tp-task-due"><span className="tp-task-field-icon" style={{background:'var(--tp-edit)'}} aria-hidden="true"><CalendarDays size={15}/></span>Дата и время</label>
          <input id="tp-task-due" type="datetime-local" disabled={!isSubtask&&monitoring} value={dueDate}
            onChange={e=>setDueDate(e.target.value)}/><TestPageTimelinePick value={dueDate} timeZone={timeZone} tasks={tasks} spheres={spheres} excludeId={task?.id} disabled={busy||(!isSubtask&&monitoring)} onPick={setDueDate}/>{recurring&&!monitoring&&<small className="tp-recurrence-date-hint">Перенос ближайшего повторения; расписание сохраняется.</small>}</div>
        <div className="tp-task-settings-row"><label id="tp-task-importance-label"><span className="tp-task-field-icon" style={{background:'var(--tp-delete)'}} aria-hidden="true"><Flag size={15}/></span>Важность</label>
          <div id="tp-task-importance" className="tp-importance-buttons" role="group" aria-labelledby="tp-task-importance-label">
            {levels.map(i=><button key={i} type="button" data-level={i} aria-pressed={importance===i} aria-label={'Важность '+i+' из 5'} disabled={busy} onClick={()=>setImportance(i)}>{i}</button>)}
          </div></div>
        <div className="tp-task-settings-row"><label htmlFor="tp-task-reminder"><span className="tp-task-field-icon" style={{background:'var(--tp-feature)'}} aria-hidden="true"><BellRing size={15}/></span>Уведомление</label>
          <select id="tp-task-reminder" className="tp-task-native-select" value={reminder}
            onChange={e=>setReminder(e.target.value)}>
            {reminders.map(r=><option key={r.value} value={r.value}>{r.label}</option>)}
          </select></div>
        {!isSubtask&&<>
          {task&&onOpenCollaboration&&<div className="tp-task-settings-row"><label htmlFor="tp-task-shared"><span className="tp-task-field-icon" style={{background:'var(--tp-shared)'}} aria-hidden="true"><Users size={15}/></span>Совместная задача</label><div className="tp-shared-setting-actions"><button id="tp-task-shared" type="button" role="switch" aria-checked={!!task.isCollaborative} className={'tp-setting-toggle'+(task.isCollaborative?' on':'')} disabled={busy} onClick={onOpenCollaboration}>{task.isCollaborative?'Включена':'Выключена'}</button>{task.isCollaborative&&<button type="button" className="tp-secondary tp-action-shared" onClick={onOpenCollaboration}>Участники и ссылка</button>}</div></div>}
          <div className="tp-task-settings-row"><label htmlFor="tp-task-monitoring"><span className="tp-task-field-icon" style={{background:'var(--tp-create)'}} aria-hidden="true"><Sparkles size={15}/></span>Автомониторинг ИИ</label>
            <div className="tp-monitor-switch-row"><button id="tp-task-monitoring" type="button" className={'tp-setting-toggle'+(monitoring?' on':'')}
              role="switch" aria-checked={monitoring} onClick={event=>{
                if(!monitoring&&!monitoringAllowed){setMonitorWarning(old=>({id:(old?.id??0)+1,text:'Автомониторинг доступен только с активной подпиской Max.',anchor:event.currentTarget}));return;}
                setMonitoring(x=>!x);
              }}>{monitoring?'Включён':'Выключен'}</button>
              <button type="button" className="tp-goal-help-button" aria-label="Что такое автомониторинг?" onClick={()=>setMonitorHelp(true)}><CircleHelp size={17}/></button></div></div>
          <div className="tp-task-settings-row"><label htmlFor="tp-task-repeat"><span className="tp-task-field-icon" style={{background:'var(--tp-complete)'}} aria-hidden="true"><Repeat size={15}/></span>Повторение</label>
            <button id="tp-task-repeat" type="button" disabled={lockedSphereId!==undefined} className={'tp-setting-toggle'+(recurring?' on':'')}
              role="switch" aria-checked={recurring} onClick={()=>setRecurring(x=>!x)}>
              {recurring?'Включено':'Выключено'}</button></div>
          {recurring&&<div className="tp-task-recurrence">
            <div className="tp-task-settings-row"><label htmlFor="tp-task-period"><span className="tp-task-field-icon" style={{background:'var(--tp-edit)'}} aria-hidden="true"><Clock3 size={15}/></span>Периодичность</label>
              <select id="tp-task-period" className="tp-task-native-select" value={period}
                onChange={e=>{const next=e.target.value as RecurrencePeriod;setPeriod(next);if(next==='YEARLY')setSlots(old=>[{time:old[0]?.time||'09:00',month:Number(dueDate.slice(5,7))||1,monthDay:Number(dueDate.slice(8,10))||1}]);setRuleChanged(true);}}>
                {periods.map(p=><option key={p.value} value={p.value}>{p.label}</option>)}
              </select></div>
            {slots.map((slot,index)=><div key={index} className="tp-task-repeat-slot">
              <label><span className="tp-task-field-icon" style={{background:'var(--tp-edit)'}} aria-hidden="true"><Clock3 size={15}/></span>Повторение {index+1}</label>
              <input type="time" aria-label={'Время повторения '+(index+1)} value={slot.time}
                onChange={e=>editSlot(index,{time:e.target.value})}/>
              {period==='WEEKLY'&&<select className="tp-task-native-select" aria-label="День недели"
                value={slot.weekday||1} onChange={e=>editSlot(index,{weekday:Number(e.target.value)})}>
                {recurrenceWeekdays.map(w=><option key={w.value} value={w.value}>{w.label}</option>)}
              </select>}
              {period==='YEARLY'&&<select className="tp-task-native-select" aria-label="Месяц года" value={slot.month||1} onChange={e=>editSlot(index,{month:Number(e.target.value),monthDay:Math.min(slot.monthDay||1,new Date(Date.UTC(2024,Number(e.target.value),0)).getUTCDate())})}>{Array.from({length:12},(_,i)=><option key={i} value={i+1}>{new Intl.DateTimeFormat('ru-RU',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2024,i,1)))}</option>)}</select>}
              {(period==='MONTHLY'||period==='YEARLY')&&<select className="tp-task-native-select" aria-label="Число месяца"
                value={slot.monthDay||1} onChange={e=>editSlot(index,{monthDay:Number(e.target.value)})}>
                {Array.from({length:period==='YEARLY'?new Date(Date.UTC(2024,slot.month||1,0)).getUTCDate():31},(_,i)=><option key={i} value={i+1}>{i+1}</option>)}
              </select>}
              <button type="button" title="Удалить повторение" aria-label="Удалить повторение" disabled={slots.length===1}
                onClick={()=>{setSlots(items=>items.filter((_,i)=>i!==index));setRuleChanged(true);}}><Trash2 size={16}/></button>
            </div>)}
            <button type="button" className="tp-secondary" disabled={slots.length>=31}
              onClick={()=>{setSlots(items=>[...items,{...defaultRecurrenceSlots()[0]}]);setRuleChanged(true);}}>
              <Plus size={15}/> Добавить время</button>
            <div className="tp-task-settings-row"><label htmlFor="tp-task-until"><span className="tp-task-field-icon" style={{background:'var(--tp-complete)'}} aria-hidden="true"><CalendarDays size={15}/></span>Повторять до</label>
              <input type="datetime-local" id="tp-task-until" value={recurrenceUntil}
                onChange={e=>setRecurrenceUntil(e.target.value)}/></div>
            {task?.recurrenceJson&&!parsed&&!ruleChanged&&
              <p className="tp-task-settings-hint">Существующее расписание сохранится до изменения периодичности.</p>}
          </div>}
          {task?.isCollaborative&&task.collaborationOwner&&<div className="tp-task-settings-row">
            <label htmlFor="tp-task-collaboration-scope"><span className="tp-task-field-icon" style={{background:'var(--tp-shared)'}} aria-hidden="true"><Users size={15}/></span>Применить изменения для</label>
            <select id="tp-task-collaboration-scope" className="tp-task-native-select" value={scope}
              onChange={e=>setScope(e.target.value as 'me'|'all')}>
              <option value="me">Только для меня</option><option value="all">Для всех участников</option>
            </select>
          </div>}
        </>}
        <footer className="tp-task-settings-actions">
          {onDelete&&<button type="button" className="tp-task-settings-danger" disabled={busy}
            onClick={()=>void onDelete()}><Trash2 size={15}/> Удалить</button>}
          <span className="tp-task-settings-space"/>
          {task && !isSubtask && <>
            <button type="button" className="tp-goal-help-button" aria-label="Что входит в выгрузку?" onClick={()=>setExportHelp(true)}><CircleHelp size={17}/></button>
            <button type="button" className="tp-secondary" disabled={busy || exporting} onClick={downloadTask}>
              {exporting ? <Loader2 className="tp-spin" size={16}/> : <Download size={16}/>} Выгрузить
            </button>
          </>}
          <button type="button" className="tp-secondary" onClick={onClose}>Отмена</button>
          <button type="submit" className={task?'tp-primary tp-action-complete':'tp-primary tp-action-create'} disabled={busy}>
            {busy?<Loader2 className="tp-spin" size={16}/>:<Check size={16}/>} Сохранить
          </button>
        </footer>
      </form>
      <TestPageWindowPresence>{notesOpen&&<NotesEditor heading={isSubtask?'Описание подзадачи':'Описание задачи'}
        value={description} onChange={setDescription} showSaveAction onClose={()=>setNotesOpen(false)}/>}</TestPageWindowPresence>
    </section>
  {monitorWarning&&<ExitWarning key={monitorWarning.id} warning={monitorWarning} theme={theme}/>}
    <TestPageWindowPresence>{exportHelp &&
      <div className="tp-overlay tp-goal-help-overlay" onMouseDown={event=>{if(event.target===event.currentTarget)setExportHelp(false);}}>
        <section className="tp-dialog tp-goal-help" role="dialog" aria-modal="true" aria-label="Выгрузка в Word">
          <header><h2>Выгрузка в Word</h2><button type="button" aria-label="Закрыть" onClick={()=>setExportHelp(false)}><X size={19}/></button></header>
          <div className="tp-dialog-content">
            <p>В файл .docx попадут сохранённые параметры и описание задачи, все подзадачи с описаниями, сроками и статусами, комментарии и список вложений.</p>
            <div className="tp-goal-card tp-goal-demo" aria-label="Пример выгрузки">
              <div className="tp-goal-title"><span className="tp-goal-icon"><FileText size={23}/></span><strong>Обновить приложение.docx</strong></div>
              <div className="tp-monitor-demo-flow">
                <div><Check size={20}/><span><b>1. Проверить календарь</b><small>Проверить перенос задач на другой день.</small></span></div>
                <div><Clock3 size={20}/><span><b>2. Обновить справку</b><small>Описать новые фильтры до 18:00.</small></span></div>
              </div>
            </div>
            <p>Если вы внесли изменения, сначала сохраните их. Файл формируется без ИИ и расхода кредитов. Переписка с ИИ и сами файлы вложений в документ не входят.</p>
          </div>
        </section>
      </div>}
    </TestPageWindowPresence>
    <TestPageWindowPresence>{monitorHelp&&<div className="tp-overlay tp-goal-help-overlay" onMouseDown={event=>{if(event.target===event.currentTarget)setMonitorHelp(false);}}><section className="tp-dialog tp-goal-help" role="dialog" aria-modal="true" aria-label="Что такое автомониторинг?"><header><h2>Автомониторинг ИИ</h2><button type="button" aria-label="Закрыть" onClick={()=>setMonitorHelp(false)}><X size={19}/></button></header><div className="tp-dialog-content"><p>ИИ самостоятельно помогает продвигать задачу: изучает её контекст, выполняет доступную работу и планирует следующий контакт.</p><div className="tp-goal-card tp-goal-demo" aria-label="Пример автомониторинга"><div className="tp-goal-title"><span className="tp-goal-icon"><Sparkles size={23}/></span><strong>Подготовить презентацию</strong></div><div className="tp-monitor-demo-flow"><div><FileText size={20}/><span><b>Анализ задачи</b><small>Уточнение требований и материалов</small></span></div><div><Check size={20}/><span><b>Полезная работа</b><small>Подготовка структуры презентации</small></span></div><div><BellRing size={20}/><span><b>Следующее действие</b><small>Напомнить проверить черновик</small></span></div></div></div><p>Доступно с активной подпиской Max. Обращения к ИИ расходуют кредиты. Вместо обычных дедлайнов используются запланированные действия и уведомления.</p></div></section></div>}</TestPageWindowPresence>
    </div>;
}
