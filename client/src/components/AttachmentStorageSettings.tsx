import { useCallback, useEffect, useState } from 'react';
import { ArrowDownToLine, ArrowUpRight, FileText, Image, MessageSquare, Paperclip, Search, Trash2 } from 'lucide-react';
import { api, formatStorageMiB, type AttachmentStorage, type PersonalFile, type PersonalFileKind } from '../lib/api';
const labels:Record<PersonalFileKind,string>={task:'Задачи и события',chat:'Отправлено ИИ',image:'Изображения от ИИ',document:'Документы от ИИ'};
const icons={task:Paperclip,chat:MessageSquare,image:Image,document:FileText};
const colors={task:'var(--tp-create, #9180d4)',chat:'var(--tp-edit, #5996cf)',image:'var(--tp-complete, #409e83)',document:'var(--tp-feature, #bc8e52)'};
export function useAttachmentStorage(enabled:boolean) {
  const [storage,setStorage]=useState<AttachmentStorage|null>(null);
  const [error,setError]=useState('');
  const refresh=useCallback(async()=>{try{setStorage(await api.getAttachmentStorage());setError('');}catch(e){setError(e instanceof Error?e.message:'Не удалось загрузить хранилище.');}},[]);
  useEffect(()=>{if(enabled)void refresh();},[enabled,refresh]);
  return {storage,error,refresh};
}
export function AttachmentStorageSummary({storage}:{storage:AttachmentStorage|null}){
  if(!storage)return <span>Загрузка хранилища…</span>;
  const pct=storage.limitBytes>0?Math.min(100,100*storage.usedBytes/storage.limitBytes):0;
  const scale=Math.max(storage.usedBytes,storage.limitBytes,1);
  return <span className="personal-storage-summary"><span>{formatStorageMiB(storage.usedBytes)} занято из {formatStorageMiB(storage.limitBytes)}</span>
    <span role="progressbar" aria-label="Заполненность вложений" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} className="personal-storage-meter">{storage.categories?storage.categories.map(row=><span key={row.kind} style={{width:100*row.usedBytes/scale+'%',background:colors[row.kind]}}/>):<span style={{width:pct+'%',background:'var(--tp-create,#9180d4)'}}/>}</span>
  </span>;
}
export function AttachmentStorageSettings({state,onChanged,onOpenSource}:{state:ReturnType<typeof useAttachmentStorage>;onChanged?:()=>void;onOpenSource?:(file:PersonalFile)=>boolean}){
  const [kind,setKind]=useState<PersonalFileKind|'all'>('all');
  const [search,setSearch]=useState('');
  const [sort,setSort]=useState('newest');
  const [offset,setOffset]=useState(0);
  const [page,setPage]=useState<{files:PersonalFile[];nextOffset:number|null}|null>(null);
  const [selected,setSelected]=useState<string[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [revision,setRevision]=useState(0);
  const [confirmation,setConfirmation]=useState<{ids?:string[];label:string}|null>(null);
  useEffect(()=>{
    let cancelled=false;
    setPage(null);setSelected([]);setError('');setConfirmation(null);
    const timer=window.setTimeout(()=>{void api.listPersonalFiles(kind,search,sort,offset).then(result=>{if(!cancelled)setPage(result);}).catch(e=>{if(!cancelled)setError(e instanceof Error?e.message:'Не удалось загрузить вложения.');});},search?250:0);
    return()=>{cancelled=true;window.clearTimeout(timer);};
  },[kind,search,sort,offset,revision]);
  const remove=async()=>{
    if(busy||!confirmation)return;
    setBusy(true);setError('');setNotice('');
    try{
      const result=await api.deletePersonalFiles(kind,confirmation.ids);
      setConfirmation(null);setOffset(0);setRevision(n=>n+1);setSelected([]);
      await state.refresh();onChanged?.();setNotice('Удалено файлов: '+result.deletedCount);
    }catch(e){setError(e instanceof Error?e.message:'Не удалось удалить вложения.');}
    finally{setBusy(false);}
  };
  const total=state.storage;
  const used=total?total.usedBytes/Math.max(1,total.limitBytes):0;
  const count=kind==='all'?total?.count:total?.categories?.find(c=>c.kind===kind)?.count;
  const choose=(next:typeof kind)=>{setKind(next);setOffset(0);setSearch('');setNotice('');};
  const source=(file:PersonalFile)=>file.taskTitle?'Задача «'+file.taskTitle+'»':file.chatId==='quick-ai-requests'?'Быстрые запросы':file.chatId?'Чат проекта':labels[file.kind];
  return <section aria-label="Хранилище вложений" className="personal-storage-manager">
    <strong>Мои вложения</strong>
    <AttachmentStorageSummary storage={total}/>
    {used>=.8&&<p className="personal-storage-warning" role="status">{used>=1?'Лимит достигнут. Старые файлы сохранены; освободите место или измените тариф.':'Хранилище заполнено на '+Math.floor(used*100)+'%. При необходимости удалите ненужные файлы.'}</p>}
    <div className="personal-storage-categories" aria-label="Категории вложений">
      {total?.categories?.map(row=>{const Icon=icons[row.kind];return <button key={row.kind} type="button" disabled={busy} aria-pressed={kind===row.kind} className="personal-storage-category" onClick={()=>choose(kind===row.kind?'all':row.kind)}><Icon size={18} style={{color:colors[row.kind]}}/><span><strong>{labels[row.kind]}</strong><small>{row.count} · {formatStorageMiB(row.usedBytes)}</small></span></button>;})}
    </div>
    <div className="personal-storage-toolbar">
      <label className="personal-storage-search"><Search size={16}/><input aria-label="Поиск файлов" placeholder="Поиск файлов" value={search} disabled={busy} onChange={event=>{setSearch(event.target.value);setOffset(0);}}/></label>
      <select aria-label="Сортировка файлов" value={sort} disabled={busy} onChange={event=>{setSort(event.target.value);setOffset(0);}}><option value="newest">Сначала новые</option><option value="oldest">Сначала старые</option><option value="size">По размеру</option></select>
    </div>
    <div className="personal-storage-toolbar">
      <button type="button" className="personal-storage-button" disabled={busy} onClick={()=>choose('all')} aria-pressed={kind==='all'}>Все файлы</button>
      {page?.files.length? <label className="personal-storage-select"><input type="checkbox" checked={selected.length===page.files.length} disabled={busy} onChange={event=>setSelected(event.target.checked?page.files.map(f=>f.id):[])}/> Выбрать страницу</label>:null}
      <button type="button" className="personal-storage-button danger" disabled={busy||!selected.length} onClick={()=>setConfirmation({ids:selected,label:'Удалить выбранные файлы ('+selected.length+')?'})}>Удалить выбранные</button>
      <button type="button" className="personal-storage-button danger" disabled={busy||!count} onClick={()=>setConfirmation({label:kind==='all'?'Удалить все вложения аккаунта?':'Удалить все файлы категории «'+labels[kind]+'»?'})}>Удалить все{kind!=='all'?' в категории':''}</button>
    </div>
    {confirmation&&<div className="personal-storage-confirm" role="alert"><strong>{confirmation.label}</strong><p>Файлы будут удалены без возможности восстановления через личный кабинет. Задачи и переписка останутся; ссылки на удалённые файлы перестанут работать.</p><div className="personal-storage-toolbar"><button type="button" className="personal-storage-button" disabled={busy} onClick={()=>setConfirmation(null)}>Отмена</button><button type="button" className="personal-storage-button danger" disabled={busy} onClick={()=>void remove()}>{busy?'Удаляем…':'Удалить'}</button></div></div>}
    {(error||state.error)&&<p role="alert" className="personal-storage-warning">{error||state.error}</p>}
    {notice&&<p role="status">{notice}</p>}
    {page===null&&!error?<p role="status">Загрузка файлов…</p>:page&&!page.files.length?<p>Файлы не найдены.</p>:null}
    <div className="personal-storage-list">
      {page?.files.map(file=>{const Icon=icons[file.kind];return <article className="personal-storage-file" key={file.kind+':'+file.id}>
        <input type="checkbox" aria-label={'Выбрать '+file.name} checked={selected.includes(file.id)} disabled={busy} onChange={event=>setSelected(old=>event.target.checked?[...old,file.id]:old.filter(id=>id!==file.id))}/>
        <Icon size={20} style={{color:colors[file.kind],flexShrink:0}}/>
        <div className="personal-storage-file-copy"><a className="profile-attachment-file-link mt-1" href={api.personalFileDownloadUrl(file)} download={file.name}>{file.name}</a><small>{source(file)} · {formatStorageMiB(file.size)} · {new Date(file.createdAt).toLocaleDateString('ru-RU')}</small></div>
        {onOpenSource&&(file.taskId||file.chatId||file.kind==='image'||file.kind==='document')&&<button type="button" title="Открыть источник" aria-label={'Открыть источник '+file.name} className="personal-storage-icon" disabled={busy} onClick={()=>{if(!onOpenSource(file))setError('Исходный чат или задача недоступны в этом режиме.');}}><ArrowUpRight size={17}/></button>}
        <a className="personal-storage-icon" href={api.personalFileDownloadUrl(file)} download={file.name} title="Скачать" aria-label={'Скачать '+file.name}><ArrowDownToLine size={17}/></a>
        <button type="button" className="personal-storage-icon danger" aria-label={'Удалить '+file.name} title="Удалить файл" disabled={busy} onClick={()=>setConfirmation({ids:[file.id],label:'Удалить «'+file.name+'»?'})}><Trash2 size={17}/></button>
      </article>;})}
    </div>
    {(offset>0||page?.nextOffset!=null)&&<div className="personal-storage-toolbar"><button type="button" className="personal-storage-button" disabled={busy||!offset} onClick={()=>setOffset(n=>Math.max(0,n-50))}>Назад</button><small>Страница {offset/50+1}</small><button type="button" className="personal-storage-button" disabled={busy||page?.nextOffset==null} onClick={()=>setOffset(page!.nextOffset!)}>Далее</button></div>}
  </section>;
}
