import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
const read=(path:string)=>readFile(new URL('../../client/'+path,import.meta.url),'utf8');

test('Work theme is scoped and independent of personal preferences',async()=>{
  const [theme,entry,app,quick,css]=await Promise.all(['src/WorkTheme.tsx','src/work-entry.tsx','src/BusinessApp.tsx','src/WorkQuickAi.tsx','src/WorkTheme.css'].map(read));
  assert.match(theme,/planirovych\.work\.theme/);
  assert.match(theme,/delete html\.dataset\.workTheme/);
  assert.match(theme,/previousBody/);
  assert.match(entry,/<WorkThemeProvider>/);
  assert.match(app,/<WorkThemeToggle\/>/);
  assert.doesNotMatch(quick,/dataset\.theme\s*=\s*['"]dark['"]/);
  assert.match(css,/html\[data-work-theme='dark'\]/);
  assert.match(css,/html\[data-work-theme\] body\[data-theme\]/);
});
function contrast(a:string,b:string){
 const l=(hex:string)=>{const [r,g,b]=[1,3,5].map(i=>{const c=parseInt(hex.slice(i,i+2),16)/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});return .2126*r+.7152*g+.0722*b;};
 const x=l(a),y=l(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
test('Work primary, text and semantic actions meet normal text contrast in both themes',async()=>{
 const css=await read('src/WorkTheme.css');
 const blocks=css.split("html[data-work-theme='dark']{");
 for(const block of [blocks[0],blocks[1]]){
   const get=(name:string)=>{const m=block.match(new RegExp('--work-'+name+':(#[0-9a-f]{6});','i'));assert.ok(m,name);return m[1];};
   for(const [a,b] of [['text','surface'],['muted','surface'],['muted','surface-raised'],['muted','input'],['on-primary','primary'],['on-primary','primary-hover'],['accent','accent-soft'],['danger','danger-soft'],['success','success-soft'],['warning','warning-soft']]){
     assert.ok(contrast(get(a),get(b))>=4.5,a+' on '+b);
   }
 }
});
