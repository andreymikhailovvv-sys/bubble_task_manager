import './NutritionMascotSkins.css';
export type NutritionSkin='nutrition-chef'|'nutrition-bob'|'nutrition-sanji'|'nutrition-panda';
export function nutritionSkinId(id:string):NutritionSkin|null{
 return id==='nutrition-chef'||id==='nutrition-bob'||id==='nutrition-sanji'||id==='nutrition-panda'?id:null;
}
// Chef has no entrance scene, including wardrobe replay and launcher mount.
export function hasNutritionArrival(id:string):boolean{
 return id==='nutrition-bob'||id==='nutrition-sanji'||id==='nutrition-panda';
}
const pal={white:['#fffefa','#ede8ed','#b0a7b9'],red:['#f15a69','#bf293f','#7e2037'],hair:['#fff0ae','#edcc64','#b5832f'],suit:['#4c4a59','#252531','#10121b'],shirt:['#84cef2','#558ec2','#3a679f'],black:['#55545d','#252730','#12141c'],straw:['#e9cf8a','#c5a160','#96703b'],shorts:['#d7bb79','#af884c','#816035'],metal:['#f1f5fa','#a7adb9','#515967'],fire:['#fff0a0','#ffab31','#e34a28'],patty:['#c5854f','#98613b','#57301d'],bowl:['#b75140','#913b30','#572927']};
type Color=keyof typeof pal;
function Palette({prefix}:{prefix:string}){
 return <defs>{Object.entries(pal).map(([id,colors])=><linearGradient key={id} id={prefix+id} x1="0%" y1={id==='fire'?'100%':'0%'} x2={id==='fire'?'0%':'90%'} y2={id==='fire'?'0%':'100%'}>{colors.map((c,i)=><stop key={i} offset={i/2} stopColor={c}/>)}</linearGradient>)}</defs>;
}
const url=(p:string,c:Color)=>'url(#'+p+c+')';
function Hat({p}:{p:string}){return <g className="nutrition-chef-hat" stroke="#aaa1b0" strokeWidth="2.3" strokeLinejoin="round"><path d="M156 94L153 66Q127 65 134 49Q139 32 158 39Q171 23 189 37Q210 23 229 37Q251 26 266 40Q287 30 299 47Q311 63 278 67L275 94Z" fill={url(p,'white')}/><path d="M153 66Q165 68 174 61M278 67Q266 68 257 61M176 39Q166 49 172 61M218 38Q209 50 215 63M252 40Q263 51 256 63" fill="none" stroke="#ccc3cf" strokeWidth="2.5" strokeLinecap="round"/><path d="M152 72Q215 83 278 72L275 100Q215 111 155 100Z" fill={url(p,'white')}/><path d="M157 92Q215 102 274 92" fill="none" stroke="#d42e47" strokeWidth="4"/></g>}
function Lower({fill,edge}:{fill:string;edge:string}){return <path d="M128 184Q147 203 179 211L215 224L251 211Q283 203 302 184L305 212Q297 241 268 250H162Q133 241 125 212Z" fill={fill} stroke={edge} strokeWidth="2.5" strokeLinejoin="round"/>}
function Arm({d,color,x,y,hand='#aaa0e6'}:{d:string;color:string;x:number;y:number;hand?:string}){return <g><path d={d} stroke="#20212c" strokeOpacity=".65" strokeWidth="22" strokeLinecap="round" fill="none"/><path d={d} stroke={color} strokeWidth="17" strokeLinecap="round" fill="none"/><circle cx={x} cy={y} r="10.5" fill={hand} stroke="#474451" strokeWidth="1.2"/></g>}
export function NutritionFaceDetails({skin}:{skin:NutritionSkin}){
 return skin==='nutrition-panda'?<g fill="#292a32"><ellipse cx="186" cy="155" rx="23" ry="30" transform="rotate(22 186 155)"/><ellipse cx="244" cy="155" rx="23" ry="30" transform="rotate(-22 244 155)"/></g>:null;
}
export function NutritionOutfit({skin,suffix,layer}:{skin:NutritionSkin;suffix:string;layer:'rear'|'front'}){
 const p='nutrition-'+suffix+'-'+layer+'-',u=(c:Color)=>url(p,c);
 if(layer==='rear')return skin==='nutrition-panda'?<g><Palette prefix={p}/><circle cx="153" cy="83" r="27" fill={u('black')} stroke="#181b24" strokeWidth="2.5"/><circle cx="277" cy="83" r="27" fill={u('black')} stroke="#181b24" strokeWidth="2.5"/><circle cx="151" cy="81" r="14" fill="#717079" opacity=".6"/><circle cx="279" cy="81" r="14" fill="#717079" opacity=".6"/></g>:null;
 return <g className="nutrition-outfit"><Palette prefix={p}/>
 {skin==='nutrition-chef'?<>
 <path d="M202 185Q215 195 228 185" stroke="#c3bbdc" strokeWidth="2.5" strokeLinecap="round" fill="none"/>
 <g className="nutrition-chef-jacket" stroke="#b3a9b9" strokeWidth="2" strokeLinejoin="round">
 <path d="M123 168Q132 163 144 177Q161 201 185 210L215 224L245 210Q269 201 286 177Q298 163 307 168V201Q307 232 283 244Q271 250 255 250H175Q159 250 147 244Q123 232 123 201Z" fill={u('white')}/>
 <path d="M125 173Q139 173 148 193L154 211M305 173Q291 173 282 193L276 211" fill="none" stroke="#c7bfca" strokeWidth="1.8" strokeLinecap="round"/>
 <path d="M127 185Q135 192 137 206M303 185Q295 192 293 206" fill="none" stroke="#a9a0b1" strokeWidth="1.5" strokeLinecap="round"/>
 </g><path d="M184 210L215 221 247 209 230 238 215 229 200 237Z" fill="#302b37" stroke="#3b3544" strokeWidth="2"/><path d="M174 216L202 234V250M254 216L230 234V250" stroke="#a9a0b1" strokeWidth="2" fill="none"/>
 <path d="M211 223H218L222 243 215 248 208 242Z" fill={u('red')}/><g fill="#4e485b">{[185,246].map(x=><g key={x}><circle cx={x} cy="233" r="3.1"/><circle cx={x} cy="244" r="3.1"/></g>)}</g>
 <rect x="257" y="217" width="23" height="10" rx="2" fill="#5b515b"/><text x="268.5" y="224.5" fontSize="5.6" fontWeight="800" textAnchor="middle" fill="#f7e5df">ШЕФ</text><Hat p={p}/>
 </>:skin==='nutrition-bob'?<>
 <g fill="#a88e27" opacity=".38"><ellipse cx="145" cy="128" rx="9" ry="13" transform="rotate(-25 145 128)"/><ellipse cx="283" cy="115" rx="8" ry="10"/><ellipse cx="132" cy="174" rx="6" ry="9"/><ellipse cx="294" cy="166" rx="7" ry="11"/><circle cx="168" cy="101" r="5"/><circle cx="261" cy="102" r="5"/></g>
 <path d="M181 144L177 136M190 142V133M199 144L203 136M231 144L227 136M240 142V133M249 144L253 136" stroke="#745323" strokeWidth="2.5" strokeLinecap="round" fill="none"/>
 <g className="nutrition-bob-smile"><path d="M190 184Q215 211 240 184Q215 194 190 184Z" fill="#68412d" stroke="#91612c" strokeWidth="1.5"/><rect x="207" y="190" width="7" height="8" rx="1" fill="#fff" stroke="#bca776" strokeWidth=".7"/><rect x="216" y="190" width="7" height="8" rx="1" fill="#fff" stroke="#bca776" strokeWidth=".7"/><path d="M210 181Q218 175 223 181" fill="none" stroke="#b78630" strokeWidth="1.7" strokeLinecap="round"/><g fill="#c17d32" opacity=".75"><circle cx="164" cy="177" r="2"/><circle cx="171" cy="181" r="2"/><circle cx="178" cy="175" r="2"/><circle cx="252" cy="175" r="2"/><circle cx="259" cy="181" r="2"/><circle cx="266" cy="177" r="2"/></g></g>
 <Lower fill={u('white')} edge="#b39a69"/><path d="M132 225Q215 246 298 225Q287 247 269 251H161Q143 247 132 225Z" fill="#79502e"/><path d="M139 232L168 238M184 242L206 244M224 244L247 242M262 238L291 232" stroke="#33271e" strokeWidth="5"/><path d="M184 211L215 218 200 234ZM246 211L215 218 230 234Z" fill="#fff" stroke="#c1bfc5" strokeWidth="2"/>
 <path d="M209 218H221L218 227 223 243 215 250 207 243 212 227Z" fill="#df3a3f" stroke="#8a242d" strokeWidth="1.5"/>
 <g stroke="#a8afc2" strokeWidth="2"><path d="M173 94L180 50Q215 35 250 50L257 94Z" fill={u('white')}/><path d="M168 86Q215 96 262 86L260 99Q215 109 170 99Z" fill="#fcfcff"/><path d="M185 54Q215 44 245 54" fill="none" stroke="#fff" strokeWidth="3"/></g>
 <g fill="none" stroke="#4382b3" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><circle cx="215" cy="60" r="4"/><path d="M215 64V82M208 68H222M202 75Q215 88 228 75M202 75V81M228 75V81"/></g>
 </>:skin==='nutrition-sanji'?<>
 <g className="nutrition-sanji-brow" fill="none" strokeLinecap="round" strokeLinejoin="round"><path d="M258 139Q249 136 240 139C230 141 229 152 239 153C247 154 250 145 242 144C238 143 236 146 239 148" stroke="#d3ba8e" strokeWidth="4.6" opacity=".8"/><path d="M258 139Q249 136 240 139C230 141 229 152 239 153C247 154 250 145 242 144C238 143 236 146 239 148" stroke="#151419" strokeWidth="3.2"/></g>
 <path d="M210 186Q224 194 236 181" fill="none" stroke="#aeb6d1" strokeWidth="2.7" strokeLinecap="round"/><path d="M211 198L216 204 221 198" fill="#c1a05b"/>
 <g stroke="#b38b3b" strokeWidth="2" strokeLinejoin="round"><path d="M129 119Q119 90 140 64L131 61Q167 34 209 43Q254 31 283 58L275 64Q302 84 299 121L286 111Q281 85 263 77Q270 118 250 134L245 105Q230 126 211 135L202 165L185 154L173 183Q145 166 145 143L135 154Z" fill={u('hair')}/><path d="M142 73Q182 48 229 57M152 89Q189 63 241 65M155 108Q181 82 221 78M158 130Q180 105 205 94M169 149Q186 117 198 110M250 59Q274 66 284 92" fill="none" stroke="#fff3ba" strokeOpacity=".6" strokeWidth="2.6" strokeLinecap="round"/><path d="M183 154Q208 121 213 99" fill="none" stroke="#b78c3a" strokeWidth="2.5"/></g>
 <Lower fill={u('suit')} edge="#121620"/><path d="M188 211L215 222 242 211 215 250Z" fill={u('shirt')} stroke="#34547b" strokeWidth="1.4"/>
 <path d="M184 207L202 219 215 250 184 237 191 222 171 224ZM246 207L228 219 215 250 246 237 239 222 259 224Z" fill="#434653" stroke="#10121b" strokeWidth="1.6"/><path d="M211 222H219L222 235 215 245 208 235Z" fill="#181d2b"/>
 <g fill="#d2a84f" stroke="#a88139"><circle cx="176" cy="238" r="3"/><circle cx="188" cy="246" r="3"/><circle cx="254" cy="238" r="3"/><circle cx="242" cy="246" r="3"/></g>
 </>:<>
 <path d="M207 177Q215 172 223 177Q223 185 215 185Q207 185 207 177Z" fill="#2c2d35"/><path d="M199 190Q215 204 231 190M215 185V195" fill="none" stroke="#44434d" strokeWidth="2.6" strokeLinecap="round"/>
 <Lower fill={u('black')} edge="#252730"/><path d="M133 210Q171 231 215 228Q259 231 297 210L301 232Q291 250 268 254H162Q139 250 129 232Z" fill={u('shorts')} stroke="#715837" strokeWidth="2.5"/><path d="M136 217Q215 238 294 217L295 230Q215 252 135 230Z" fill="#765032" stroke="#563b2c" strokeWidth="1.7"/><path d="M150 225L159 228M169 230L178 232M188 234L197 235M233 235L242 234M252 232L261 230M271 228L280 225" stroke="#b98c50" strokeWidth="2.7" strokeLinecap="round"/><rect x="202" y="233" width="26" height="13" rx="3" fill="#b9a170" stroke="#775a39" strokeWidth="2"/><path d="M207 237L223 242M223 237L207 242" stroke="#82633d" strokeWidth="1.8"/>
 <g stroke="#86683c" strokeLinejoin="round" strokeWidth="2"><path d="M114 86Q160 48 215 32Q270 48 316 86Q270 106 215 106Q160 106 114 86Z" fill={u('straw')}/><path d="M215 32L141 91M215 32L165 98M215 32L190 103M215 32V106M215 32L240 103M215 32L265 98M215 32L289 91" stroke="#a78750" strokeWidth="1.6" fill="none"/><path d="M145 63Q215 78 285 63M127 77Q215 96 303 77" stroke="#f1d899" strokeWidth="2" opacity=".7" fill="none"/><path d="M114 86Q215 125 316 86" stroke="#7b603b" strokeWidth="7" fill="none"/><path d="M117 84Q215 118 313 84" stroke="#dbc08b" strokeWidth="2.5" fill="none"/></g>
 </>}</g>;
}
function Spatula({p}:{p:string}){return <g><path d="M310 219L268 235" stroke="#a8b5c3" strokeWidth="5" strokeLinecap="round"/><path d="M311 219L327 212" stroke="#70482b" strokeWidth="9" strokeLinecap="round"/><path d="M268 229L273 241 246 249Q242 250 241 246L238 238Q237 234 242 233Z" fill={url(p,'metal')} stroke="#cbd3dd" strokeWidth="1.5"/><path d="M246 238L260 234M249 243L263 239" stroke="#59616d" strokeWidth="2.4" strokeLinecap="round"/></g>}
function Dumpling({x,y}:{x:number;y:number}){return <g transform={'translate('+x+' '+y+')'} stroke="#bca37a" strokeWidth="1.4"><path d="M-11 0Q-10 -13 0 -15Q10 -13 11 0Q0 8 -11 0Z" fill="#f3e7c7"/><path d="M0 -13L-4 -5M0 -13L4 -5" fill="none"/></g>}
export function NutritionHover({skin,suffix}:{skin:NutritionSkin;suffix:string}){
 const p='nutrition-'+suffix+'-hover-',u=(c:Color)=>url(p,c);
 return <g className="nutrition-hover" pointerEvents="none"><Palette prefix={p}/>
 {skin==='nutrition-chef'?<>
 <Arm d="M130 195Q145 222 186 225" color="#ded9df" x={186} y={225}/>
 <g className="nutrition-chef-reach"><Arm d="M299 192Q331 163 313 119L280 83" color="#eae6eb" x={280} y={83}/><path d="M269 77L264 68M276 74L274 65M284 77L286 69" stroke="#d8cef7" strokeWidth="4" strokeLinecap="round"/></g>
 </>:skin==='nutrition-bob'?<>
 <Arm d="M129 193Q92 210 119 246" color="#f0cc61" hand="#f9df84" x={119} y={246}/>
 <g className="nutrition-grill"><path d="M114 246L128 224H299L316 246V267Q316 273 306 273H124Q114 273 114 267Z" fill="#343942" stroke="#777b85" strokeWidth="2.4"/><path d="M128 224H299L316 246H114Z" fill="#151a20" stroke="#9ca2ac" strokeWidth="2"/><g stroke="#707681" strokeWidth="2">{Array.from({length:9},(_,i)=><path key={i} d={'M'+(139+i*19)+' 227L'+(130+i*21)+' 243'}/>)}</g>
 {([179,245] as const).map(x=><g key={x} className={x===245?'nutrition-patty-flip':undefined}><ellipse cx={x} cy="235" rx="28" ry="10" fill={u('patty')} stroke="#46271d" strokeWidth="1.5"/><path d={'M'+(x-19)+' 232l16 7m-3 -9l15 8m-2 -8l11 5'} fill="none" stroke="#4a281a" strokeWidth="2.5"/></g>)}
 <rect x="121" y="249" width="188" height="8" rx="3" fill="#535c66"/><circle cx="267" cy="263" r="4" fill="#e94e38"/><circle cx="285" cy="263" r="5" fill="#aab1b7"/><path d="M137 272V282M294 272V282" stroke="#4b505b" strokeWidth="9" strokeLinecap="round"/>
 <g className="nutrition-steam" stroke="#e8e4de" strokeWidth="2.4" strokeLinecap="round" fill="none"><path d="M170 230Q163 220 171 211Q180 203 174 194M188 230Q199 221 191 210Q185 203 194 193M251 230Q242 219 250 210Q258 201 252 192"/></g></g>
 <Arm d="M299 192Q333 193 309 219" color="#e8c15c" hand="#f5d776" x={309} y={219}/><g className="nutrition-spatula"><Spatula p={p}/></g>
 </>:skin==='nutrition-sanji'?<>
 <Arm d="M132 191Q112 219 151 234" color="#383a48" x={151} y={234}/>
 <g className="nutrition-pan"><g className="nutrition-flame"><path d="M166 259Q153 241 166 220Q166 238 179 237Q176 220 188 210Q182 235 201 243Q207 225 220 215Q212 239 231 246Q251 230 249 217Q269 232 261 247Q254 269 215 274Q181 275 166 259Z" fill={u('fire')}/><path d="M185 260Q180 246 190 241Q191 253 203 252Q212 239 215 235Q211 252 228 254Q242 245 244 240Q251 259 234 268H198Z" fill="#ffe095"/></g>
 <path d="M253 246L309 217" stroke="#a7a5ad" strokeWidth="7" strokeLinecap="round"/><path d="M287 228L309 217" stroke="#2b2830" strokeWidth="12" strokeLinecap="round"/><path d="M157 238Q160 262 205 265Q251 266 263 239Z" fill="#23252d" stroke="#8d929c" strokeWidth="2.2"/><ellipse cx="210" cy="238" rx="54" ry="13" fill="#141820" stroke="#bbc0c6" strokeWidth="2"/><ellipse cx="210" cy="239" rx="44" ry="8" fill="#654227"/>
 <g className="nutrition-ingredient" style={{transformOrigin:'191px 235px'}}><path d="M181 237Q177 228 185 225Q196 225 198 234L191 241Z" fill="#f1743c" stroke="#c84c2a" strokeWidth="1.4"/></g><g className="nutrition-ingredient" style={{animationDelay:'.08s',transformOrigin:'213px 234px'}}><path d="M208 240L205 230Q199 220 208 219Q217 213 220 222Q229 221 226 230L217 241Z" fill="#83b651" stroke="#426b2d" strokeWidth="1.5"/></g><g className="nutrition-ingredient" style={{animationDelay:'.13s',transformOrigin:'236px 235px'}}><path d="M228 239Q229 228 235 228L244 231L245 239Z" fill="#ffd47a" stroke="#b68e40" strokeWidth="1.3"/></g></g>
 <Arm d="M298 189Q329 195 309 217" color="#454655" x={309} y={217}/>
 </>:<>
 <Arm d="M133 190Q111 219 163 236" color="#2a2a33" hand="#35353e" x={163} y={236}/>
 <g stroke="#502a27" strokeWidth="2"><path d="M139 233Q143 261 182 264Q221 261 225 233Z" fill={u('bowl')}/><ellipse cx="182" cy="233" rx="43" ry="11" fill="#e2bb83"/><ellipse cx="182" cy="234" rx="35" ry="7" fill="#af7b4f"/><path d="M147 246Q182 259 217 246" fill="none" stroke="#e4ba70" strokeWidth="3"/></g><Dumpling x={166} y={232}/><Dumpling x={186} y={230}/><Dumpling x={203} y={233}/>
 <Arm d="M300 190Q328 206 292 216" color="#2a2a33" hand="#41414a" x={292} y={216}/>
 <g className="nutrition-stick-a"><path d="M305 224L203 148" stroke="#5d3d21" strokeWidth="6" strokeLinecap="round"/><path d="M305 223L203 147" stroke="#dfb17a" strokeWidth="3.7" strokeLinecap="round"/></g><g className="nutrition-stick-b"><path d="M305 224L202 157" stroke="#5d3d21" strokeWidth="6" strokeLinecap="round"/><path d="M305 223L202 156" stroke="#efc68b" strokeWidth="3.7" strokeLinecap="round"/></g><ellipse cx="293" cy="216" rx="13" ry="10" fill="#41414a" stroke="#16171e" strokeWidth="1.7"/>
 <path className="nutrition-click-rays" d="M191 140L184 133M201 135L199 124M187 150L177 150" fill="none" stroke="#f6db8c" strokeWidth="2.5" strokeLinecap="round"/>
 </>}</g>;
}
export function NutritionArrival({skin,suffix}:{skin:NutritionSkin;suffix:string}){
 if(!hasNutritionArrival(skin))return null;
 const p='nutrition-'+suffix+'-arrival-',u=(c:Color)=>url(p,c);
 return <g className="nutrition-arrival" pointerEvents="none" aria-hidden="true"><Palette prefix={p}/>
 {skin==='nutrition-bob'?<>
 <g className="nutrition-bubble-main"><circle cx="215" cy="165" r="118" fill="#8bd8ef" fillOpacity=".16" stroke="#9de7f5" strokeWidth="3"/><path d="M115 150Q120 97 164 72" stroke="#effcff" strokeWidth="7" strokeLinecap="round" opacity=".8" fill="none"/></g>
 {Array.from({length:10},(_,i)=><circle className="nutrition-bubble" key={i} cx={68+(i*59)%285} cy={250-(i%3)*52} r={7+i%4*4} fill="#b1e6f4" fillOpacity=".24" stroke="#b4edf8" strokeWidth="1.6" style={{animationDelay:(i%4)*.07+'s'}}/>)}
 <g className="nutrition-arrival-spatula"><Arm d="M298 191Q326 181 309 139" color="#f0cc61" hand="#f9df84" x={309} y={139}/><g transform="translate(309 139) rotate(112) translate(-309 -219)"><Spatula p={p}/></g></g>
 </>:skin==='nutrition-sanji'?<>
 <g className="nutrition-fire-ring">
 <ellipse cx="215" cy="257" rx="133" ry="24" stroke="#ed5c26" strokeWidth="12" opacity=".65" fill="none"/>
 <ellipse className="nutrition-fire-core" cx="215" cy="257" rx="130" ry="22" stroke="#ffd17a" strokeWidth="4" fill="none"/>
 {Array.from({length:11},(_,i)=><g key={i} transform={'translate('+(78+i*27)+' '+(253+Math.sin(i*Math.PI/10)*18)+')'}><g className="nutrition-arrival-flame" style={{animationDelay:-i*.087+'s',animationDuration:(.32+(i%4)*.085)+'s'}}><path d={'M-13 0Q-22 -19 0 -'+(35+(i%3)*12)+'Q-4 -17 10 -12Q21 -1 9 10Q0 15 -13 0Z'} fill={u('fire')}/><path d="M-5 4Q-10 -5 1 -18Q-1 -8 6 -5Q12 3 4 8Z" fill="#fff0a0"/></g></g>)}
 {Array.from({length:20},(_,i)=><g key={i} transform={'translate('+(87+(i*53)%256)+' '+(252-i%4*9)+')'}><circle className="nutrition-fire-ember" cx="0" cy="0" r={1.5+i%3*.65} fill={i%2?'#ffd27a':'#ff793d'} style={{animationDelay:(i%7)*.09+'s'}}/></g>)}
 </g>
 </>:<>
 <g className="nutrition-dragon-scroll"><rect x="119" y="73" width="192" height="169" rx="7" fill="#e8cc8d" stroke="#a98143" strokeWidth="3"/><rect x="108" y="64" width="214" height="20" rx="9" fill="#bb914c" stroke="#e6c46e" strokeWidth="2"/><rect x="108" y="232" width="214" height="20" rx="9" fill="#bb914c" stroke="#e6c46e" strokeWidth="2"/><path d="M219 111Q155 116 181 147T247 164Q271 205 206 220L183 197Q245 187 215 165Q150 151 174 118Z" fill="none" stroke="#a37b35" strokeWidth="6" strokeLinecap="round"/><path d="M219 111L233 91L247 118L219 126Z" fill="#a37b35"/></g>
 <g className="nutrition-gold-flash" fill="#ffe4a0">{Array.from({length:12},(_,i)=><path key={i} d="M213 40H217L220 84H210Z" transform={'rotate('+(i*30)+' 215 165)'}/>)}</g>
 <g className="nutrition-scroll-aura" fill="none" stroke="#e9c16a"><ellipse cx="215" cy="165" rx="106" ry="109" strokeWidth="1.8"/><ellipse cx="215" cy="165" rx="120" ry="119" strokeWidth="1" strokeDasharray="3 8"/></g>
 {Array.from({length:18},(_,i)=>{const a=i*Math.PI*2/18;return <g key={i} transform={'translate('+(215+Math.cos(a)*110)+' '+(165+Math.sin(a)*110)+')'}><path className="nutrition-scroll-spark" d="M0 -5L1.7 -1.7L5 0L1.7 1.7L0 5L-1.7 1.7L-5 0L-1.7 -1.7Z" fill={i%2?'#fff1c1':'#e5b54f'} style={{animationDelay:(i%6)*.055+'s'}}/></g>;})}

 </>}</g>;
}

// Nami's miniature uses the shared rounded Planik body and faceplate rather
// than embedding a raster screenshot. Her outfit is based on the supplied reference.
export function NutritionSanjiDream({suffix}:{suffix:string}){
 const hair='nutrition-nami-hair-'+suffix,body='nutrition-nami-body-'+suffix;
 return <g className="nutrition-sanji-dream" pointerEvents="none" aria-hidden="true">
  <defs><linearGradient id={hair} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#ffba58"/><stop offset=".48" stopColor="#ee812e"/><stop offset="1" stopColor="#b6471c"/></linearGradient><linearGradient id={body} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#9286d3"/><stop offset="1" stopColor="#48446f"/></linearGradient></defs>
  <g className="nutrition-dream-dots" fill="#fff5fb" stroke="#d9a8d0" strokeWidth="1.6"><circle cx="244" cy="111" r="4.2"/><circle cx="254" cy="99" r="6.3"/></g>
  <g transform="translate(253 35)">
   <g className="nutrition-dream-cloud">
    <path d="M19 94C3 91-4 74 7 60C-2 44 6 29 21 26C21 9 42 1 57 10C70-1 89 6 95 19C111 16 123 32 118 47C130 59 127 77 115 84C113 100 94 109 79 102C64 113 45 108 38 101C29 103 22 100 19 94Z" fill="#fff7fc" stroke="#d9a8d0" strokeWidth="2.1" strokeLinejoin="round"/>
    <path d="M17 57L104 13" stroke="#b87729" strokeWidth="4" strokeLinecap="round"/><path d="M17 56L104 12" stroke="#ffd679" strokeWidth="2" strokeLinecap="round"/>
    <g className="nutrition-nami-mini">
     <path d="M34 41Q25 23 43 17Q59 7 78 17Q100 19 100 44L95 73Q101 88 88 93Q78 87 70 95Q57 88 47 94Q29 89 33 73Z" fill={'url(#'+hair+')'} stroke="#a95427" strokeWidth="1.8"/>
     <rect x="37" y="31" width="57" height="58" rx="22" fill={'url(#'+body+')'} stroke="#b6a2e3" strokeWidth="1.5"/>
     <rect x="43" y="43" width="45" height="32" rx="16" fill="#2c304f" stroke="#c5a4d8" strokeWidth=".8"/>
     <ellipse cx="55" cy="58" rx="4" ry="6" fill="#fff5fa"/><ellipse cx="77" cy="58" rx="4" ry="6" fill="#fff5fa"/>
     <g fill="#a96c44"><ellipse cx="56" cy="59" rx="2" ry="3.5"/><ellipse cx="76" cy="59" rx="2" ry="3.5"/></g>
     <path d="M51 52l-2-2m6 1v-3m18 3v-3m4 4 2-2" stroke="#5b3e39" strokeWidth="1.1" strokeLinecap="round"/>
     <path d="M61 67Q66 71 71 67" stroke="#f4b7c5" strokeWidth="1.3" strokeLinecap="round" fill="none"/>
     <path d="M38 40Q30 25 43 20Q60 11 76 17Q91 18 98 37L89 49Q88 34 79 27Q77 39 66 44L68 32Q59 43 48 46L49 37L39 49Z" fill={'url(#'+hair+')'} stroke="#b75926" strokeWidth="1.2" strokeLinejoin="round"/>
     <path d="M45 25Q60 17 74 22M50 35Q63 22 69 23M88 30Q96 44 89 61T91 79M40 43Q34 61 39 76" fill="none" stroke="#ffd28a" strokeOpacity=".8" strokeWidth="1.2" strokeLinecap="round"/>
     <path d="M38 70Q49 79 66 80Q83 77 93 70V78Q91 92 77 94H54Q40 92 38 80Z" fill="#d94b55" stroke="#9e3f50" strokeWidth="1.3"/>
     <path d="M53 76L66 82 79 76 62 93" fill="none" stroke="#f6a0ad" strokeWidth="1.2"/>
     {[[48,83],[71,85],[84,79],[57,91]].map(([x,y])=><g key={x} transform={'translate('+x+' '+y+')'} fill="#f8c9dc"><circle cx="-1.7" cy="0" r="2"/><circle cx="1.7" cy="0" r="2"/><circle cy="-1.7" r="2"/><circle cy="1.7" r="2"/></g>)}
     <path d="M45 75L50 90M86 75L82 90" stroke="#6b4d86" strokeWidth="2.7" strokeLinecap="round"/>
     <g transform="translate(40 31)" fill="#ffe781" stroke="#b59a43" strokeWidth=".8">{[0,72,144,216,288].map(a=><ellipse key={a} cx="0" cy="-4.8" rx="3" ry="5" transform={'rotate('+a+')'}/>)}<circle r="2.7" fill="#a8bd59"/></g>
     <path d="M39 39l-3 6 4 5 3-5-3-6M39 51l-3 6 4 5 3-5-3-6" fill="#8bd3f4" stroke="#6696c1" strokeWidth=".7"/>
    </g>
    <g className="nutrition-dream-heart" fill="#e874a2"><path d="M19 39C9 31 4 43 19 51C34 43 29 31 19 39Z"/><path d="M102 57C96 51 92 60 102 66C112 60 108 51 102 57Z" opacity=".8"/></g>
   </g>
  </g>
 </g>;
}
export function NutritionSanjiServing(){
 return <g className="nutrition-sanji-serving" pointerEvents="none" aria-hidden="true">
  <Arm d="M130 192Q118 222 165 248" color="#383a48" x={165} y={248}/>
  <Arm d="M300 192Q312 222 265 248" color="#383a48" x={265} y={248}/>
  <g className="nutrition-sanji-dish">
   <ellipse cx="215" cy="252" rx="76" ry="14" fill="#969eae" stroke="#555b6d" strokeWidth="2"/>
   <path d="M139 245Q146 263 215 266Q284 263 291 245Z" fill="#cfd6e2" stroke="#747e91" strokeWidth="2"/>
   <ellipse cx="215" cy="244" rx="76" ry="16" fill="#f6f7fa" stroke="#b5bfce" strokeWidth="2.3"/>
   <ellipse cx="215" cy="244" rx="63" ry="10" fill="#e0e5ec"/>
   <path d="M166 243Q166 232 178 228Q190 218 203 226Q215 230 216 242Q190 254 166 243Z" fill="#f2e7c8" stroke="#cbb98e" strokeWidth="1.4"/>
   <path d="M184 230l-3 2m12-5l-3 2m11 5l-3 2m-11 5l-3 2m16-2l-3 2" stroke="#d0bc93" strokeWidth="1.4" strokeLinecap="round"/>
   <path d="M208 239Q213 225 233 225Q251 225 259 237Q251 251 227 250Q214 249 208 239Z" fill="#b77443" stroke="#754129" strokeWidth="2"/>
   <path d="M221 229l-4 12m14-14-4 15m15-13-4 13m13-9-3 7" stroke="#70402a" strokeWidth="2.3" strokeLinecap="round"/>
   <g fill="#74ad58" stroke="#47763f" strokeWidth="1.1"><path d="M253 242q-10-12-3-13q5-4 9 7q9-10 14-4q5 6-7 12Z"/><path d="M261 247q-4-10 5-11q8-1 10 5q-5 5-15 6Z"/></g><circle cx="272" cy="239" r="4" fill="#e76c4c"/>
   <path className="nutrition-serving-steam" d="M184 221Q176 211 184 203T184 184M218 217Q210 207 218 199T218 180M249 221Q241 211 249 203T249 184" stroke="#f3f0e9" strokeWidth="2.4" strokeLinecap="round" fill="none"/>
  </g>
 </g>;
}
