import type {WorkSocialVisual,WorkSocialCard,WorkSocialBranding,WorkSocialPhotoCrop,WorkSocialMarkerStyle,WorkSocialPassportIcon,WorkSocialGuessIcon} from './api';

export function applyVisualBranding(value:WorkSocialVisual,branding:WorkSocialBranding|null){
 if(!branding)return value;
 // Saved selections belong to the individual layout, while the organization setting is a default for legacy/new layouts.
 const ownLogo=value.logoMode==='custom'||value.logoMode==='none'||value.logo!==undefined;
 const logo=value.logoMode==='none'?undefined:ownLogo?value.logo:branding.logoConfigured?branding.logo||undefined:branding.logo||value.logo;
 const brand=branding.brand||value.brand,logoScale=ownLogo?value.logoScale??branding.logoScale:branding.logoScale??value.logoScale;
 return logo===value.logo&&brand===value.brand&&logoScale===value.logoScale?value:{...value,logo,brand,logoScale};
}
export const DEFAULT_VISUAL_LOGO_SCALE=120;
export const MAX_VISUAL_SAVED_LOGOS=12;
export const MIN_VISUAL_LOGO_SCALE=50;
export const MAX_VISUAL_LOGO_SCALE=155;
export function isVisualLogoScale(value:unknown):value is number{return typeof value==='number'&&Number.isInteger(value)&&value>=MIN_VISUAL_LOGO_SCALE&&value<=MAX_VISUAL_LOGO_SCALE;}
export function visualLogoSlot(scale=DEFAULT_VISUAL_LOGO_SCALE,right=1000){
 const factor=(isVisualLogoScale(scale)?scale:DEFAULT_VISUAL_LOGO_SCALE)/100;
 const width=240*factor,height=103*factor;
 return {x:right-width,y:90-height/2,width,height};
}
export const spaceTemplate={id:'space-number-v1',rubric:'Космос в цифрах',width:1080,height:1080} as const;
export const threeTemplate={id:'space-three-v1',rubric:'Три детали (архивный макет)',width:1080,height:1080} as const;
export const detailsTemplate={id:'space-details-v1',rubric:'Интересные детали',width:1080,height:1080} as const;
export const thenNowTemplate={id:'space-then-now-v1',rubric:'Тогда/сейчас',width:1080,height:1080} as const;
export const archiveTemplate={id:'space-archive-v1',rubric:'Архивный кадр',width:1080,height:1080} as const;
export const passportTemplate={id:'space-passport-v1',rubric:'Паспорт экспоната',width:1080,height:1080} as const;
export const birthdayTemplate={id:'space-birthday-v1',rubric:'День рождения',width:1080,height:1080} as const;
export const passportIcons:readonly {id:WorkSocialPassportIcon;label:string}[]=[{"id":"calendar","label":"Год"},{"id":"weight","label":"Масса"},{"id":"ruler","label":"Размер"},{"id":"rocket","label":"Миссия"},{"id":"globe","label":"Страна"},{"id":"clock","label":"Время"},{"id":"gauge","label":"Скорость"},{"id":"user","label":"Создатель"},{"id":"star","label":"Особенность"},{"id":"info","label":"Информация"}];
export const guessTemplate={id:'space-guess-v1',rubric:'Угадай по детали',width:1080,height:1080} as const;
export const guessPhotoCrop:WorkSocialPhotoCrop={zoom:2,x:.5,y:.5};
export const guessIcons:readonly {id:WorkSocialGuessIcon;label:string}[]=[{id:'rocket',label:'Ракета'},{id:'ship',label:'Космический корабль'},{id:'station',label:'Орбитальная станция'},{id:'suit',label:'Скафандр'},{id:'satellite',label:'Спутник'},{id:'engine',label:'Ракетный двигатель'},{id:'rover',label:'Планетоход'},{id:'telescope',label:'Телескоп'},{id:'capsule',label:'Спускаемый аппарат'},{id:'antenna',label:'Антенна'},{id:'planet',label:'Планета'},{id:'moon',label:'Луна'},{id:'astronaut',label:'Космонавт'},{id:'module',label:'Космический модуль'},{id:'shuttle',label:'Шаттл'},{id:'probe',label:'Межпланетная станция'},{id:'dish',label:'Радиотелескоп'},{id:'solar',label:'Солнечная батарея'},{id:'orbit',label:'Орбита'},{id:'meteor',label:'Метеорит'},{id:'none',label:'Без иконки'}];
export const questionTemplate={id:'space-question-v1',rubric:'Вопрос от посетителя',width:1080,height:1080} as const;
export const universalTemplate={id:'space-universal-v1',rubric:'Универсальная',width:1080,height:1080} as const;
export const visualTemplates=[universalTemplate,birthdayTemplate,spaceTemplate,questionTemplate] as const;
export const allVisualTemplates=[...visualTemplates,detailsTemplate,thenNowTemplate,archiveTemplate,passportTemplate,guessTemplate,threeTemplate] as const;
export type VisualTemplateId=WorkSocialVisual['template'];
const rubricKey=(v:string)=>v.trim().replace(/\s+/gu,' ').normalize('NFC').toLocaleLowerCase('ru-RU');
export function templateForRubric(rubric:string){const key=rubricKey(rubric);return key==='три детали'?detailsTemplate:allVisualTemplates.find(t=>rubricKey(t.rubric)===key);}
export function isSpaceRubric(value:string){return templateForRubric(value)?.id===spaceTemplate.id;}
export const SPACE_BRAND_SUGGESTION='Центр «Космонавтика и авиация»';
export const emptyPassportItem=()=>({icon:'info' as const,label:'',value:''});
export function ensurePassportRows(v:WorkSocialVisual):WorkSocialVisual{return v.template==='space-passport-v1'&&v.items.length<3?{...v,items:[...v.items,...Array.from({length:3-v.items.length},emptyPassportItem)]}:v;}
export function emptyVisual(template:VisualTemplateId,brand=''):WorkSocialVisual{
 const common={brand,season:'normal' as const};
 switch(template){
  case 'space-guess-v1':return {template,photo:'',crop:{...guessPhotoCrop},ripple:true,question:'Что это за экспонат?',options:[{icon:'suit',label:''},{icon:'engine',label:''},{icon:'satellite',label:''}],...common};
  case 'space-question-v1':return {template,question:'',slides:[{icon:'none',text:''}],...common};
  case 'space-universal-v1':return {template,title:'',caption:'',...common};
  case 'space-number-v1':return {template,value:'',unit:'',caption:'',...common};
  case 'space-three-v1':return {template,title:'',detail1:'',detail2:'',detail3:'',...common};
  case 'space-details-v1':return {template,photo:'',title:'',details:[],...common};
  case 'space-birthday-v1':return {template,photo:'',title:'',items:[],facts:[],...common};
  case 'space-passport-v1':return {template,photo:'',title:'',items:Array.from({length:3},emptyPassportItem),facts:[''],...common};
  case 'space-archive-v1':return {template,photo:'',title:'',year:'',callouts:[],description:'',...common};
  case 'space-then-now-v1':return {template,thenPhoto:'',nowPhoto:'',thenTitle:'',nowTitle:'',thenCaption:'',nowCaption:'',thenYear:'',nowYear:'',changed:'',benefit:'',conclusions:[''],...common};
 }
}
export const emptySpaceVisual=()=>emptyVisual(spaceTemplate.id);
export const MAX_VISUAL_PHOTO_LENGTH=600000;
export function isVisualPhoto(s:string){return s.length<=MAX_VISUAL_PHOTO_LENGTH&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(s);}
export function isPhotoTemplate(v:WorkSocialVisual){return (v.template==='space-question-v1'&&!!v.photo)||v.template==='space-details-v1'||v.template==='space-then-now-v1'||v.template==='space-archive-v1'||v.template==='space-passport-v1'||v.template==='space-birthday-v1'||v.template==='space-universal-v1'||v.template==='space-guess-v1';}
export function visualPageCount(v:WorkSocialVisual){
 if(v.template==='space-question-v1')return v.slides.length+1;
 if(v.template==='space-then-now-v1')return 4;
 return 1+('cards' in v?v.cards?.length??0:0);
}
export function patchVisualCard(v:WorkSocialVisual,page:number,change:Partial<WorkSocialCard>):WorkSocialVisual{
 if(v.template!=='space-universal-v1'&&v.template!=='space-birthday-v1'&&v.template!=='space-number-v1')return v;
 const index=page-1;
 if(!Number.isInteger(index)||index<0||!v.cards||index>=v.cards.length)return v;
 return {...v,cards:v.cards.map((card,i)=>i===index?{...card,...change}:card)};
}
export function hasPhotoPayload(v:WorkSocialVisual){
 if(v.logo===''||('cards' in v&&v.cards?.some(c=>c.photo!==undefined&&!isVisualPhoto(c.photo))))return false;
 if(v.template==='space-then-now-v1')return isVisualPhoto(v.thenPhoto)&&isVisualPhoto(v.nowPhoto);
 return !('photo' in v)||v.photo===undefined||isVisualPhoto(v.photo);
}
export const defaultPhotoCrop:WorkSocialPhotoCrop={zoom:1,x:.5,y:.5};
export function validPhotoCrop(v:WorkSocialPhotoCrop|undefined,maxZoom=2.5){return v===undefined||Boolean(v&&Number.isFinite(v.zoom)&&v.zoom>=1&&v.zoom<=maxZoom&&Number.isFinite(v.x)&&v.x>=0&&v.x<=1&&Number.isFinite(v.y)&&v.y>=0&&v.y<=1);}
export function validSpaceVisual(v:WorkSocialVisual,allowLegacyPassport=false){
 const field=(s:string,max:number,required=false)=>s.length<=max&&!/[\r\n\t]/.test(s)&&(!required||!!s.trim());
 if(v.logoMode!==undefined&&v.logoMode!=='custom'&&v.logoMode!=='none'||v.logoMode==='custom'&&(!v.logo||!isVisualLogo(v.logo))||v.logoMode==='none'&&!!v.logo||v.logoScale!==undefined&&!isVisualLogoScale(v.logoScale)||v.logo!==undefined&&!isVisualLogo(v.logo)||!field(v.brand,60)||(v.season!==undefined&&v.season!=='normal'&&v.season!=='winter'))return false;
 if('cards' in v&&v.cards&&(v.cards.length>19||!v.cards.every(c=>field(c.caption,300,!c.photo)&&validPhotoCrop(c.crop)&&(c.photo===undefined||isVisualPhoto(c.photo)))))return false;
 if(v.template==='space-question-v1')return validPhotoCrop(v.crop)&&(v.photo===undefined||isVisualPhoto(v.photo))&&field(v.question,180,true)&&v.slides.length>=1&&v.slides.length<=19&&v.slides.every(s=>guessIcons.some(k=>k.id===s.icon)&&field(s.text,300,true));
 if(v.template==='space-universal-v1')return validPhotoCrop(v.crop)&&(v.photo===undefined||isVisualPhoto(v.photo))&&field(v.title,65)&&field(v.caption,120,!v.photo&&!v.title.trim());
 if(v.template==='space-number-v1')return field(v.value,14,true)&&/^[-+−≈~]?\s*\d[\d ,.]*$/.test(v.value.trim())&&field(v.unit,48)&&field(v.caption,160,true);
 if(v.template==='space-three-v1')return field(v.title,90,true)&&[v.detail1,v.detail2,v.detail3].every(s=>field(s,130,true));
 if(v.template==='space-guess-v1')return (v.ripple===undefined||typeof v.ripple==='boolean')&&validPhotoCrop(v.crop,7)&&isVisualPhoto(v.photo)&&field(v.question,90,true)&&v.options.length===3&&v.options.every(o=>guessIcons.some(k=>k.id===o.icon)&&field(o.label,48,true));
 if(v.template==='space-birthday-v1')return validPhotoCrop(v.crop)&&isVisualPhoto(v.photo)&&field(v.title,120,true)&&v.items.length<=6&&v.items.every(i=>passportIcons.some(k=>k.id===i.icon)&&field(i.label,48,true)&&field(i.value,90,true))&&v.facts.length<=3&&v.facts.every(f=>field(f,150,true));
 if(v.template==='space-passport-v1')return validPhotoCrop(v.crop)&&isVisualPhoto(v.photo)&&field(v.title,90,true)&&(allowLegacyPassport||v.items.length>=3)&&v.items.length<=6&&v.items.every(i=>passportIcons.some(k=>k.id===i.icon)&&field(i.label,48,true)&&field(i.value,90,true))&&v.facts.length>=1&&v.facts.length<=3&&v.facts.every(f=>field(f,150,true));
 if(v.template==='space-archive-v1')return validPhotoCrop(v.crop)&&isVisualPhoto(v.photo)&&field(v.title,90,true)&&field(v.year,16,true)&&field(v.description,300,true)&&v.callouts.length<=3&&v.callouts.every(c=>field(c.text,90,true)&&[c.x,c.y,c.targetX,c.targetY].every(n=>Number.isFinite(n)&&n>=0&&n<=1));
 if(v.template==='space-details-v1')return field(v.title??'',90)&&validPhotoCrop(v.crop)&&(v.markerStyle===undefined||v.markerStyle==='dark'||v.markerStyle==='light')&&isVisualPhoto(v.photo)&&v.details.length>=1&&v.details.length<=5&&v.details.every(d=>Number.isFinite(d.x)&&Number.isFinite(d.y)&&d.x>=0&&d.x<=1&&d.y>=0&&d.y<=1&&((d.markerX===undefined&&d.markerY===undefined)||[d.markerX,d.markerY].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1))&&field(d.name,60,true)&&field(d.caption,90));
 return field(v.thenYear??'',16)&&field(v.nowYear??'',16)&&validPhotoCrop(v.thenCrop)&&validPhotoCrop(v.nowCrop)&&validPhotoCrop(v.thenCardCrop)&&validPhotoCrop(v.nowCardCrop)&&isVisualPhoto(v.thenPhoto)&&isVisualPhoto(v.nowPhoto)&&field(v.thenTitle,60,true)&&field(v.nowTitle,60,true)&&field(v.thenCaption,300)&&field(v.nowCaption,300)&&(!v.conclusions||(v.conclusions.length>=1&&v.conclusions.length<=6&&v.conclusions.every(c=>field(c,150,true))))&&field(v.changed,150,true)&&field(v.benefit,150,true);
}
export function addVisualDetail(details:Extract<WorkSocialVisual,{template:'space-details-v1'}>['details'],x:number,y:number){
 if(details.length>=5||!Number.isFinite(x)||!Number.isFinite(y))return details;
 return [...details,{x:Math.min(1,Math.max(0,x)),y:Math.min(1,Math.max(0,y)),name:'',caption:''}];
}
export function containedPhotoRect(iw:number,ih:number,x:number,y:number,w:number,h:number){
 const scale=Math.min(w/iw,h/ih),width=iw*scale,height=ih*scale;
 return {x:x+(w-width)/2,y:y+(h-height)/2,width,height};
}
export function loadVisualPhoto(src:string):Promise<HTMLImageElement>{
 return new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(Error('Не удалось прочитать фотографию'));image.src=src;});
}
export async function compressVisualPhoto(file:File,maxLength=MAX_VISUAL_PHOTO_LENGTH){
 if(!/^image\/(jpeg|png|webp|avif|gif|heic|heif)$/i.test(file.type)||file.size>25*1024*1024)throw Error('Выберите изображение до 25 МБ (JPEG, PNG, WebP или другой поддерживаемый формат)');
 const url=URL.createObjectURL(file);
 try{
  const image=await loadVisualPhoto(url),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  if(!ctx||!image.naturalWidth||!image.naturalHeight)throw Error('Не удалось обработать фотографию');
  for(const max of [1440,1200,960,760,600]){
   const scale=Math.min(1,max/Math.max(image.naturalWidth,image.naturalHeight));canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
   ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
   for(const quality of [.86,.74,.62,.48]){const data=canvas.toDataURL('image/jpeg',quality);if(data.length<=maxLength&&isVisualPhoto(data))return data;}
  }
  throw Error('Не удалось уменьшить размер фотографии');
 }finally{URL.revokeObjectURL(url);}
}
export function isVisualLogo(s:string){return s.length<=160000&&/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(s);}
export async function compressVisualLogo(file:File){
 if(!/^image\/(png|jpeg|webp|avif)$/i.test(file.type)||file.size>10*1024*1024)throw Error('Выберите PNG, JPEG или WebP до 10 МБ');
 const url=URL.createObjectURL(file);
 try{
  const image=await loadVisualPhoto(url),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(!ctx||!image.naturalWidth||!image.naturalHeight)throw Error('Не удалось прочитать логотип');
  for(const max of [512,400,320,256,192,128]){
   const scale=Math.min(1,max/Math.max(image.naturalWidth,image.naturalHeight));
   canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
   ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const data=canvas.toDataURL('image/png');if(isVisualLogo(data))return data;
  }
  throw Error('Не удалось уменьшить логотип');
 }finally{URL.revokeObjectURL(url);}
}
function fit(ctx:CanvasRenderingContext2D,value:string,max:number,start:number,weight=600){
 let size=start;do{ctx.font=weight+' '+size+'px '+visualFontFamily(ctx);if(ctx.measureText(value).width<=max)return size;size-=2;}while(size>12);
 return size;
}
function wrap(ctx:CanvasRenderingContext2D,text:string,width:number){
 const rows:string[]=[];let line='';
 for(const word of text.trim().split(/\s+/u)){
  if(ctx.measureText((line?line+' ':'')+word).width<=width){line=(line?line+' ':'')+word;continue;}
  if(line){rows.push(line);line='';}
  for(const char of word){if(line&&ctx.measureText(line+char).width>width){rows.push(line);line='';}line+=char;}
 }
 if(line)rows.push(line);return rows;
}
function drawSpaceBackground(ctx:CanvasRenderingContext2D){
 const background=ctx.createLinearGradient(0,0,1080,1080);background.addColorStop(0,'#0B1930');background.addColorStop(1,'#243C63');ctx.fillStyle=background;ctx.fillRect(0,0,1080,1080);
 // Fixed ornaments: the preview and exported image are drawn by exactly the same renderer.
 ctx.save();ctx.translate(850,255);ctx.rotate(-.56);ctx.strokeStyle='rgba(137,190,228,.22)';ctx.lineWidth=2;
 for(const r of [130,195,265,335]){ctx.beginPath();ctx.ellipse(0,0,r,r*.49,0,0,Math.PI*2);ctx.stroke();}
 ctx.restore();
 for(let i=0;i<55;i++){const x=(i*173+31)%1080,y=(i*257+61)%1080;ctx.fillStyle=i%6===0?'#BDE5F2':'rgba(217,235,255,.28)';ctx.beginPath();ctx.arc(x,y,i%6===0?2.6:1.2,0,Math.PI*2);ctx.fill();}
}
function renderNumber(canvas:HTMLCanvasElement,v:Extract<WorkSocialVisual,{template:'space-number-v1'}>){
 canvas.width=spaceTemplate.width;canvas.height=spaceTemplate.height;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Не удалось создать изображение');
 drawSpaceBackground(ctx);
 ctx.fillStyle='#A8D9EE';ctx.font='700 35px '+visualFontFamily(ctx);ctx.textBaseline='top';rubricHeading(ctx,'КОСМОС В ЦИФРАХ');
 ctx.fillRect(80,145,80,5);ctx.fillStyle='#FFFFFF';ctx.textBaseline='alphabetic';
 region(ctx,'value',80,215,920,310);region(ctx,'unit',80,530,920,100);region(ctx,'caption',80,648,920,292);
 const value=v.value.trim()||'—';fit(ctx,value,920,260,700);ctx.fillText(value,80,515);
 ctx.fillStyle='#A8D9EE';fit(ctx,v.unit.trim(),920,65,600);ctx.fillText(v.unit.trim(),85,610);
 ctx.fillStyle='#FFFFFF';let size=56;let rows:string[]=[];
 do{ctx.font='500 '+size+'px '+visualFontFamily(ctx);rows=wrap(ctx,v.caption||'Дополнительная информация',920);if(rows.length*size*1.22<=220)break;size-=2;}while(size>=20);
 for(let i=0;i<rows.length;i++)ctx.fillText(rows[i],80,720+i*size*1.22);
 ctx.fillStyle='#A8D9EE';ctx.fillRect(80,965,920,2);ctx.fillStyle='#D3E5F5';fit(ctx,v.brand.trim(),920,30,500);ctx.fillText(v.brand.trim(),80,1010);
}

// Wrap at word boundaries first. Prefer a one-pixel font reduction to breaking a word.
export function passportTextLayout(text:string,width:number,height:number,start:number,measure:(value:string,size:number)=>number){
 const words=text.trim().split(/\s+/u).filter(Boolean);
 for(let size=start;size>=8;size--){
  if(words.some(w=>measure(w,size)>width))continue;
  const lines:string[]=[];let line='';
  for(const word of words){const candidate=line?line+' '+word:word;if(line&&measure(candidate,size)>width){lines.push(line);line=word;}else line=candidate;}
  if(line)lines.push(line);
  if(lines.length*size*1.22<=height)return {lines,size,lineHeight:size*1.22};
 }
 // Exceptional long unbroken words: balanced fragments, avoiding an orphan letter.
 const size=8,lines:string[]=[];
 for(const word of words){const chars=Array.from(word);let from=0;while(from<chars.length){let end=from+1;while(end<chars.length&&measure(chars.slice(from,end+1).join(''),size)<=width)end++;if(chars.length-end===1&&end-from>2)end--;lines.push(chars.slice(from,end).join(''));from=end;}}
 const fitted=Math.min(size,height/(Math.max(1,lines.length)*1.22));return {lines,size:fitted,lineHeight:fitted*1.22};
}
// Resolve the smallest legible size once for the whole set rather than per card/page.
export function sharedVisualTextSize(values:readonly string[],width:number,height:number,start:number,measure:(value:string,size:number)=>number){
 return values.reduce((size,value)=>Math.min(size,passportTextLayout(value,width,height,start,measure).size),start);
}
function sharedText(ctx:CanvasRenderingContext2D,values:readonly string[],width:number,height:number,start:number,weight=500){
 return sharedVisualTextSize(values,width,height,start,(text,size)=>{ctx.font=weight+' '+size+'px '+visualFontFamily(ctx);return ctx.measureText(text).width;});
}
function topAlignedText(ctx:CanvasRenderingContext2D,value:string,x:number,y:number,width:number,height:number,size:number,weight=500){
 const layout=passportTextLayout(value,width,height,size,(text,font)=>{ctx.font=weight+' '+font+'px '+visualFontFamily(ctx);return ctx.measureText(text).width;});
 ctx.font=weight+' '+size+'px '+visualFontFamily(ctx);ctx.textBaseline='top';
 layout.lines.forEach((row,i)=>ctx.fillText(row,x,y+i*size*1.22,width));
}
function centeredText(ctx:CanvasRenderingContext2D,value:string,x:number,y:number,width:number,height:number,start:number,weight=500,lockedSize?:number){
 const layout=passportTextLayout(value,width,height,start,(text,size)=>{ctx.font=weight+' '+size+'px '+visualFontFamily(ctx);return ctx.measureText(text).width;});
 const size=lockedSize??layout.size;
 const lines=lockedSize===undefined?layout.lines:passportTextLayout(value,width,height,size,(text,font)=>{ctx.font=weight+' '+font+'px '+visualFontFamily(ctx);return ctx.measureText(text).width;}).lines;
 ctx.font=weight+' '+size+'px '+visualFontFamily(ctx);ctx.textBaseline='middle';
 const top=y+(height-lines.length*size*1.22)/2;
 lines.forEach((row,i)=>ctx.fillText(row,x,top+(i+.5)*size*1.22,width));
 ctx.textBaseline='top';
}
function textBlock(ctx:CanvasRenderingContext2D,value:string,x:number,y:number,width:number,height:number,start:number,weight=500){
 let size=start,rows:string[]=[];
 do{ctx.font=weight+' '+size+'px '+visualFontFamily(ctx);rows=wrap(ctx,value,width);if(rows.length*size*1.22<=height||size<=12)break;size-=2;}while(true);
 ctx.save();ctx.beginPath();ctx.rect(x,y,width,height);ctx.clip();rows.forEach((row,i)=>ctx.fillText(row,x,y+i*size*1.22));ctx.restore();
}
function renderThree(canvas:HTMLCanvasElement,v:Extract<WorkSocialVisual,{template:'space-three-v1'}>){
 canvas.width=1080;canvas.height=1080;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Не удалось создать изображение');
 drawSpaceBackground(ctx);
 ctx.textBaseline='top';ctx.fillStyle='#A8D9EE';ctx.font='700 35px '+visualFontFamily(ctx);rubricHeading(ctx,'ТРИ ДЕТАЛИ');
 region(ctx,'title',80,174,920,140);ctx.fillRect(80,145,80,5);ctx.fillStyle='#fff';textBlock(ctx,v.title||'Название экспоната или темы',80,174,920,140,60,700);
 [v.detail1,v.detail2,v.detail3].forEach((detail,i)=>{
  const y=330+i*205;region(ctx,'detail'+(i+1),80,y,920,180);ctx.fillStyle='rgba(168,217,238,.10)';ctx.fillRect(80,y,920,180);
  ctx.fillStyle='#A8D9EE';ctx.font='700 58px '+visualFontFamily(ctx);ctx.fillText('0'+(i+1),106,y+33);
  ctx.fillStyle='#fff';textBlock(ctx,detail||'Добавьте деталь',225,y+28,745,125,43);
 });
 ctx.fillStyle='#A8D9EE';ctx.fillRect(80,965,920,2);ctx.fillStyle='#D3E5F5';ctx.textBaseline='alphabetic';fit(ctx,v.brand.trim(),920,30,500);ctx.fillText(v.brand.trim(),80,1010);
}

export const visualRadius=24;
type PhotoRect={x:number;y:number;width:number;height:number};
export type VisualRegion=PhotoRect&{field:string;hit?:boolean};
export type VisualRenderOptions={fontFamily?:string;regions?:VisualRegion[]};
const renderOptions=new WeakMap<CanvasRenderingContext2D,VisualRenderOptions&{headerWidth?:number}>();
function rubricHeading(ctx:CanvasRenderingContext2D,title:string){const width=renderOptions.get(ctx)?.headerWidth??920;fit(ctx,title,width,35,700);ctx.fillText(title,80,84,width);}
function visualFontFamily(ctx:CanvasRenderingContext2D){const family=renderOptions.get(ctx)?.fontFamily;return family?family+', Arial, sans-serif':'Arial, sans-serif';}
function region(ctx:CanvasRenderingContext2D,field:string,x:number,y:number,width:number,height:number,hit=true){renderOptions.get(ctx)?.regions?.push({field,x,y,width,height,hit});}
export function visualRegionAt(regions:readonly VisualRegion[],x:number,y:number){return [...regions].reverse().find(r=>r.hit!==false&&pointInPhotoFrame(r,x,y));}
export function alignedLogoRect(iw:number,ih:number,scale:number|undefined,right:number){
 const slot=visualLogoSlot(scale,right),rect=containedPhotoRect(iw,ih,slot.x,slot.y,slot.width,slot.height);
 return {...rect,x:right-rect.width};
}
// Transparent margins must not change the visual alignment of uploaded PNG logos.
const logoBounds=new WeakMap<HTMLImageElement,PhotoRect>();
function logoContentRect(image:HTMLImageElement):PhotoRect{
 const cached=logoBounds.get(image);if(cached)return cached;
 const width=image.naturalWidth,height=image.naturalHeight,full={x:0,y:0,width,height};
 if(typeof document==='undefined'||!width||!height)return full;
 try{
  const c=document.createElement('canvas');c.width=width;c.height=height;const ctx=c.getContext('2d',{willReadFrequently:true});if(!ctx)return full;
  ctx.drawImage(image,0,0);const data=ctx.getImageData(0,0,width,height).data;
  let left=width,top=height,right=-1,bottom=-1;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(data[(y*width+x)*4+3]>8){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
  const rect=right>=left&&bottom>=top?{x:left,y:top,width:right-left+1,height:bottom-top+1}:full;logoBounds.set(image,rect);return rect;
 }catch{return full;}
}
export function detailsPhotoFrame(_count:number):PhotoRect{return {x:80,y:170,width:920,height:490};}
export function coveredPhotoRect(iw:number,ih:number,frame:PhotoRect,crop:WorkSocialPhotoCrop=defaultPhotoCrop):PhotoRect{
 const scale=Math.max(frame.width/iw,frame.height/ih)*crop.zoom,width=iw*scale,height=ih*scale;
 return {x:frame.x-(width-frame.width)*crop.x,y:frame.y-(height-frame.height)*crop.y,width,height};
}
export function photoPoint(rect:PhotoRect,x:number,y:number){return {x:rect.x+x*rect.width,y:rect.y+y*rect.height};}
export function photoCoordinates(rect:PhotoRect,x:number,y:number){return {x:Math.min(1,Math.max(0,(x-rect.x)/rect.width)),y:Math.min(1,Math.max(0,(y-rect.y)/rect.height))};}
export function pointInPhotoFrame(frame:PhotoRect,x:number,y:number){return x>=frame.x&&x<=frame.x+frame.width&&y>=frame.y&&y<=frame.y+frame.height;}
function rounded(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number){
 ctx.beginPath();ctx.roundRect(x,y,w,h,Math.min(visualRadius,h/2,w/2));
}
function card(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number){
 const bg=ctx.createLinearGradient(x,y,x+w,y+h);bg.addColorStop(0,'rgba(148,200,234,.18)');bg.addColorStop(1,'rgba(112,155,205,.07)');
 rounded(ctx,x,y,w,h);ctx.fillStyle=bg;ctx.fill();ctx.strokeStyle='rgba(185,220,246,.23)';ctx.lineWidth=1.5;ctx.stroke();
}
function glassAnswerCard(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number){
 rounded(ctx,x,y,w,h);ctx.fillStyle='#FFFFFF';ctx.fill();ctx.strokeStyle='rgba(224,239,250,.72)';ctx.lineWidth=1.5;ctx.stroke();
}
function whiteCard(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number){
 rounded(ctx,x,y,w,h);ctx.fillStyle='#FFFFFF';ctx.fill();ctx.strokeStyle='#C9DCEB';ctx.lineWidth=1.5;ctx.stroke();
}
// A single cable enters from above the canvas and leaves through its right edge.
const winterGarlandCurve=[{x:1052,y:-18},{x:1016,y:50},{x:1033,y:151},{x:1100,y:192}] as const;
function renderCornerGarland(ctx:CanvasRenderingContext2D){
 const [a,b,c,d]=winterGarlandCurve;
 ctx.save();ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.bezierCurveTo(b.x,b.y,c.x,c.y,d.x,d.y);
 ctx.strokeStyle='rgba(113,155,150,.85)';ctx.lineWidth=2;ctx.stroke();
 const palette=['#B2E3FF','#BCEBD0','#FFD99A','#FFC0B4','#FFF2D7'];
 // Place bulbs along the same cubic curve, oriented towards the inside of the card.
 for(let i=0;i<5;i++){
  const t=.15+i*.17,u=1-t;
  const x=u*u*u*a.x+3*u*u*t*b.x+3*u*t*t*c.x+t*t*t*d.x,y=u*u*u*a.y+3*u*u*t*b.y+3*u*t*t*c.y+t*t*t*d.y;
  const dx=3*u*u*(b.x-a.x)+6*u*t*(c.x-b.x)+3*t*t*(d.x-c.x),dy=3*u*u*(b.y-a.y)+6*u*t*(c.y-b.y)+3*t*t*(d.y-c.y);
  ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(dy,dx));
  const color=palette[i],r=4.2;
  ctx.strokeStyle='#89a8a4';ctx.lineWidth=1.4;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,6);ctx.stroke();
  ctx.fillStyle='#9bb7ad';ctx.fillRect(-2,4,4,4);
  const halo=ctx.createRadialGradient(0,12,0,0,12,15);halo.addColorStop(0,color+'88');halo.addColorStop(1,color+'00');ctx.fillStyle=halo;ctx.fillRect(-15,-3,30,30);
  ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(0,12,r,r*1.35,0,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='rgba(255,255,255,.82)';ctx.beginPath();ctx.ellipse(-1.2,10,1.1,2,0,0,Math.PI*2);ctx.fill();ctx.restore();
 }
 ctx.restore();
}

// Two snowballs, carrot and the same red holiday cap, resting on the lower snowbank.
function renderCornerSnowman(ctx:CanvasRenderingContext2D){
 ctx.save();ctx.translate(1044,1050);ctx.lineJoin='round';ctx.lineCap='round';
 ctx.fillStyle='rgba(87,130,161,.28)';ctx.beginPath();ctx.ellipse(0,21,23,5,0,0,Math.PI*2);ctx.fill();
 ctx.strokeStyle='#6C5340';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-16,-12);ctx.lineTo(-27,-22);ctx.moveTo(16,-12);ctx.lineTo(27,-22);ctx.stroke();
 const ball=(x:number,y:number,r:number)=>{
  const snow=ctx.createRadialGradient(x-r*.35,y-r*.4,1,x,y,r);snow.addColorStop(0,'#FFFFFF');snow.addColorStop(.72,'#F8FCFF');snow.addColorStop(1,'#D6E7F2');
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=snow;ctx.fill();ctx.strokeStyle='#B8D9E9';ctx.lineWidth=1.5;ctx.stroke();
 };
 ball(0,0,20);ball(0,-29,15);
 ctx.fillStyle='#172C42';for(const eye of [-5,5]){ctx.beginPath();ctx.arc(eye,-33,1.8,0,Math.PI*2);ctx.fill();}
 ctx.fillStyle='#F49A46';ctx.beginPath();ctx.moveTo(0,-28);ctx.lineTo(15,-25);ctx.lineTo(0,-23);ctx.closePath();ctx.fill();
 ctx.fillStyle='#D74747';ctx.beginPath();ctx.roundRect(-13,-17,26,4,2);ctx.fill();ctx.beginPath();ctx.roundRect(7,-14,5,14,2);ctx.fill();
 // Reuse the former cosmonaut's cap silhouette and red gradient, scaled to the snowman's head.
 ctx.save();ctx.translate(0,-44);ctx.scale(.68,.68);
 const red=ctx.createLinearGradient(-20,-10,20,10);red.addColorStop(0,'#F16A68');red.addColorStop(.5,'#C94048');red.addColorStop(1,'#9D263B');
 ctx.beginPath();ctx.moveTo(-22,1);ctx.quadraticCurveTo(-18,-18,-1,-19);ctx.quadraticCurveTo(18,-18,28,-1);ctx.lineTo(23,4);ctx.quadraticCurveTo(11,-7,6,0);ctx.lineTo(-22,4);ctx.closePath();
 ctx.fillStyle=red;ctx.fill();ctx.strokeStyle='#A53445';ctx.lineWidth=1.5;ctx.stroke();
 ctx.fillStyle='#F4F8FC';ctx.strokeStyle='#C5D5E4';ctx.beginPath();ctx.ellipse(28,0,5.8,5.8,0,0,Math.PI*2);ctx.fill();ctx.stroke();
 ctx.beginPath();ctx.roundRect(-24,-2,48,8,4);ctx.fill();ctx.stroke();ctx.restore();
 ctx.restore();
}

// Softly sculpted corner snow, sparse edge flakes and a single fine, flowing light cable.
export function renderWinterOverlay(ctx:CanvasRenderingContext2D,compactTopLeft=false){
 ctx.save();
 const snow=(length:number,depth:number,reverse=false)=>{
  ctx.save();if(reverse){ctx.translate(1080,1080);ctx.rotate(Math.PI);}
  const g=ctx.createLinearGradient(0,0,0,depth+12);g.addColorStop(0,'#FBFEFF');g.addColorStop(.63,'#EAF5FF');g.addColorStop(1,'#B7D4E9');
  ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(length,0);ctx.bezierCurveTo(length*.87,depth*.04,length*.74,depth*.54,length*.58,depth*.33);ctx.bezierCurveTo(length*.4,depth*.06,length*.3,depth*.84,length*.12,depth*.68);ctx.quadraticCurveTo(depth*.3,depth*.9,0,depth);ctx.closePath();
  ctx.shadowColor='rgba(4,17,34,.28)';ctx.shadowBlur=9;ctx.shadowOffsetY=3;ctx.fillStyle=g;ctx.fill();ctx.restore();
 };
 // The upper shelf follows the same gently undulating silhouette as the lower snowbank.
 // The universal cover starts its headline at x=80. Keep the snow and its shadow outside that text area.
 if(compactTopLeft)snow(60,44);else snow(265,64);
 snow(225,62,true);
 renderCornerGarland(ctx);
 for(let i=0;i<34;i++){const edge=i%4,x=edge===0?10+(i*17)%47:edge===1?1024+(i*19)%45:65+(i*97)%950,y=edge<2?90+(i*113)%900:edge===2?8+(i*13)%47:1030+(i*11)%40;ctx.fillStyle='rgba(230,246,255,'+(.22+(i%4)*.13)+')';ctx.beginPath();ctx.arc(x,y,1+(i%3)*.7,0,Math.PI*2);ctx.fill();}
 renderCornerSnowman(ctx);
 ctx.restore();
}

type VisualImages=Readonly<Record<string,HTMLImageElement|undefined>>;
function photoBase(canvas:HTMLCanvasElement,title:string,brand:string){
 canvas.width=1080;canvas.height=1080;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Не удалось создать изображение');
 drawSpaceBackground(ctx);
 ctx.textBaseline='top';ctx.fillStyle='#A8D9EE';ctx.font='700 35px '+visualFontFamily(ctx);rubricHeading(ctx,title);ctx.fillRect(80,145,80,5);
 ctx.fillRect(80,965,920,2);ctx.fillStyle='#D3E5F5';ctx.textBaseline='alphabetic';fit(ctx,brand.trim(),820,30,500);ctx.fillText(brand.trim(),80,1010,820);ctx.textBaseline='top';
 return ctx;
}
function drawPhoto(ctx:CanvasRenderingContext2D,image:HTMLImageElement|undefined,frame:PhotoRect,crop:WorkSocialPhotoCrop=defaultPhotoCrop){
 const {x,y,width:w,height:h}=frame;
 ctx.save();rounded(ctx,x,y,w,h);ctx.clip();ctx.fillStyle='rgba(168,217,238,.10)';ctx.fillRect(x,y,w,h);
 let rect:PhotoRect|null=null;
 if(image){rect=coveredPhotoRect(image.naturalWidth,image.naturalHeight,frame,crop);ctx.drawImage(image,rect.x,rect.y,rect.width,rect.height);}
 else{ctx.fillStyle='#A8D9EE';ctx.font='500 26px '+visualFontFamily(ctx);ctx.textAlign='center';ctx.fillText('Загрузите фото',x+w/2,y+h/2-13);ctx.textAlign='left';}
 ctx.restore();rounded(ctx,x,y,w,h);ctx.strokeStyle='rgba(196,225,249,.42)';ctx.lineWidth=2;ctx.stroke();
 return rect;
}

function marker(ctx:CanvasRenderingContext2D,x:number,y:number,n:number,r=23,style:WorkSocialMarkerStyle='dark'){
 ctx.save();ctx.fillStyle=style==='light'?'#FFFFFF':'#101D30';ctx.strokeStyle=style==='light'?'#27415C':'#FFFFFF';ctx.lineWidth=style==='light'?2:3;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle=style==='light'?'#19324B':'#FFFFFF';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='700 '+Math.round(r*1.12)+'px '+visualFontFamily(ctx);ctx.fillText(String(n),x,y+1);ctx.restore();
}
function photoLabel(ctx:CanvasRenderingContext2D,text:string,frame:PhotoRect,kind:'title'|'year',large=false,field:string=kind){
 const x=frame.x+14,y=kind==='title'?frame.y+14:frame.y+frame.height-58;
 const max=frame.width-28,h=kind==='title'?(large?66:54):44;
 const font=kind==='title'?(large?38:29):24;
 fit(ctx,text,max-28,font,700);
 const w=Math.min(max,Math.max(76,ctx.measureText(text).width+30));
 region(ctx,field,x,y,text.trim()?w:Math.min(max,180),h);if(!text.trim())return;
 rounded(ctx,x,y,w,h);ctx.fillStyle=kind==='title'?'#FFFFFF':'#24506C';ctx.fill();
 ctx.fillStyle=kind==='title'?'#18324B':'#FFFFFF';ctx.textBaseline='middle';ctx.fillText(text,x+15,y+h/2);ctx.textBaseline='top';
}
export function detailMarkerPositions(v:Extract<WorkSocialVisual,{template:'space-details-v1'}>,image:HTMLImageElement){
 const frame=detailsPhotoFrame(v.details.length),rect=coveredPhotoRect(image.naturalWidth,image.naturalHeight,frame,v.crop);
 return v.details.map(d=>{
  const target=photoPoint(rect,d.x,d.y),raw=d.markerX!==undefined&&d.markerY!==undefined?photoPoint(rect,d.markerX,d.markerY):{x:target.x+(target.x>frame.x+frame.width/2?-66:66),y:target.y+(target.y>frame.y+frame.height/2?-56:56)};
  const x=Math.max(frame.x+25,Math.min(frame.x+frame.width-25,raw.x)),y=Math.max(frame.y+25,Math.min(frame.y+frame.height-25,raw.y));
  return {x,y,target,visible:pointInPhotoFrame(frame,target.x,target.y)};
 });
}
function renderDetails(canvas:HTMLCanvasElement,v:Extract<WorkSocialVisual,{template:'space-details-v1'}>,images:VisualImages){
 const ctx=photoBase(canvas,'ИНТЕРЕСНЫЕ ДЕТАЛИ',v.brand);
 const count=v.details.length,frame=detailsPhotoFrame(count);
 region(ctx,'photo',frame.x,frame.y,frame.width,frame.height);const rect=drawPhoto(ctx,images.photo,frame,v.crop);
 photoLabel(ctx,v.title??'',frame,'title');
 if(rect){ctx.save();rounded(ctx,frame.x,frame.y,frame.width,frame.height);ctx.clip();const positions=detailMarkerPositions(v,images.photo!);positions.forEach(p=>{if(!p.visible)return;ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.target.x,p.target.y);ctx.strokeStyle='#172C42';ctx.lineWidth=5;ctx.stroke();ctx.strokeStyle='#FFFFFF';ctx.lineWidth=2;ctx.stroke();ctx.beginPath();ctx.arc(p.target.x,p.target.y,5,0,Math.PI*2);ctx.fillStyle='#FFFFFF';ctx.fill();ctx.strokeStyle='#172C42';ctx.lineWidth=2;ctx.stroke();});positions.forEach((p,i)=>{if(p.visible)marker(ctx,p.x,p.y,i+1,23,v.markerStyle);});ctx.restore();}
 const top=frame.y+frame.height+16,available=950-top,gap=12,rows=Math.ceil(count/3);
 if(!count)return;
 const h=(available-gap*(rows-1))/rows;
 v.details.forEach((d,i)=>{
  const row=Math.floor(i/3),inRow=Math.min(3,count-row*3),w=(920-gap*(inRow-1))/inRow;
  const x=80+(i%3)*(w+gap),y=top+row*(h+gap);
  card(ctx,x,y,w,h);marker(ctx,x+29,y+31,i+1,16,v.markerStyle);
  const headerHeight=Math.min(88,Math.max(64,h*.34)),headerY=y+10;
  region(ctx,'detail.'+i+'.name',x,y,w,Math.min(h,headerHeight));region(ctx,'detail.'+i+'.caption',x,y+headerHeight,w,Math.max(1,h-headerHeight));
  ctx.fillStyle='#FFFFFF';const label=d.name||'Название детали',labelWidth=w-72,font=count>3?25:29;
  const layout=passportTextLayout(label,labelWidth,headerHeight,font,(text,size)=>{ctx.font='700 '+size+'px '+visualFontFamily(ctx);return ctx.measureText(text).width;});
  ctx.font='700 '+layout.size+'px '+visualFontFamily(ctx);ctx.textBaseline='middle';
  // Keep the first line aligned with the number for both single- and multi-line names.
  layout.lines.forEach((line,lineIndex)=>ctx.fillText(line,x+55,y+31+lineIndex*layout.lineHeight,labelWidth));
  ctx.textBaseline='top';
  if(d.caption){ctx.fillStyle='#C9DEEE';textBlock(ctx,d.caption,x+18,y+headerHeight+18,w-36,Math.max(20,h-headerHeight-30),count>3?21:26);}
 });
}
function renderThenNow(canvas:HTMLCanvasElement,v:Extract<WorkSocialVisual,{template:'space-then-now-v1'}>,images:VisualImages){
 const ctx=photoBase(canvas,'ТОГДА / СЕЙЧАС',v.brand);
 [{x:80,tag:'ТОГДА',image:images.thenPhoto,title:v.thenTitle,year:v.thenYear,crop:v.thenCrop},{x:550,tag:'СЕЙЧАС',image:images.nowPhoto,title:v.nowTitle,year:v.nowYear,crop:v.nowCrop}].forEach((side,i)=>{
  ctx.fillStyle='#A8D9EE';ctx.font='700 26px '+visualFontFamily(ctx);ctx.fillText(side.tag,side.x+8,170);
  const frame={x:side.x,y:211,width:450,height:420};
  const key=i?'now':'then';region(ctx,key+'Photo',frame.x,frame.y,frame.width,frame.height);drawPhoto(ctx,side.image,frame,side.crop);
  photoLabel(ctx,side.title,frame,'title',false,key+'Title');photoLabel(ctx,side.year??'',frame,'year',false,key+'Year');
 });
 const blockSize=sharedText(ctx,[v.changed,v.benefit],370,210,36);
 [v.changed,v.benefit].forEach((description,i)=>{
  const x=80+i*470;
  region(ctx,i?'benefit':'changed',x,650,450,290);card(ctx,x,650,450,290);
  ctx.fillStyle='#FFFFFF';ctx.textAlign='center';
  centeredText(ctx,description||'Описание объекта',x+225,690,370,210,36,500,blockSize);
 });
}
export const archivePhotoFrame:PhotoRect={x:80,y:170,width:920,height:545};
export function archiveCalloutHeight(lineCount:number){return Math.min(174,Math.max(52,26+Math.max(1,lineCount)*29.28));}
export function archiveCalloutGeometry(c:{x:number;y:number;targetX:number;targetY:number;text?:string},ctx?:CanvasRenderingContext2D|null){
 const frame=archivePhotoFrame,w=290;let h=82;
 if(ctx){ctx.save();ctx.font='600 24px '+visualFontFamily(ctx);const lines=wrap(ctx,c.text||'Доп. информация',w-43);h=archiveCalloutHeight(lines.length);ctx.restore();}
 const x=frame.x+14+c.x*(frame.width-w-28),y=frame.y+94+c.y*(frame.height-h-170);
 const target={x:frame.x+12+c.targetX*(frame.width-24),y:frame.y+12+c.targetY*(frame.height-24)};
 return {box:{x,y,width:w,height:h},target};
}
export function archiveDragCoordinates(kind:'box'|'target',x:number,y:number,height=82){
 const f=archivePhotoFrame,clamp=(n:number)=>Math.max(0,Math.min(1,n));
 return kind==='box'?{x:clamp((x-f.x-14-145)/(f.width-290-28)),y:clamp((y-f.y-94-height/2)/(f.height-height-170))}:{targetX:clamp((x-f.x-12)/(f.width-24)),targetY:clamp((y-f.y-12)/(f.height-24))};
}
function renderArchive(canvas:HTMLCanvasElement,v:Extract<WorkSocialVisual,{template:'space-archive-v1'}>,images:VisualImages){
 const ctx=photoBase(canvas,'АРХИВНЫЙ КАДР',v.brand),f=archivePhotoFrame;
 region(ctx,'photo',f.x,f.y,f.width,f.height);drawPhoto(ctx,images.photo,f,v.crop);
 photoLabel(ctx,v.title,f,'title',true);photoLabel(ctx,v.year,f,'year');
 ctx.save();rounded(ctx,f.x,f.y,f.width,f.height);ctx.clip();
 v.callouts.forEach(c=>{const {box,target}=archiveCalloutGeometry(c,ctx),cx=box.x+box.width/2,cy=box.y+box.height/2;
  ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(target.x,target.y);ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='rgba(16,32,49,.55)';ctx.lineWidth=4;ctx.stroke();ctx.strokeStyle='#EAF5FF';ctx.lineWidth=2;ctx.stroke();
  ctx.beginPath();ctx.arc(target.x,target.y,7,0,Math.PI*2);ctx.fillStyle='#D7EDFF';ctx.fill();ctx.strokeStyle='#28465D';ctx.lineWidth=2;ctx.stroke();
 });
 v.callouts.forEach((c,i)=>{const {box}=archiveCalloutGeometry(c,ctx);region(ctx,'callout.'+i,box.x,box.y,box.width,box.height);ctx.save();ctx.shadowColor='rgba(9,24,40,.25)';ctx.shadowBlur=12;ctx.shadowOffsetY=3;rounded(ctx,box.x,box.y,box.width,box.height);const bg=ctx.createLinearGradient(box.x,box.y,box.x,box.y+box.height);bg.addColorStop(0,'#FFFFFF');bg.addColorStop(1,'#E7F1F8');ctx.fillStyle=bg;ctx.fill();ctx.restore();rounded(ctx,box.x,box.y,box.width,box.height);ctx.strokeStyle='rgba(167,197,220,.85)';ctx.lineWidth=1;ctx.stroke();ctx.fillStyle='#6A9EBD';ctx.fillRect(box.x+15,box.y+16,3,box.height-32);ctx.fillStyle='#18324B';centeredText(ctx,c.text||'Доп. информация',box.x+28,box.y+8,box.width-43,box.height-16,24,600);});
 ctx.restore();
 region(ctx,'description',80,732,920,208);card(ctx,80,732,920,208);ctx.fillStyle='#A8D9EE';ctx.font='700 32px '+visualFontFamily(ctx);ctx.fillText('Что происходит?',104,752);ctx.fillRect(104,796,58,2);ctx.fillStyle='#FFFFFF';textBlock(ctx,v.description||'Добавьте объяснение',104,813,872,109,29);
}

export function passportIcon(ctx:CanvasRenderingContext2D,id:WorkSocialPassportIcon,x:number,y:number,color='#D7EFFF'){
 ctx.save();ctx.translate(x,y);ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=2.3;ctx.lineCap='round';ctx.lineJoin='round';
 const line=(...p:number[])=>{ctx.beginPath();ctx.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)ctx.lineTo(p[i],p[i+1]);ctx.stroke();};
 const circle=(a:number,b:number,r:number)=>{ctx.beginPath();ctx.arc(a,b,r,0,Math.PI*2);ctx.stroke();};
 switch(id){
  case 'calendar':ctx.strokeRect(-12,-10,24,22);line(-12,-3,12,-3);line(-6,-14,-6,-6);line(6,-14,6,-6);break;
  case 'weight':circle(0,-10,4);line(-7,-6,-13,13,13,13,7,-6,-7,-6);break;
  case 'ruler':ctx.rotate(-.65);ctx.strokeRect(-15,-6,30,12);for(const n of [-9,-3,3,9])line(n,-6,n,0);break;
  case 'rocket':ctx.beginPath();ctx.moveTo(0,-15);ctx.quadraticCurveTo(13,-6,8,7);ctx.lineTo(-8,7);ctx.quadraticCurveTo(-13,-6,0,-15);ctx.stroke();circle(0,-3,3);line(-4,10,0,15,4,10);break;
  case 'globe':circle(0,0,13);ctx.beginPath();ctx.ellipse(0,0,6,13,0,0,Math.PI*2);ctx.stroke();line(-12,0,12,0);break;
  case 'clock':circle(0,0,13);line(0,-8,0,0,7,4);break;
  case 'gauge':ctx.beginPath();ctx.arc(0,4,13,Math.PI,0);ctx.stroke();line(-13,4,13,4);line(0,4,7,-5);break;
  case 'user':circle(0,-6,5);ctx.beginPath();ctx.arc(0,13,11,Math.PI,0);ctx.stroke();break;
  case 'star':ctx.beginPath();for(let i=0;i<10;i++){const a=i*Math.PI/5-Math.PI/2,r=i%2?6:14;if(!i)ctx.moveTo(Math.cos(a)*r,Math.sin(a)*r);else ctx.lineTo(Math.cos(a)*r,Math.sin(a)*r);}ctx.closePath();ctx.stroke();break;
  default:circle(0,0,13);line(0,-1,0,7);ctx.beginPath();ctx.arc(0,-6,1.3,0,Math.PI*2);ctx.fill();
 }ctx.restore();
}
/**
 * The passport favors readable values: a full-width label row and a separate,
 * unclipped value block. Layout uses the available space rather than squeezing
 * multi-line facts into the former narrow right-hand column.
 */
function renderPassport(canvas:HTMLCanvasElement,v:Extract<WorkSocialVisual,{template:'space-passport-v1'|'space-birthday-v1'}>,images:VisualImages){
 const birthday=v.template==='space-birthday-v1',ctx=photoBase(canvas,birthday?'ДЕНЬ РОЖДЕНИЯ':'ПАСПОРТ ЭКСПОНАТА',v.brand);
 const gap=12,half=(920-gap)/2,left=80,right=80+half+gap;
 const photo={x:birthday?right:left,y:170,width:half,height:540};
 region(ctx,'photo',photo.x,photo.y,photo.width,photo.height);drawPhoto(ctx,images.photo,photo,v.crop);photoLabel(ctx,v.title,photo,'title');
 const count=Math.max(1,v.items.length),height=(540-gap*(count-1))/count;
 const compact=count>=5,iconSize=compact?43:48,headerH=Math.min(compact?42:49,Math.max(34,height*.39));
 const labelSize=sharedText(ctx,v.items.map(item=>item.label||'Название'),half-iconSize-64,headerH,compact?24:27,700);
 const valueSize=sharedText(ctx,v.items.map(item=>item.value||'Значение'),half-48,Math.max(20,height-headerH-35),compact?23:30,500);
 v.items.forEach((item,i)=>{const x=birthday?left:right,y=170+i*(height+gap),w=half;rounded(ctx,x,y,w,height);
  ctx.fillStyle='rgba(247,251,255,.91)';ctx.fill();ctx.strokeStyle='rgba(220,237,251,.72)';ctx.lineWidth=1.5;ctx.stroke();
  region(ctx,'item.'+i+'.icon',x+23,y+14,iconSize,headerH);region(ctx,'item.'+i+'.label',x+iconSize+39,y+12,w-iconSize-64,headerH);region(ctx,'item.'+i+'.value',x+12,y+headerH+20,w-24,Math.max(20,height-headerH-26));
  ctx.save();rounded(ctx,x+23,y+14,iconSize,iconSize);ctx.fillStyle='rgba(91,153,194,.13)';ctx.fill();ctx.restore();
  passportIcon(ctx,item.icon,x+23+iconSize/2,y+14+headerH/2,'#285575');
  ctx.fillStyle='#285575';centeredText(ctx,item.label||'Название',x+iconSize+39,y+12,w-iconSize-64,headerH,compact?24:27,700,labelSize);
  ctx.fillStyle='rgba(65,111,144,.2)';ctx.fillRect(x+23,y+16+headerH,w-46,1.5);
  ctx.fillStyle='#18324B';centeredText(ctx,item.value||'Значение',x+24,y+headerH+23,w-48,Math.max(20,height-headerH-35),compact?23:30,500,valueSize);
 });
 const gapFacts=12,facts=v.facts.length,fw=(920-gapFacts*(facts-1))/Math.max(1,facts);
 const factSize=sharedText(ctx,v.facts.map(f=>f||'Интересный факт'),fw-48,130,28);
 v.facts.forEach((fact,i)=>{const x=80+i*(fw+gapFacts),y=730,h=210;region(ctx,'fact.'+i,x,y,fw,h);card(ctx,x,y,fw,h);marker(ctx,x+35,y+36,i+1,18,'light');ctx.fillStyle='#FFFFFF';topAlignedText(ctx,fact||'Интересный факт',x+24,y+64,fw-48,h-80,factSize);});
}
export function guessIcon(ctx:CanvasRenderingContext2D,id:WorkSocialGuessIcon,x:number,y:number,light=false){
 if(id==='none')return;
 ctx.save();ctx.translate(x,y);
 ctx.strokeStyle=light?'#D3E5F5':'#285575';ctx.fillStyle=light?'rgba(168,217,238,.18)':'rgba(133,185,217,.12)';
 ctx.lineWidth=2.5;ctx.lineJoin='round';ctx.lineCap='round';
 const line=(...p:number[])=>{ctx.beginPath();ctx.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)ctx.lineTo(p[i],p[i+1]);ctx.stroke();};
 const circle=(a:number,b:number,r:number)=>{ctx.beginPath();ctx.arc(a,b,r,0,Math.PI*2);ctx.stroke();};
 const panel=(a:number,b:number,w:number,h:number,r=3)=>{ctx.beginPath();ctx.roundRect(a,b,w,h,r);ctx.fill();ctx.stroke();};
 switch(id){
 case 'rocket':line(0,-22,8,-11,10,7,0,15,-10,7,-8,-11,0,-22);circle(0,-4,4);line(-10,6,-17,13,-17,21,-8,16);line(10,6,17,13,17,21,8,16);line(-4,19,0,24,4,19);break;
 case 'ship':line(0,-19,14,0,12,16,-12,16,-14,0,0,-19);panel(-8,-6,16,11,6);line(-14,17,14,17);break;
 case 'station':panel(-7,-16,14,32,4);panel(-24,-12,13,24,3);panel(11,-12,13,24,3);line(-24,0,24,0);circle(0,0,4);break;
 case 'suit':circle(0,-10,11);panel(-10,4,20,19,7);line(-10,8,-19,13,-19,24);line(10,8,19,13,19,24);line(-5,23,-7,29);line(5,23,7,29);break;
 case 'satellite':ctx.rotate(-.5);panel(-7,-10,14,20);panel(-28,-11,16,22);panel(12,-11,16,22);line(-28,0,28,0);line(0,-10,0,-20);circle(0,-22,2);break;
 case 'engine':panel(-10,-19,20,8,3);line(-8,-11,-7,-3,-18,22,18,22,7,-3,8,-11);line(-15,14,15,14);line(-9,23,-5,28,0,25,5,28,9,23);break;
 case 'rover':panel(-17,-9,34,17,5);circle(-13,15,6);circle(13,15,6);line(-13,9,13,9);line(5,-9,5,-19,18,-19,18,-12);break;
 case 'telescope':ctx.rotate(-.5);panel(-22,-7,40,14,3);line(18,-12,18,12);ctx.rotate(.5);line(0,8,0,16,-16,28);line(0,16,16,28);break;
 case 'capsule':line(0,-20,13,-7,17,16,-17,16,-13,-7,0,-20);panel(-10,-6,20,14,7);line(-15,21,15,21);break;
 case 'antenna':line(0,20,0,-4,-14,-13);circle(-14,-13,4);ctx.beginPath();ctx.arc(0,-4,17,Math.PI*1.1,Math.PI*1.9);ctx.stroke();line(-12,20,12,20);break;
 case 'planet':circle(0,0,13);ctx.beginPath();ctx.ellipse(0,0,26,8,-.4,0,Math.PI*2);ctx.stroke();break;
 case 'moon':ctx.beginPath();ctx.arc(2,0,20,-Math.PI*.56,Math.PI*.56);ctx.arc(-5,0,18,Math.PI*.49,Math.PI*1.51,true);ctx.stroke();break;
 case 'astronaut':circle(0,-12,11);panel(-13,2,26,24,7);line(-13,6,-22,15);line(13,6,22,15);line(-8,26,-10,30);line(8,26,10,30);break;
 case 'module':panel(-18,-12,36,26,6);panel(-25,-9,7,20);panel(18,-9,7,20);circle(0,0,7);line(-8,19,8,19);break;
 case 'shuttle':line(0,-25,7,-11,8,8,21,20,21,25,-21,25,-21,20,-8,8,-7,-11,0,-25);line(0,-12,0,23);break;
 case 'probe':panel(-7,-9,14,18,4);panel(-29,-9,19,18);panel(10,-9,19,18);line(0,-9,0,-22);circle(0,-24,2);line(0,9,0,21);break;
 case 'dish':ctx.beginPath();ctx.arc(0,-5,18,Math.PI*.15,Math.PI*.85);ctx.stroke();line(-16,6,0,15,16,6);line(0,15,0,24);line(-12,24,12,24);break;
 case 'solar':panel(-25,-12,50,24);line(-9,-12,-9,12);line(9,-12,9,12);line(-25,0,25,0);break;
 case 'orbit':ctx.beginPath();ctx.ellipse(0,0,25,11,-.5,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.ellipse(0,0,25,11,.5,0,Math.PI*2);ctx.stroke();circle(0,0,4);break;
 case 'meteor':ctx.beginPath();ctx.moveTo(-20,-14);ctx.quadraticCurveTo(-3,-8,2,-1);ctx.arc(10,7,11,Math.PI*1.2,Math.PI*2.85);ctx.quadraticCurveTo(-4,5,-20,-14);ctx.stroke();line(-22,-5,-11,2);break;
 }ctx.restore();
}
function renderGuessRipple(ctx:CanvasRenderingContext2D,frame:PhotoRect){
 ctx.save();rounded(ctx,frame.x,frame.y,frame.width,frame.height);ctx.clip();
 // Deterministic film grain: preview and exported PNG render identically.
 for(let i=0;i<4800;i++){
  const n=Math.sin(i*12.9898+78.233)*43758.5453;
  const f=n-Math.floor(n),m=Math.sin(i*4.1414+17.721)*7531.974;
  const g=m-Math.floor(m),x=frame.x+f*frame.width,y=frame.y+g*frame.height;
  ctx.fillStyle=i%3?'rgba(246,249,255,.16)':'rgba(13,28,45,.15)';
  ctx.fillRect(x,y,1.5+(i%3)*.65,1.2+(i%2));
 }
 for(let y=frame.y+12;y<frame.y+frame.height;y+=19){
  ctx.beginPath();for(let x=frame.x;x<=frame.x+frame.width;x+=12){
   const wave=y+Math.sin((x+y*.6)*.035)*1.25;
   if(x===frame.x)ctx.moveTo(x,wave);else ctx.lineTo(x,wave);
  }
  ctx.strokeStyle='rgba(230,239,252,.055)';ctx.lineWidth=1.4;ctx.stroke();
 }
 const sheen=ctx.createLinearGradient(frame.x,frame.y,frame.x,frame.y+frame.height);
 sheen.addColorStop(0,'rgba(233,239,245,.04)');sheen.addColorStop(.52,'rgba(9,24,40,.03)');sheen.addColorStop(1,'rgba(233,239,245,.065)');
 ctx.fillStyle=sheen;ctx.fillRect(frame.x,frame.y,frame.width,frame.height);
 ctx.restore();
}
function renderGuess(canvas:HTMLCanvasElement,v:Extract<WorkSocialVisual,{template:'space-guess-v1'}>,images:VisualImages){
 const ctx=photoBase(canvas,'УГАДАЙ ПО ДЕТАЛИ',v.brand);
 ctx.fillStyle='#FFFFFF';centeredText(ctx,'Что перед вами?',80,165,920,72,48,700);
 const photoFrame={x:160,y:250,width:760,height:480};
 region(ctx,'photo',photoFrame.x,photoFrame.y,photoFrame.width,photoFrame.height);drawPhoto(ctx,images.photo,photoFrame,v.crop??guessPhotoCrop);
 if(v.ripple!==false&&images.photo)renderGuessRipple(ctx,photoFrame);
 region(ctx,'question',80,743,920,55);ctx.fillStyle='#FFFFFF';centeredText(ctx,v.question||'Что это за экспонат?',80,743,920,55,34,700);
 const gap=12,w=(920-gap*2)/3;
 v.options.forEach((o,i)=>{const x=80+i*(w+gap);glassAnswerCard(ctx,x,810,w,130);region(ctx,'option.'+i+'.label',x,810,w,130);region(ctx,'option.'+i+'.icon',x+10,830,65,90);const withIcon=o.icon!=='none';guessIcon(ctx,o.icon,x+42,875);ctx.fillStyle='#18324B';centeredText(ctx,o.label||'Вариант '+(i+1),x+(withIcon?77:14),820,w-(withIcon?91:28),110,30,700);});
}
export function visualSources(v:WorkSocialVisual){
 const sources:Record<string,string>={};
 if(v.logo)sources.logo=v.logo;
 if('photo' in v&&v.photo)sources.photo=v.photo;
 if('cards' in v)v.cards?.forEach((c,i)=>{if(c.photo)sources['card'+i]=c.photo;});
 if(v.template==='space-then-now-v1'){
  if(v.thenPhoto)sources.thenPhoto=v.thenPhoto;
  if(v.nowPhoto)sources.nowPhoto=v.nowPhoto;
 }
 return sources;
}
export function visualImagesReady(sources:Record<string,string>,images:VisualImages){
 return Object.keys(images).length===Object.keys(sources).length&&Object.entries(sources).every(([key,src])=>images[key]?.src===src);
}
export async function loadTemplateImages(v:WorkSocialVisual,load=loadVisualPhoto):Promise<VisualImages>{
 const result:Record<string,HTMLImageElement>={};
 await Promise.all(Object.entries(visualSources(v)).map(async([key,src])=>{result[key]=await load(src);}));
 return result;
}
function storyPage(canvas:HTMLCanvasElement,brand:string,heading:string,caption:string,image:HTMLImageElement|undefined,crop:WorkSocialPhotoCrop|undefined,neutral:boolean,logo:boolean,seriesSize?:number,photoField='photo',captionField='caption'){
 canvas.width=canvas.height=1080;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Не удалось создать изображение');
 let top=170;
 if(neutral){
  ctx.fillStyle='#162638';ctx.fillRect(0,0,1080,1080);
  ctx.fillStyle='#A8BDCF';ctx.fillRect(68,965,944,1);
  fit(ctx,brand.trim(),804,28,500);ctx.fillText(brand.trim(),68,1010,804);
  top=logo?124:58;
  if(heading.trim()){
   ctx.fillStyle='#FFFFFF';ctx.textAlign='center';
   const h=!image&&!caption.trim()?900-top:135;
   centeredText(ctx,heading,540,top,930,h,64,700);
   top+=h+20;
  }
 }else{
  photoBase(canvas,'',brand);
  ctx.fillStyle='#A8D9EE';
  centeredText(ctx,heading,80,40,logo?754:920,100,35,700);
 }
 const hasText=!!caption.trim();
 if(image){
  const bottom=hasText?690:940;
  region(ctx,photoField,80,top,920,bottom-top);drawPhoto(ctx,image,{x:80,y:top,width:920,height:bottom-top},crop);
  top=bottom+16;
 }
 if(hasText||(!image&&!heading.trim())){
  const h=image?234:Math.min(550,940-top),y=image?top:top+(940-top-h)/2;
  region(ctx,captionField,80,y,920,h);card(ctx,80,y,920,h);
  ctx.fillStyle='#FFFFFF';ctx.textAlign='center';
  centeredText(ctx,caption||'Текст публикации',540,y+46,792,h-92,image?38:56,500,seriesSize);
 }
}
// The cover and subsequent pages deliberately have independent typography.
const seriesTextPaddingX=64,seriesTextWidth=920-2*seriesTextPaddingX;
export const seriesTextPaddingY=(hasPhoto:boolean)=>hasPhoto?48:64;
function seriesCaptionFrame(hasPhoto:boolean,cover:boolean){
 return hasPhoto?{y:cover?636:706,height:cover?304:234}:{y:cover?170:280,height:cover?770:550};
}
function renderSeriesStory(canvas:HTMLCanvasElement,v:Extract<WorkSocialVisual,{template:'space-universal-v1'|'space-birthday-v1'|'space-number-v1'}>,images:VisualImages,page:number){
 const universal=v.template!=='space-birthday-v1',cover=false;
 canvas.width=canvas.height=1080;
 const ctx=universal?canvas.getContext('2d'):photoBase(canvas,'',v.brand);
 if(!ctx)throw Error('Не удалось создать изображение');
 if(universal){
  ctx.fillStyle='#162638';ctx.fillRect(0,0,1080,1080);
  ctx.fillStyle='#A8BDCF';ctx.fillRect(68,965,944,1);
  ctx.textAlign='left';ctx.textBaseline='alphabetic';fit(ctx,v.brand.trim(),804,28,500);ctx.fillText(v.brand.trim(),68,1010,804);
 }
 const heading=v.template==='space-birthday-v1'?v.title:'';
 if(v.template==='space-birthday-v1'){
  const width=images.logo||v.logo?visualLogoSlot(v.logoScale,universal?1012:1000).x-104:920;
  region(ctx,'title',80,54,width,72);ctx.fillStyle=universal?'#FFFFFF':'#A8D9EE';ctx.textAlign='left';
  centeredText(ctx,heading,80,54,width,72,universal?48:35,700);
 }
 const next=v.cards?.[page-1],caption=next?.caption??'',hasText=!!caption.trim();
 const image=images['card'+(page-1)],hasPhoto=Boolean(image||next?.photo);
 const frame=seriesCaptionFrame(hasPhoto,cover);
 if(!hasPhoto)region(ctx,'photo',80,170,920,450,false);
 if(!hasText&&(hasPhoto||heading.trim()))region(ctx,'caption',80,frame.y,920,frame.height,false);
 if(hasPhoto){
  const bottom=hasText?frame.y-16:940;
  region(ctx,'photo',80,170,920,bottom-170);drawPhoto(ctx,image,{x:80,y:170,width:920,height:bottom-170},next?.crop);
 }
 if(hasText||(!hasPhoto&&!heading.trim())){
  const padX=seriesTextPaddingX,padY=seriesTextPaddingY(hasPhoto);
  const commonSize=cover?undefined:(v.cards??[]).reduce((size,c)=>{
   if(!c.caption.trim()&&c.photo)return size;
   const photo=!!c.photo,box=seriesCaptionFrame(photo,false);
   return Math.min(size,sharedText(ctx,[c.caption||'Текст публикации'],seriesTextWidth,box.height-2*seriesTextPaddingY(photo),photo?38:56));
  },56);
  region(ctx,'caption',80,frame.y,920,frame.height);card(ctx,80,frame.y,920,frame.height);ctx.fillStyle='#FFFFFF';ctx.textAlign='center';
  centeredText(ctx,caption||'Текст публикации',540,frame.y+padY,920-2*padX,frame.height-2*padY,hasPhoto?38:56,500,commonSize);
 }
}
// Fit and paint with the same measured font. Long unbroken strings can wrap,
 // rather than forcing the whole headline down to a tiny single line.
function coverHeadline(ctx:CanvasRenderingContext2D,value:string,frame:PhotoRect,maxSize:number,weight:number){
 let size=Math.max(1,Math.floor(maxSize)),rows:string[]=[];
 for(;size>1;size--){
  ctx.font=weight+' '+size+'px '+visualFontFamily(ctx);
  rows=wrap(ctx,value,frame.width);
  if(rows.length*size*1.22<=frame.height&&rows.every(row=>ctx.measureText(row).width<=frame.width))break;
 }
 ctx.font=weight+' '+size+'px '+visualFontFamily(ctx);
 rows=wrap(ctx,value,frame.width);
 ctx.textAlign='left';ctx.textBaseline='middle';
 const top=frame.y+(frame.height-rows.length*size*1.22)/2;
 rows.forEach((row,i)=>ctx.fillText(row,frame.x,top+(i+.5)*size*1.22,frame.width));
 ctx.textBaseline='top';
 return size;
}
function renderHeadlineCover(canvas:HTMLCanvasElement,v:Extract<WorkSocialVisual,{template:'space-universal-v1'|'space-birthday-v1'}>,images:VisualImages){
 const universal=v.template==='space-universal-v1';
 const ctx=photoBase(canvas,universal?'':'ДЕНЬ РОЖДЕНИЯ',v.brand);
 if(universal){ctx.fillStyle='#162638';ctx.fillRect(0,0,1080,1080);ctx.fillStyle='#A8BDCF';ctx.fillRect(68,965,944,1);ctx.textAlign='left';ctx.textBaseline='alphabetic';fit(ctx,v.brand.trim(),804,28,500);ctx.fillText(v.brand.trim(),68,1010,804);}
 const subtitle=universal?v.caption.trim():'';
 const heading=v.title.trim()||(universal?'':'Имя именинника');
 // Reserve the visible right-aligned logo, not the entire maximum-width slot.
 const logo=images.logo,source=logo?logoContentRect(logo):undefined;
 const logoLeft=source?alignedLogoRect(source.width,source.height,v.logoScale,1012).x:v.logo?visualLogoSlot(v.logoScale,1012).x:1016;
 const titleFrame=universal?{x:80,y:8,width:Math.min(920,logoLeft-80-16),height:164}:{x:80,y:758,width:920,height:182};
 const frame={x:80,y:174,width:920,height:universal&&!subtitle?766:566};
 region(ctx,'title',titleFrame.x,titleFrame.y,titleFrame.width,titleFrame.height);
 ctx.fillStyle='#FFFFFF';ctx.textAlign=universal?'left':'center';
 let titleSize=96;
 if(heading){
  if(universal)titleSize=coverHeadline(ctx,heading,titleFrame,96,700);
  else centeredText(ctx,heading,540,titleFrame.y,titleFrame.width,titleFrame.height,88,700);
 }
 region(ctx,'photo',frame.x,frame.y,frame.width,frame.height,!!images.photo);
 if(images.photo)drawPhoto(ctx,images.photo,frame,v.crop);
 if(universal){
  const captionFrame={x:80,y:758,width:920,height:182};
  region(ctx,'caption',captionFrame.x,captionFrame.y,captionFrame.width,captionFrame.height,!!subtitle);
  if(subtitle){ctx.fillStyle='#FFFFFF';coverHeadline(ctx,subtitle,captionFrame,Math.min(64,Math.floor(titleSize*.82)),600);}
 }
}
function comparisonPage(canvas:HTMLCanvasElement,v:Extract<WorkSocialVisual,{template:'space-then-now-v1'}>,images:VisualImages,page:number){
 if(page===1||page===2){
  const then=page===1;
  const captions=[v.thenCaption.trim()||v.changed,v.nowCaption.trim()||v.benefit];
  const size=sharedText(canvas.getContext('2d')!,captions,792,142,38);
  storyPage(canvas,v.brand,then?'ТОГДА':'СЕЙЧАС',then?v.thenCaption.trim()||v.changed:v.nowCaption.trim()||v.benefit,
   then?images.thenPhoto:images.nowPhoto,then?(v.thenCardCrop??v.thenCrop):(v.nowCardCrop??v.nowCrop),false,!!images.logo,size,then?'thenPhoto':'nowPhoto',then?'thenCaption':'nowCaption');
  return;
 }
 const ctx=photoBase(canvas,'ВЫВОДЫ',v.brand),rows=v.conclusions??[v.changed,v.benefit];
 const h=Math.min(300,(764-16*(rows.length-1))/rows.length);
 ctx.textAlign='center';
 const pad=Math.min(38,h*.25),commonSize=sharedText(ctx,rows,792,h-2*pad,48,600);
 rows.forEach((row,i)=>{
  const y=555-(rows.length*(h+16)-16)/2+i*(h+16);
  region(ctx,'conclusion.'+i,80,y,920,h);card(ctx,80,y,920,h);ctx.fillStyle='#FFFFFF';
  centeredText(ctx,row||'Вывод '+(i+1),540,y+pad,792,h-2*pad,48,600,commonSize);
 });
}
export function renderSpaceVisual(canvas:HTMLCanvasElement,v:WorkSocialVisual,images:VisualImages={},page=0,options:VisualRenderOptions={}){
 const renderCtx=canvas.getContext('2d');if(!renderCtx)throw Error('Не удалось создать изображение');
 if(options.regions)options.regions.length=0;renderOptions.set(renderCtx,{...options,headerWidth:v.logo||images.logo?visualLogoSlot(v.logoScale,v.template==='space-universal-v1'?1012:1000).x-104:920});
 const count=visualPageCount(v);
 page=Math.max(0,Math.min(page,count-1));
 if((v.template==='space-universal-v1'||v.template==='space-birthday-v1')&&page===0){
  renderHeadlineCover(canvas,v,images);
 }else if((v.template==='space-universal-v1'||v.template==='space-birthday-v1'||v.template==='space-number-v1')&&page>0){
  renderSeriesStory(canvas,v,images,page);
 }else if(v.template==='space-then-now-v1'&&page>0)comparisonPage(canvas,v,images,page);
 else if(v.template==='space-question-v1'){
  const ctx=photoBase(canvas,questionTemplate.rubric,v.brand);
  const total=v.slides.length+1,index=Math.max(0,Math.min(page,total-1));
  ctx.textAlign='center';
  const slide=v.slides[index-1];
  const answerFrame={x:80,y:224,width:920,height:716},paddingY=seriesTextPaddingY(false);
  const answerTextFrame={y:answerFrame.y+paddingY,height:answerFrame.height-2*paddingY};
  const commonAnswerSize=v.slides.reduce((size,s)=>Math.min(size,sharedText(ctx,[s.text||'Текст ответа'],seriesTextWidth,answerTextFrame.height,56,600)),56);
  if(!slide){
   if(!images.photo)region(ctx,'photo',80,174,920,766,false);
   if(images.photo){
    region(ctx,'photo',80,174,920,766);drawPhoto(ctx,images.photo,{x:80,y:174,width:920,height:766},v.crop);
    rounded(ctx,80,174,920,766);ctx.fillStyle='rgba(5,15,34,.65)';ctx.fill();
   }
   region(ctx,'question',120,180,840,740);ctx.fillStyle='#FFFFFF';
   centeredText(ctx,v.question||'Ваш вопрос?',540,180,840,740,88,700);
  }else{
   card(ctx,answerFrame.x,answerFrame.y,answerFrame.width,answerFrame.height);
   const textFrame=answerTextFrame;region(ctx,'caption',answerFrame.x,answerFrame.y,answerFrame.width,answerFrame.height);
   ctx.fillStyle='#FFFFFF';
   centeredText(ctx,slide.text||'Текст ответа',540,textFrame.y,seriesTextWidth,textFrame.height,56,600,commonAnswerSize);
  }
 }else if(v.template==='space-number-v1')renderNumber(canvas,v);
 else if(v.template==='space-three-v1')renderThree(canvas,v);
 else if(v.template==='space-details-v1')renderDetails(canvas,v,images);
 else if(v.template==='space-then-now-v1')renderThenNow(canvas,v,images);
 else if(v.template==='space-archive-v1')renderArchive(canvas,v,images);
 else if(v.template==='space-guess-v1')renderGuess(canvas,v,images);
 else if(v.template==='space-passport-v1'||v.template==='space-birthday-v1')renderPassport(canvas,v,images);
 if(count>1){
  const ctx=canvas.getContext('2d');
  if(ctx){ctx.save();ctx.textAlign='right';ctx.textBaseline='alphabetic';ctx.font='700 28px '+visualFontFamily(ctx);ctx.fillStyle='#D3E5F5';ctx.fillText((page+1)+'/'+count,1000,1010);ctx.restore();}
 }
 if(v.season==='winter')renderWinterOverlay(renderCtx,v.template==='space-universal-v1'&&page===0);
 const right=v.template==='space-universal-v1'?1012:1000;
 region(renderCtx,'brand',v.template==='space-universal-v1'?68:80,977,810,50);
 if(images.logo){
  const logo=images.logo,source=logoContentRect(logo),r=alignedLogoRect(source.width,source.height,v.logoScale,right);
  region(renderCtx,'logo',r.x,r.y,r.width,r.height);
  if(source.x===0&&source.y===0&&source.width===logo.naturalWidth&&source.height===logo.naturalHeight)renderCtx.drawImage(logo,r.x,r.y,r.width,r.height);
  else renderCtx.drawImage(logo,source.x,source.y,source.width,source.height,r.x,r.y,r.width,r.height);
 }else{const slot=visualLogoSlot(v.logoScale,right);region(renderCtx,'logo',slot.x,slot.y,slot.width,slot.height);}
}
