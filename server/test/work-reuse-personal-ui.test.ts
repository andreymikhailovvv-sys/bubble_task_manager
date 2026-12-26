import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
const read=(path:string)=>readFile(new URL(path,import.meta.url),'utf8');

test('personal and Work both mount the exact same quick-chat hover container',async()=>{
  const [app,work,frame]=await Promise.all([
    read('../../client/src/App.tsx'),read('../../client/src/WorkQuickAi.tsx'),
    read('../../client/src/components/QuickAiLauncherFrame.tsx')
  ]);
  assert.match(app,/<QuickAiLauncherFrame/);
  assert.match(work,/<QuickAiLauncherFrame work/);
  assert.match(frame,/ai-chat-launcher group fixed/);
  assert.match(frame,/onMouseEnter/);
  assert.match(frame,/onMouseLeave/);
  assert.match(work,/group-hover:pointer-events-auto/);
  assert.match(work,/bottom-14 right-0 w-80/);
  assert.match(work,/AutoGrowingTextarea/);
  assert.match(work,/ai-chat-launcher-button/);
});

test('corporate expanded AI is personal ExpandedAiChat, with Work API adapter',async()=>{
  const [component,shared]=await Promise.all([
    read('../../client/src/WorkQuickAi.tsx'),
    read('../../client/src/components/ExpandedAiChat.tsx')
  ]);
  assert.match(component,/<ExpandedAiChat/);
  assert.match(component,/workQuickAiAsk/);
  assert.doesNotMatch(component,/api\.workAiAsk\(/);
  assert.match(component,/readOnlyStructure/);
  assert.match(component,/attachmentsEnabled=\{false\}/);
  assert.match(shared,/ai-chat-expanded-backdrop/);
  assert.match(shared,/readOnlyStructure=false/);
  assert.match(shared,/attachmentsEnabled=true/);
});

test('corporate Focus uses same extracted window frame and composer without model selection as personal Focus',async()=>{
  const [app,work,frame,ai,chip]=await Promise.all([
    read('../../client/src/App.tsx'),
    read('../../client/src/WorkTaskFocusDialog.tsx'),
    read('../../client/src/components/FocusedTaskWindowFrame.tsx'),
    read('../../client/src/WorkAiPanel.tsx'),
    read('../../client/src/components/AiModelChip.tsx')
  ]);
  assert.match(app,/<FocusedTaskWindowFrame/);
  assert.match(work,/<FocusedTaskWindowFrame/);
  assert.match(frame,/focused-task-modal-backdrop/);
  assert.match(frame,/focused-task-modal-layout/);
  assert.match(work,/tp-focus-dialog/);
  assert.match(work,/import '\.\/TestPage\.css'/);
  assert.match(work,/tp-task-settings-dialog/);
  assert.match(work,/ResizableDescriptionSurface/);
  assert.doesNotMatch(work,/focused-task-editor-shell focus-mode-shell/);
  assert.doesNotMatch(work,/aiOpen|canOpenAi/);
  assert.match(work,/type="datetime-local"/);
  assert.doesNotMatch(work,/TaskMonitoringBadge/);
  assert.doesNotMatch(work,/personalFocus/);
  assert.doesNotMatch(ai,/<AiModelChip|workAiSetModel/);
  assert.match(ai,/TaskAiEmptyState/);
  assert.match(ai,/AutoGrowingTextarea/);
  assert.match(chip,/ai-chat-model-cap/);
  assert.doesNotMatch(work,/api\.updateTask\(/);
});

const readClient=(path:string)=>readFile(new URL('../../client/'+path,import.meta.url),'utf8');

test('Work theme is scoped and independent of personal preferences',async()=>{
  const [theme,entry,app,quick,css]=await Promise.all(['src/WorkTheme.tsx','src/work-entry.tsx','src/BusinessApp.tsx','src/WorkQuickAi.tsx','src/WorkTheme.css'].map(readClient));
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
 const css=await readClient('src/WorkTheme.css');
 const blocks=css.split("html[data-work-theme='dark']{");
 for(const block of [blocks[0],blocks[1]]){
   const get=(name:string)=>{const m=block.match(new RegExp('--work-'+name+':(#[0-9a-f]{6});','i'));assert.ok(m,name);return m[1];};
   for(const [a,b] of [['text','surface'],['muted','surface'],['muted','surface-raised'],['muted','input'],['on-primary','primary'],['on-primary','primary-hover'],['accent','accent-soft'],['danger','danger-soft'],['success','success-soft'],['warning','warning-soft']]){
     assert.ok(contrast(get(a),get(b))>=4.5,a+' on '+b);
   }
 }
});
