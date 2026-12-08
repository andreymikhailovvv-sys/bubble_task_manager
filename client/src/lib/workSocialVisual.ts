import type {WorkSocialVisual} from './api';

export const spaceTemplate={id:'space-number-v1',rubric:'Космос в цифрах',width:1080,height:1080} as const;
export const threeTemplate={id:'space-three-v1',rubric:'Три детали (архивный макет)',width:1080,height:1080} as const;
export const detailsTemplate={id:'space-details-v1',rubric:'Интересные детали',width:1080,height:1080} as const;
export const thenNowTemplate={id:'space-then-now-v1',rubric:'Тогда/сейчас',width:1080,height:1080} as const;
export const visualTemplates=[spaceTemplate,detailsTemplate,thenNowTemplate] as const;
export const allVisualTemplates=[...visualTemplates,threeTemplate] as const;
export type VisualTemplateId=WorkSocialVisual['template'];
const rubricKey=(v:string)=>v.trim().replace(/\s+/gu,' ').normalize('NFC').toLocaleLowerCase('ru-RU');
export function templateForRubric(rubric:string){const key=rubricKey(rubric);return key==='три детали'?detailsTemplate:visualTemplates.find(t=>rubricKey(t.rubric)===key);}
export function isSpaceRubric(value:string){return templateForRubric(value)?.id===spaceTemplate.id;}
export function emptyVisual(template:VisualTemplateId,brand=''):WorkSocialVisual{
 const common={brand,season:'normal' as const};
 switch(template){
  case 'space-number-v1':return {template,value:'',unit:'',caption:'',...common};
  case 'space-three-v1':return {template,title:'',detail1:'',detail2:'',detail3:'',...common};
  case 'space-details-v1':return {template,photo:'',details:[],...common};
  case 'space-then-now-v1':return {template,thenPhoto:'',nowPhoto:'',thenTitle:'',nowTitle:'',thenCaption:'',nowCaption:'',changed:'',benefit:'',...common};
 }
}
export const emptySpaceVisual=()=>emptyVisual(spaceTemplate.id);
export const MAX_VISUAL_PHOTO_LENGTH=600000;
export function isVisualPhoto(s:string){return s.length<=MAX_VISUAL_PHOTO_LENGTH&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(s);}
export function isPhotoTemplate(v:WorkSocialVisual){return v.template==='space-details-v1'||v.template==='space-then-now-v1';}
export function hasPhotoPayload(v:WorkSocialVisual){return v.template==='space-details-v1'?isVisualPhoto(v.photo):v.template==='space-then-now-v1'?isVisualPhoto(v.thenPhoto)&&isVisualPhoto(v.nowPhoto):true;}
export function validSpaceVisual(v:WorkSocialVisual){
 const field=(s:string,max:number,required=false)=>s.length<=max&&!/[\r\n\t]/.test(s)&&(!required||!!s.trim());
 if(!field(v.brand,60)||(v.season!==undefined&&v.season!=='normal'&&v.season!=='winter'))return false;
 if(v.template==='space-number-v1')return field(v.value,14,true)&&/^[-+−≈~]?\s*\d[\d ,.]*$/.test(v.value.trim())&&field(v.unit,48)&&field(v.caption,160,true);
 if(v.template==='space-three-v1')return field(v.title,90,true)&&[v.detail1,v.detail2,v.detail3].every(s=>field(s,130,true));
 if(v.template==='space-details-v1')return isVisualPhoto(v.photo)&&v.details.length>=1&&v.details.length<=5&&v.details.every(d=>Number.isFinite(d.x)&&Number.isFinite(d.y)&&d.x>=0&&d.x<=1&&d.y>=0&&d.y<=1&&field(d.name,60,true)&&field(d.caption,90)&&(v.details.length<=3||!d.caption.trim()));
 return isVisualPhoto(v.thenPhoto)&&isVisualPhoto(v.nowPhoto)&&field(v.thenTitle,60,true)&&field(v.nowTitle,60,true)&&field(v.thenCaption,100)&&field(v.nowCaption,100)&&field(v.changed,150,true)&&field(v.benefit,150,true);
}
export function addVisualDetail(details:Extract<WorkSocialVisual,{template:'space-details-v1'}>['details'],x:number,y:number){
 if(details.length>=5||!Number.isFinite(x)||!Number.isFinite(y))return details;
 return [...details,{x:Math.min(1,Math.max(0,x)),y:Math.min(1,Math.max(0,y)),name:'',caption:''}].map(d=>details.length>=3?{...d,caption:''}:d);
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
function renderNumber(canvas:HTMLCanvasElement,v:Extract<WorkSocialVisual,{template:'space-number-v1'}>){
 canvas.width=spaceTemplate.width;canvas.height=spaceTemplate.height;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Не удалось создать изображение');
 const background=ctx.createLinearGradient(0,0,1080,1080);background.addColorStop(0,'#0B1930');background.addColorStop(1,'#243C63');ctx.fillStyle=background;ctx.fillRect(0,0,1080,1080);
 // Fixed ornaments: the preview and exported image are drawn by exactly the same renderer.
 ctx.save();ctx.translate(850,255);ctx.rotate(-.56);ctx.strokeStyle='rgba(137,190,228,.22)';ctx.lineWidth=2;
 for(const r of [130,195,265,335]){ctx.beginPath();ctx.ellipse(0,0,r,r*.49,0,0,Math.PI*2);ctx.stroke();}
 ctx.restore();
 for(let i=0;i<55;i++){const x=(i*173+31)%1080,y=(i*257+61)%1080;ctx.fillStyle=i%6===0?'#BDE5F2':'rgba(217,235,255,.28)';ctx.beginPath();ctx.arc(x,y,i%6===0?2.6:1.2,0,Math.PI*2);ctx.fill();}
 ctx.fillStyle='#A8D9EE';ctx.font='700 35px Arial, sans-serif';ctx.textBaseline='top';ctx.fillText('КОСМОС В ЦИФРАХ',80,84);
 ctx.fillRect(80,145,80,5);ctx.fillStyle='#FFFFFF';ctx.textBaseline='alphabetic';
 const value=v.value.trim()||'—';fit(ctx,value,920,260,700);ctx.fillText(value,80,515);
 ctx.fillStyle='#A8D9EE';fit(ctx,v.unit.trim(),920,65,600);ctx.fillText(v.unit.trim(),85,610);
 ctx.fillStyle='#FFFFFF';let size=56;let rows:string[]=[];
 do{ctx.font='500 '+size+'px Arial, sans-serif';rows=wrap(ctx,v.caption||'Дополнительная информация',920);if(rows.length*size*1.22<=220)break;size-=2;}while(size>=20);
 for(let i=0;i<rows.length;i++)ctx.fillText(rows[i],80,720+i*size*1.22);
 ctx.fillStyle='#A8D9EE';ctx.fillRect(80,965,920,2);ctx.fillStyle='#D3E5F5';fit(ctx,v.brand.trim(),920,30,500);ctx.fillText(v.brand.trim(),80,1010);
}

function textBlock(ctx:CanvasRenderingContext2D,value:string,x:number,y:number,width:number,height:number,start:number,weight=500){
 let size=start,rows:string[]=[];
 do{ctx.font=weight+' '+size+'px Arial, sans-serif';rows=wrap(ctx,value,width);if(rows.length*size*1.22<=height)break;size-=2;}while(size>=16);
 rows.forEach((row,i)=>ctx.fillText(row,x,y+i*size*1.22));
}
function renderThree(canvas:HTMLCanvasElement,v:Extract<WorkSocialVisual,{template:'space-three-v1'}>){
 canvas.width=1080;canvas.height=1080;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Не удалось создать изображение');
 const bg=ctx.createLinearGradient(0,0,1080,1080);bg.addColorStop(0,'#0B1930');bg.addColorStop(1,'#243C63');ctx.fillStyle=bg;ctx.fillRect(0,0,1080,1080);
 ctx.textBaseline='top';ctx.fillStyle='#A8D9EE';ctx.font='700 35px Arial, sans-serif';ctx.fillText('ТРИ ДЕТАЛИ',80,84);
 ctx.fillRect(80,145,80,5);ctx.fillStyle='#fff';textBlock(ctx,v.title||'Название экспоната или темы',80,174,920,140,60,700);
 [v.detail1,v.detail2,v.detail3].forEach((detail,i)=>{
  const y=330+i*205;ctx.fillStyle='rgba(168,217,238,.10)';ctx.fillRect(80,y,920,180);
  ctx.fillStyle='#A8D9EE';ctx.font='700 58px Arial, sans-serif';ctx.fillText('0'+(i+1),106,y+33);
  ctx.fillStyle='#fff';textBlock(ctx,detail||'Добавьте деталь',225,y+28,745,125,43);
 });
 ctx.fillStyle='#A8D9EE';ctx.fillRect(80,965,920,2);ctx.fillStyle='#D3E5F5';ctx.textBaseline='alphabetic';fit(ctx,v.brand.trim(),920,30,500);ctx.fillText(v.brand.trim(),80,1010);
}
// One seasonal overlay, applied after the base layout for every template.
export function renderWinterOverlay(ctx:CanvasRenderingContext2D){
 ctx.save();
 // Sparse, irregular snow banks along the outer edges. Keep the 80px content inset clear.
 ctx.fillStyle='#EFF8FF';
 const snow=(start:number,length:number,y:number,flip=false)=>{
  ctx.beginPath();ctx.moveTo(start,y);ctx.lineTo(start+length,y);
  for(let i=12;i>=0;i--){const x=start+length*i/12;const depth=(Math.sin(i*1.8+start)*.5+.5)*16+9;ctx.lineTo(x,y+(flip?-depth:depth));}
  ctx.closePath();ctx.fill();
 };
 snow(0,215,0);snow(410,178,0);snow(855,225,0);snow(0,275,1080,true);snow(735,345,1080,true);
 for(const side of [0,1]){
  const x=side?1080:0,sign=side?-1:1;
  for(const y of [265,680]){ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+sign*25,y+35,x+sign*10,y+80);ctx.quadraticCurveTo(x+sign*23,y+112,x,y+135);ctx.closePath();ctx.fill();}
 }
 // Continuous garland across the top and down both sides, inside the edge margin.
 ctx.strokeStyle='#416451';ctx.lineWidth=3;ctx.beginPath();
 ctx.moveTo(20,35);for(let i=1;i<=12;i++)ctx.quadraticCurveTo(20+(i-.5)*86.5,65,20+i*86.5,35);
 ctx.moveTo(20,35);for(let i=1;i<=12;i++)ctx.quadraticCurveTo(49,35+(i-.5)*84,20,35+i*84);
 ctx.moveTo(1058,35);for(let i=1;i<=12;i++)ctx.quadraticCurveTo(1029,35+(i-.5)*84,1058,35+i*84);
 ctx.stroke();
 const colors=['#FFE1A0','#F9A8A2','#B2E5CC','#C0D9FF'];
 const bulb=(x:number,y:number,i:number)=>{ctx.shadowBlur=13;ctx.shadowColor=colors[i%4];ctx.fillStyle=colors[i%4];ctx.beginPath();ctx.ellipse(x,y,5,8,0,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;};
 for(let i=0;i<12;i++){bulb(20+(i+.5)*86.5,55,i);bulb(34,35+(i+.5)*84,i+1);bulb(1044,35+(i+.5)*84,i+2);}
 ctx.restore();
}

type VisualImages=Readonly<Record<string,HTMLImageElement|undefined>>;
function photoBase(canvas:HTMLCanvasElement,title:string,brand:string){
 canvas.width=1080;canvas.height=1080;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Не удалось создать изображение');
 const bg=ctx.createLinearGradient(0,0,1080,1080);bg.addColorStop(0,'#0B1930');bg.addColorStop(1,'#243C63');ctx.fillStyle=bg;ctx.fillRect(0,0,1080,1080);
 ctx.textBaseline='top';ctx.fillStyle='#A8D9EE';ctx.font='700 35px Arial, sans-serif';ctx.fillText(title,80,84);ctx.fillRect(80,145,80,5);
 ctx.fillRect(80,965,920,2);ctx.fillStyle='#D3E5F5';ctx.textBaseline='alphabetic';fit(ctx,brand.trim(),920,30,500);ctx.fillText(brand.trim(),80,1010);ctx.textBaseline='top';
 return ctx;
}
function drawContained(ctx:CanvasRenderingContext2D,image:HTMLImageElement|undefined,x:number,y:number,w:number,h:number){
 ctx.fillStyle='rgba(168,217,238,.10)';ctx.fillRect(x,y,w,h);
 if(!image){ctx.fillStyle='#A8D9EE';ctx.font='500 26px Arial, sans-serif';ctx.textAlign='center';ctx.fillText('Загрузите фото',x+w/2,y+h/2-13);ctx.textAlign='left';return null;}
 const rect=containedPhotoRect(image.naturalWidth,image.naturalHeight,x,y,w,h);ctx.drawImage(image,rect.x,rect.y,rect.width,rect.height);return rect;
}
function marker(ctx:CanvasRenderingContext2D,x:number,y:number,n:number,r=22){
 ctx.save();ctx.fillStyle='#15334c';ctx.strokeStyle='#D6F1FF';ctx.lineWidth=4;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='700 '+Math.round(r*1.12)+'px Arial, sans-serif';ctx.fillText(String(n),x,y+1);ctx.restore();
}
function renderDetails(canvas:HTMLCanvasElement,v:Extract<WorkSocialVisual,{template:'space-details-v1'}>,images:VisualImages){
 const ctx=photoBase(canvas,'ИНТЕРЕСНЫЕ ДЕТАЛИ',v.brand);
 const count=v.details.length,photoHeight=count<=3?490:525;
 const rect=drawContained(ctx,images.photo,80,170,920,photoHeight);
 if(rect)v.details.forEach((d,i)=>marker(ctx,rect.x+d.x*rect.width,rect.y+d.y*rect.height,i+1));
 const top=170+photoHeight+24,available=950-top;
 const rowHeight=count>0?available/count:available;
 v.details.forEach((d,i)=>{
  const y=top+i*rowHeight;marker(ctx,104,y+Math.min(21,rowHeight/2),i+1,17);
  ctx.fillStyle='#fff';textBlock(ctx,d.name||'Название детали',138,y+2,852,count<=3?Math.min(39,rowHeight*.44):rowHeight-5,count<=3?32:29,700);
  if(count<=3&&d.caption){ctx.fillStyle='#C9DEEE';textBlock(ctx,d.caption,138,y+Math.min(40,rowHeight*.45),852,Math.max(20,rowHeight-43),26);}
 });
}
function renderThenNow(canvas:HTMLCanvasElement,v:Extract<WorkSocialVisual,{template:'space-then-now-v1'}>,images:VisualImages){
 const ctx=photoBase(canvas,'ТОГДА / СЕЙЧАС',v.brand);
 [{x:80,tag:'ТОГДА',image:images.thenPhoto,title:v.thenTitle,caption:v.thenCaption},{x:550,tag:'СЕЙЧАС',image:images.nowPhoto,title:v.nowTitle,caption:v.nowCaption}].forEach(side=>{
  ctx.fillStyle='#A8D9EE';ctx.font='700 26px Arial, sans-serif';ctx.fillText(side.tag,side.x,170);
  drawContained(ctx,side.image,side.x,211,450,350);
  ctx.fillStyle='#fff';textBlock(ctx,side.title||'Название',side.x,576,450,70,34,700);
  ctx.fillStyle='#C9DEEE';textBlock(ctx,side.caption,side.x,650,450,75,25);
 });
 [{label:'Что изменилось?',text:v.changed,x:80},{label:'Что это даёт?',text:v.benefit,x:550}].forEach(card=>{
  ctx.fillStyle='rgba(168,217,238,.13)';ctx.fillRect(card.x,745,450,195);
  ctx.fillStyle='#A8D9EE';ctx.font='700 28px Arial, sans-serif';ctx.fillText(card.label,card.x+20,761);
  ctx.fillStyle='#fff';textBlock(ctx,card.text||'Добавьте пояснение',card.x+20,804,410,120,28);
 });
}
export async function loadTemplateImages(v:WorkSocialVisual):Promise<VisualImages>{
 if(v.template==='space-details-v1')return {photo:v.photo?await loadVisualPhoto(v.photo):undefined};
 if(v.template==='space-then-now-v1'){const [thenPhoto,nowPhoto]=await Promise.all([v.thenPhoto?loadVisualPhoto(v.thenPhoto):undefined,v.nowPhoto?loadVisualPhoto(v.nowPhoto):undefined]);return {thenPhoto,nowPhoto};}
 return {};
}
export function renderSpaceVisual(canvas:HTMLCanvasElement,v:WorkSocialVisual,images:VisualImages={}){
 if(v.template==='space-number-v1')renderNumber(canvas,v);
 else if(v.template==='space-three-v1')renderThree(canvas,v);
 else if(v.template==='space-details-v1')renderDetails(canvas,v,images);
 else renderThenNow(canvas,v,images);
 if(v.season==='winter'){const ctx=canvas.getContext('2d');if(ctx)renderWinterOverlay(ctx);}
}
