import type {WorkSocialVisual} from './api';

export const spaceTemplate={id:'space-number-v1',rubric:'Космос в цифрах',width:1080,height:1080} as const;
export function isSpaceRubric(value:string){return value.trim().replace(/\s+/gu,' ').normalize('NFC').toLocaleLowerCase('ru-RU')===spaceTemplate.rubric.toLocaleLowerCase('ru-RU');}
export const emptySpaceVisual=():WorkSocialVisual=>({template:spaceTemplate.id,value:'',unit:'',caption:'',brand:''});
export function validSpaceVisual(v:WorkSocialVisual){
 return v.template===spaceTemplate.id&&v.value.length<=14&&/^[-+−≈~]?\s*\d[\d ,.]*$/.test(v.value.trim())&&v.unit.length<=24&&!!v.caption.trim()&&v.caption.length<=160&&v.brand.length<=60&&[v.value,v.unit,v.caption,v.brand].every(s=>!/[\r\n\t]/.test(s));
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
export function renderSpaceVisual(canvas:HTMLCanvasElement,v:WorkSocialVisual){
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
 do{ctx.font='500 '+size+'px Arial, sans-serif';rows=wrap(ctx,v.caption||'Пояснение к цифре',920);if(rows.length*size*1.22<=220)break;size-=2;}while(size>=20);
 for(let i=0;i<rows.length;i++)ctx.fillText(rows[i],80,720+i*size*1.22);
 ctx.fillStyle='#A8D9EE';ctx.fillRect(80,965,920,2);ctx.fillStyle='#D3E5F5';fit(ctx,v.brand.trim(),920,30,500);ctx.fillText(v.brand.trim(),80,1010);
}
