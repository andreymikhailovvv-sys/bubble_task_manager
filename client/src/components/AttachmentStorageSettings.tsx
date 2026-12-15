import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpRight, Check, File, FileImage, FileSpreadsheet, FileText, FileType2, MessageSquare, Paperclip, Search, SlidersHorizontal, Sparkles, Trash2, Archive } from 'lucide-react';
import { AiMessageAttachments, getAiAttachmentKind, splitAiMessageAttachments } from './AiAttachmentTiles';
import { AiGeneratedDocumentButton } from './AiGeneratedDocumentButton';
import { WorkAiMessageBody } from './WorkAiMessageBody';
import { resolvePersonalFileHistory, revealPersonalFile, findPersonalFileMessage, type OpenPersonalFileSource, type PersonalFileHistory } from '../lib/personalFileSource';
import { api, formatStorageMiB, type AttachmentStorage, type PersonalFile, type PersonalFileCategory } from '../lib/api';
const categories = [
  { id: 'task', label: 'Вложения задач и событий', Icon: Paperclip },
  { id: 'chat', label: 'Пользовательские вложения в чате', Icon: MessageSquare },
  { id: 'ai', label: 'Вложения ИИ в чате', Icon: Sparkles },
  { id: 'deleted', label: 'Вложения удалённых задач и чатов', Icon: Archive },
] as const;
type Category = PersonalFileCategory;
const fileKey = (file: PersonalFile) => file.kind + ':' + file.id;
const fileLabels = {task:'Задача или событие',chat:'Вложение пользователя',image:'Изображение ИИ',document:'Документ ИИ'};
const colors:Record<Category,string>={task:'#9180d4',chat:'#5996cf',ai:'#409e83',deleted:'#bc8e52'};
function categoryUsage(storage:AttachmentStorage|null){
  if(storage?.managerCategories)return storage.managerCategories;
  return categories.map(({id})=>{
    const rows=storage?.categories?.filter(r=>id==='ai'?(r.kind==='image'||r.kind==='document'):r.kind===id)??[];
    return {kind:id,count:rows.reduce((n,r)=>n+r.count,0),usedBytes:rows.reduce((n,r)=>n+r.usedBytes,0)};
  });
}
export function useAttachmentStorage(enabled:boolean) {
  const [storage,setStorage]=useState<AttachmentStorage|null>(null);
  const [error,setError]=useState('');
  const refresh=useCallback(async()=>{try{setStorage(await api.getAttachmentStorage(true));setError('');}catch(e){setError(e instanceof Error?e.message:'Не удалось загрузить хранилище.');}},[]);
  useEffect(()=>{if(enabled)void refresh();},[enabled,refresh]);
  return {storage,error,refresh};
}
export function AttachmentStorageSummary({storage}:{storage:AttachmentStorage|null}){
  if(!storage)return <span>Загрузка хранилища…</span>;
  const pct=storage.limitBytes>0?Math.min(100,100*storage.usedBytes/storage.limitBytes):0;
  const scale=Math.max(storage.usedBytes,storage.limitBytes,1);
  return <span className="personal-storage-summary"><span>{formatStorageMiB(storage.usedBytes)} занято из {formatStorageMiB(storage.limitBytes)}</span>
    <span role="progressbar" aria-label="Заполненность вложений" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} className="personal-storage-meter">{storage.managerCategories||storage.categories?categoryUsage(storage).map(row=><span key={row.kind} style={{width:100*row.usedBytes/scale+'%',background:colors[row.kind]}}/>):<span style={{width:pct+'%',background:'var(--tp-create,#9180d4)'}}/>}</span>
  </span>;
}
function FilePreview({file}:{file:PersonalFile}) {
  const kind=getAiAttachmentKind(file.name,file.mimeType);
  const [failed,setFailed]=useState(false);
  const Icon=kind==='word'?FileText:kind==='excel'?FileSpreadsheet:kind==='pdf'?FileType2:kind==='image'?FileImage:File;
  const label=kind==='word'?'DOC':kind==='excel'?'XLS':kind==='pdf'?'PDF':null;
  const preview=kind==='image' && /^(image\/(png|jpeg|webp|gif|avif|bmp))$/i.test(file.mimeType) && !failed;
  return <span className={'personal-storage-preview kind-'+kind} aria-hidden="true">
    {preview?<img src={api.personalFileDownloadUrl(file)} alt="" loading="lazy" decoding="async" onError={()=>setFailed(true)}/>:<><Icon size={20}/>{label&&<span>{label}</span>}</>}
  </span>;
}

export function AttachmentStorageSettings({state,onChanged,onOpenSource}:{state:ReturnType<typeof useAttachmentStorage>;onChanged?:()=>void;onOpenSource?:OpenPersonalFileSource}){
  const [history,setHistory]=useState<PersonalFileHistory|null>(null);
  const [active,setActive]=useState<Category[]>(['task','chat','ai','deleted']);
  const [search,setSearch]=useState('');
  const [sort,setSort]=useState('newest');
  const [filtersOpen,setFiltersOpen]=useState(false);
  const filterRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!filtersOpen)return;
    const outside=(event:PointerEvent)=>{if(event.target instanceof Node&&!filterRef.current?.contains(event.target))setFiltersOpen(false);};
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape')setFiltersOpen(false);};
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',key);
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key);};
  },[filtersOpen]);
  const [offset,setOffset]=useState(0);
  const [page,setPage]=useState<{files:PersonalFile[];nextOffset:number|null}|null>(null);
  const [loadedKey,setLoadedKey]=useState('');
  const [selected,setSelected]=useState<PersonalFile[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [revision,setRevision]=useState(0);
  const [confirmation,setConfirmation]=useState<PersonalFile[]|null>(null);
  const kindKey=categories.filter(c=>active.includes(c.id)).map(c=>c.id).join(',');
  const requestKey=JSON.stringify([kindKey,search,sort,offset,revision]);
  const updating=loadedKey!==requestKey;
  useEffect(()=>{
    let cancelled=false;
    setConfirmation(null);
    if(!kindKey){setPage({files:[],nextOffset:null});setLoadedKey(requestKey);return;}
    const timer=window.setTimeout(()=>{void api.listPersonalFiles('all',search,sort,offset,undefined,kindKey).then(result=>{if(!cancelled){setPage(result);setLoadedKey(requestKey);}}).catch(e=>{if(!cancelled){setError(e instanceof Error?e.message:'Не удалось загрузить вложения.');setPage({files:[],nextOffset:null});setLoadedKey(requestKey);}});},search?250:0);
    return()=>{cancelled=true;window.clearTimeout(timer);};
  },[kindKey,search,sort,offset,requestKey]);
  const resetSelection=()=>{setSelected([]);setConfirmation(null);setOffset(0);setNotice('');setError('');};
  const choose=(category:Category)=>{resetSelection();setActive(current=>current.includes(category)?current.filter(id=>id!==category):[...current,category]);};
  const selectAll=async()=>{
    if(busy||updating||!kindKey||!page)return;
    setBusy(true);setConfirmation(null);setError('');setNotice('');
    try{
      const result=new Map<string,PersonalFile>();
      let cursor:number|null=0;
      while(cursor!==null){
        const batch=await api.listPersonalFiles('all',search,sort,cursor,undefined,kindKey);
        for(const file of batch.files)result.set(fileKey(file),file);
        cursor=batch.nextOffset;
      }
      setSelected([...result.values()]);
    }catch(e){setError(e instanceof Error?e.message:'Не удалось выделить файлы.');}
    finally{setBusy(false);}
  };
  const showSource=async(file:PersonalFile)=>{
    if(busy||updating||file.category==='deleted')return;
    setBusy(true);setError('');
    try{
      if(file.kind==='task'){
        if(await onOpenSource?.(file)){revealPersonalFile(file);return;}
        setError('Исходная задача или событие недоступны.');return;
      }
      const origin=await resolvePersonalFileHistory(file);
      if(!origin){
        if(file.category!=='deleted'&&(file.taskId||file.chatId)&&await onOpenSource?.(file)){revealPersonalFile(file);return;}
        setError('Исходное сообщение не найдено. Возможно, переписка удалена.');return;
      }
      if(await onOpenSource?.(origin.file,origin)){revealPersonalFile(origin.file);return;}
      setHistory(origin);
    }catch(e){setError(e instanceof Error?e.message:'Не удалось открыть источник.');}
    finally{setBusy(false);}
  };
  const remove=async()=>{
    if(busy||!confirmation?.length)return;
    setBusy(true);setError('');setNotice('');
    let deleted=0;
    try{
      // Keep requests within the existing server limit and scope each batch to its real kind.
      for(const kind of ['task','chat','image','document'] as const){
        const ids=confirmation.filter(file=>file.kind===kind).map(file=>file.id);
        for(let i=0;i<ids.length;i+=100){
          const result=await api.deletePersonalFiles(kind,ids.slice(i,i+100));
          deleted+=result.deletedCount;
        }
      }
      setNotice('Удалено файлов: '+deleted);
    }catch(e){setError((deleted?'Удалено файлов: '+deleted+'. ':'')+(e instanceof Error?e.message:'Не удалось удалить вложения.'));}
    finally{
      setConfirmation(null);setSelected([]);setOffset(0);setRevision(n=>n+1);
      await state.refresh();onChanged?.();setBusy(false);
    }
  };
  const total=state.storage;
  const used=total?total.usedBytes/Math.max(1,total.limitBytes):0;
  const source=(file:PersonalFile)=>file.category==='deleted'?'Исходный чат или задача недоступны':file.taskTitle?'«'+file.taskTitle+'»':file.chatId==='quick-ai-requests'?'Быстрые запросы':file.chatId?'Чат проекта':fileLabels[file.kind];
  const selectedKeys=new Set(selected.map(fileKey));
  if(history)return <PersonalFileHistoryView history={history} onClose={()=>setHistory(null)}/>;
  return <section aria-label="Хранилище вложений" className="personal-storage-manager">
    <strong>Мои вложения</strong>
    <AttachmentStorageSummary storage={total}/>
    {used>=.8&&<p className="personal-storage-warning" role="status">{used>=1?'Лимит достигнут. Старые файлы сохранены; освободите место или измените тариф.':'Хранилище заполнено на '+Math.floor(used*100)+'%. При необходимости удалите ненужные файлы.'}</p>}
    <div className="personal-storage-categories" aria-label="Категории вложений">
      {categories.map(({id,label,Icon})=>{
        const {count,usedBytes:bytes}=categoryUsage(total).find(row=>row.kind===id)??{count:0,usedBytes:0};
        const percent=total?100*bytes/Math.max(1,total.limitBytes):0;
        const checked=active.includes(id);
        return <button key={id} type="button" disabled={busy} aria-pressed={checked} className="personal-storage-category" onClick={()=>choose(id)}>
          <span className="personal-storage-category-top"><Icon size={18}/><span className="personal-storage-category-check">{checked&&<Check size={13}/>}</span></span>
          <strong>{label}</strong><small>{total?count+' '+(count%100>=11&&count%100<=14?'файлов':count%10===1?'файл':count%10>=2&&count%10<=4?'файла':'файлов')+' · '+formatStorageMiB(bytes):'…'}</small>
          <span className="personal-storage-category-progress"><span className="personal-storage-meter" aria-hidden="true"><span style={{width:Math.min(100,percent)+'%',background:colors[id]}}/></span><span>{total?new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1}).format(percent)+'%':'…'}</span></span>
        </button>;
      })}
    </div>
    <div className="personal-storage-toolbar" role="group" aria-label="Управление вложениями">
      <label className="personal-storage-search"><Search size={16}/><input aria-label="Поиск по вложениям" placeholder="Поиск вложений" value={search} disabled={busy} onChange={event=>{resetSelection();setSearch(event.target.value);}}/></label>
      <button type="button" className="personal-storage-button" disabled={busy||!selected.length} onClick={()=>{setSelected([]);setConfirmation(null);}}>Снять выделение</button>
      <button type="button" className="personal-storage-button" disabled={busy||updating||!page?.files.length} onClick={()=>void selectAll()}>Выделить все</button>
      <div ref={filterRef} className="personal-storage-filter">
        <button type="button" className="personal-storage-button personal-storage-filter-trigger" title="Фильтры и сортировка" aria-label="Фильтры и сортировка" aria-expanded={filtersOpen} disabled={busy} onClick={()=>setFiltersOpen(open=>!open)}><SlidersHorizontal size={16}/></button>
        {filtersOpen&&<div className="personal-storage-filter-menu" role="group" aria-label="Сортировка файлов" onKeyDown={event=>{if(event.key==='Escape')setFiltersOpen(false);}}>
          {([{id:'newest',label:'Сначала новые'},{id:'oldest',label:'Сначала старые'},{id:'size',label:'По размеру'}]).map(option=><button type="button" key={option.id} aria-pressed={sort===option.id} onClick={()=>{if(sort!==option.id){resetSelection();setSort(option.id);}setFiltersOpen(false);}}>{option.label}{sort===option.id&&<Check size={14}/>}</button>)}
        </div>}
      </div>
      <button type="button" className="personal-storage-button danger personal-storage-delete" disabled={busy||!selected.length} title={'Удалить выбранные файлы ('+selected.length+')'} aria-label={'Удалить выбранные файлы ('+selected.length+')'} onClick={()=>setConfirmation(selected)}><Trash2 size={16}/>{selected.length>0&&<span>{selected.length}</span>}</button>
    </div>
    {confirmation&&<div className="personal-storage-confirm" role="alert"><strong>Удалить выбранные файлы ({confirmation.length})?</strong><p>Файлы будут удалены без возможности восстановления через личный кабинет. Задачи и переписка останутся; ссылки на удалённые файлы перестанут работать.</p><div className="personal-storage-toolbar"><button type="button" className="personal-storage-button" disabled={busy} onClick={()=>setConfirmation(null)}>Отмена</button><button type="button" className="personal-storage-button danger" disabled={busy} onClick={()=>void remove()}>{busy?'Удаляем…':'Удалить'}</button></div></div>}
    {(error||state.error)&&<p role="alert" className="personal-storage-warning">{error||state.error}</p>}
    {notice&&<p role="status">{notice}</p>}
    <div className="personal-storage-list-status" role="status">{busy&&!confirmation?'Обрабатываем файлы…':updating?'Обновляем список…':page&&!page.files.length?(active.length?'Файлы не найдены.':'Выберите хотя бы одну категорию.'):'\u00a0'}</div>
    <div className="personal-storage-list" aria-busy={updating}>
      {page?.files.map(file=><article className="personal-storage-file" key={fileKey(file)} data-selected={selectedKeys.has(fileKey(file))}>
        <input className="personal-storage-checkbox" type="checkbox" aria-label={'Выбрать '+file.name} checked={selectedKeys.has(fileKey(file))} disabled={busy||updating} onChange={event=>{setConfirmation(null);setSelected(old=>event.target.checked?[...old,file]:old.filter(item=>fileKey(item)!==fileKey(file)));}}/>
        <FilePreview file={file}/>
        <div className="personal-storage-file-copy"><a className="profile-attachment-file-link mt-1" href={api.personalFileDownloadUrl(file)} download={file.name} title={file.name}>{file.name}</a><small title={source(file)}>{source(file)}</small><small>{formatStorageMiB(file.size)} · {new Date(file.createdAt).toLocaleDateString('ru-RU')}</small></div>
        <div className="personal-storage-file-actions">
          <button type="button" title={file.category==='deleted'?'Исходная переписка или задача недоступна':'Показать источник'} aria-label={'Показать источник '+file.name} className="personal-storage-button personal-storage-show" disabled={busy||updating||file.category==='deleted'} onClick={()=>void showSource(file)}><ArrowUpRight size={15}/><span>Показать</span></button>
          <a className="personal-storage-icon" href={api.personalFileDownloadUrl(file)} download={file.name} title="Скачать" aria-label={'Скачать '+file.name}><ArrowDownToLine size={17}/></a>
        </div>
      </article>)}
    </div>
    {(offset>0||page?.nextOffset!=null)&&<div className="personal-storage-toolbar personal-storage-pagination"><button type="button" className="personal-storage-button" disabled={busy||updating||!offset} onClick={()=>{setOffset(n=>Math.max(0,n-50));}}>Назад</button><small>Страница {offset/50+1}</small><button type="button" className="personal-storage-button" disabled={busy||updating||page?.nextOffset==null} onClick={()=>{const next=page?.nextOffset;if(next!=null){setOffset(next);}}}>Далее</button></div>}
  </section>;
}

// A retained historical message may be outside the live chat's normal window,
// or in a project unavailable in simple mode. Read it in context rather than
// jumping to the bottom or modifying the active conversation.
export function PersonalFileHistoryView({history,onClose}:{history:PersonalFileHistory;onClose:()=>void}){
  const target=useRef<HTMLElement|null>(null);
  const index=findPersonalFileMessage(history.messages,history.file);
  useLayoutEffect(()=>{target.current?.scrollIntoView({block:'center',inline:'nearest'});},[history]);
  return <section className="personal-storage-manager personal-storage-history" aria-label="История исходного чата">
    <div className="personal-storage-toolbar"><button type="button" className="personal-storage-button" onClick={onClose}>Назад к вложениям</button><strong>{history.title}</strong></div>
    <small>История чата · исходное сообщение</small>
    {history.messages.map((message,i)=>{
      const {text,names}=splitAiMessageAttachments(message.content);
      return <article key={message.id??i} ref={i===index?target:undefined} data-source-target={i===index} className={'personal-storage-history-message '+(message.role==='user'?'is-user':'')}>
        <small>{message.role==='user'?'Вы':'ИИ'}{message.createdAt?' · '+new Date(message.createdAt).toLocaleString('ru-RU'):''}</small>
        <WorkAiMessageBody content={text}/>
        {message.role==='user'&&names.length>0&&<AiMessageAttachments names={names} previews={message.attachmentPreviews} messageId={message.id}/>}
        {message.generatedDocument&&<AiGeneratedDocumentButton document={message.generatedDocument}/>}
      </article>;
    })}
  </section>;
}
