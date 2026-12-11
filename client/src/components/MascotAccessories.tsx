import {useId} from 'react';
type Variant='planner'|'economic';
const idsByVariant={planner:['p-cap','p-glasses','p-vest','p-silver','p-gold'],economic:['e-cap','e-glasses','e-polo','e-silver','e-gold']};
export function accessorySkin(skinId:string,ids:readonly string[]):string{
 return skinId==='classic'&&ids.length?'classic|'+ids.join(','):skinId;
}
export function decodeAccessorySkin(value:string){
 const [skinId,raw]=value.split('|');
 return {skinId,accessories:skinId==='classic'?(raw??'').split(',').filter(Boolean):[]};
}
function Paint({id,suffix}:{id:string;suffix:string}){
 const e=id.startsWith('e-'),gold=id.endsWith('gold'),p='reward-'+suffix+'-';
 const u=(name:string)=>'url(#'+p+name+')',edge=e?'#173e31':'#433557',seam=e?'#b8c5a6':'#c6b7e7';
 const metal=u(gold||e&&id.endsWith('glasses')?'gold':'silver');
 const thick=id==='e-gold',y=gold?242:239,n=thick?15:19;
 return <g aria-hidden="true">
 <defs>
 {Object.entries({cap:e?['#7fa98a','#31644c','#1a3e31']:['#ad9bd6','#766295','#453758'],brim:e?['#5b8264','#19452f']:['#8e77b6','#443359'],fabric:['#74a28b','#36765c','#194e3c'],vest:['#77718d','#4b465f','#302c40'],gold:['#8c612b','#ffefb0','#d3a13f','#f6d78b','#8e622a'],silver:['#7f8a9b','#f4f7ff','#abb5c7','#f2f6fd','#738197'],lens:e?['#514539','#292420','#0d0e17']:['#434e66','#202637','#0b101d']}).map(([name,colors])=><linearGradient key={name} id={p+name} x1="0" y1="0" x2="1" y2="1">{colors.map((c,i)=><stop key={i} offset={i/(colors.length-1)} stopColor={c}/>)}</linearGradient>)}
 </defs>
 {id.endsWith('cap')&&<g strokeLinejoin="round">
 <path d="M143 101Q144 68 167 49Q186 34 214 36Q243 34 263 49Q287 69 287 101L275 111H154Z" fill={u('cap')} stroke={edge} strokeWidth="2.5"/>
 <path d="M214 37Q179 49 177 98M217 37Q252 49 252 99" fill="none" stroke={edge} strokeOpacity=".5" strokeWidth="1.7"/>
 <path d="M212 39Q180 56 181 94M221 39Q249 59 248 94" fill="none" stroke={seam} strokeOpacity=".45" strokeWidth="1.1" strokeDasharray="2 2"/>
 <path d="M152 83Q150 66 172 51" fill="none" stroke="#fff" strokeOpacity=".22" strokeWidth="5" strokeLinecap="round"/>
 <ellipse cx="215" cy="36" rx="8" ry="3.5" fill={e?'#81a286':'#9c8ac6'} stroke={edge} strokeWidth="1.3"/><circle cx="166" cy="73" r="2" fill={edge}/><circle cx="264" cy="73" r="2" fill={edge}/>
 <path d="M145 96Q215 88 285 96L283 105Q214 99 147 106Z" fill={edge} opacity=".7"/>
 <path d="M146 103Q214 87 278 101Q311 105 323 120Q322 131 290 130Q238 115 205 114Q173 114 147 118Z" fill={u('brim')} stroke={edge} strokeWidth="2.6"/>
 <path d="M151 109Q216 96 278 112Q306 117 318 123" stroke={seam} strokeWidth="1.5" strokeOpacity=".7" fill="none"/>
 <path d={e?'M207 60v24m0-24h10q9 0 9 7t-9 7h-15m0 5h19':'M201 70l10 10 18-22'} fill="none" stroke={e?'#f6db94':'#eee6ff'} strokeWidth={e?2.8:4} strokeLinecap="round"/>
 </g>}
 {id.endsWith('glasses')&&<g strokeLinejoin="round">
 <path d="M159 144L142 135M271 144L288 135" fill="none" stroke={metal} strokeWidth="4.5" strokeLinecap="round"/>
 <path d="M155 140Q177 134 208 140L212 151L208 170Q202 184 181 183Q160 180 157 163Z" fill={u('lens')} stroke={metal} strokeWidth="3.3"/>
 <path d="M218 140Q248 134 275 140L272 163Q270 180 249 183Q228 184 222 170L218 151Z" fill={u('lens')} stroke={metal} strokeWidth="3.3"/>
 <path d="M210 149Q215 144 220 149" fill="none" stroke={metal} strokeWidth="4" strokeLinecap="round"/>{e&&<path d="M206 138H224" stroke={metal} strokeWidth="2.8"/>}
 <path d="M162 145L185 140L174 176L165 170ZM226 145L247 140L236 176L228 170Z" fill="#cad7fa" opacity=".12"/>
 <path d="M162 146Q181 140 199 145M226 146Q245 140 266 145" fill="none" stroke="#f3f5ff" strokeWidth="1.5" strokeOpacity=".38" strokeLinecap="round"/>
 </g>}
 {id==='p-vest'&&<g strokeLinejoin="round">
 {/* Only the lower body: no shoulder extensions, collar, lapels or sleeves. */}
 <path d="M145 211Q172 217 215 220Q258 217 285 211L281 228Q269 249 248 252H182Q161 249 149 228Z" fill={u('vest')} stroke="#29283d" strokeWidth="2.5"/>
 <path d="M147 212Q181 220 215 221Q249 220 283 212" fill="none" stroke="#a393ca" strokeWidth="2.4" strokeLinecap="round"/>
 <path d="M153 224Q180 231 211 231M219 231Q250 231 277 224M161 238Q185 244 211 243M219 243Q245 244 269 238" fill="none" stroke="#272638" strokeWidth="1.6"/>
 <path d="M211 220H219V251H211Z" fill="#211f30"/><path d="M215 221V250" stroke="#c6bed7" strokeWidth="1.8" strokeDasharray="1.6 1.4"/>
 <rect x="212" y="221" width="6" height="8" rx="1.5" fill={u('silver')}/>
 <path d="M171 229l10 9M259 229l-10 9" stroke="#252334" strokeWidth="5" fill="none" strokeLinecap="round"/><path d="M171 228l10 9M259 228l-10 9" stroke="#a18fca" strokeWidth="1.7" fill="none" strokeLinecap="round"/>
 <path d="M161 243Q215 255 269 243L264 250Q215 258 166 250Z" fill="#343047" stroke="#29283d" strokeWidth="1.5"/>
 <rect x="237" y="220" width="13" height="10" rx="3" fill="#756593" stroke="#bba9e0" strokeWidth=".8"/><path d="M240 225l3 2 4-5" fill="none" stroke="#f1e8ff" strokeWidth="1.6" strokeLinecap="round"/>
 </g>}
 {id==='e-polo'&&<g stroke="#164e3c" strokeWidth="2" strokeLinejoin="round">
 <path d="M125 186L153 200Q175 215 215 214Q255 215 277 200L305 186Q310 240 266 249H164Q120 240 125 186Z" fill={u('fabric')}/>
 <path d="M150 200L197 215L177 231L151 217ZM280 200L233 215L253 231L279 217Z" fill="#c8d8ae"/>
 <path d="M210 216h10v32h-10Z" fill="#28664d"/><circle cx="215" cy="226" r="2" fill="#e1cb8e"/><circle cx="215" cy="236" r="2" fill="#e1cb8e"/>
 <path d="M257 230v11m-3-7h6m-6 3h6" stroke="#d9c484" strokeWidth="1.8" strokeLinecap="round"/><path d="M145 238Q215 253 285 238" fill="none" stroke="#82ae94" strokeOpacity=".65" strokeDasharray="3 2"/>
 </g>}
 {(gold||id.endsWith('silver'))&&<g>
 {Array.from({length:n},(_,i)=>{const t=i/(n-1),x=151+t*128,yy=214+(y-214)*Math.sin(t*Math.PI),a=Math.atan2((y-214)*Math.PI*Math.cos(t*Math.PI),128)*180/Math.PI;const form={cx:x,cy:yy,rx:thick?6.1:3.8,ry:thick?3.9:2.2,transform:'rotate('+(a+(i%2?25:-9))+' '+x+' '+yy+')',fill:'none'};return <g key={i}><ellipse {...form} stroke="#000" strokeOpacity=".25" strokeWidth={thick?4.7:2.8}/><ellipse {...form} stroke={metal} strokeWidth={thick?3.3:1.9}/></g>})}
 <ellipse cx="215" cy={y+2} rx="3" ry="4" fill="none" stroke={metal} strokeWidth="2.5"/>
 {id==='p-gold'?<g><path d="M207 249L223 249L230 256V268L223 275H207L200 268V256Z" fill={metal} stroke="#886329" strokeWidth="1.5"/><path d="M209 253H221L226 258V266L221 271H209L204 266V258Z" fill="#564270"/><path d="M209 261l4 4 9-10" stroke="#ffe0a0" strokeWidth="2.6" fill="none" strokeLinecap="round"/></g>:<g>
 <circle cx="215" cy={y+13} r={gold?14:11} fill={metal} stroke={gold?'#91672d':'#788397'} strokeWidth="1.4"/>
 <circle cx="215" cy={y+13} r={gold?10.5:8} fill="none" stroke={gold?'#a16c24':'#788397'} strokeWidth="1.1"/>
 {e?<path d={'M212 '+(y+6)+'v14m0-14h5q5 0 5 4t-5 4h-8m0 3h11'} stroke={gold?'#80501a':'#606d7a'} fill="none" strokeWidth={gold?2:1.5} strokeLinecap="round" strokeLinejoin="round"/>:<path d={'M209 '+(y+13)+'l4 4 8-9'} stroke="#626e88" fill="none" strokeWidth="2.3" strokeLinecap="round"/>}</g>}
 </g>}
 </g>;
}
export function MascotAccessoryArtwork({ids,suffix,variant}:{ids:readonly string[];suffix:string;variant:Variant}){
 // Garments before jewellery; original hands and interaction overlays are painted afterwards.
 const valid=idsByVariant[variant].filter(id=>ids.includes(id));
 return <g className="mascot-reward-accessories" pointerEvents="none">{valid.map(id=><Paint key={id} id={id} suffix={suffix+'-'+id}/>)}</g>;
}
export function MascotAccessoryThumbnail({id}:{id:string}){
 const suffix=useId().replace(/:/g,''),viewBox=id.endsWith('cap')?'137 28 193 111':id.endsWith('glasses')?'134 125 163 66':id==='p-vest'?'137 203 156 59':id==='e-polo'?'116 178 198 79':'140 203 150 82';
 return <svg className="reward-accessory-thumbnail" viewBox={viewBox} aria-hidden="true"><Paint id={id} suffix={suffix}/></svg>;
}
