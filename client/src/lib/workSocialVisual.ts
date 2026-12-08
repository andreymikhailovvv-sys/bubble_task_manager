import type {WorkSocialVisual} from './api';

export const spaceTemplate={id:'space-number-v1',rubric:'Космос в цифрах',width:1080,height:1080} as const;
export const threeTemplate={id:'space-three-v1',rubric:'Три детали',width:1080,height:1080} as const;
export const visualTemplates=[spaceTemplate,threeTemplate] as const;
export type VisualTemplateId=WorkSocialVisual['template'];
const rubricKey=(v:string)=>v.trim().replace(/\s+/gu,' ').normalize('NFC').toLocaleLowerCase('ru-RU');
export function templateForRubric(rubric:string){return visualTemplates.find(t=>rubricKey(t.rubric)===rubricKey(rubric));}
export function isSpaceRubric(value:string){return templateForRubric(value)?.id===spaceTemplate.id;}
export function emptyVisual(template:VisualTemplateId,brand=''):WorkSocialVisual{
 return template==='space-number-v1'?{template,value:'',unit:'',caption:'',brand,season:'normal'}:{template,title:'',detail1:'',detail2:'',detail3:'',brand,season:'normal'};
}
export const emptySpaceVisual=()=>emptyVisual(spaceTemplate.id);
export function validSpaceVisual(v:WorkSocialVisual){
 const field=(s:string,max:number,required=false)=>s.length<=max&&!/[\r\n\t]/.test(s)&&(!required||!!s.trim());
 if(!field(v.brand,60)||(v.season!==undefined&&v.season!=='normal'&&v.season!=='winter'))return false;
 if(v.template==='space-number-v1')return field(v.value,14,true)&&/^[-+−≈~]?\s*\d[\d ,.]*$/.test(v.value.trim())&&field(v.unit,48)&&field(v.caption,160,true);
 return v.template==='space-three-v1'&&field(v.title,90,true)&&[v.detail1,v.detail2,v.detail3].every(s=>field(s,130,true));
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
export function renderSpaceVisual(canvas:HTMLCanvasElement,v:WorkSocialVisual){
 if(v.template==='space-number-v1')renderNumber(canvas,v);else renderThree(canvas,v);
 if(v.season==='winter'){const ctx=canvas.getContext('2d');if(ctx)renderWinterOverlay(ctx);}
}
