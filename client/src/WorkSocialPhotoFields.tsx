
import {useEffect,useRef,useState,type ChangeEvent} from 'react';
import {MapPin,Trash2,Upload,Move} from 'lucide-react';
import WorkSocialIconPicker from './WorkSocialIconPicker';
import type {WorkSocialVisual,WorkSocialPhotoCrop} from './lib/api';
import {addVisualDetail,compressVisualPhoto,defaultPhotoCrop,guessPhotoCrop} from './lib/workSocialVisual';
type Details=Extract<WorkSocialVisual,{template:'space-details-v1'}>;
type Archive=Extract<WorkSocialVisual,{template:'space-archive-v1'}>;
type Comparison=Extract<WorkSocialVisual,{template:'space-then-now-v1'}>;
type Passport=Extract<WorkSocialVisual,{template:'space-passport-v1'|'space-birthday-v1'}>;

export function PhotoUpload({label,photo,disabled,onChange,onUploadDelta,maxLength,region='photo'}:{region?:string;maxLength?:number;label:string;photo:string;disabled:boolean;onChange:(photo:string)=>void;onUploadDelta?:(delta:number)=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const live=useRef(true),callback=useRef(onChange);callback.current=onChange;
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 async function upload(e:ChangeEvent<HTMLInputElement>){
  const file=e.target.files?.[0];e.target.value='';if(!file)return;
  setBusy(true);onUploadDelta?.(1);setError('');try{const result=await compressVisualPhoto(file,maxLength);if(live.current)callback.current(result);}
  catch(e){if(live.current)setError(e instanceof Error?e.message:'Не удалось загрузить фото');}finally{onUploadDelta?.(-1);if(live.current)setBusy(false);}
 }
 return <div className="work-social-photo-upload" data-region={region}><label><span><Upload size={15}/> {label}</span><input type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif,image/heic,image/heif" disabled={disabled||busy} onChange={e=>void upload(e)}/></label>
  {busy&&<small role="status">Обрабатываем фотографию…</small>}{photo&&<small>Фото загружено</small>}{error&&<small role="alert" className="work-social-danger">{error}</small>}
 </div>;
}

export function PhotoCropFields({crop,disabled,onChange,resetCrop=defaultPhotoCrop,maxZoom=2.5,region='photo'}:{region?:string;crop?:WorkSocialPhotoCrop;disabled:boolean;onChange:(crop:WorkSocialPhotoCrop)=>void;resetCrop?:WorkSocialPhotoCrop;maxZoom?:number}){
 const c=crop??resetCrop;
 return <div className="work-social-crop-fields" data-region={region}><div className="work-social-inline"><strong>Кадрирование</strong><button type="button" disabled={disabled} onClick={()=>onChange({...resetCrop})}>Сбросить</button></div>
  <label>Масштаб · {Math.round(c.zoom*100)}%<input type="range" min={1} max={maxZoom} step={.01} value={c.zoom} disabled={disabled} onChange={e=>onChange({...c,zoom:Number(e.target.value)})}/></label>
  <label>Горизонтальное положение<input type="range" min={0} max={1} step={.01} value={c.x} disabled={disabled} onChange={e=>onChange({...c,x:Number(e.target.value)})}/></label>
  <label>Вертикальное положение<input type="range" min={0} max={1} step={.01} value={c.y} disabled={disabled} onChange={e=>onChange({...c,y:Number(e.target.value)})}/></label>
 </div>;
}
export function DetailsPhotoFields({value,onChange,disabled,onUploadDelta,moving,onMoving,onSelected}:{value:Details;onChange:(v:Details)=>void;disabled:boolean;onUploadDelta?:(delta:number)=>void;moving:number|null;onMoving:(v:number|null)=>void;onSelected:(v:number|null)=>void}){
 return <div className="work-social-photo-fields">
  <label data-region="title">Название на фото<input disabled={disabled} maxLength={90} value={value.title??''} onChange={e=>onChange({...value,title:e.target.value})}/><small>{(value.title??'').length}/90</small></label>
  <PhotoUpload label="Фотография экспоната" photo={value.photo} disabled={disabled} onUploadDelta={onUploadDelta} onChange={photo=>{if(value.details.length&&!window.confirm('Заменить фотографию и сбросить метки?'))return;onChange({...value,photo,details:[],crop:{...defaultPhotoCrop}});onMoving(null);onSelected(null);}}/>
  {value.photo&&<><small>{moving!==null?'Нажмите на фото слева, чтобы перенести точку детали '+(moving+1):'Нажмите на нужную деталь на фото. Номер и точку на конце линии можно перетаскивать отдельно.'}</small>
   <div className="work-social-inline"><strong>{value.details.length}/5 деталей</strong>{value.details.length<5&&<button type="button" disabled={disabled} onClick={()=>{onChange({...value,details:addVisualDetail(value.details,.5,.5)});onMoving(value.details.length);onSelected(value.details.length);}}><MapPin size={15}/> Добавить метку</button>}</div>
   {value.details.length>3&&<small>Подписи сохраняются. При четырёх или пяти деталях размер текста подбирается автоматически.</small>}
   {value.details.map((d,i)=><div className="work-social-photo-detail" key={i}>
    <div className="work-social-inline"><strong>Деталь {i+1}</strong><button type="button" disabled={disabled} aria-pressed={moving===i} onClick={()=>onMoving(moving===i?null:i)}><Move size={14}/> Переместить</button><button type="button" disabled={disabled} aria-label={'Удалить деталь '+(i+1)} onClick={()=>{onChange({...value,details:value.details.filter((_,j)=>j!==i)});onMoving(null);onSelected(null);}}><Trash2 size={14}/></button></div>
    <label data-region={'detail.'+i+'.name'}>Название<input disabled={disabled} maxLength={60} value={d.name} onChange={e=>onChange({...value,details:value.details.map((item,j)=>j===i?{...item,name:e.target.value}:item)})}/><small>{(d.name).length}/60</small></label>
    {<label data-region={'detail.'+i+'.caption'}>Короткая подпись<input disabled={disabled} maxLength={90} value={d.caption} onChange={e=>onChange({...value,details:value.details.map((item,j)=>j===i?{...item,caption:e.target.value}:item)})}/><small>{(d.caption).length}/90</small></label>}
    {moving===i&&<div className="work-social-marker-coordinates"><label>По горизонтали, %<input type="number" min={0} max={100} step={1} value={Math.round(d.x*100)} disabled={disabled} onChange={e=>onChange({...value,details:value.details.map((item,j)=>j===i?{...item,x:Math.max(0,Math.min(100,Number(e.target.value)))/100}:item)})}/></label><label>По вертикали, %<input type="number" min={0} max={100} step={1} value={Math.round(d.y*100)} disabled={disabled} onChange={e=>onChange({...value,details:value.details.map((item,j)=>j===i?{...item,y:Math.max(0,Math.min(100,Number(e.target.value)))/100}:item)})}/></label></div>}
   </div>)}
  </>}
 </div>;
}
export function ThenNowPhotoFields({value,onChange,disabled,onUploadDelta,page}:{page:number;value:Comparison;onChange:(v:Comparison)=>void;disabled:boolean;onUploadDelta?:(delta:number)=>void}){
 const conclusions=value.conclusions??[value.changed,value.benefit];
 const sides=[{tag:'Тогда',photo:'thenPhoto',title:'thenTitle',year:'thenYear',crop:'thenCrop',cardCrop:'thenCardCrop',caption:'thenCaption',description:'changed'},
  {tag:'Сейчас',photo:'nowPhoto',title:'nowTitle',year:'nowYear',crop:'nowCrop',cardCrop:'nowCardCrop',caption:'nowCaption',description:'benefit'}] as const;
 return <div className="work-social-photo-fields">
  {page<3&&sides.filter((_,i)=>page===0||page===i+1).map(side=><div className="work-social-photo-detail" key={side.tag}>
   <strong>{side.tag}</strong>
   <PhotoUpload region={side.photo} label={'Фото: '+side.tag} photo={value[side.photo]} disabled={disabled} onUploadDelta={onUploadDelta} onChange={photo=>onChange({...value,[side.photo]:photo,[side.crop]:{...defaultPhotoCrop},[side.cardCrop]:{...defaultPhotoCrop}})}/>
   {value[side.photo]&&<PhotoCropFields region={side.photo} crop={page===0?value[side.crop]:value[side.cardCrop]??value[side.crop]} disabled={disabled} onChange={crop=>onChange(page===0?{...value,[side.crop]:crop,[side.cardCrop]:value[side.cardCrop]??value[side.crop]??{...defaultPhotoCrop}}:{...value,[side.cardCrop]:crop})}/>}
   {page===0?<><label data-region={side.title}>Название<input disabled={disabled} maxLength={60} value={value[side.title]} onChange={e=>onChange({...value,[side.title]:e.target.value})}/><small>{(value[side.title]).length}/60</small></label>
   <label data-region={side.year}>Год<input disabled={disabled} maxLength={16} placeholder="1961" value={value[side.year]??''} onChange={e=>onChange({...value,[side.year]:e.target.value})}/><small>{(value[side.year]??'').length}/16</small></label>
   <label data-region={side.description}>Описание на сравнении · {side.tag}<textarea rows={2} disabled={disabled} maxLength={150} value={value[side.description]} onChange={e=>onChange({...value,[side.description]:e.target.value.replace(/\s+/g,' ')})}/><small>{(value[side.description]).length}/150</small></label></>:<>
   <label data-region={side.caption}>Подпись на карточке «{side.tag}»<textarea disabled={disabled} rows={3} maxLength={300} placeholder={value[side.description]} value={value[side.caption]} onChange={e=>onChange({...value,[side.caption]:e.target.value.replace(/\s+/g,' ')})}/><small>{(value[side.caption]).length}/300</small></label>
   <small>Фото общее с обложкой, кадрирование этой карточки независимое. Без отдельной подписи используется описание со сравнения.</small></>}
  </div>)}
  {page===3&&<><strong>Выводы</strong>
  {conclusions.map((line,i)=><div className="work-social-inline" key={i}>
   <label data-region={'conclusion.'+i}>Вывод {i+1}<textarea disabled={disabled} rows={2} maxLength={150} value={line} onChange={e=>onChange({...value,conclusions:conclusions.map((c,j)=>i===j?e.target.value.replace(/\s+/g,' '):c)})}/><small>{(line).length}/150</small></label>
   {!disabled&&conclusions.length>1&&<button type="button" aria-label="Удалить вывод" onClick={()=>onChange({...value,conclusions:conclusions.filter((_,j)=>i!==j)})}><Trash2 size={16}/></button>}
  </div>)}
  {!disabled&&conclusions.length<6&&<button type="button" onClick={()=>onChange({...value,conclusions:[...conclusions,'']})}>+ Добавить вывод</button>}</>}
 </div>;
}

export function ArchivePhotoFields({value,onChange,disabled,onUploadDelta,selected,onSelected}:{value:Archive;onChange:(v:Archive)=>void;disabled:boolean;onUploadDelta?:(delta:number)=>void;selected:number|null;onSelected:(index:number|null)=>void}){
 const patch=(i:number,data:Partial<Archive['callouts'][number]>)=>onChange({...value,callouts:value.callouts.map((c,j)=>i===j?{...c,...data}:c)});
 return <div className="work-social-photo-fields">
  <label data-region="title">Название<input disabled={disabled} maxLength={90} value={value.title} onChange={e=>onChange({...value,title:e.target.value})}/><small>{(value.title).length}/90</small></label>
  <label data-region="year">Год<input disabled={disabled} maxLength={16} value={value.year} onChange={e=>onChange({...value,year:e.target.value})}/><small>{(value.year).length}/16</small></label>
  <PhotoUpload label="Архивная фотография" photo={value.photo} disabled={disabled} onUploadDelta={onUploadDelta} onChange={photo=>onChange({...value,photo,crop:{...defaultPhotoCrop}})}/>
  {value.photo&&<><PhotoCropFields crop={value.crop} disabled={disabled} onChange={crop=>onChange({...value,crop})}/>
   <div className="work-social-inline"><strong>Выноски · {value.callouts.length}/3</strong><button type="button" disabled={disabled||value.callouts.length>=3} onClick={()=>{onSelected(value.callouts.length);onChange({...value,callouts:[...value.callouts,{text:'',x:value.callouts.length%2?.85:.15,y:.15+value.callouts.length*.32,targetX:.5,targetY:.45+value.callouts.length*.1}]});}}><MapPin size={15}/> Добавить плашку</button></div>
   <small>Перетаскивайте плашку и точку на конце линии отдельно прямо на фото слева.</small>
   {value.callouts.map((c,i)=><div className="work-social-photo-detail" key={i}><div className="work-social-inline"><strong>Плашка {i+1}</strong><button type="button" disabled={disabled} aria-pressed={selected===i} onClick={()=>onSelected(selected===i?null:i)}><Move size={14}/> Выбрать</button><button type="button" aria-label={'Удалить плашку '+(i+1)} disabled={disabled} onClick={()=>{onChange({...value,callouts:value.callouts.filter((_,j)=>i!==j)});onSelected(null);}}><Trash2 size={15}/></button></div>
   <label data-region={'callout.'+i}>Дополнительная информация<input maxLength={90} disabled={disabled} value={c.text} onChange={e=>patch(i,{text:e.target.value})}/><small>{(c.text).length}/90</small></label>
   {selected===i&&<div className="work-social-marker-coordinates">{(['x','y','targetX','targetY'] as const).map((k,j)=><label key={k}>{['Плашка X','Плашка Y','Точка X','Точка Y'][j]}<input type="range" min={0} max={1} step={.01} disabled={disabled} value={c[k]} onChange={e=>patch(i,{[k]:Number(e.target.value)})}/></label>)}</div>}</div>)}
  </>}
  <label data-region="description">Что происходит<input disabled={disabled} maxLength={300} value={value.description} onChange={e=>onChange({...value,description:e.target.value})}/><small>{value.description.length}/300</small></label>
 </div>;
}

export function PassportPhotoFields({value,onChange,disabled,onUploadDelta}:{value:Passport;onChange:(v:Passport)=>void;disabled:boolean;onUploadDelta?:(delta:number)=>void}){
 const patch=(i:number,data:Partial<(typeof value.items)[number]>)=>onChange({...value,items:value.items.map((item,j)=>i===j?{...item,...data}:item)});
 return <div className="work-social-photo-fields">
  {value.template!=='space-birthday-v1'&&<label data-region="title">Название экспоната<input disabled={disabled} maxLength={90} value={value.title} onChange={e=>onChange({...value,title:e.target.value})}/><small>{(value.title).length}/90</small></label>}
  <PhotoUpload label={value.template==='space-birthday-v1'?'Фотография именинника':'Фотография экспоната'} photo={value.photo} disabled={disabled} onUploadDelta={onUploadDelta} onChange={photo=>onChange({...value,photo,crop:{...defaultPhotoCrop}})}/>
  {value.photo&&<PhotoCropFields crop={value.crop} disabled={disabled} onChange={crop=>onChange({...value,crop})}/>}
  {value.template==='space-birthday-v1'&&<label data-region="title"><textarea aria-label="Заголовок под фото" disabled={disabled} rows={2} maxLength={120} value={value.title} onChange={e=>onChange({...value,title:e.target.value.replace(/[\r\n\t]/g,' ')})}/><small>{value.title.length}/120</small></label>}
  {value.template!=='space-birthday-v1'&&<>
  <div className="work-social-inline"><strong>Характеристики · {value.items.length}/6</strong><button type="button" disabled={disabled||value.items.length>=6} onClick={()=>onChange({...value,items:[...value.items,{icon:'info',label:'',value:''}]})}>＋ Добавить пункт</button></div><small>От 3 до 6 характеристик.</small>
  {value.items.map((item,i)=><div className="work-social-photo-detail" key={i}><div className="work-social-inline"><strong>Пункт {i+1}</strong><button type="button" disabled={disabled||value.items.length<=3} aria-label={'Удалить пункт '+(i+1)} onClick={()=>onChange({...value,items:value.items.filter((_,j)=>j!==i)})}><Trash2 size={15}/></button></div>
   <div className="work-social-icon-field" data-region={'item.'+i+'.icon'}><span>Иконка</span><WorkSocialIconPicker kind="passport" disabled={disabled} value={item.icon} onChange={icon=>patch(i,{icon:icon as typeof item.icon})}/></div>
   <div className="work-social-passport-item"><label data-region={'item.'+i+'.label'}>Название<input disabled={disabled} maxLength={48} value={item.label} onChange={e=>patch(i,{label:e.target.value})}/><small>{(item.label).length}/48</small></label><label data-region={'item.'+i+'.value'}>Пояснение<input disabled={disabled} maxLength={90} value={item.value} onChange={e=>patch(i,{value:e.target.value})}/><small>{(item.value).length}/90</small></label></div>
  </div>)}
  <div className="work-social-inline"><strong>Интересные факты · {value.facts.length}/3</strong><button type="button" disabled={disabled||value.facts.length>=3} onClick={()=>onChange({...value,facts:[...value.facts,'']})}>＋ Добавить факт</button></div>
  {value.facts.map((fact,i)=><div className="work-social-photo-detail" key={i}><label data-region={'fact.'+i}>Факт {i+1}<textarea rows={2} maxLength={150} disabled={disabled} value={fact} onChange={e=>onChange({...value,facts:value.facts.map((f,j)=>i===j?e.target.value.replace(/[\r\n\t]/g,' '):f)})}/><small>{(fact).length}/150</small></label>{value.facts.length>1&&<button type="button" disabled={disabled} onClick={()=>onChange({...value,facts:value.facts.filter((_,j)=>j!==i)})}><Trash2 size={14}/> Удалить</button>}</div>)}
  </>}
 </div>;
}

export function GuessPhotoFields({value,onChange,disabled,onUploadDelta}:{value:Extract<WorkSocialVisual,{template:'space-guess-v1'}>;onChange:(v:Extract<WorkSocialVisual,{template:'space-guess-v1'}>)=>void;disabled:boolean;onUploadDelta?:(delta:number)=>void}){
 const patch=(i:number,data:Partial<(typeof value.options)[number]>)=>onChange({...value,options:value.options.map((o,j)=>i===j?{...o,...data}:o)});
 return <div className="work-social-photo-fields">
  <PhotoUpload label="Фотография экспоната" photo={value.photo} disabled={disabled} onUploadDelta={onUploadDelta} onChange={photo=>onChange({...value,photo,crop:{...guessPhotoCrop}})}/>
  {value.photo&&<PhotoCropFields crop={value.crop} resetCrop={guessPhotoCrop} maxZoom={7} disabled={disabled} onChange={crop=>onChange({...value,crop})}/>}
  <label className="work-social-guess-ripple" data-region="photo"><input type="checkbox" checked={value.ripple!==false} disabled={disabled} onChange={e=>onChange({...value,ripple:e.target.checked})}/> Плёночная рябь на фотографии</label>
  <small>Лёгкая зернистость и горизонтальная фактура скрывают дефекты увеличенного кадра. Эффект применяется к PNG и предпросмотру.</small>
  <label data-region="question">Вопрос<input disabled={disabled} maxLength={90} value={value.question} onChange={e=>onChange({...value,question:e.target.value})}/><small>{(value.question).length}/90</small></label>
  <strong>Три варианта ответа</strong>
  {value.options.map((o,i)=><div className="work-social-photo-detail" key={i}>
   <label data-region={'option.'+i+'.label'}>Вариант {i+1}<input disabled={disabled} maxLength={48} value={o.label} onChange={e=>patch(i,{label:e.target.value})}/><small>{(o.label).length}/48</small></label>
   <div className="work-social-icon-field" data-region={'option.'+i+'.icon'}><span>Иконка</span><WorkSocialIconPicker kind="guess" disabled={disabled} value={o.icon} onChange={icon=>patch(i,{icon:icon as typeof o.icon})}/></div>
  </div>)}
 </div>;
}
