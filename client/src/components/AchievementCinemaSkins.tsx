import type {ReactNode} from 'react';
import './AchievementCinemaSkins.css';

export type CinemaSkin='gandalf'|'potter'|'jedi'|'doctor-finance';
export function cinemaSkin(variant:'planner'|'economic',id:string):CinemaSkin|null{
 if(variant==='economic')return id==='doctor-finance'?id:null;
 return id==='gandalf'||id==='potter'||id==='jedi'?id:null;
}
const colors:Record<CinemaSkin,string[]>={gandalf:['#a4a4b1','#676b79','#3c424e'],potter:['#41414b','#292b36','#191c24'],jedi:['#b68b65','#79593f','#473325'],'doctor-finance':['#476081','#27374d','#172335']};
const metallic=['#8c6028','#ffe6a4','#d5a047','#f4ce79','#986728'];
function Gradient({id,colors}:{id:string;colors:string[]}){
 return <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">{colors.map((c,i)=><stop key={i} offset={i/(colors.length-1)} stopColor={c}/>)}</linearGradient>;
}
function Lower({fill,edge}:{fill:string;edge:string}){
 return <path d="M128 184Q145 205 171 211L215 223L259 211Q285 205 302 184L305 211Q295 242 267 249H163Q135 242 125 211Z" fill={fill} stroke={edge} strokeWidth="2.5" strokeLinejoin="round"/>;
}
function Cape({fill,edge,trim}:{fill:string;edge:string;trim:string}){
 return <g strokeLinejoin="round"><path d="M143 130Q124 139 110 167L82 248Q135 281 180 260Q215 275 250 260Q295 281 348 248L320 167Q306 139 287 130Z" fill={fill} stroke={edge} strokeWidth="3"/><path d="M119 168L95 245Q143 267 180 253M311 168L335 245Q287 267 250 253" fill="none" stroke={trim} strokeWidth="2"/><path d="M135 179L117 246M295 179L313 246" fill="none" stroke={edge} strokeOpacity=".45" strokeWidth="2"/></g>;
}
export function AchievementCinemaArtwork({skin,suffix,layer}:{skin:CinemaSkin;suffix:string;layer:'rear'|'front'}){
 const p='cinema-'+suffix+'-'+layer+'-',u=(n:string)=>'url(#'+p+n+')',fabric=u('fabric'),gold=u('gold'),red=u('red'),cream=u('cream'),silver=u('silver');
 let art:ReactNode;
 if(layer==='rear'){
  art=skin==='doctor-finance'?<g stroke="#682139" strokeWidth="2.8" strokeLinejoin="round">
    <path d="M143 158Q110 116 96 88Q151 92 179 143L180 188H250L251 143Q279 92 334 88Q320 116 287 158L346 254Q284 281 249 264Q215 276 181 264Q146 281 84 254Z" fill={red}/>
    <path d="M104 98Q151 109 173 155M326 98Q279 109 257 155M114 178L94 249Q141 269 180 257M316 178L336 249Q289 269 250 257" fill="none" stroke="#e0b36b" strokeWidth="2.4"/>
    <path d="M112 108Q146 124 162 150M318 108Q284 124 268 150" fill="none" stroke="#f0bd83" strokeWidth="1.4" strokeDasharray="3 4"/>
    <circle cx="215" cy="157" r="115" fill="none" stroke="#e5a84f" strokeWidth="1.5" strokeOpacity=".55"/>
    <g className="cinema-doctor-ring" stroke="#ffc976" strokeWidth="1"><circle cx="215" cy="157" r="120" fill="none" strokeDasharray="3 9"/>{Array.from({length:12},(_,i)=>{const a=i*Math.PI/6;return <path key={i} d="M-5 0L0 -5L5 0L0 5Z" transform={'translate('+(215+115*Math.cos(a))+' '+(157+115*Math.sin(a))+') rotate('+(i*30)+')'} fill="#dca056"/>;})}</g>
   </g>:<Cape fill={skin==='gandalf'?fabric:skin==='potter'?'#32323d':'#59422e'} edge={skin==='gandalf'?'#404652':skin==='potter'?'#242730':'#39291f'} trim={skin==='gandalf'?'#8d919a':skin==='potter'?'#716e83':'#9a7958'}/>;
 }else if(skin==='doctor-finance'){
  art=<>
    <g stroke="#302820" strokeWidth="2" strokeLinejoin="round"><path d="M143 113Q133 81 153 68Q151 49 177 54Q196 35 218 51Q241 41 259 57Q283 52 288 72Q303 87 287 113L274 101L254 84Q231 99 209 80Q191 94 164 83L155 108Z" fill={u('hair')}/><path d="M160 71Q187 63 209 72M190 56Q219 50 238 64M235 65Q261 55 279 76" fill="none" stroke="#ad9377" strokeOpacity=".4" strokeWidth="2.2" strokeLinecap="round"/><path d="M146 91L156 104L151 84M284 86L277 104L281 81" stroke="#b6a99b" strokeWidth="4" fill="none"/></g>
    <Lower fill={fabric} edge="#1c2b42"/>
    <g strokeLinejoin="round"><path d="M136 191Q155 207 181 213L215 223L249 213Q275 207 294 191L281 226L215 242L149 226Z" fill={fabric} stroke="#26364d" strokeWidth="2"/><path d="M150 213L215 234L280 213M164 232L215 247L266 232" fill="none" stroke="#7894ac" strokeWidth="1.7" strokeOpacity=".6"/>
    <path d="M127 173L142 164Q161 196 179 212L167 228L141 209Z M303 173L288 164Q269 196 251 212L263 228L289 209Z" fill={red} stroke="#762338" strokeWidth="2"/><path d="M139 171Q155 202 171 217M291 171Q275 202 259 217" fill="none" stroke={gold} strokeWidth="3"/>
    <path d="M173 211Q215 229 257 211" fill="none" stroke={gold} strokeWidth="3.3"/><circle cx="215" cy="232" r="17" fill={gold} stroke="#82602e" strokeWidth="1.5"/><circle cx="215" cy="232" r="13" fill="#274c38" stroke="#f4d28c" strokeWidth="1.2"/><path d="M202 232Q215 219 228 232Q215 245 202 232Z" fill="none" stroke="#ffe0a2" strokeWidth="2"/><g className="cinema-doctor-medallion"><circle cx="215" cy="232" r="5.5" fill="#9bffc1"/><path d="M215 227v10m-3-7h6" stroke="#24583d" strokeWidth="1.3"/></g><path d="M177 245Q215 255 253 245" fill="none" stroke="#d1a26b" strokeWidth="3"/></g>
   </>;
 }else if(skin==='gandalf'){
  art=<>
    <g stroke="#454b56" strokeWidth="2.8" strokeLinejoin="round"><path d="M151 99Q161 76 174 58Q184 38 204 35Q224 24 247 39L284 52L259 65Q249 66 242 58L267 99Z" fill={fabric}/><path d="M176 63Q207 44 242 57L259 65Q224 59 201 78" fill="none" stroke="#c5c6cf" strokeOpacity=".3" strokeWidth="3"/><path d="M145 91Q170 82 215 88Q260 83 288 92L303 105Q288 122 215 115Q142 122 127 105Z" fill={fabric}/><path d="M148 94Q215 111 282 94" fill="none" stroke="#353b47" strokeWidth="9"/><path d="M139 105Q215 122 291 105" fill="none" stroke="#b4b6c0" strokeOpacity=".45" strokeWidth="2"/><path d="M165 85Q189 71 203 71" fill="none" stroke="#bfc2c9" strokeOpacity=".35" strokeWidth="2.5"/></g>
    <Lower fill={fabric} edge="#484e5b"/><g><path d="M136 201Q170 210 187 228L175 245L143 230Z M294 201Q260 210 243 228L255 245L287 230Z" fill="#858892" stroke="#414754" strokeWidth="2"/><path d="M142 238Q215 258 288 238" fill="none" stroke="#8f775b" strokeWidth="8"/><rect x="204" y="243" width="22" height="13" rx="3" fill={silver} stroke="#4d535c" strokeWidth="1.5"/></g>
    <g fill={u('beard')} stroke="#7b808d" strokeWidth="1.9" strokeLinejoin="round"><path d="M153 184Q164 196 184 197L215 192L246 197Q266 196 277 184L283 208Q273 224 264 234L253 229L248 250L235 244L224 273L215 265L206 273L195 244L182 250L177 229L166 234Q157 224 147 208Z"/><path d="M215 192Q193 177 176 195Q184 208 215 201Q246 208 254 195Q237 177 215 192Z" fill="#e1e1e8"/></g><g stroke="#8d939f" strokeWidth="1.5" strokeOpacity=".65" strokeLinecap="round" fill="none"><path d="M163 203Q171 217 180 221M181 205Q190 233 196 238M198 204Q201 243 211 259M232 204Q229 243 219 259M249 205Q240 233 234 238M267 203Q259 217 250 221"/><path d="M184 194Q201 189 211 197M246 194Q229 189 219 197"/></g>
   </>;
 }else if(skin==='potter'){
  art=<>
    <g stroke="#2d2222" strokeWidth="2.4" strokeLinejoin="round"><path d="M133 120Q130 84 148 69Q174 52 215 61Q253 49 280 72Q301 90 297 122L282 110L270 89L247 101L229 83L208 99L191 81L170 101L150 93L145 118Z" fill={u('hair')}/><path d="M152 80Q174 64 191 75M200 70Q220 66 237 78M242 69Q268 63 280 84" stroke="#b08b65" strokeOpacity=".35" fill="none" strokeWidth="2.6" strokeLinecap="round"/><path className="cinema-potter-scar" d="M212 93L202 108H213L207 119" fill="none" stroke="#b76365" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></g>
    <Lower fill="#393944" edge="#252832"/>
    <g strokeLinejoin="round"><path d="M143 199Q215 220 287 199L280 223Q215 248 150 223Z" fill={red} stroke="#692936" strokeWidth="2.4"/><path d="M159 204L177 210L173 230L156 225Z M198 212L215 214V236L197 234Z M240 212L258 208L262 228L244 234Z" fill="#d9b469"/><path d="M245 224Q258 222 269 218L273 258L251 266Z" fill={red} stroke="#692936" strokeWidth="2"/><path d="M249 239L271 233L272 244L250 250Z" fill="#d9b469"/><path d="M253 264l1 7m5-9 1 7m5-10 1 7m5-9 1 7" stroke="#b68049" strokeWidth="2.1" strokeLinecap="round"/><path d="M155 207Q215 229 275 207" stroke="#ebbf82" strokeOpacity=".28" fill="none" strokeWidth="2"/></g>
    <g stroke="#1c1e26" fill="none" strokeWidth="5"><circle cx="190" cy="162" r="28"/><circle cx="240" cy="162" r="28"/><path d="M211 149Q215 144 219 149M161 151L143 144M269 151L287 144" strokeLinecap="round"/></g><g stroke="#c1c1c5" opacity=".5" strokeWidth="1.4" fill="none"><path d="M169 151Q177 136 193 136M219 151Q227 136 243 136" strokeLinecap="round"/></g>
   </>;
 }else{
  art=<>
    <g stroke="#45301f" strokeWidth="2.8" strokeLinejoin="round"><path d="M122 207Q105 171 118 115Q130 53 187 41Q215 27 243 41Q300 53 312 115Q325 171 308 207L282 187Q293 149 278 107Q261 70 215 66Q169 70 152 107Q137 149 148 187Z" fill={fabric}/><path d="M122 191Q112 148 132 102Q155 56 201 49M308 191Q318 148 298 102Q275 56 229 49" stroke="#d3af88" strokeOpacity=".42" strokeWidth="3" fill="none"/><path d="M133 176Q126 137 151 94Q173 65 215 66Q257 65 279 94Q304 137 297 176" stroke="#2e241d" strokeWidth="5" fill="none"/></g>
    <Lower fill={cream} edge="#817052"/>
    <g stroke="#78634c" strokeWidth="2" strokeLinejoin="round"><path d="M130 182L153 197L242 247L219 253L143 220Z" fill={cream}/><path d="M300 182L277 197L188 247L213 253L287 220Z" fill={cream}/><path d="M141 195L230 246M289 195L200 246" fill="none" stroke="#f1dec0" strokeWidth="2.6"/><path d="M155 232Q215 249 275 232L270 247Q215 264 160 247Z" fill="#61422f" stroke="#3b2b23" strokeWidth="2"/><path d="M167 239Q215 252 263 239" stroke="#b4936e" strokeWidth="1.6" fill="none"/><rect x="204" y="239" width="22" height="15" rx="3" fill={silver} stroke="#574837" strokeWidth="1.6"/><g className="cinema-jedi-belt-hilt" transform="rotate(-13 277 244)"><rect x="271" y="224" width="12" height="41" rx="4" fill={silver} stroke="#393d43" strokeWidth="1.7"/><path d="M271 231h12M272 237h10M272 242h10M272 247h10M271 259h12" stroke="#343942" strokeWidth="3"/><circle cx="277" cy="234" r="2" fill="#79d9ff"/></g></g>
   </>;
 }
 return <g className={'cinema-art cinema-'+layer} pointerEvents="none" aria-hidden="true">
  <defs><Gradient id={p+'fabric'} colors={colors[skin]}/><Gradient id={p+'red'} colors={['#d8756e','#a92c3f','#60172d']}/><Gradient id={p+'gold'} colors={metallic}/><Gradient id={p+'silver'} colors={['#7e8999','#ecf6ff','#a2b0c1','#dae3ee','#6d798c']}/><Gradient id={p+'cream'} colors={['#f3e7d0','#d3c09d','#9f896d']}/><Gradient id={p+'hair'} colors={['#6e5540','#302820','#19191d']}/><Gradient id={p+'beard'} colors={['#f0eef2','#c6c7d0','#858a96']}/></defs>{art}
 </g>;
}
function Hand({x,y,e=false}:{x:number;y:number;e?:boolean}){
 return <g><circle cx={x} cy={y} r="10" fill={e?'#f5d287':'#b2aaff'} stroke={e?'#a46c32':'#7772b3'} strokeWidth="1.1"/><path d={'M'+(x-4)+' '+(y-3)+'l-1 5m5-6l-1 6m5-5v5'} stroke={e?'#a46c32':'#7772b3'} strokeWidth="1.3" strokeLinecap="round" fill="none"/></g>;
}
export function AchievementCinemaHover({skin,suffix}:{skin:CinemaSkin;suffix:string}){
 const p='cinema-hover-'+suffix+'-',u=(n:string)=>'url(#'+p+n+')';
 return <g className="cinema-hover" pointerEvents="none" aria-hidden="true">
 <defs>
   <radialGradient id={p+'green'}><stop offset="0" stopColor="#f4ffce"/><stop offset=".18" stopColor="#94ff89"/><stop offset=".42" stopColor="#2eea8c" stopOpacity=".9"/><stop offset="1" stopColor="#22df85" stopOpacity="0"/></radialGradient>
   <radialGradient id={p+'cyan'}><stop offset="0" stopColor="#fff"/><stop offset=".16" stopColor="#d8ffff"/><stop offset=".4" stopColor="#42e8f4" stopOpacity=".9"/><stop offset="1" stopColor="#27c8ed" stopOpacity="0"/></radialGradient>
   <Gradient id={p+'gem'} colors={['#eeffd6','#6affae','#15ae6b','#08623e']}/><Gradient id={p+'metal'} colors={['#556271','#eef7ff','#96a1b0','#343c48']}/>
 </defs>
 {skin==='doctor-finance'&&<>
  <g className="cinema-doctor-arm cinema-doctor-left"><path d="M129 194Q126 228 171 197" fill="none" stroke="#243449" strokeWidth="23" strokeLinecap="round"/><path d="M129 194Q126 228 171 197" fill="none" stroke="#476081" strokeWidth="17" strokeLinecap="round"/><path d="M158 203l5-3" stroke="#d9b469" strokeWidth="17" strokeLinecap="round"/><Hand x={171} y={197} e/></g>
  <g className="cinema-doctor-arm cinema-doctor-right"><path d="M301 194Q304 228 259 197" fill="none" stroke="#243449" strokeWidth="23" strokeLinecap="round"/><path d="M301 194Q304 228 259 197" fill="none" stroke="#476081" strokeWidth="17" strokeLinecap="round"/><path d="M272 203l-5-3" stroke="#d9b469" strokeWidth="17" strokeLinecap="round"/><Hand x={259} y={197} e/></g>
  <g className="cinema-time-stone-rise"><g className="cinema-time-stone"><circle className="cinema-green-aura" cx="215" cy="178" r="49" fill={u('green')}/><circle cx="215" cy="178" r="21" fill="none" stroke="#65ffa0" strokeWidth="1.2" strokeOpacity=".85"/><g className="cinema-green-orbit"><circle cx="215" cy="178" r="27" fill="none" stroke="#a1ffd0" strokeDasharray="3 7" strokeWidth="1.5"/><circle cx="215" cy="151" r="2" fill="#e1ffcd"/><circle cx="215" cy="205" r="2" fill="#e1ffcd"/></g><circle cx="215" cy="178" r="12" fill={u('gem')} stroke="#d7ffba" strokeWidth="2"/><path d="M215 168L222 178L215 188L208 178Z" fill="#afffd3" stroke="#e7ffbd" strokeWidth="1"/><path d="M215 168L215 188" stroke="#1eab67" strokeOpacity=".8"/></g></g>
 </>}
 {skin==='gandalf'&&<g className="cinema-gandalf-staff">
   <path d="M301 194Q331 208 325 222" fill="none" stroke="#454b56" strokeWidth="23" strokeLinecap="round"/><path d="M301 194Q331 208 325 222" fill="none" stroke="#858892" strokeWidth="17" strokeLinecap="round"/>
   <path d="M325 270Q321 232 325 194L328 146Q327 124 317 111Q303 100 317 88Q329 79 340 93Q350 107 337 119" stroke="#4a3728" strokeWidth="8" fill="none" strokeLinecap="round"/><path d="M325 270Q321 232 325 194L328 146Q327 124 317 111Q303 100 317 88Q329 79 340 93Q350 107 337 119" stroke="#a58054" strokeWidth="4.3" fill="none" strokeLinecap="round"/>
   <path d="M321 123L332 105M331 124L342 109M316 107L326 95" stroke="#6b4c31" strokeWidth="3" fill="none" strokeLinecap="round"/>
   <g className="cinema-gandalf-light"><circle cx="329" cy="103" r="42" fill={u('cyan')}/><circle cx="329" cy="103" r="9" fill="#e1fbff" stroke="#bce8ff" strokeWidth="2"/><circle cx="329" cy="103" r="4.5" fill="#fff"/><path d="M329 82v-7m0 56v-7m-21-21h-7m56 0h-7" stroke="#e0f9ff" strokeWidth="2" strokeLinecap="round"/></g><Hand x={325} y={222}/>
 </g>}
 {skin==='potter'&&<g className="cinema-potter-draw">
   <path d="M301 194Q323 218 291 229" fill="none" stroke="#2b2b36" strokeWidth="22" strokeLinecap="round"/><path d="M301 194Q323 218 291 229" fill="none" stroke="#51515d" strokeWidth="16" strokeLinecap="round"/>
   <path d="M291 229L258 152" stroke="#342220" strokeWidth="7" strokeLinecap="round"/><path d="M291 229L258 152" stroke="#a87d52" strokeWidth="3.5" strokeLinecap="round"/><path d="M291 229L284 213" stroke="#573d2d" strokeWidth="7" strokeLinecap="round"/>
   <Hand x={291} y={229}/><g className="cinema-wand-glow"><circle cx="258" cy="152" r="45" fill={u('cyan')}/><circle cx="258" cy="152" r="5" fill="#e5ffff"/><g fill="#b9ffff">{Array.from({length:8},(_,i)=>{const a=i*Math.PI/4;return <circle key={i} className="cinema-wand-spark" style={{animationDelay:i*.13+'s'}} cx={258+Math.cos(a)*(18+i%3*6)} cy={152+Math.sin(a)*(18+i%3*6)} r={i%2?1.8:2.7}/>;})}</g></g>
 </g>}
 {skin==='jedi'&&<g className="cinema-jedi-draw">
   <path d="M301 194Q324 219 257 235" fill="none" stroke="#45301f" strokeWidth="23" strokeLinecap="round"/><path d="M301 194Q324 219 257 235" fill="none" stroke="#96724f" strokeWidth="17" strokeLinecap="round"/>
   <g transform="translate(257 235) rotate(-23)">
    <g className="cinema-saber-blade"><path d="M0 -19V-156" stroke="#34b8ff" strokeOpacity=".25" strokeWidth="20" strokeLinecap="round"/><path d="M0 -19V-156" stroke="#48d6ff" strokeWidth="11" strokeLinecap="round" className="cinema-saber-aura"/><path d="M0 -19V-156" stroke="#b9f4ff" strokeWidth="7" strokeLinecap="round"/><path d="M0 -19V-156" stroke="#f5ffff" strokeWidth="3.5" strokeLinecap="round"/></g>
    <rect x="-7" y="-19" width="14" height="39" rx="4" fill={u('metal')} stroke="#343c48" strokeWidth="1.7"/><path d="M-7 -14H7M-6 -8H6M-6 -3H6M-6 2H6M-7 14H7" stroke="#343942" strokeWidth="3"/><circle cy="-11" r="2" fill="#79d9ff"/>
   </g><Hand x={257} y={235}/>
 </g>}
 </g>;
}
