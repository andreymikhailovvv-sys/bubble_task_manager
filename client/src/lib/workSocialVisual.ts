import type {WorkSocialVisual,WorkSocialPhotoCrop,WorkSocialMarkerStyle,WorkSocialPassportIcon,WorkSocialGuessIcon} from './api';

export const spaceTemplate={id:'space-number-v1',rubric:'Космос в цифрах',width:1080,height:1080} as const;
export const threeTemplate={id:'space-three-v1',rubric:'Три детали (архивный макет)',width:1080,height:1080} as const;
export const detailsTemplate={id:'space-details-v1',rubric:'Интересные детали',width:1080,height:1080} as const;
export const thenNowTemplate={id:'space-then-now-v1',rubric:'Тогда/сейчас',width:1080,height:1080} as const;
export const archiveTemplate={id:'space-archive-v1',rubric:'Архивный кадр',width:1080,height:1080} as const;
export const passportTemplate={id:'space-passport-v1',rubric:'Паспорт экспоната',width:1080,height:1080} as const;
export const passportIcons:readonly {id:WorkSocialPassportIcon;label:string}[]=[{"id":"calendar","label":"Год"},{"id":"weight","label":"Масса"},{"id":"ruler","label":"Размер"},{"id":"rocket","label":"Миссия"},{"id":"globe","label":"Страна"},{"id":"clock","label":"Время"},{"id":"gauge","label":"Скорость"},{"id":"user","label":"Создатель"},{"id":"star","label":"Особенность"},{"id":"info","label":"Информация"}];
export const guessTemplate={id:'space-guess-v1',rubric:'Угадай по детали',width:1080,height:1080} as const;
export const guessPhotoCrop:WorkSocialPhotoCrop={zoom:2,x:.5,y:.5};
export const guessIcons:readonly {id:WorkSocialGuessIcon;label:string}[]=[{id:'rocket',label:'Ракета'},{id:'ship',label:'Космический корабль'},{id:'station',label:'Орбитальная станция'},{id:'suit',label:'Скафандр'},{id:'satellite',label:'Спутник'},{id:'engine',label:'Ракетный двигатель'},{id:'rover',label:'Планетоход'},{id:'telescope',label:'Телескоп'},{id:'none',label:'Без иконки'}];
export const visualTemplates=[spaceTemplate,detailsTemplate,thenNowTemplate,archiveTemplate,passportTemplate,guessTemplate] as const;
export const allVisualTemplates=[...visualTemplates,threeTemplate] as const;
export type VisualTemplateId=WorkSocialVisual['template'];
const rubricKey=(v:string)=>v.trim().replace(/\s+/gu,' ').normalize('NFC').toLocaleLowerCase('ru-RU');
export function templateForRubric(rubric:string){const key=rubricKey(rubric);return key==='три детали'?detailsTemplate:visualTemplates.find(t=>rubricKey(t.rubric)===key);}
export function isSpaceRubric(value:string){return templateForRubric(value)?.id===spaceTemplate.id;}
export const SPACE_BRAND_SUGGESTION='Центр «Космонавтика и авиация»';
export const emptyPassportItem=()=>({icon:'info' as const,label:'',value:''});
export function ensurePassportRows(v:WorkSocialVisual):WorkSocialVisual{return v.template==='space-passport-v1'&&v.items.length<3?{...v,items:[...v.items,...Array.from({length:3-v.items.length},emptyPassportItem)]}:v;}
export function emptyVisual(template:VisualTemplateId,brand=''):WorkSocialVisual{
 const common={brand,season:'normal' as const};
 switch(template){
  case 'space-guess-v1':return {template,photo:'',crop:{...guessPhotoCrop},question:'Что это за экспонат?',options:[{icon:'suit',label:''},{icon:'engine',label:''},{icon:'satellite',label:''}],...common};
  case 'space-number-v1':return {template,value:'',unit:'',caption:'',...common};
  case 'space-three-v1':return {template,title:'',detail1:'',detail2:'',detail3:'',...common};
  case 'space-details-v1':return {template,photo:'',title:'',details:[],...common};
  case 'space-passport-v1':return {template,photo:'',title:'',items:Array.from({length:3},emptyPassportItem),facts:[''],...common};
  case 'space-archive-v1':return {template,photo:'',title:'',year:'',callouts:[],description:'',...common};
  case 'space-then-now-v1':return {template,thenPhoto:'',nowPhoto:'',thenTitle:'',nowTitle:'',thenCaption:'',nowCaption:'',thenYear:'',nowYear:'',changed:'',benefit:'',...common};
 }
}
export const emptySpaceVisual=()=>emptyVisual(spaceTemplate.id);
export const MAX_VISUAL_PHOTO_LENGTH=600000;
export function isVisualPhoto(s:string){return s.length<=MAX_VISUAL_PHOTO_LENGTH&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(s);}
export function isPhotoTemplate(v:WorkSocialVisual){return v.template==='space-details-v1'||v.template==='space-then-now-v1'||v.template==='space-archive-v1'||v.template==='space-passport-v1'||v.template==='space-guess-v1';}
export function hasPhotoPayload(v:WorkSocialVisual){if(v.logo==='')return false;return v.template==='space-details-v1'||v.template==='space-archive-v1'||v.template==='space-passport-v1'||v.template==='space-guess-v1'?isVisualPhoto(v.photo):v.template==='space-then-now-v1'?isVisualPhoto(v.thenPhoto)&&isVisualPhoto(v.nowPhoto):true;}
export const defaultPhotoCrop:WorkSocialPhotoCrop={zoom:1,x:.5,y:.5};
export function validPhotoCrop(v:WorkSocialPhotoCrop|undefined){return v===undefined||Boolean(v&&Number.isFinite(v.zoom)&&v.zoom>=1&&v.zoom<=2.5&&Number.isFinite(v.x)&&v.x>=0&&v.x<=1&&Number.isFinite(v.y)&&v.y>=0&&v.y<=1);}
export function validSpaceVisual(v:WorkSocialVisual,allowLegacyPassport=false){
 const field=(s:string,max:number,required=false)=>s.length<=max&&!/[\r\n\t]/.test(s)&&(!required||!!s.trim());
 if(v.logo!==undefined&&!isVisualLogo(v.logo)||!field(v.brand,60)||(v.season!==undefined&&v.season!=='normal'&&v.season!=='winter'))return false;
 if(v.template==='space-number-v1')return field(v.value,14,true)&&/^[-+−≈~]?\s*\d[\d ,.]*$/.test(v.value.trim())&&field(v.unit,48)&&field(v.caption,160,true);
 if(v.template==='space-three-v1')return field(v.title,90,true)&&[v.detail1,v.detail2,v.detail3].every(s=>field(s,130,true));
 if(v.template==='space-guess-v1')return validPhotoCrop(v.crop)&&isVisualPhoto(v.photo)&&field(v.question,90,true)&&v.options.length===3&&v.options.every(o=>guessIcons.some(k=>k.id===o.icon)&&field(o.label,48,true));
 if(v.template==='space-passport-v1')return validPhotoCrop(v.crop)&&isVisualPhoto(v.photo)&&field(v.title,90,true)&&(allowLegacyPassport||v.items.length>=3)&&v.items.length<=6&&v.items.every(i=>passportIcons.some(k=>k.id===i.icon)&&field(i.label,48,true)&&field(i.value,90,true))&&v.facts.length>=1&&v.facts.length<=3&&v.facts.every(f=>field(f,150,true));
 if(v.template==='space-archive-v1')return validPhotoCrop(v.crop)&&isVisualPhoto(v.photo)&&field(v.title,90,true)&&field(v.year,16,true)&&field(v.description,300,true)&&v.callouts.length<=3&&v.callouts.every(c=>field(c.text,90,true)&&[c.x,c.y,c.targetX,c.targetY].every(n=>Number.isFinite(n)&&n>=0&&n<=1));
 if(v.template==='space-details-v1')return field(v.title??'',90)&&validPhotoCrop(v.crop)&&(v.markerStyle===undefined||v.markerStyle==='dark'||v.markerStyle==='light')&&isVisualPhoto(v.photo)&&v.details.length>=1&&v.details.length<=5&&v.details.every(d=>Number.isFinite(d.x)&&Number.isFinite(d.y)&&d.x>=0&&d.x<=1&&d.y>=0&&d.y<=1&&((d.markerX===undefined&&d.markerY===undefined)||[d.markerX,d.markerY].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1))&&field(d.name,60,true)&&field(d.caption,90));
 return field(v.thenYear??'',16)&&field(v.nowYear??'',16)&&validPhotoCrop(v.thenCrop)&&validPhotoCrop(v.nowCrop)&&isVisualPhoto(v.thenPhoto)&&isVisualPhoto(v.nowPhoto)&&field(v.thenTitle,60,true)&&field(v.nowTitle,60,true)&&field(v.thenCaption,100)&&field(v.nowCaption,100)&&field(v.changed,150,true)&&field(v.benefit,150,true);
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
export async function compressVisualPhoto(file:File){
 if(!/^image\/(jpeg|png|webp|avif|gif|heic|heif)$/i.test(file.type)||file.size>25*1024*1024)throw Error('Выберите изображение до 25 МБ (JPEG, PNG, WebP или другой поддерживаемый формат)');
 const url=URL.createObjectURL(file);
 try{
  const image=await loadVisualPhoto(url),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  if(!ctx||!image.naturalWidth||!image.naturalHeight)throw Error('Не удалось обработать фотографию');
  for(const max of [1440,1200,960,760,600]){
   const scale=Math.min(1,max/Math.max(image.naturalWidth,image.naturalHeight));canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
   ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
   for(const quality of [.86,.74,.62,.48]){const data=canvas.toDataURL('image/jpeg',quality);if(isVisualPhoto(data))return data;}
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
 let size=start;do{ctx.font=weight+' '+size+'px Arial, sans-serif';if(ctx.measureText(value).width<=max)return size;size-=2;}while(size>12);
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
 ctx.fillStyle='#A8D9EE';ctx.font='700 35px Arial, sans-serif';ctx.textBaseline='top';ctx.fillText('КОСМОС В ЦИФРАХ',80,84);
 ctx.fillRect(80,145,80,5);ctx.fillStyle='#FFFFFF';ctx.textBaseline='alphabetic';
 const value=v.value.trim()||'—';fit(ctx,value,920,260,700);ctx.fillText(value,80,515);
 ctx.fillStyle='#A8D9EE';fit(ctx,v.unit.trim(),920,65,600);ctx.fillText(v.unit.trim(),85,610);
 ctx.fillStyle='#FFFFFF';let size=56;let rows:string[]=[];
 do{ctx.font='500 '+size+'px Arial, sans-serif';rows=wrap(ctx,v.caption||'Дополнительная информация',920);if(rows.length*size*1.22<=220)break;size-=2;}while(size>=20);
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
function centeredText(ctx:CanvasRenderingContext2D,value:string,x:number,y:number,width:number,height:number,start:number,weight=500){
 const layout=passportTextLayout(value,width,height,start,(text,size)=>{ctx.font=weight+' '+size+'px Arial, sans-serif';return ctx.measureText(text).width;});
 ctx.font=weight+' '+layout.size+'px Arial, sans-serif';ctx.textBaseline='middle';
 const top=y+(height-layout.lines.length*layout.lineHeight)/2;
 layout.lines.forEach((row,i)=>ctx.fillText(row,x,top+(i+.5)*layout.lineHeight,width));
 ctx.textBaseline='top';
}
function textBlock(ctx:CanvasRenderingContext2D,value:string,x:number,y:number,width:number,height:number,start:number,weight=500){
 let size=start,rows:string[]=[];
 do{ctx.font=weight+' '+size+'px Arial, sans-serif';rows=wrap(ctx,value,width);if(rows.length*size*1.22<=height||size<=12)break;size-=2;}while(true);
 ctx.save();ctx.beginPath();ctx.rect(x,y,width,height);ctx.clip();rows.forEach((row,i)=>ctx.fillText(row,x,y+i*size*1.22));ctx.restore();
}
function renderThree(canvas:HTMLCanvasElement,v:Extract<WorkSocialVisual,{template:'space-three-v1'}>){
 canvas.width=1080;canvas.height=1080;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Не удалось создать изображение');
 drawSpaceBackground(ctx);
 ctx.textBaseline='top';ctx.fillStyle='#A8D9EE';ctx.font='700 35px Arial, sans-serif';ctx.fillText('ТРИ ДЕТАЛИ',80,84);
 ctx.fillRect(80,145,80,5);ctx.fillStyle='#fff';textBlock(ctx,v.title||'Название экспоната или темы',80,174,920,140,60,700);
 [v.detail1,v.detail2,v.detail3].forEach((detail,i)=>{
  const y=330+i*205;ctx.fillStyle='rgba(168,217,238,.10)';ctx.fillRect(80,y,920,180);
  ctx.fillStyle='#A8D9EE';ctx.font='700 58px Arial, sans-serif';ctx.fillText('0'+(i+1),106,y+33);
  ctx.fillStyle='#fff';textBlock(ctx,detail||'Добавьте деталь',225,y+28,745,125,43);
 });
 ctx.fillStyle='#A8D9EE';ctx.fillRect(80,965,920,2);ctx.fillStyle='#D3E5F5';ctx.textBaseline='alphabetic';fit(ctx,v.brand.trim(),920,30,500);ctx.fillText(v.brand.trim(),80,1010);
}

export const visualRadius=24;
type PhotoRect={x:number;y:number;width:number;height:number};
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
function whiteCard(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number){
 rounded(ctx,x,y,w,h);ctx.fillStyle='#FFFFFF';ctx.fill();ctx.strokeStyle='#C9DCEB';ctx.lineWidth=1.5;ctx.stroke();
}
// Softly sculpted corner snow, sparse edge flakes and a single fine, flowing light cable.
export function renderWinterOverlay(ctx:CanvasRenderingContext2D){
 ctx.save();
 const snow=(length:number,depth:number,reverse=false)=>{
  ctx.save();if(reverse){ctx.translate(1080,1080);ctx.rotate(Math.PI);}
  const g=ctx.createLinearGradient(0,0,0,depth+12);g.addColorStop(0,'#FBFEFF');g.addColorStop(.63,'#EAF5FF');g.addColorStop(1,'#B7D4E9');
  ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(length,0);ctx.bezierCurveTo(length*.87,depth*.04,length*.74,depth*.54,length*.58,depth*.33);ctx.bezierCurveTo(length*.4,depth*.06,length*.3,depth*.84,length*.12,depth*.68);ctx.quadraticCurveTo(depth*.3,depth*.9,0,depth);ctx.closePath();
  ctx.shadowColor='rgba(4,17,34,.28)';ctx.shadowBlur=9;ctx.shadowOffsetY=3;ctx.fillStyle=g;ctx.fill();ctx.restore();
 };
 snow(240,48);snow(225,45,true);
 const palette=['#FFD99A','#B2E3FF','#FFC0B4','#BCEBD0','#FFF2D7'];
 // Short decorative corner accents, never a continuous border.
 const wire=(points:{x:number;y:number}[])=>{
  ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);
  for(let i=1;i<points.length-1;i++){const p=points[i],n=points[i+1];ctx.quadraticCurveTo(p.x,p.y,(p.x+n.x)/2,(p.y+n.y)/2);}
  ctx.lineTo(points[points.length-1].x,points[points.length-1].y);ctx.strokeStyle='rgba(113,155,150,.77)';ctx.lineWidth=2;ctx.stroke();
 };
 const accents=[{x:12,y:12,angle:0},{x:1068,y:12,angle:Math.PI/2},{x:1068,y:1068,angle:Math.PI}];
 const points=Array.from({length:13},(_,i)=>({x:i*15,y:12+9*Math.sin(i*.48)}));
 function bulb(x:number,y:number,i:number,angle:number){
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);
  const c=palette[(i*3+Math.floor(i/4))%palette.length],r=3.5+(i%3)*.65;
  ctx.strokeStyle='#89a8a4';ctx.lineWidth=1.4;ctx.beginPath();ctx.moveTo(0,-7);ctx.lineTo(0,-1);ctx.stroke();
  ctx.fillStyle='#9bb7ad';ctx.fillRect(-2,-3,4,4);
  const halo=ctx.createRadialGradient(0,4,0,0,4,15);halo.addColorStop(0,c+'88');halo.addColorStop(1,c+'00');ctx.fillStyle=halo;ctx.fillRect(-15,-11,30,30);
  ctx.fillStyle=c;ctx.beginPath();ctx.ellipse(0,5,r,r*1.35,0,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='rgba(255,255,255,.78)';ctx.beginPath();ctx.ellipse(-r*.25,3,1.1,2,0,0,Math.PI*2);ctx.fill();ctx.restore();
 }
 for(const [index,accent] of accents.entries()){
  ctx.save();ctx.translate(accent.x,accent.y);ctx.rotate(accent.angle);wire(points);
  for(let i=1;i<points.length;i+=3){const p=points[i];bulb(p.x,p.y+4,i+index*2,.18*Math.sin(i));}ctx.restore();
 }
 for(let i=0;i<34;i++){const edge=i%4,x=edge===0?10+(i*17)%47:edge===1?1024+(i*19)%45:65+(i*97)%950,y=edge<2?90+(i*113)%900:edge===2?8+(i*13)%47:1030+(i*11)%40;ctx.fillStyle='rgba(230,246,255,'+(.22+(i%4)*.13)+')';ctx.beginPath();ctx.arc(x,y,1+(i%3)*.7,0,Math.PI*2);ctx.fill();}
 ctx.restore();
}

type VisualImages=Readonly<Record<string,HTMLImageElement|undefined>>;
function photoBase(canvas:HTMLCanvasElement,title:string,brand:string){
 canvas.width=1080;canvas.height=1080;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Не удалось создать изображение');
 drawSpaceBackground(ctx);
 ctx.textBaseline='top';ctx.fillStyle='#A8D9EE';ctx.font='700 35px Arial, sans-serif';ctx.fillText(title,80,84);ctx.fillRect(80,145,80,5);
 ctx.fillRect(80,965,920,2);ctx.fillStyle='#D3E5F5';ctx.textBaseline='alphabetic';fit(ctx,brand.trim(),920,30,500);ctx.fillText(brand.trim(),80,1010);ctx.textBaseline='top';
 return ctx;
}
function drawPhoto(ctx:CanvasRenderingContext2D,image:HTMLImageElement|undefined,frame:PhotoRect,crop:WorkSocialPhotoCrop=defaultPhotoCrop){
 const {x,y,width:w,height:h}=frame;
 ctx.save();rounded(ctx,x,y,w,h);ctx.clip();ctx.fillStyle='rgba(168,217,238,.10)';ctx.fillRect(x,y,w,h);
 let rect:PhotoRect|null=null;
 if(image){rect=coveredPhotoRect(image.naturalWidth,image.naturalHeight,frame,crop);ctx.drawImage(image,rect.x,rect.y,rect.width,rect.height);}
 else{ctx.fillStyle='#A8D9EE';ctx.font='500 26px Arial, sans-serif';ctx.textAlign='center';ctx.fillText('Загрузите фото',x+w/2,y+h/2-13);ctx.textAlign='left';}
 ctx.restore();rounded(ctx,x,y,w,h);ctx.strokeStyle='rgba(196,225,249,.42)';ctx.lineWidth=2;ctx.stroke();
 return rect;
}

function marker(ctx:CanvasRenderingContext2D,x:number,y:number,n:number,r=23,style:WorkSocialMarkerStyle='dark'){
 ctx.save();ctx.fillStyle=style==='light'?'#FFFFFF':'#101D30';ctx.strokeStyle=style==='light'?'#27415C':'#FFFFFF';ctx.lineWidth=style==='light'?2:3;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle=style==='light'?'#19324B':'#FFFFFF';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='700 '+Math.round(r*1.12)+'px Arial, sans-serif';ctx.fillText(String(n),x,y+1);ctx.restore();
}
function photoLabel(ctx:CanvasRenderingContext2D,text:string,frame:PhotoRect,kind:'title'|'year',large=false){
 if(!text.trim())return;
 const x=frame.x+14,y=kind==='title'?frame.y+14:frame.y+frame.height-58;
 const max=frame.width-28,h=kind==='title'?(large?66:54):44;
 const font=kind==='title'?(large?38:29):24;
 fit(ctx,text,max-28,font,700);
 const w=Math.min(max,Math.max(76,ctx.measureText(text).width+30));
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
 const rect=drawPhoto(ctx,images.photo,frame,v.crop);
 photoLabel(ctx,v.title??'',frame,'title');
 if(rect){ctx.save();rounded(ctx,frame.x,frame.y,frame.width,frame.height);ctx.clip();const positions=detailMarkerPositions(v,images.photo!);positions.forEach(p=>{if(!p.visible)return;ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.target.x,p.target.y);ctx.strokeStyle='#172C42';ctx.lineWidth=5;ctx.stroke();ctx.strokeStyle='#FFFFFF';ctx.lineWidth=2;ctx.stroke();ctx.beginPath();ctx.arc(p.target.x,p.target.y,5,0,Math.PI*2);ctx.fillStyle='#FFFFFF';ctx.fill();ctx.strokeStyle='#172C42';ctx.lineWidth=2;ctx.stroke();});positions.forEach((p,i)=>{if(p.visible)marker(ctx,p.x,p.y,i+1,23,v.markerStyle);});ctx.restore();}
 const top=frame.y+frame.height+16,available=950-top,gap=12,rows=Math.ceil(count/3);
 if(!count)return;
 const h=(available-gap*(rows-1))/rows;
 v.details.forEach((d,i)=>{
  const row=Math.floor(i/3),inRow=Math.min(3,count-row*3),w=(920-gap*(inRow-1))/inRow;
  const x=80+(i%3)*(w+gap),y=top+row*(h+gap);
  whiteCard(ctx,x,y,w,h);marker(ctx,x+29,y+31,i+1,16,v.markerStyle);
  const hasCaption=Boolean(d.caption),nameHeight=hasCaption?Math.min(74,h*.39):h-25,captionY=y+15+nameHeight+8;
  ctx.fillStyle='#18324B';textBlock(ctx,d.name||'Название детали',x+55,y+15,w-70,nameHeight, count>3?25:30,700);
  if(hasCaption){ctx.fillStyle='#36536B';textBlock(ctx,d.caption,x+18,captionY,w-36,Math.max(20,y+h-captionY-12),count>3?21:26);}
 });
}
function renderThenNow(canvas:HTMLCanvasElement,v:Extract<WorkSocialVisual,{template:'space-then-now-v1'}>,images:VisualImages){
 const ctx=photoBase(canvas,'ТОГДА / СЕЙЧАС',v.brand);
 [{x:80,tag:'ТОГДА',image:images.thenPhoto,title:v.thenTitle,year:v.thenYear,crop:v.thenCrop},{x:550,tag:'СЕЙЧАС',image:images.nowPhoto,title:v.nowTitle,year:v.nowYear,crop:v.nowCrop}].forEach(side=>{
  ctx.fillStyle='#A8D9EE';ctx.font='700 26px Arial, sans-serif';ctx.fillText(side.tag,side.x+8,170);
  const frame={x:side.x,y:211,width:450,height:420};
  drawPhoto(ctx,side.image,frame,side.crop);
  photoLabel(ctx,side.title,frame,'title');photoLabel(ctx,side.year??'',frame,'year');
 });
 [{label:'Что изменилось?',text:v.changed,x:80},{label:'Что это даёт?',text:v.benefit,x:550}].forEach(item=>{
  whiteCard(ctx,item.x,650,450,290);
  ctx.fillStyle='#24506C';ctx.font='700 30px Arial, sans-serif';ctx.fillText(item.label,item.x+20,672);
  ctx.fillRect(item.x+20,714,48,2);
  ctx.fillStyle='#18324B';textBlock(ctx,item.text||'Добавьте пояснение',item.x+20,732,410,190,32);
 });
}
export const archivePhotoFrame:PhotoRect={x:80,y:170,width:920,height:545};
export function archiveCalloutHeight(lineCount:number){return Math.min(174,Math.max(52,26+Math.max(1,lineCount)*29.28));}
export function archiveCalloutGeometry(c:{x:number;y:number;targetX:number;targetY:number;text?:string},ctx?:CanvasRenderingContext2D|null){
 const frame=archivePhotoFrame,w=290;let h=82;
 if(ctx){ctx.save();ctx.font='600 24px Arial, sans-serif';const lines=wrap(ctx,c.text||'Доп. информация',w-43);h=archiveCalloutHeight(lines.length);ctx.restore();}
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
 drawPhoto(ctx,images.photo,f,v.crop);
 photoLabel(ctx,v.title,f,'title',true);photoLabel(ctx,v.year,f,'year');
 ctx.save();rounded(ctx,f.x,f.y,f.width,f.height);ctx.clip();
 v.callouts.forEach(c=>{const {box,target}=archiveCalloutGeometry(c,ctx),cx=box.x+box.width/2,cy=box.y+box.height/2;
  ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(target.x,target.y);ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='rgba(16,32,49,.55)';ctx.lineWidth=4;ctx.stroke();ctx.strokeStyle='#EAF5FF';ctx.lineWidth=2;ctx.stroke();
  ctx.beginPath();ctx.arc(target.x,target.y,7,0,Math.PI*2);ctx.fillStyle='#D7EDFF';ctx.fill();ctx.strokeStyle='#28465D';ctx.lineWidth=2;ctx.stroke();
 });
 v.callouts.forEach(c=>{const {box}=archiveCalloutGeometry(c,ctx);ctx.save();ctx.shadowColor='rgba(9,24,40,.25)';ctx.shadowBlur=12;ctx.shadowOffsetY=3;rounded(ctx,box.x,box.y,box.width,box.height);const bg=ctx.createLinearGradient(box.x,box.y,box.x,box.y+box.height);bg.addColorStop(0,'#FFFFFF');bg.addColorStop(1,'#E7F1F8');ctx.fillStyle=bg;ctx.fill();ctx.restore();rounded(ctx,box.x,box.y,box.width,box.height);ctx.strokeStyle='rgba(167,197,220,.85)';ctx.lineWidth=1;ctx.stroke();ctx.fillStyle='#6A9EBD';ctx.fillRect(box.x+15,box.y+16,3,box.height-32);ctx.fillStyle='#18324B';centeredText(ctx,c.text||'Доп. информация',box.x+28,box.y+8,box.width-43,box.height-16,24,600);});
 ctx.restore();
 card(ctx,80,732,920,208);ctx.fillStyle='#A8D9EE';ctx.font='700 32px Arial, sans-serif';ctx.fillText('Что происходит?',104,752);ctx.fillRect(104,796,58,2);ctx.fillStyle='#FFFFFF';textBlock(ctx,v.description||'Добавьте объяснение',104,813,872,109,29);
}

function passportIcon(ctx:CanvasRenderingContext2D,id:WorkSocialPassportIcon,x:number,y:number,color='#D7EFFF'){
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
function renderPassport(canvas:HTMLCanvasElement,v:Extract<WorkSocialVisual,{template:'space-passport-v1'}>,images:VisualImages){
 const ctx=photoBase(canvas,'ПАСПОРТ ЭКСПОНАТА',v.brand),frame={x:80,y:170,width:430,height:540};
 drawPhoto(ctx,images.photo,frame,v.crop);photoLabel(ctx,v.title,frame,'title');
 const gap=12,n=Math.max(1,v.items.length),h=(540-gap*(n-1))/n;
 v.items.forEach((item,i)=>{const x=526,y=170+i*(h+gap),w=474;whiteCard(ctx,x,y,w,h);
  const iconY=y+h/2,iconSize=n<=4?56:46;rounded(ctx,x+12,iconY-iconSize/2,iconSize,iconSize);ctx.fillStyle='rgba(139,192,226,.18)';ctx.fill();passportIcon(ctx,item.icon,x+12+iconSize/2,iconY,'#24506C');
  const labelX=x+iconSize+24,valueX=x+242;ctx.fillStyle='#D9E5EE';ctx.fillRect(valueX-10,y+12,2,h-24);
  ctx.fillStyle='#24506C';centeredText(ctx,item.label||'Название',labelX,y+10,valueX-labelX-12,h-20,n<=4?30:25,700);
  ctx.fillStyle='#18324B';centeredText(ctx,item.value||'Значение',valueX,y+10,x+w-valueX-16,h-20,n<=4?32:27,500);
 });
 const facts=v.facts.length,fw=(920-gap*(facts-1))/Math.max(1,facts);
 v.facts.forEach((fact,i)=>{const x=80+i*(fw+gap);whiteCard(ctx,x,730,fw,210);marker(ctx,x+37,767,i+1,19,'light');ctx.fillStyle='#18324B';centeredText(ctx,fact||'Интересный факт',x+18,792,fw-36,132,30);});
}
function guessIcon(ctx:CanvasRenderingContext2D,id:WorkSocialGuessIcon,x:number,y:number){
 if(id==='none')return;
 if(id==='rocket'){passportIcon(ctx,'rocket',x,y,'#24506C');return;}
 ctx.save();ctx.translate(x,y);ctx.scale(1.45,1.45);ctx.strokeStyle='#24506C';ctx.lineWidth=2;ctx.lineJoin='round';ctx.lineCap='round';
 const line=(...p:number[])=>{ctx.beginPath();ctx.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)ctx.lineTo(p[i],p[i+1]);ctx.stroke();};
 const circle=(a:number,b:number,r:number)=>{ctx.beginPath();ctx.arc(a,b,r,0,Math.PI*2);ctx.stroke();};
 switch(id){
 case 'ship':line(-14,10,-10,-2,0,-15,10,-2,14,10,-14,10);circle(0,-2,3);line(-6,13,6,13);break;
 case 'station':ctx.strokeRect(-5,-12,10,24);ctx.strokeRect(-18,-9,10,18);ctx.strokeRect(8,-9,10,18);line(-18,0,18,0);line(0,-16,0,16);break;
 case 'suit':circle(0,-5,10);ctx.beginPath();ctx.ellipse(0,-5,7,5,0,0,Math.PI*2);ctx.stroke();line(-6,4,-12,8,-14,15,14,15,12,8,6,4);break;
 case 'satellite':ctx.rotate(-.65);ctx.strokeRect(-5,-8,10,16);ctx.strokeRect(-19,-7,11,14);ctx.strokeRect(8,-7,11,14);line(-19,0,-8,0);line(8,0,19,0);line(0,-8,0,-15);circle(0,-16,1);break;
 case 'engine':line(-6,-14,6,-14,5,-4,14,15,-14,15,-5,-4,-6,-14);line(-7,1,7,1);line(-10,8,10,8);break;
 case 'rover':ctx.strokeRect(-12,-5,24,10);circle(-10,10,4);circle(0,10,4);circle(10,10,4);line(4,-5,4,-15,11,-15,11,-10,4,-10);break;
 case 'telescope':ctx.rotate(-.6);ctx.strokeRect(-13,-6,26,12);line(13,-9,13,9);ctx.rotate(.6);line(0,5,0,10,-10,17);line(0,10,10,17);break;
 }ctx.restore();
}
function renderGuess(canvas:HTMLCanvasElement,v:Extract<WorkSocialVisual,{template:'space-guess-v1'}>,images:VisualImages){
 const ctx=photoBase(canvas,'УГАДАЙ ПО ДЕТАЛИ',v.brand);
 ctx.fillStyle='#FFFFFF';centeredText(ctx,'Что перед вами?',80,165,920,72,48,700);
 drawPhoto(ctx,images.photo,{x:160,y:250,width:760,height:480},v.crop??guessPhotoCrop);
 ctx.fillStyle='#FFFFFF';centeredText(ctx,v.question||'Что это за экспонат?',80,743,920,55,34,700);
 const gap=12,w=(920-gap*2)/3;
 v.options.forEach((o,i)=>{const x=80+i*(w+gap);whiteCard(ctx,x,810,w,130);const withIcon=o.icon!=='none';guessIcon(ctx,o.icon,x+42,875);ctx.fillStyle='#18324B';centeredText(ctx,o.label||'Вариант '+(i+1),x+(withIcon?77:14),820,w-(withIcon?91:28),110,30,700);});
}
export async function loadTemplateImages(v:WorkSocialVisual):Promise<VisualImages>{
 const logo=v.logo?await loadVisualPhoto(v.logo):undefined;
 if(v.template==='space-details-v1'||v.template==='space-archive-v1'||v.template==='space-passport-v1'||v.template==='space-guess-v1')return {logo,photo:v.photo?await loadVisualPhoto(v.photo):undefined};
 if(v.template==='space-then-now-v1'){const [thenPhoto,nowPhoto]=await Promise.all([v.thenPhoto?loadVisualPhoto(v.thenPhoto):undefined,v.nowPhoto?loadVisualPhoto(v.nowPhoto):undefined]);return {logo,thenPhoto,nowPhoto};}
 return {logo};
}
export function renderSpaceVisual(canvas:HTMLCanvasElement,v:WorkSocialVisual,images:VisualImages={}){
 if(v.template==='space-number-v1')renderNumber(canvas,v);
 else if(v.template==='space-three-v1')renderThree(canvas,v);
 else if(v.template==='space-details-v1')renderDetails(canvas,v,images);
 else if(v.template==='space-then-now-v1')renderThenNow(canvas,v,images);
 else if(v.template==='space-archive-v1')renderArchive(canvas,v,images);
 else if(v.template==='space-guess-v1')renderGuess(canvas,v,images);
 else renderPassport(canvas,v,images);
 if(v.season==='winter'){const ctx=canvas.getContext('2d');if(ctx)renderWinterOverlay(ctx);}
 if(images.logo){const ctx=canvas.getContext('2d');if(ctx){const logo=images.logo,r=containedPhotoRect(logo.naturalWidth,logo.naturalHeight,744,28,256,108);ctx.drawImage(logo,r.x,r.y,r.width,r.height);}}
}
