import { useCallback, useEffect, useState } from 'react';
import { api, formatStorageMiB, type AttachmentStorage, type AccountAttachment } from '../lib/api';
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
  return <span style={{display:'grid',gap:4,minWidth:100}}><span>{formatStorageMiB(Math.max(0,storage.limitBytes-storage.usedBytes))} свободно из {formatStorageMiB(storage.limitBytes)}</span>
    <span role="progressbar" aria-label="Заполненность вложений" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} style={{display:'block',height:5,borderRadius:6,background:'rgba(128,128,160,.22)',overflow:'hidden'}}><span style={{display:'block',height:'100%',width:pct+'%',background:storage.overLimit?'#d85c71':'#9180d4',borderRadius:6}}/></span>
  </span>;
}
export function AttachmentStorageSettings({state,onChanged}:{state:ReturnType<typeof useAttachmentStorage>;onChanged?:()=>void}){
  const [files,setFiles]=useState<AccountAttachment[]|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const refresh=useCallback(async()=>{try{setFiles(await api.listAccountAttachments());setError('');}catch(e){setError(e instanceof Error?e.message:'Не удалось загрузить вложения.');}},[]);
  useEffect(()=>{void refresh();},[refresh]);
  const remove=async(file?:AccountAttachment)=>{
    if(busy||!window.confirm(file?'Удалить «'+file.name+'» без возможности восстановления?':'Удалить все вложения задач? Сами задачи останутся.'))return;
    setBusy(true);setError('');
    try{if(file)await api.deleteAccountAttachment(file.id);else await api.deleteAllAccountAttachments();await Promise.all([refresh(),state.refresh()]);onChanged?.();}
    catch(e){setError(e instanceof Error?e.message:'Не удалось удалить вложения.');}finally{setBusy(false);}
  };
  return <section aria-label="Хранилище вложений" style={{display:'grid',gap:12,padding:12}}>
    <strong>Хранилище вложений задач</strong><AttachmentStorageSummary storage={state.storage}/>
    {(error||state.error)&&<p role="alert" style={{color:'#dc6578'}}>{error||state.error}</p>}
    <button type="button" disabled={busy||!files?.length} onClick={()=>void remove()} style={{border:'1px solid currentColor',borderRadius:10,padding:8,color:'#dc6578'}}>Удалить все вложения</button>
    {files===null?<p>Загрузка файлов…</p>:!files.length?<p>Вложений пока нет.</p>:files.map(file=><div key={file.id} style={{display:'flex',gap:8,alignItems:'center',borderBottom:'1px solid rgba(128,128,160,.22)',padding:'8px 0'}}>
      <div style={{flex:1,minWidth:0,overflowWrap:'anywhere'}}><small>{file.parentTaskTitle?'Подзадача «'+file.taskTitle+'» · '+file.parentTaskTitle:'Задача «'+file.taskTitle+'»'}</small><div><a href={api.getTaskAttachmentDownloadUrl(file.taskId,file.id)} download={file.name}>{file.name}</a> · {formatStorageMiB(file.size)}</div></div>
      <button type="button" aria-label={'Удалить '+file.name} disabled={busy} onClick={()=>void remove(file)} style={{color:'#dc6578',padding:6}}>Удалить</button>
    </div>)}
  </section>;
}
