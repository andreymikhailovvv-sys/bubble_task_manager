/** Neutral workspace category presets.
 * These are defaults only. Never rewrite a saved sector/habit color. */
export const SIMPLE_SECTOR_COLORS = ['#3874ad','#258b87','#43865e','#b67a46','#b6668a','#64748b'] as const;
export const SIMPLE_HABIT_COLORS = ['#43825e','#4d7fa6','#258b87','#ad7845','#b55d76','#9b802f'] as const;
const FALLBACK_COLOR = '#4d7fa6';
function rgb(hex:string): number[] {
  const valid = /^#[0-9a-f]{6}$/i.test(hex) ? hex : FALLBACK_COLOR;
  return [1,3,5].map(i=>parseInt(valid.slice(i,i+2),16));
}
function luminance(hex:string):number {
  const [r,g,b]=rgb(hex).map(x=>{const c=x/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});
  return .2126*r+.7152*g+.0722*b;
}
export function contrastRatio(a:string,b:string):number {
  const x=luminance(a),y=luminance(b);
  return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
/** Only the displayed ring changes; its hue is retained as far as contrast allows. */
export function habitRingColor(color:string,theme:'light'|'dark'):string {
  const base=/^#[0-9a-f]{6}$/i.test(color)?color:FALLBACK_COLOR;
  const track=theme==='light'?'#dce1e6':'#3a3f46';
  const surface=theme==='light'?'#ffffff':'#181a1d';
  const valid=(c:string)=>contrastRatio(c,track)>=3.2&&contrastRatio(c,surface)>=3.2;
  if(valid(base))return base;
  const source=rgb(base),toward=theme==='light'?0:255;
  for(let step=1;step<=50;step++){
    const adjusted='#'+source.map(v=>Math.round(v+(toward-v)*step/50).toString(16).padStart(2,'0')).join('');
    if(valid(adjusted))return adjusted;
  }
  return theme==='light'?'#000000':'#ffffff';
}
