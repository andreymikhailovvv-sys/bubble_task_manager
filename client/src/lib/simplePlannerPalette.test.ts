import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {contrastRatio,habitRingColor,SIMPLE_HABIT_COLORS,SIMPLE_SECTOR_COLORS} from './simplePlannerPalette';

const css=readFileSync(new URL('../TestPage.css',import.meta.url),'utf8');
const layer=css.slice(css.indexOf('/* Neutral canvas — semantic color system.'));
const dark=layer.slice(0,layer.indexOf('.tp-root.tp-light,body:has'));
const light=layer.slice(layer.indexOf('.tp-root.tp-light,body:has'),layer.indexOf('/* Shared semantic roles.'));
const token=(text:string,key:string)=>{
 const value=text.match(new RegExp('--tp-'+key+':(#[0-9a-f]{3,6})(?:;|\\s|$)','i'))?.[1];
 assert.ok(value,'missing color token '+key);
 return value.length===4?'#'+value.slice(1).split('').map(v=>v+v).join(''):value;
};
function mix(a:string,b:string,weight:number){
 const rgb=(value:string)=>[1,3,5].map(i=>parseInt(value.slice(i,i+2),16));
 const av=rgb(a),bv=rgb(b);
 return '#'+av.map((v,i)=>Math.round(v*weight+bv[i]*(1-weight)).toString(16).padStart(2,'0')).join('');
}
test('actual Neutral canvas token pairs meet text and graphical contrast',()=>{
 for(const theme of [dark,light]){
  const panel=token(theme,'panel'),weight=theme===dark?.12:.08;
  for(const key of ['text','muted','accent'])assert.ok(contrastRatio(token(theme,key),panel)>=4.5,key);
  assert.ok(contrastRatio(token(theme,'control'),panel)>=3);
  assert.ok(contrastRatio(token(theme,'late'),mix(token(dark,'delete'),panel,.045))>=4.5);
  for(const role of ['create','edit','complete','feature','shared','delete']){
   const filled=token(dark,role),ink=token(theme,role+'-text');
   assert.ok(contrastRatio('#ffffff',filled)>=4.5,role+' filled');
   assert.ok(contrastRatio(ink,mix(ink,panel,weight))>=4.5,role+' soft');
  }
 }
});
test('habit ring presentation adapts both presets and existing custom colors without mutating them',()=>{
 for(const color of [...SIMPLE_HABIT_COLORS,...SIMPLE_SECTOR_COLORS,'#ffffff','#000000','#eab308','#38bdf8','#22c55e']){
  for(const theme of ['light','dark'] as const){
   const displayed=habitRingColor(color,theme);
   const track=theme==='light'?'#dce1e6':'#3a3f46';
   const panel=theme==='light'?'#ffffff':'#181a1d';
   assert.ok(contrastRatio(displayed,track)>=3.2,color+' '+theme+' track');
   assert.ok(contrastRatio(displayed,panel)>=3.2,color+' '+theme+' panel');
  }
 }
 assert.equal(habitRingColor('#285ba6','light'),'#285ba6');
 assert.equal(habitRingColor('#adc9f1','dark'),'#adc9f1');
});
