import {useState} from 'react';
import {X,Search,Rocket,Satellite,Orbit,Star,Calendar,Weight,Ruler,Globe,Clock,Gauge,UserRound,Info,Ship,RadioTower,Space,Flame,Telescope,Planet,Sun,Gift,Cake,PartyPopper,Blocks,SatelliteDish,Car,Box} from 'lucide-react';
import type {WorkSocialGuessIcon,WorkSocialPassportIcon} from './lib/api';
import {guessIcons,passportIcons} from './lib/workSocialVisual';
const icons:Record<string,typeof Rocket>={rocket:Rocket,ship:Ship,station:Orbit,suit:UserRound,satellite:Satellite,engine:Flame,rover:Car,telescope:Telescope,capsule:Box,antenna:RadioTower,planet:Globe,moon:Planet,astronaut:UserRound,module:Blocks,shuttle:Rocket,probe:SatelliteDish,dish:SatelliteDish,solar:Sun,orbit:Orbit,meteor:Star,calendar:Calendar,weight:Weight,ruler:Ruler,globe:Globe,clock:Clock,gauge:Gauge,user:UserRound,star:Star,info:Info,none:Space};
export default function WorkSocialIconPicker({kind,value,onChange,disabled=false}:{kind:'passport'|'guess';value:WorkSocialPassportIcon|WorkSocialGuessIcon;onChange:(icon:string)=>void;disabled?:boolean}){
 const [open,setOpen]=useState(false),[search,setSearch]=useState('');
 const options=kind==='guess'?guessIcons:passportIcons,current=options.find(item=>item.id===value),Icon=icons[value]??Info;
 return <div className="work-social-icon-picker"><button type="button" disabled={disabled} onClick={()=>{setSearch('');setOpen(true);}}><Icon size={20}/> {current?.label??'Выбрать иконку'}</button>
 {open&&<div className="work-social-icon-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)setOpen(false);}}><section role="dialog" aria-modal="true" aria-label="Выбор иконки" className="work-social-icon-dialog"><header><strong>Выбор иконки</strong><button type="button" aria-label="Закрыть" onClick={()=>setOpen(false)}><X size={18}/></button></header><label><Search size={16}/><input autoFocus placeholder="Найти иконку" value={search} onChange={e=>setSearch(e.target.value)}/></label><div className="work-social-icon-grid">{options.filter(item=>item.label.toLocaleLowerCase('ru-RU').includes(search.toLocaleLowerCase('ru-RU'))).map(item=>{const Component=icons[item.id]??Info;return <button key={item.id} type="button" aria-pressed={item.id===value} title={item.label} onClick={()=>{onChange(item.id);setOpen(false);}}><Component size={28}/><span>{item.label}</span></button>;})}</div></section></div>}
 </div>;
}
