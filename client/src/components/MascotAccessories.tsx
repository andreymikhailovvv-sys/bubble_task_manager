import {useId} from 'react';
import './MascotAccessories.css';
type Variant='planner'|'economic';
const idsByVariant={planner:['p-cap','p-glasses','p-vest','p-silver','p-gold'],economic:['e-cap','e-glasses','e-polo','e-silver','e-gold']};
export function accessorySkin(skinId:string,ids:readonly string[]):string{
 return skinId==='classic'&&ids.length?'classic|'+ids.join(','):skinId;
}
export function decodeAccessorySkin(value:string){
 const [skinId,raw]=value.split('|');
 return {skinId,accessories:skinId==='classic'?(raw??'').split(',').filter(Boolean):[]};
}
// The original favicon is a calendar outline, check and four-point sparkle.
function PlannerMark({x,y,size,color,weight=2.1}:{x:number;y:number;size:number;color:string;weight?:number}){
 return <g transform={'translate('+x+' '+y+') scale('+size/24+')'} stroke={color} fill="none" strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round">
 <path d="M18 20H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v7M2 9h20M7 2v4M17 2v4M7 13l4 4 6-7"/><path d="M20 15q.9 3.1 4 4-3.1.9-4 4-.9-3.1-4-4 3.1-.9 4-4Z" fill={color} stroke="none"/>
 </g>;
}
export function hasRewardPolo(ids:readonly string[],variant:Variant){return ids.includes(variant==='planner'?'p-vest':'e-polo');}
export function RewardPoloArm({variant,d,strokeWidth=17,part}:{variant:Variant;d:string;strokeWidth?:number;part?:string}){
 const e=variant==='economic',color=e?'#b67a44':'#7777b8',cloth=e?'#36765c':'#7663aa',trim=e?'#9ab59b':'#bcb0df';
 // The bare arm has a round cap at its root. Cover that cap with fabric
 // before drawing the straight-cut sleeve and cuff along the same moving path.
 return <g className="reward-polo-arm">
  <path data-arm={part} d={d} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" fill="none"/>
  <path data-arm={part?part+'-shoulder':undefined} d={d} pathLength="100" stroke={cloth} strokeWidth={strokeWidth+9} strokeDasharray="1 200" strokeLinecap="round" fill="none"/>
  <path data-arm={part?part+'-sleeve':undefined} d={d} pathLength="100" stroke={cloth} strokeWidth={strokeWidth+9} strokeDasharray="46 200" strokeLinecap="butt" fill="none"/>
  <path data-arm={part?part+'-cuff':undefined} d={d} pathLength="100" stroke={trim} strokeWidth={strokeWidth+9} strokeDasharray="5 200" strokeDashoffset="-41" strokeLinecap="butt" fill="none"/>
 </g>;
}
export function RewardGlassesHover({variant,polo}:{variant:Variant;polo:boolean}){
 const e=variant==='economic',d='M301 194Q318 151 263 121';
 return <g className="reward-glasses-gesture" pointerEvents="none" aria-hidden="true"><g className="reward-glasses-hand">
 {polo?<RewardPoloArm variant={variant} d={d}/>:<path d={d} fill="none" stroke={e?'#b67a44':'#7777b8'} strokeWidth="17" strokeLinecap="round"/>}
 <circle cx="263" cy="121" r="9" fill={e?'#f3bc74':'#b2aaff'}/><path d="M259 114l-3-5m9 4 2-6" fill="none" stroke={e?'#f6d69d':'#d7ceff'} strokeWidth="3.5" strokeLinecap="round"/>
 </g></g>;
}
function Paint({id,suffix,thumbnail=false}:{id:string;suffix:string;thumbnail?:boolean}){
 const e=id.startsWith('e-'),gold=id.endsWith('gold'),p='reward-'+suffix+'-';
 const u=(name:string)=>'url(#'+p+name+')',edge=e?'#173e31':'#433557',seam=e?'#b8c5a6':'#c6b7e7';
 const metal=u(gold||e&&id.endsWith('glasses')?'gold':'silver');
 const thick=id==='e-gold',y=gold?242:239,n=thick?21:25;
 return <g aria-hidden="true">
 <defs>
 {Object.entries({cap:e?['#7fa98a','#31644c','#1a3e31']:['#ad9bd6','#766295','#453758'],brim:e?['#5b8264','#19452f']:['#8e77b6','#443359'],fabric:e?['#74a28b','#36765c','#194e3c']:['#b4a1dd','#7663aa','#493c79'],vest:['#77718d','#4b465f','#302c40'],gold:['#8c612b','#ffefb0','#d3a13f','#f6d78b','#8e622a'],silver:['#7f8a9b','#f4f7ff','#abb5c7','#f2f6fd','#738197'],lens:e?['#514539','#292420','#0d0e17']:['#434e66','#202637','#0b101d']}).map(([name,colors])=><linearGradient key={name} id={p+name} x1="0" y1="0" x2="1" y2="1">{colors.map((c,i)=><stop key={i} offset={i/(colors.length-1)} stopColor={c}/>)}</linearGradient>)}
 </defs>
 {id.endsWith('cap')&&<g strokeLinejoin="round">
 {e?<><path d="M133 103Q130 80 150 63Q174 45 215 45Q255 45 280 64Q300 80 297 103L281 111H149Z" fill={u('cap')} stroke={edge} strokeWidth="2.4"/>
 <path d="M137 91Q170 66 215 66Q260 66 293 91L292 102Q215 91 138 102Z" fill={u('brim')} stroke={edge} strokeWidth="1.5"/>
 <path d="M139 101Q215 91 291 101Q308 109 316 120Q294 127 266 119Q215 110 164 119Q148 121 132 115Z" fill={u('brim')} stroke={edge} strokeWidth="2.1"/>
 <path d="M143 106Q213 98 289 108Q301 111 311 117M151 68Q178 50 215 51" fill="none" stroke={seam} strokeOpacity=".65" strokeWidth="1.4"/>
 <path d="M208 68v20m0-20h9q8 0 8 6t-8 6h-13m0 4h16" fill="none" stroke="#f6db94" strokeWidth="2.5" strokeLinecap="round"/>
 </>:<><path d="M129 103Q130 71 152 51Q174 32 215 33Q256 32 278 51Q300 71 301 103L286 115H144Z" fill={u('cap')} stroke={edge} strokeWidth="2.5"/>
 <path d="M215 34Q178 47 176 100M215 34Q252 47 254 100" stroke={edge} strokeOpacity=".58" strokeWidth="1.7" fill="none"/>
 <path d="M211 38Q181 53 181 94M219 38Q249 53 249 94" stroke={seam} strokeOpacity=".5" strokeWidth="1.1" strokeDasharray="2 2" fill="none"/>
 <path d="M142 78Q149 53 175 43" stroke="#fff" strokeOpacity=".23" strokeWidth="4" fill="none" strokeLinecap="round"/>
 <ellipse cx="215" cy="34" rx="8" ry="3.4" fill="#9c8ac6" stroke={edge} strokeWidth="1.2"/><circle cx="161" cy="71" r="2" fill={edge}/><circle cx="269" cy="71" r="2" fill={edge}/>
 <path d="M131 98Q215 88 299 98L298 109Q215 101 132 109Z" fill={edge} opacity=".7"/>
 <path d="M135 105Q215 93 295 105Q317 115 308 124Q276 139 215 139Q154 139 122 124Q113 115 135 105Z" fill={u('brim')} stroke={edge} strokeWidth="2.6"/>
 <path d="M130 119Q215 144 300 119M144 108Q215 100 286 108" fill="none" stroke={seam} strokeOpacity=".65" strokeWidth="1.5"/>
 <PlannerMark x={198} y={57} size={34} color="#eee6ff"/>
 </>}
 </g>}
 {id.endsWith('glasses')&&<g className="reward-glasses-frame" strokeLinejoin="round">
 <path d="M159 144L142 135M271 144L288 135" fill="none" stroke={metal} strokeWidth="4.5" strokeLinecap="round"/>
 <path d="M155 140Q177 134 208 140L212 151L208 170Q202 184 181 183Q160 180 157 163Z" fill={u('lens')} stroke={metal} strokeWidth="3.3"/>
 <path d="M218 140Q248 134 275 140L272 163Q270 180 249 183Q228 184 222 170L218 151Z" fill={u('lens')} stroke={metal} strokeWidth="3.3"/>
 <path d="M210 149Q215 144 220 149" fill="none" stroke={metal} strokeWidth="4" strokeLinecap="round"/>{e&&<path d="M206 138H224" stroke={metal} strokeWidth="2.8"/>}
 <path d="M162 145L185 140L174 176L165 170ZM226 145L247 140L236 176L228 170Z" fill="#cad7fa" opacity=".12"/>
 <path d="M162 146Q181 140 199 145M226 146Q245 140 266 145" fill="none" stroke="#f3f5ff" strokeWidth="1.5" strokeOpacity=".38" strokeLinecap="round"/>
 </g>}
 {(id==='p-vest'||id==='e-polo')&&<g stroke={e?'#164e3c':'#493c79'} strokeWidth="2" strokeLinejoin="round">
 {/* Static sleeves are only for the isolated garment thumbnail.
     On the mascot, RewardPoloArm owns each sleeve and cuff, so both follow
     exactly the same path and visibility as the corresponding hand. */}
 {thumbnail&&<g className="reward-polo-thumbnail-sleeves"><path d="M139 181Q125 179 116 190L107 210Q122 218 139 216L151 199Z M291 181Q305 179 314 190L323 210Q308 218 291 216L279 199Z" fill={u('fabric')}/>
 <path d="M108 208L135 215M322 208L295 215" fill="none" stroke={e?'#9ab59b':'#bcb0df'} strokeWidth="4"/></g>}
 <path d="M121 183Q145 197 164 204Q215 221 266 204Q285 197 309 183L310 190Q310 251 247 252H183Q120 251 120 190Z" fill={u('fabric')}/>
 <path d="M122 203Q125 249 183 252H247Q305 249 308 203" fill="none" stroke={e?'#1f5843':'#584785'} strokeWidth="3"/>
 <path d="M151 199L196 215L177 233L150 217Z M279 199L234 215L253 233L280 217Z" fill={e?'#c8d8ae':'#d5c9ef'}/>
 <path d="M210 216h10v33h-10Z" fill={e?'#28664d':'#655296'}/><circle cx="215" cy="226" r="2" fill={e?'#e1cb8e':'#f1e7ff'}/><circle cx="215" cy="237" r="2" fill={e?'#e1cb8e':'#f1e7ff'}/>
 {e?<path d="M257 230v11m-3-7h6m-6 3h6" stroke="#d9c484" strokeWidth="1.8" strokeLinecap="round"/>:<PlannerMark x={248} y={226} size={16} color="#f0e5ff"/>}
 <path d="M146 241Q215 259 284 241" fill="none" stroke={e?'#82ae94':'#b5a2da'} strokeOpacity=".65" strokeDasharray="3 2"/>
 </g>}
 {(gold||id.endsWith('silver'))&&<g>
 {Array.from({length:n},(_,i)=>{const t=i/(n-1),x=119+t*192,yy=185+(y-185)*Math.sin(t*Math.PI),a=Math.atan2((y-185)*Math.PI*Math.cos(t*Math.PI),192)*180/Math.PI;const form={cx:x,cy:yy,rx:thick?6.1:3.8,ry:thick?3.9:2.2,transform:'rotate('+(a+(i%2?25:-9))+' '+x+' '+yy+')',fill:'none'};return <g key={i}><ellipse {...form} stroke="#000" strokeOpacity=".25" strokeWidth={thick?4.7:2.8}/><ellipse {...form} stroke={metal} strokeWidth={thick?3.3:1.9}/></g>})}
 <ellipse cx="215" cy={y+2} rx="3" ry="4" fill="none" stroke={metal} strokeWidth="2.5"/>
 {id==='p-gold'?<g><path d="M207 249L223 249L230 256V268L223 275H207L200 268V256Z" fill={metal} stroke="#886329" strokeWidth="1.5"/><path d="M209 253H221L226 258V266L221 271H209L204 266V258Z" fill="#564270"/><PlannerMark x={206} y={253} size={18} color="#ffe0a0"/></g>:<g>
 <circle cx="215" cy={y+13} r="14" fill={metal} stroke={gold?'#91672d':'#788397'} strokeWidth="1.4"/>
 <circle cx="215" cy={y+13} r="10.5" fill={gold?'none':'#edf1f7'} stroke={gold?'#a16c24':'#a0a9b9'} strokeWidth="1.1"/>
 {e?<path d={gold?'M212 '+(y+6)+'v14m0-14h5q5 0 5 4t-5 4h-8m0 3h11':'M212 '+(y+5)+'v16m0-16h5q5.5 0 5.5 4.5t-5.5 4.5h-9m0 3.5h12'} stroke={gold?'#80501a':'#202631'} fill="none" strokeWidth={gold?2:2.5} strokeLinecap="round" strokeLinejoin="round"/>:<PlannerMark x={206} y={y+4} size={18} color="#252d3b" weight={2.8}/>}</g>}
 </g>}
 </g>;
}
export function MascotAccessoryArtwork({ids,suffix,variant,layer='front'}:{ids:readonly string[];suffix:string;variant:Variant;layer?:'front'|'rear'}){
 // Garments before jewellery; original hands and interaction overlays are painted afterwards.
 const valid=idsByVariant[variant].filter(id=>ids.includes(id));
 if(layer==='rear'){
  const chain=valid.find(id=>id.endsWith('silver')||id.endsWith('gold'));
  if(!chain)return null;
  const gold=chain.endsWith('gold'),thick=chain==='e-gold';
  return <g className="reward-chain-back" pointerEvents="none"><path d="M119 185C109 165 149 148 215 148C281 148 321 165 311 185" fill="none" stroke={gold?'#d3a13f':'#aab5c7'} strokeWidth={thick?6:4} strokeDasharray={thick?'7 3':'5 2'} strokeLinecap="round"/></g>;
 }
 return <g className="mascot-reward-accessories" pointerEvents="none">{valid.map(id=><Paint key={id} id={id} suffix={suffix+'-'+id}/>)}</g>;
}
export function MascotAccessoryThumbnail({id}:{id:string}){
 const suffix=useId().replace(/:/g,''),viewBox=id.endsWith('cap')?'110 25 210 120':id.endsWith('glasses')?'134 125 163 66':id==='p-vest'||id==='e-polo'?'102 174 226 86':'110 176 210 104';
 return <svg className="reward-accessory-thumbnail" viewBox={viewBox} aria-hidden="true"><Paint id={id} suffix={suffix} thumbnail/></svg>;
}
