import { labDateBound,labDateKey } from './code-mode-lab-read-quality.js';
import { normalizePlannerDueDate } from './planner-due-date.service.js';
import type { PlannerListInput,PlannerBatchActionInput } from './planner-tools.service.js';

/** Default architecture for every authenticated interactive chat.
 * This is a routing decision, not an authorization check. Existing owner,
 * subscription and operation checks still run in the actual handlers.
 * The private lab and autonomous task monitoring keep their own paths.
 */
export function optimizedChatEnabled(userId:string|undefined,context:{lab?:boolean;background?:boolean}={}){
  return !!userId&&!context.lab&&!context.background;
}
export const PILOT_SUMMARY_TOOL={type:'function',name:'get_task_summary',strict:true,description:'Краткая карточка задачи: ID, название, статус, срок и родитель. Для выбора родителя новой подзадачи достаточно search_tasks или этой карточки. Полное описание и подзадачи — get_task, если действительно нужны.',parameters:{type:'object',additionalProperties:false,required:['id'],properties:{id:{type:'string'}}}} as const;
export const PILOT_BULK_TOOL={type:'function',name:'bulk_reschedule_tasks',strict:true,description:'Подготовить перенос ВСЕХ просроченных активных обычных задач и подзадач без отдельного перечисления ID. Не включает события, напоминания, завершённые задачи. Используй только для явной просьбы перенести все просроченные задачи без дополнительных фильтров. Сохраняет существующее локальное время, если preserveTime=true; иначе конец дня, time=HH:mm переопределяет время. Дата today/tomorrow/YYYY-MM-DD. Карточка ожидает подтверждения или действующей настройки автоприменения.',parameters:{type:'object',additionalProperties:false,required:['date','preserveTime','time'],properties:{date:{type:'string'},preserveTime:{type:'boolean'},time:{type:['string','null']}}}} as const;
export function isBroadPilotReschedule(q:string){
  return /^(?:пожалуйста[, ]+)?(?:перенеси|перенести|перенесите)\s+(?:мне\s+)?все\s+просроченные\s+(?:обычные\s+)?задачи\s+на\s+(?:завтра|сегодня|\d{4}-\d{2}-\d{2})(?:[.! ]*(?:события и напоминания не переноси|без событий и напоминаний|сохрани время|с сохранением времени))*[.! ]*$/i.test(q.trim().replace(/ё/g,'е'));
}
type PilotSelectionContext={recentText?:string;assistantKind?:'telegram'|'mail';hasUploads?:boolean;hasReferencedFiles?:boolean};
const taskPattern=/задач|подзадач|сектор|просроч|событи|напоминани|расписани|дедлайн|встреч|позвонить|список дел|чем (?:мне )?(?:заняться|заниматься)|\b(?:task|reminder|calendar|schedule|deadline)\b/i;
const notePattern=/заметк|заметок|блокнот|записал|записывал|записать|запиши|записи|записей|\bnotes?\b/i;
const habitPattern=/привыч|привычек|повторен|зарядк|\bhabits?\b/i;
const financePattern=/финанс|экономыч|бюджет|баланс|расход|доход|рубл|копе|кредит|долг|сч[её]т|потрат|заработ|купил|купила|перевод денег|операци[яиюй]|операциям|операциях|покупк|переклассифи|₽|€|\b(?:expense|income|budget|balance|finance)\b/i;
const mailPattern=/почт|письм|письмо|email|e-mail|входящ|отправител|\bmail\b/i;
const telegramPattern=/telegram|телеграм|переписк|сообщени|мессенджер/i;
const filePattern=/файл|вложени|документ|word|excel|pdf|xlsx|docx|картин|изображени|скриншот|презентаци|электронн.*таблиц|\b(?:attachment|document|file|image)\b/i;
const settingsPattern=/настройк|инструкци|правил|постоянн.*указан/i;
const followupPattern=/^(?:а\s+)?(?:теперь|тогда|ещ[её]|также|давай|сделай так|повтори|продолжи|и\s)|(?:^|\s)(?:их|его|ее|её|эти|те же|ту же|этот|эту|это)(?:\s|[,.!?]|$)|\b(?:it|them|those)\b/i;
const lookupPattern=/найд|поищ|ищи|отыщ|покаж|прочит|где я|что я|что у меня|проанализ|сводк|подведи итог|план на|распорядок/i;
const changePattern=/созда|добав|перенес|переноси|измен|обнов|удал|заверш|выпол|отмет|постав|исправ|переимен|сохрани|сдела|запиш|подготов|оформ|сформируй|перемести|отложи|закрой/i;
/** Russian inflections (including ambiguous genitive singular forms) are
 * hints, not a compulsory execution route. Two distinct domain tags also
 * qualify, even when both words are singular. */
export function shouldOfferPilotCode(question:string,scope=question){
  const words=scope.toLocaleLowerCase('ru-RU').replace(/ё/g,'е').match(/[\p{L}\p{N}]+/gu)??[];
  const task=words.some(w=>/^(?:под)?задач(?:а|у|е|ей|и|ам|ами|ах|)?$|^tasks?$/.test(w));
  const note=words.some(w=>/^замет(?:к(?:а|у|е|ой|ою|и|ам|ами|ах)|ок)$|^notes?$/.test(w));
  const habit=words.some(w=>/^привыч(?:к(?:а|у|е|ой|ою|и|ам|ами|ах)|ек)$|^habits?$/.test(w));
  const plural=words.some(w=>/^(?:под)?задач(?:и|ам|ами|ах)?$|^замет(?:ок|к(?:и|ам|ами|ах))$|^привыч(?:ек|к(?:и|ам|ами|ах))$|^(?:tasks|notes|habits)$/.test(w));
  const complex=/проанализ|сравни|сопостав|посчитай|подсчитай|рассчитай|процент|статистик|сгрупп|распредел|сводк|сводный|за неделю|за месяц|по секторам|свободн.*(?:время|промежут)|распорядок|план на неделю/i.test(question);
  const finance=financePattern.test(scope),mail=mailPattern.test(scope),telegram=telegramPattern.test(scope),file=filePattern.test(scope);
  const domains=Number(task)+Number(note)+Number(habit)+Number(finance)+Number(mail)+Number(telegram)+Number(file);
  const integrationPlural=/(?:^|[^а-я])(?:операци[ий]|операциям|расход[ыов]|доход[ыов]|счет[аов]|долг[иов]|кредит[ыов]|письм[ао]|писем|сообщени[йя])(?:$|[^а-я])/i.test(scope);
  return plural||domains>=2||integrationPlural||((task||note||habit||finance||mail||telegram||file)&&complex);
}
/** The deeper data transformations validated by the first pilot remain scoped
 * to those requests. All other general-chat scenarios use schema selection
 * only, retaining the original integration/read implementations. */
export function usePilotPlannerReads(question:string|undefined,required?:string){
  const q=(question??'').trim();
  return !!q&&!followupPattern.test(q)&&!financePattern.test(q)&&!mailPattern.test(q)&&!telegramPattern.test(q)&&!filePattern.test(q)&&!settingsPattern.test(q)&&!/интернет|веб|сайт|ссылк|официальн|ассистент/i.test(q)
    &&(taskPattern.test(q)||notePattern.test(q)||habitPattern.test(q)||!!required);
}
export function selectPilotTools(question:string|undefined,required?:string,context:PilotSelectionContext={}):Set<string>|null{
  if(typeof question!=='string'||!question.trim())return null;
  const q=question.trim().toLocaleLowerCase('ru-RU');
  const selected=new Set<string>();
  const add=(...names:string[])=>names.forEach(n=>selected.add(n));
  const continuation=followupPattern.test(q);
  const scope=continuation||(!taskPattern.test(q)&&!notePattern.test(q)&&!habitPattern.test(q)&&!financePattern.test(q)&&!mailPattern.test(q)&&!telegramPattern.test(q)&&!filePattern.test(q))
    ? q+'\n'+(context.recentText??'').slice(-4000):q;
  const task=taskPattern.test(scope),note=notePattern.test(scope),habit=habitPattern.test(scope);
  const changing=changePattern.test(q)||continuation||/повтор|регулярн|кажд(?:ый|ую|ое|ые)|ежеднев|еженедел|ежемесяч/i.test(q);
  if(task){
    add('search_tasks','list_tasks','get_task_summary','list_sectors','get_task');
    if(changing)add('task_action','task_actions','edit_task_description');
  }
  if(note){
    add('search_workspace','search_notes','read_note','search_tasks','get_task');
    if(changing)add('create_note','update_note');
  }
  if(habit){add('list_habits');if(changing)add('create_habit','complete_habit','update_habit');}
  if(/(?:цел[ьи]|целями|целях|целей|целью|этапн|количественн|отжиман)/i.test(scope))add('list_goals','goal_action','search_tasks','list_tasks','list_sectors');
  if(financePattern.test(scope))add('read_economic_overview','find_economic_records','propose_economic_changes');
  if(mailPattern.test(scope)||context.assistantKind==='mail')add('search_mailbox','prepare_mail_send');
  if(telegramPattern.test(scope)||context.assistantKind==='telegram')add('request_telegram_chat_read','prepare_telegram_send');
  if(context.assistantKind){
    // These are actual owner-scoped tools only offered in managed chats.
    add('prepare_assistant_reply','read_assistant_settings','propose_assistant_settings');
  }
  if(filePattern.test(scope)||context.hasUploads||context.hasReferencedFiles){
    add('read_file','edit_file');
    if(/word|docx|документ|отч[её]т|файл|презентаци/i.test(scope))add('create_word_document');
    if(/excel|xlsx|таблиц|отч[её]т|файл/i.test(scope))add('create_excel_workbook');
    if(/картин|изображени|скриншот|фото|рисунк|image/i.test(scope))add('generate_image');
    // A quoted or uploaded file may be transformed into another format.
    if(context.hasUploads||context.hasReferencedFiles)add('create_word_document','create_excel_workbook');
  }
  if(/нарисуй|сгенерируй.*(?:фото|арт|логотип)|изобрази/i.test(q))add('generate_image');
  if(/отправ|напиши.*(?:ему|ей|им)|ответь.*(?:ему|ей|им)/i.test(q)&&!mailPattern.test(scope)&&!telegramPattern.test(scope)&&!context.assistantKind)add('prepare_mail_send','prepare_telegram_send');
  if(!task&&!note&&!habit&&lookupPattern.test(q)&&!/интернет|веб|сайт|официальн|погода|курс валют/i.test(q))add('search_workspace','search_tasks','search_notes','get_task','read_note','list_tasks','list_habits');
  if(!task&&!note&&!habit&&/запиши|напомни|не забудь|добавь в план|запланируй/i.test(q))add('task_action','search_tasks','list_sectors','create_note');
  if(required){add(required);if(required==='search_workspace')add('get_task','read_note');if(required==='search_notes')add('read_note','update_note');}
  if(isBroadPilotReschedule(q)){
    selected.clear();add('bulk_reschedule_tasks','list_tasks','task_actions','search_tasks');
    if(required)add(required);
  }
  if(task&&!note&&/созда|добав/.test(q)&&/подзадач/.test(q)&&!/описани|прочитай|проанализ|содержим|перечисли/.test(q)){selected.delete('get_task');selected.delete('edit_task_description');}
  // A short follow-up such as "перенеси их на субботу" must not spend
  // its discovery budget looking for the task mutation tools.
  const taskReschedule=/(?:перенес|переноси|перенести|перенесите|отложи)/i.test(q)
    && /(?:на\\s+(?:сегодня|завтра|послезавтра|понедельник|вторник|среду|четверг|пятницу|субботу|воскресенье|\\d)|\\d{1,2}:\\d{2}|\\[\\[task_ref=)/i.test(q);
  if(taskReschedule)add('search_tasks','list_tasks','get_task_summary','get_task','task_action','task_actions');
  if(shouldOfferPilotCode(q,scope))add('run_code');
  // An empty selection is intentional: ordinary conversation still gets the
  // concise discovery catalog and the existing native web search if available.
  return selected;
}
export function pilotDateFilters<T extends Pick<PlannerListInput,'dueFrom'|'dueTo'>>(value:T,zone:string,now:Date):T{
  const from=labDateBound(value.dueFrom,zone,now,false),to=labDateBound(value.dueTo,zone,now,true);
  return {...value,dueFrom:from===null?null:new Date(from).toISOString(),dueTo:to===null?null:new Date(to).toISOString()};
}
export function pilotBulkActions(rows:readonly {id:string;dueDate:string|null}[],raw:unknown,zone:string,now:Date):PlannerBatchActionInput{
  const a=raw as {date?:unknown;preserveTime?:unknown;time?:unknown};
  if(!a||typeof a.date!=='string'||typeof a.preserveTime!=='boolean'||(a.time!=null&&(typeof a.time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(a.time))))throw new TypeError('Укажи дату, сохранение времени и при необходимости время HH:mm.');
  const today=labDateKey(now,zone);
  const day=a.date==='today'?today:a.date==='tomorrow'?new Date(Date.parse(today+'T00:00:00Z')+86400000).toISOString().slice(0,10):a.date;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw new TypeError('Укажи дату YYYY-MM-DD, today или tomorrow.');
  labDateBound(day,zone,now,false);
  const clock=new Intl.DateTimeFormat('en-GB',{timeZone:zone,hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  return {actions:rows.map(r=>{
    const time=typeof a.time==='string'?a.time+':00':a.preserveTime&&r.dueDate?clock.format(new Date(r.dueDate)):'23:59:00';
    const dueDate=normalizePlannerDueDate(day+'T'+time,zone,now);
    if(!dueDate||!dueDate.endsWith('Z')||!Number.isFinite(Date.parse(dueDate)))throw new TypeError('Некорректное локальное время.');
    return {operation:'reschedule',itemId:r.id,dueDate,importance:null,urgency:null,notifyBeforeMinutes:null,sphereId:null};
  })};
}
type NamedTool={type:string;name:string;description:string};
const PILOT_TOOL_CATALOG:Record<string,string>={
 run_code:'код для нескольких связанных действий с задачами, заметками, привычками, финансами, почтой и документами, выборки, сравнения, группировки и расчётов без передачи больших списков модели; для одной операции или готового массового инструмента лучше обычный вызов',
 search_workspace:'поиск задач и заметок вместе',search_notes:'поиск заметок',read_note:'полный текст найденной заметки',create_note:'карточка создания заметки',update_note:'карточка изменения заметки',
 search_tasks:'поиск задач и подзадач',list_tasks:'полный список по фильтрам и датам',get_task:'полная задача с описаниями',get_task_summary:'краткая карточка задачи',list_sectors:'секторы пользователя',task_action:'карточка изменения или создания задачи, события, напоминания, подзадачи',task_actions:'пакет изменений задач',edit_task_description:'редактирование описания задачи',bulk_reschedule_tasks:'перенос всех просроченных обычных задач',
 list_goals:'список количественных и этапных целей',goal_action:'создать цель, привязать этапы, изменить количество или выполнить этап',
 list_habits:'расписание и прогресс привычек',create_habit:'карточка новой привычки',complete_habit:'отметка выполнения привычки',update_habit:'изменение привычки',
 read_economic_overview:'счета, балансы, категории, долги и операции',find_economic_records:'поиск финансовых записей',propose_economic_changes:'карточки финансовых действий',
 search_mailbox:'поиск и чтение почты',prepare_mail_send:'карточка письма для отправки',request_telegram_chat_read:'согласие на чтение Telegram',prepare_telegram_send:'карточка сообщения Telegram',
 create_word_document:'создание Word-файла',create_excel_workbook:'создание Excel-файла',read_file:'чтение файла',edit_file:'изменение файла',generate_image:'генерация изображения',
 prepare_assistant_reply:'карточка ответа в текущем чате ассистента',read_assistant_settings:'настройки текущего ассистента',propose_assistant_settings:'карточка изменения настроек ассистента'
};
export function pilotToolSelection<T extends NamedTool>(all:readonly T[],selected:Set<string>,catalogOverrides:Record<string,string>={}){
  const missing=all.filter(t=>!selected.has(t.name));
  const discovery={type:'function',name:'expand_tools',strict:true,description:'Каталог отсутствующих инструментов. Если запрос требует данных или действий, а подходящего инструмента нет, выбери все нужные названия одним вызовом. Не выдумывай данные и не обещай выполнить действие без инструмента. '+missing.map(t=>t.name+': '+(catalogOverrides[t.name]??PILOT_TOOL_CATALOG[t.name]??t.description.split('. ')[0].slice(0,120))).join('; '),parameters:{type:'object',additionalProperties:false,required:['names'],properties:{names:{type:'array',items:{type:'string',enum:missing.map(t=>t.name)}}}}};
  return [...all.filter(t=>selected.has(t.name)),...(missing.length?[discovery]:[])];
}
export function expandPilotTools(all:readonly NamedTool[],selected:Set<string>,value:unknown){
  const names=(value as {names?:unknown}|null)?.names;
  if(!Array.isArray(names)||!names.length||names.some(n=>typeof n!=='string'||!all.some(t=>t.name===n)))return {ok:false,code:'INVALID_TOOL_SELECTION',message:'Выбери нужные инструменты из каталога.'};
  const added=names.filter(n=>!selected.has(n));
  names.forEach(n=>selected.add(n));
  return {ok:true,added:[...new Set(added)],available:[...selected],message:'Запрошенные инструменты доступны в следующем раунде.'};
}
