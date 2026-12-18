import {useEffect,useRef,useState} from 'react';
import {X,Search} from 'lucide-react';
import type {WorkSocialGuessIcon,WorkSocialPassportIcon} from './lib/api';
import {guessIcons,passportIcons,guessIcon,passportIcon} from './lib/workSocialVisual';

function IconSample({kind,id,size}:{kind:'passport'|'guess';id:WorkSocialPassportIcon|WorkSocialGuessIcon;size:number}){
 const ref=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
  const ctx=ref.current?.getContext('2d');if(!ctx)return;
  ctx.clearRect(0,0,96,96);
  if(kind==='guess')guessIcon(ctx,id as WorkSocialGuessIcon,48,48);
  else{ctx.save();ctx.translate(48,48);ctx.scale(1.7,1.7);passportIcon(ctx,id as WorkSocialPassportIcon,0,0,'#285575');ctx.restore();}
 },[kind,id]);
 return id==='none'?null:<canvas ref={ref} aria-hidden="true" width={96} height={96} style={{width:size,height:size,background:'#eef6fc',borderRadius:6}}/>;
}
export default function WorkSocialIconPicker({kind,value,onChange,disabled=false}:{kind:'passport'|'guess';value:WorkSocialPassportIcon|WorkSocialGuessIcon;onChange:(icon:string)=>void;disabled?:boolean}){
 const [open,setOpen]=useState(false),[search,setSearch]=useState('');
 const options=kind==='guess'?guessIcons:passportIcons,current=options.find(item=>item.id===value);
 return <div className="work-social-icon-picker"><button type="button" disabled={disabled} onClick={()=>{setSearch('');setOpen(true);}}><IconSample kind={kind} id={value} size={24}/> {current?.label??'Выбрать иконку'}</button>
 {open&&<div className="work-social-icon-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)setOpen(false);}}><section role="dialog" aria-modal="true" aria-label="Выбор иконки" className="work-social-icon-dialog"><header><strong>Выбор иконки</strong><button type="button" aria-label="Закрыть" onClick={()=>setOpen(false)}><X size={18}/></button></header><label><Search size={16}/><input autoFocus placeholder="Найти иконку" value={search} onChange={e=>setSearch(e.target.value)}/></label><div className="work-social-icon-grid">{options.filter(item=>item.label.toLocaleLowerCase('ru-RU').includes(search.toLocaleLowerCase('ru-RU'))).map(item=>{return <button key={item.id} type="button" aria-pressed={item.id===value} title={item.label} onClick={()=>{onChange(item.id);setOpen(false);}}><IconSample kind={kind} id={item.id} size={36}/><span>{item.label}</span></button>;})}</div></section></div>}
 </div>;
}
