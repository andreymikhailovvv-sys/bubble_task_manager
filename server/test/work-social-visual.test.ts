import assert from 'node:assert/strict';
import test from 'node:test';
import {parseSocialVisual,socialRubricKey,normalizeSocialRubric,socialVisualBrand,socialTemplateFor,canonicalSocialRubric,splitSocialVisual,hydrateSocialVisual,isSocialPhoto,parseSocialPhotoCrop} from '../src/lib/work-social-visual.js';
const visual={template:'space-number-v1',value:'7,9',unit:'км/с',caption:'Первая космическая скорость',brand:'Космос'};
test('template requires explicit organization package and valid fields',()=>{
 assert.deepEqual(parseSocialVisual(visual,'space-v1'),{...visual,season:'normal'});
 assert.equal(parseSocialVisual(visual,''),null);
 assert.equal(parseSocialVisual({...visual,template:'unknown'},'space-v1'),null);
 assert.equal(parseSocialVisual({...visual,value:'<script>'},'space-v1'),null);
 assert.equal(parseSocialVisual({...visual,caption:'x'.repeat(161)},'space-v1'),null);
 assert.equal(parseSocialVisual({...visual,caption:''},'space-v1'),null);
});
test('rubric names normalize and deduplicate without losing case',()=>{
 assert.equal(normalizeSocialRubric('  Космос   в цифрах '),'Космос в цифрах');
 assert.equal(socialRubricKey('КОСМОС В ЦИФРАХ'),socialRubricKey('Космос  в цифрах'));
});

import {isSpaceRubric,validSpaceVisual,spaceTemplate,templateForRubric,addVisualDetail,containedPhotoRect,emptyVisual,coveredPhotoRect,photoPoint,photoCoordinates,detailsPhotoFrame,validPhotoCrop,pointInPhotoFrame,archiveCalloutGeometry,archiveDragCoordinates,archivePhotoFrame} from '../../client/src/lib/workSocialVisual.js';
test('client and server agree on template validation and dimensions',()=>{
 const input={template:'space-number-v1' as const,value:'7,9',unit:'км/с',caption:'Первая космическая скорость',brand:'Космос'};
 assert.equal(validSpaceVisual(input),true);
 assert.equal(validSpaceVisual({...input,caption:'x'.repeat(161)}),false);
 assert.equal(isSpaceRubric(' КОСМОС  В ЦИФРАХ '),true);
 assert.equal(isSpaceRubric('Архивный кадр'),false);
 assert.equal(spaceTemplate.width,1080);assert.equal(spaceTemplate.height,1080);
});

test('season is validated and legacy records remain normal',()=>{
 assert.equal(parseSocialVisual({...visual,season:'winter'},'space-v1','Космос в цифрах')?.season,'winter');
 assert.equal(parseSocialVisual({...visual,season:'summer'},'space-v1'),null);
 assert.equal(parseSocialVisual(visual,'space-v1','Три детали'),null);
});
test('legacy three details remains readable but is no longer offered as a new layout',()=>{
 const input={template:'space-three-v1' as const,title:'Экспонат',detail1:'Первая',detail2:'Вторая',detail3:'Третья',brand:'Космос',season:'winter' as const};
 assert.deepEqual(parseSocialVisual(input,'space-v1'),input);
 assert.equal(parseSocialVisual(input,'space-v1','Три детали'),null);
 assert.equal(parseSocialVisual({...input,detail3:''},'space-v1','Три детали'),null);
 assert.equal(parseSocialVisual(input,'space-v1','Космос в цифрах'),null);
 assert.equal(validSpaceVisual(input),true);
 assert.equal(validSpaceVisual({...input,detail1:'x'.repeat(131)}),false);
 assert.equal(socialTemplateFor(' ТРИ ДЕТАЛИ '),'space-details-v1');
 assert.equal(socialTemplateFor('constructor'),null);
});
test('VDNH branding is isolated to exact organization name',()=>{
 assert.equal(socialVisualBrand('ВДНХ'),'Центр «Космонавтика и авиация»');
 assert.equal(socialVisualBrand(' вднх '),'Центр «Космонавтика и авиация»');
 assert.equal(socialVisualBrand('Другая организация'),'');
});

const jpeg='data:image/jpeg;base64,'+Buffer.from([255,216,255,217]).toString('base64');
const point={x:.25,y:.75,name:'Антенна',caption:'Передаёт сигнал'};
const details={template:'space-details-v1' as const,photo:jpeg,details:[point],brand:'Центр «Космонавтика и авиация»',season:'winter' as const};
test('interesting details accepts one to five points and preserves captions at every point count',()=>{
 assert.equal(canonicalSocialRubric('Три детали'),'Интересные детали');
 assert.equal(templateForRubric('Три детали')?.id,'space-details-v1');
 assert.deepEqual(parseSocialVisual(details,'space-v1','Интересные детали'),details);
 assert.equal(validSpaceVisual(details),true);
 assert.equal(parseSocialVisual({...details,details:[]},'space-v1'),null);
 assert.equal(parseSocialVisual({...details,details:Array.from({length:6},()=>point)},'space-v1'),null);
 assert.equal(parseSocialVisual({...details,details:[{...point,x:1.01}]},'space-v1'),null);
 assert.equal(parseSocialVisual({...details,details:[{...point,y:NaN}]},'space-v1'),null);
 assert.deepEqual(parseSocialVisual({...details,details:Array.from({length:4},()=>point)},'space-v1'),{...details,details:Array.from({length:4},()=>point)});
 const five={...details,details:Array.from({length:5},()=>({...point,caption:''}))};
 assert.deepEqual(parseSocialVisual(five,'space-v1'),five);
 assert.equal(validSpaceVisual(five),true);
 const four=addVisualDetail([point,point,point],.4,.8);
 assert.equal(four.length,4);assert.deepEqual(four.slice(0,3),[point,point,point]);assert.equal(four[3].caption,'');
 assert.deepEqual(containedPhotoRect(1000,500,0,0,500,500),{x:0,y:125,width:500,height:250});
});
test('then-now requires two photos, titles and both comparison panels',()=>{
 const input={template:'space-then-now-v1' as const,thenPhoto:jpeg,nowPhoto:jpeg,thenTitle:'Тогда',nowTitle:'Сейчас',thenCaption:'Ранний вариант',nowCaption:'Современный вариант',changed:'Размер',benefit:'Удобство',brand:'Космос',season:'normal' as const};
 assert.deepEqual(parseSocialVisual(input,'space-v1','Тогда/сейчас'),input);
 assert.equal(validSpaceVisual(input),true);
 assert.equal(parseSocialVisual({...input,nowPhoto:''},'space-v1'),null);
 assert.equal(parseSocialVisual({...input,changed:''},'space-v1'),null);
 assert.equal(parseSocialVisual(input,'space-v1','Интересные детали'),null);
 const stored=splitSocialVisual(input);
 assert.equal('thenPhoto' in stored.visual&&stored.visual.thenPhoto,'');
 assert.deepEqual(hydrateSocialVisual(stored.visual,stored.photos),input);
 const one=splitSocialVisual(details);
 assert.equal('photo' in one.visual&&one.visual.photo,'');
 assert.deepEqual(hydrateSocialVisual(one.visual,one.photos),details);
 assert.equal(isSocialPhoto('https://example.com/photo.jpg'),false);
 assert.equal(isSocialPhoto('data:image/svg+xml;base64,AAAA'),false);
 assert.equal(isSocialPhoto('data:image/jpeg;base64,/9j/AAAA'),false);
 assert.equal(isSocialPhoto('data:image/jpeg;base64,/9j/'+'A'.repeat(600000)),false);
 assert.equal(emptyVisual('space-details-v1','Космос').brand,'Космос');
});

test('cover cropping always fills a fixed photo frame, zoom and pan stay bounded',()=>{
 const frame=detailsPhotoFrame(3);
 assert.deepEqual(frame,detailsPhotoFrame(5));
 for(const [w,h] of [[1200,800],[800,1200],[1000,1000]]){
  for(const zoom of [1,1.5,2.5])for(const x of [0,.5,1])for(const y of [0,.5,1]){
   const rect=coveredPhotoRect(w,h,frame,{zoom,x,y});
   assert.ok(rect.x<=frame.x+1e-8&&rect.y<=frame.y+1e-8);
   assert.ok(rect.x+rect.width>=frame.x+frame.width-1e-8&&rect.y+rect.height>=frame.y+frame.height-1e-8);
   const p=photoPoint(rect,.35,.64),source=photoCoordinates(rect,p.x,p.y);
   assert.ok(Math.abs(source.x-.35)<1e-10&&Math.abs(source.y-.64)<1e-10);
  }
 }
 assert.equal(pointInPhotoFrame(frame,frame.x-1,frame.y),false);
 assert.equal(pointInPhotoFrame(frame,frame.x+20,frame.y+20),true);
});
test('photo styles round-trip, reject invalid zoom and keep old records compatible',()=>{
 const crop={zoom:1.75,x:.2,y:.8};
 const input={...details,crop,markerStyle:'light' as const};
 assert.deepEqual(parseSocialVisual(input,'space-v1'),input);
 assert.equal(validSpaceVisual(input),true);
 assert.equal(parseSocialPhotoCrop({zoom:.99,x:.5,y:.5}),null);
 assert.equal(parseSocialPhotoCrop({zoom:2.51,x:.5,y:.5}),null);
 assert.equal(parseSocialPhotoCrop({zoom:1,x:-.1,y:.5}),null);
 assert.equal(parseSocialPhotoCrop({zoom:1,x:.5,y:Infinity}),null);
 assert.equal(validPhotoCrop({zoom:3,x:.5,y:.5}),false);
 assert.equal(parseSocialVisual({...input,markerStyle:'rainbow'},'space-v1'),null);
 assert.equal(parseSocialVisual({...input,crop:{zoom:3,x:.5,y:.5}},'space-v1'),null);
 const stored=splitSocialVisual(input);assert.deepEqual(hydrateSocialVisual(stored.visual,stored.photos),input);
 const comparison={template:'space-then-now-v1' as const,thenPhoto:jpeg,nowPhoto:jpeg,thenTitle:'Тогда',nowTitle:'Сейчас',thenCaption:'',nowCaption:'',changed:'Размер',benefit:'Удобство',brand:'',season:'normal' as const,thenCrop:crop,nowCrop:{zoom:1,x:0,y:1}};
 assert.deepEqual(parseSocialVisual(comparison,'space-v1'),comparison);
 assert.equal(validSpaceVisual(comparison),true);
});

test('archive annotations validate and round-trip with separately stored photos',()=>{
 const input={template:'space-archive-v1' as const,photo:jpeg,title:'Архивный снимок',year:'1961',description:'Подготовка к полёту',callouts:[{text:'Антенна',x:.2,y:.4,targetX:.7,targetY:.8}],brand:'Космос',season:'winter' as const};
 assert.equal(templateForRubric('Архивный кадр')?.id,'space-archive-v1');
 assert.equal(socialTemplateFor('Архивный кадр'),'space-archive-v1');
 assert.deepEqual(parseSocialVisual(input,'space-v1','Архивный кадр'),input);
 assert.equal(validSpaceVisual(input),true);
 assert.equal(parseSocialVisual({...input,callouts:Array(4).fill(input.callouts[0])},'space-v1'),null);
 assert.equal(parseSocialVisual({...input,callouts:[{...input.callouts[0],targetY:1.1}]},'space-v1'),null);
 assert.equal(parseSocialVisual({...input,description:''},'space-v1'),null);
 assert.equal(parseSocialVisual({...input,callouts:[]},'space-v1')?.template,'space-archive-v1');
 assert.equal(parseSocialVisual(input,'space-v1','Тогда/сейчас'),null);
 const stored=splitSocialVisual(input);assert.equal('photo' in stored.visual&&stored.visual.photo,'');
 assert.deepEqual(hydrateSocialVisual(stored.visual,stored.photos),input);
 const withTitle={...details,title:'Скафандр'};
 assert.deepEqual(parseSocialVisual(withTitle,'space-v1'),withTitle);
 assert.equal(parseSocialVisual({...withTitle,title:'x'.repeat(91)},'space-v1'),null);
});
test('archive box and point drag coordinates stay in the image and round-trip',()=>{
 for(const x of [0,.5,1])for(const y of [0,.5,1]){
  const g=archiveCalloutGeometry({x,y,targetX:x,targetY:y});
  assert.ok(pointInPhotoFrame(archivePhotoFrame,g.box.x,g.box.y));
  assert.ok(pointInPhotoFrame(archivePhotoFrame,g.box.x+g.box.width,g.box.y+g.box.height));
  assert.deepEqual(archiveDragCoordinates('box',g.box.x+g.box.width/2,g.box.y+g.box.height/2),{x,y});
  assert.deepEqual(archiveDragCoordinates('target',g.target.x,g.target.y),{targetX:x,targetY:y});
 }
 assert.deepEqual(archiveDragCoordinates('target',-100,2000),{targetX:0,targetY:1});
});
test('comparison years are optional for old records and saved for new layouts',()=>{
 const input={template:'space-then-now-v1' as const,thenPhoto:jpeg,nowPhoto:jpeg,thenTitle:'Тогда',nowTitle:'Сейчас',thenCaption:'Старая подпись',nowCaption:'',changed:'Размер',benefit:'Удобство',brand:'',season:'normal' as const,thenYear:'1961',nowYear:'2026'};
 assert.deepEqual(parseSocialVisual(input,'space-v1'),input);
 assert.equal(validSpaceVisual(input),true);
 assert.equal(parseSocialVisual({...input,nowYear:'x'.repeat(17)},'space-v1'),null);
});

test('passport accepts photo, six bounded icon rows and one to three facts',()=>{
 const input={template:'space-passport-v1' as const,photo:jpeg,title:'Экспонат',items:[{icon:'calendar' as const,label:'Год',value:'1961'}],facts:['Исторический факт'],brand:'Космос',season:'winter' as const};
 assert.equal(templateForRubric('Паспорт экспоната')?.id,input.template);assert.deepEqual(parseSocialVisual(input,'space-v1','Паспорт экспоната'),input);assert.equal(validSpaceVisual(input),true);
 assert.equal(parseSocialVisual({...input,items:Array(7).fill(input.items[0])},'space-v1'),null);assert.equal(parseSocialVisual({...input,facts:[]},'space-v1'),null);assert.equal(parseSocialVisual({...input,facts:Array(4).fill('Факт')},'space-v1'),null);assert.equal(parseSocialVisual({...input,items:[{...input.items[0],icon:'unknown'}]},'space-v1'),null);
 const stored=splitSocialVisual(input);assert.deepEqual(hydrateSocialVisual(stored.visual,stored.photos),input);
});
