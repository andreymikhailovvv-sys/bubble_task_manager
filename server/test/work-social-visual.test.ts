import assert from 'node:assert/strict';
import test from 'node:test';
import {parseSocialVisual,socialRubricKey,normalizeSocialRubric,socialVisualBrand,socialTemplateFor,canonicalSocialRubric,splitSocialVisual,hydrateSocialVisual,isSocialPhoto,parseSocialPhotoCrop,isSocialLogo,socialBranding,isSocialLogoScale,parseSocialFonts,parseSocialLogoLibrary,socialLogoLibrary,MAX_SOCIAL_LOGOS} from '../src/lib/work-social-visual.js';
const visual={template:'space-number-v1',value:'7,9',unit:'км/с',caption:'Первая космическая скорость',brand:'Космос'};
test('template requires explicit organization package and valid fields',()=>{
 assert.deepEqual(parseSocialVisual(visual,'space-v1'),{...visual,season:'normal'});
 assert.equal(parseSocialVisual(visual,''),null);
 assert.equal(parseSocialVisual({...visual,template:'unknown'},'space-v1'),null);
 assert.equal(parseSocialVisual({...visual,value:'<script>'},'space-v1'),null);
 assert.equal(parseSocialVisual({...visual,caption:'x'.repeat(161)},'space-v1'),null);
 assert.ok(parseSocialVisual({...visual,caption:''},'space-v1'));
});
test('rubric names normalize and deduplicate without losing case',()=>{
 assert.equal(normalizeSocialRubric('  Космос   в цифрах '),'Космос в цифрах');
 assert.equal(socialRubricKey('КОСМОС В ЦИФРАХ'),socialRubricKey('Космос  в цифрах'));
});

import {visualPageCount,patchVisualCard,renderSpaceVisual,clearVisualDraft,isSpaceRubric,validSpaceVisual,spaceTemplate,templateForRubric,addVisualDetail,containedPhotoRect,emptyVisual,coveredPhotoRect,photoPoint,photoCoordinates,detailsPhotoFrame,validPhotoCrop,pointInPhotoFrame,archiveCalloutGeometry,archiveDragCoordinates,archivePhotoFrame,archiveCalloutHeight,passportTextLayout,ensurePassportRows,hasPhotoPayload,visualLogoSlot,DEFAULT_VISUAL_LOGO_SCALE,alignedLogoRect,visualRegionAt,seriesTextPaddingY,applyVisualBranding,type VisualRegion} from '../../client/src/lib/workSocialVisual.js';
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
 const input={template:'space-passport-v1' as const,photo:jpeg,title:'Экспонат',items:Array.from({length:3},()=>({icon:'calendar' as const,label:'Год',value:'1961'})),facts:['Исторический факт'],brand:'Космос',season:'winter' as const};
 assert.equal(templateForRubric('Паспорт экспоната')?.id,input.template);assert.deepEqual(parseSocialVisual(input,'space-v1','Паспорт экспоната'),input);assert.equal(validSpaceVisual(input),true);
 assert.equal(parseSocialVisual({...input,items:input.items.slice(0,2)},'space-v1'),null);assert.equal(validSpaceVisual({...input,items:input.items.slice(0,2)}),false);assert.equal(validSpaceVisual({...input,items:input.items.slice(0,2)},true),true);
 assert.equal(parseSocialVisual({...input,items:Array(7).fill(input.items[0])},'space-v1'),null);assert.equal(parseSocialVisual({...input,facts:[]},'space-v1'),null);assert.equal(parseSocialVisual({...input,facts:Array(4).fill('Факт')},'space-v1'),null);assert.equal(parseSocialVisual({...input,items:[{...input.items[0],icon:'unknown'}]},'space-v1'),null);
 const stored=splitSocialVisual(input);assert.deepEqual(hydrateSocialVisual(stored.visual,stored.photos),input);
});

test('passport defaults to three editable rows and preserves existing values when padding',()=>{
 const draft=emptyVisual('space-passport-v1','Космос');assert.equal(draft.template,'space-passport-v1');
 if(draft.template!=='space-passport-v1')throw Error('wrong template');
 assert.equal(draft.items.length,3);const legacy={...draft,items:[{icon:'calendar' as const,label:'Год',value:'1961'}]};
 const padded=ensurePassportRows(legacy);assert.equal(padded.template,'space-passport-v1');if(padded.template!=='space-passport-v1')throw Error('wrong template');
 assert.equal(padded.items.length,3);assert.deepEqual(padded.items[0],legacy.items[0]);
});
test('passport wrapping favors complete words and preserves every character',()=>{
 const measure=(s:string,size:number)=>Array.from(s).length*size;
 const word='Характеристика',layout=passportTextLayout(word,word.length*24-1,70,24,measure);
 assert.equal(layout.size,23);assert.deepEqual(layout.lines,[word]);
 const phrase='Первая космическая скорость',wrapped=passportTextLayout(phrase,240,100,24,measure);
 assert.equal(wrapped.lines.join(' '),phrase);assert.ok(wrapped.lines.every(l=>measure(l,wrapped.size)<=240));
 const long='Я'.repeat(90),fallback=passportTextLayout(long,40,70,28,measure);
 assert.equal(fallback.lines.join(''),long);assert.ok(fallback.lines.every(l=>measure(l,fallback.size)<=40));assert.ok(fallback.lines.every(l=>l.length>1));
});
test('archive callout heights follow line count and variable-height dragging round-trips',()=>{
 assert.ok(archiveCalloutHeight(1)<archiveCalloutHeight(2));assert.ok(archiveCalloutHeight(20)<=174);
 for(const height of [archiveCalloutHeight(1),archiveCalloutHeight(3)]){
  const f=archivePhotoFrame,x=.25,y=.75,cx=f.x+14+x*(f.width-290-28)+145,cy=f.y+94+y*(f.height-height-170)+height/2;
  const result=archiveDragCoordinates('box',cx,cy,height);if(typeof result.x!=='number'||typeof result.y!=='number')throw Error('wrong drag result');assert.ok(Math.abs(result.x-x)<1e-8&&Math.abs(result.y-y)<1e-8);
 }
});
test('PNG logo is a bounded snapshot and kept out of weekly metadata',()=>{
 const logo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jC1sAAAAASUVORK5CYII=';
 assert.equal(isSocialLogo(logo),true);assert.equal(isSocialLogo('data:image/svg+xml;base64,AAAA'),false);assert.equal(isSocialLogo(logo+'A'.repeat(160000)),false);
 const input={template:'space-number-v1' as const,value:'7,9',unit:'км/с',caption:'Скорость',brand:'Космос',season:'normal' as const,logo};
 assert.deepEqual(parseSocialVisual(input,'space-v1'),input);
 const stored=splitSocialVisual(input);assert.equal('logo' in stored.visual&&stored.visual.logo,'');assert.deepEqual(stored.photos,{logo});assert.deepEqual(hydrateSocialVisual(stored.visual,stored.photos),input);assert.equal(hasPhotoPayload({...input,logo:''}),false);
 const photo={...details,logo};const packed=splitSocialVisual(photo);assert.deepEqual(hydrateSocialVisual(packed.visual,packed.photos),photo);
 assert.deepEqual(socialBranding({brand:'Космос',logo}),{brand:'Космос',logo});
 assert.deepEqual(socialBranding({brand:123,logo:'bad'}),{brand:'',logo:''});
 assert.equal(socialVisualBrand('АО ВДНХ'),'Центр «Космонавтика и авиация»');
});

 test('guess rubric validates three options and keeps photo separate',()=>{
 const draft=emptyVisual('space-guess-v1','Космос');
 if(draft.template!=='space-guess-v1')throw Error('wrong template');
 assert.equal(draft.crop?.zoom,2);
 const input={...draft,photo:jpeg,options:[{icon:'suit' as const,label:'Скафандр'},{icon:'engine' as const,label:'Двигатель'},{icon:'satellite' as const,label:'Спутник'}]};
 assert.equal(templateForRubric('Угадай по детали')?.id,input.template);
 assert.equal(socialTemplateFor('Угадай по детали'),input.template);
 assert.equal(validSpaceVisual(input),true);
 assert.deepEqual(parseSocialVisual(input,'space-v1','Угадай по детали'),input);
 assert.equal(parseSocialVisual({...input,options:input.options.slice(0,2)},'space-v1'),null);
 assert.equal(parseSocialVisual({...input,options:[{icon:'invalid',label:'X'},...input.options.slice(1)]},'space-v1'),null);
 const stored=splitSocialVisual(input);assert.deepEqual(hydrateSocialVisual(stored.visual,stored.photos),input);
 });
 test('detail markers preserve independent normalized coordinates',()=>{
 const input={...details,details:[{...point,markerX:.6,markerY:.7}]};
 assert.equal(validSpaceVisual(input),true);
 assert.deepEqual(parseSocialVisual(input,'space-v1'),input);
 assert.equal(parseSocialVisual({...input,details:[{...point,markerX:.6}]},'space-v1'),null);
 assert.equal(parseSocialVisual({...input,details:[{...point,markerX:1.2,markerY:.7}]},'space-v1'),null);
 });

 test('guess effect is opt-out and zoom reaches 700 percent without changing other templates',()=>{
  const base=emptyVisual('space-guess-v1','Космос');
  if(base.template!=='space-guess-v1')throw Error('wrong template');
  assert.equal(base.ripple,true);
  const v={...base,photo:jpeg,options:[{icon:'capsule' as const,label:'Капсула'},{icon:'planet' as const,label:'Планета'},{icon:'station' as const,label:'Станция'}],crop:{zoom:7,x:.5,y:.5},ripple:false};
  assert.equal(validSpaceVisual(v),true);
  assert.deepEqual(parseSocialVisual(v,'space-v1','Угадай по детали'),v);
  assert.equal(validSpaceVisual({...v,crop:{zoom:7.01,x:.5,y:.5}}),false);
  assert.equal(validSpaceVisual({...v,ripple:'yes' as unknown as boolean}),false);
  assert.equal(parseSocialVisual({...v,ripple:'yes'},'space-v1'),null);
  assert.deepEqual(hydrateSocialVisual(splitSocialVisual(v).visual,splitSocialVisual(v).photos),v);
  assert.equal(parseSocialPhotoCrop({zoom:7,x:.5,y:.5}),null);
  assert.deepEqual(parseSocialPhotoCrop({zoom:7,x:.5,y:.5},7),v.crop);
 });

test('birthday supports a simple cover and preserves legacy characteristics',()=>{
 const draft=emptyVisual('space-birthday-v1','Космос');
 if(draft.template!=='space-birthday-v1')throw Error('wrong template');
 assert.equal(draft.items.length,0);assert.equal(draft.facts.length,0);
 assert.equal(templateForRubric('День рождения')?.id,'space-birthday-v1');
 assert.equal(socialTemplateFor('День рождения'),'space-birthday-v1');
 const visual={...draft,photo:jpeg,title:'Юбиляр',items:[{icon:'calendar' as const,label:'Дата',value:'1961'},{icon:'star' as const,label:'Возраст',value:'65 лет'},{icon:'info' as const,label:'Факт',value:'Годовщина'}],facts:['Историческая дата']};
 assert.equal(validSpaceVisual(visual),true);
 assert.deepEqual(parseSocialVisual(visual,'space-v1','День рождения'),visual);
 const stored=splitSocialVisual(visual);
 assert.deepEqual(hydrateSocialVisual(stored.visual,stored.photos),visual);
});

test('visitor question validates every slide and preserves order',()=>{
 const rubric='Вопрос от посетителя';
 const v={...emptyVisual('space-question-v1'),template:'space-question-v1' as const,question:'Почему?',slides:[{icon:'none' as const,text:'Я'.repeat(300)},{icon:'moon' as const,text:'Ответ'}]};
 assert.equal(templateForRubric(rubric)?.id,v.template);
 assert.ok(validSpaceVisual(v));
 assert.deepEqual(parseSocialVisual(v,'space-v1',rubric),v);
 for(const slides of [[],[{icon:'bad',text:'a'}],[{icon:'none',text:' '}],[{icon:'none',text:'Я'.repeat(301)}],Array(20).fill(v.slides[0])]){
  assert.equal(parseSocialVisual({...v,slides},'space-v1',rubric),null);
 }
});
test('universal template restores the photo and allows an empty heading',()=>{
 const rubric='Универсальная';
 const v={template:'space-universal-v1' as const,brand:'',season:'normal' as const,photo:jpeg,title:'',caption:'Текст'};
 assert.equal(templateForRubric(rubric)?.id,v.template);
 assert.ok(validSpaceVisual(v));
 assert.deepEqual(parseSocialVisual(v,'space-v1',rubric),v);
 const packed=splitSocialVisual(v);
 assert.equal(hasPhotoPayload(packed.visual),false);
 assert.deepEqual(hydrateSocialVisual(packed.visual,packed.photos),v);
});

test('question renders the selected page and recomputes the counter',()=>{
 const labels:string[]=[];
 const ctx=new Proxy({
  createLinearGradient:()=>({addColorStop(){}}),
  measureText:(s:string)=>({width:s.length*10}),
  fillText:(s:string)=>labels.push(s)
 },{get:(target,key)=>Reflect.get(target,key)??(()=>{})});
 const canvas={getContext:()=>ctx} as unknown as HTMLCanvasElement;
 const v={template:'space-question-v1' as const,brand:'',question:'Когда?',slides:[{icon:'none' as const,text:'Сегодня'},{icon:'moon' as const,text:'Завтра'}]};
 for(const [index,label] of ['Когда?','Сегодня','Завтра'].entries()){
  labels.length=0;
  renderSpaceVisual(canvas,v,{},index);
  assert.ok(labels.includes(label)&&labels.includes((index+1)+'/3'));
 }
 labels.length=0;
 renderSpaceVisual(canvas,{...v,slides:v.slides.slice(1)},{},1);
 assert.ok(labels.includes('2/2')&&labels.includes('Завтра'));
});

test('optional cover photos and mixed pages survive separate storage',()=>{
 const cards=[{caption:'Текст'},{caption:'Фото',photo:jpeg},{caption:'',photo:jpeg}];
 const common={brand:'',season:'normal' as const};
 const universal={...common,template:'space-universal-v1' as const,title:'Тема',caption:'Текст',cards};
 const question={...common,template:'space-question-v1' as const,question:'Когда?',slides:[{icon:'none' as const,text:'Сейчас'}]};
 const birthday={...common,template:'space-birthday-v1' as const,title:'Имя',photo:jpeg,cards,
  items:Array(3).fill({label:'Дата',value:'1961',icon:'calendar'}),facts:['Факт']};
 for(const v of [universal,{...universal,photo:jpeg,title:'',caption:''},{...universal,photo:jpeg},{...question,photo:jpeg},birthday]){
  assert.ok(validSpaceVisual(v));
  assert.deepEqual(parseSocialVisual(v,'space-v1'),v);
  const packed=splitSocialVisual(v);
  assert.ok(!JSON.stringify(packed.visual).includes(jpeg));
  assert.equal(hasPhotoPayload(packed.visual),false);
  assert.deepEqual(hydrateSocialVisual(packed.visual,packed.photos),v);
  assert.equal(visualPageCount(v),'cards' in v?4:2);
 }
 for(const bad of [[{caption:''}],[{caption:'x',photo:'bad'}],Array(20).fill(cards[0])]){
  assert.equal(parseSocialVisual({...universal,cards:bad},'space-v1'),null);
 }
});
test('comparison generates four pages with independent captions and conclusions',()=>{
 const v={template:'space-then-now-v1' as const,brand:'',season:'normal' as const,thenPhoto:jpeg,nowPhoto:jpeg,thenTitle:'А',nowTitle:'Б',thenCaption:'Раньше',nowCaption:'Сегодня',changed:'Первый',benefit:'Второй',conclusions:['Итог один','Итог два']};
 assert.equal(visualPageCount(v),4);
 assert.deepEqual(parseSocialVisual(v,'space-v1'),v);
 assert.equal(parseSocialVisual({...v,conclusions:[' ']},'space-v1'),null);
 const labels:string[]=[],photos:unknown[]=[];
 const ctx=new Proxy({createLinearGradient:()=>({addColorStop(){}}),measureText:(s:string)=>({width:s.length*10}),fillText:(s:string)=>labels.push(s),drawImage:(img:unknown)=>photos.push(img)},{get:(target,key)=>Reflect.get(target,key)??(()=>{})});
 const canvas={getContext:()=>ctx} as unknown as HTMLCanvasElement;
 const thenPhoto={naturalWidth:400,naturalHeight:400} as HTMLImageElement,nowPhoto={...thenPhoto};
 for(const [index,expected] of [[v.changed,v.benefit],[v.thenCaption],[v.nowCaption],v.conclusions].entries()){
  labels.length=photos.length=0;
  renderSpaceVisual(canvas,v,{thenPhoto,nowPhoto},index);
  assert.ok(expected.every(s=>labels.includes(s)));
  assert.ok(labels.includes((index+1)+'/4'));
  if(index===1||index===2)assert.equal(photos[0],index===1?thenPhoto:nowPhoto);
 }
});

test('universal rubric and main title bracket the photo while question overlays it and continuation omits the title',()=>{
 const events:string[]=[],positions=new Map<string,number>();
 const ctx=new Proxy({createLinearGradient:()=>({addColorStop(){}}),measureText:(s:string)=>({width:s.length*10}),
  fillText:(s:string,_x:number,y:number)=>{events.push(s);positions.set(s,y);},
  drawImage:(_img:unknown,_x:number,y:number,_w:number,h:number)=>{events.push('photo');positions.set('photo',y+h/2);}
 },{get:(target,key)=>Reflect.get(target,key)??(()=>{})});
 const canvas={getContext:()=>ctx} as unknown as HTMLCanvasElement;
 const photo={naturalWidth:900,naturalHeight:400} as HTMLImageElement;
 const v={template:'space-universal-v1' as const,brand:'',photo:jpeg,title:'Тема',caption:'Подпись',cards:[{caption:'Продолжение'}]};
 renderSpaceVisual(canvas,v,{photo});
 assert.ok(positions.get('Тема')!<positions.get('photo')!&&positions.get('photo')!<positions.get('Подпись')!);
 events.length=0;
 renderSpaceVisual(canvas,v,{photo},1);
 assert.ok(events.includes('Продолжение')&&!events.includes('photo'));
 events.length=0;
 renderSpaceVisual(canvas,{template:'space-question-v1',photo:jpeg,brand:'',question:'Почему?',slides:[{icon:'none',text:'Ответ'}]},{photo});
 assert.ok(events.includes('photo')&&events.indexOf('Почему?')>events.indexOf('photo'));
});

test('logo scale is validated, saved with the visual and reusable in organization branding',()=>{
 const input={...visual,template:'space-number-v1' as const,season:'normal' as const,logoScale:150};
 assert.ok(validSpaceVisual(input));assert.deepEqual(parseSocialVisual(input,'space-v1'),input);
 const packed=splitSocialVisual(input);assert.deepEqual(hydrateSocialVisual(packed.visual,packed.photos),input);
 assert.equal(socialBranding({logoScale:150}).logoScale,150);
 for(const bad of [49,156,100.5,'140',null,NaN]){
  assert.equal(isSocialLogoScale(bad),false);
  assert.equal(parseSocialVisual({...input,logoScale:bad},'space-v1'),null);
  assert.equal(validSpaceVisual({...input,logoScale:bad as number}),false);
  assert.equal(socialBranding({logoScale:bad}).logoScale,undefined);
 }
 assert.equal(DEFAULT_VISUAL_LOGO_SCALE,120);assert.equal(visualLogoSlot().width,240*DEFAULT_VISUAL_LOGO_SCALE/100);
 assert.ok(visualLogoSlot().width>240);
 const max=visualLogoSlot(155);assert.ok(max.y>=0&&max.y+max.height<=170&&max.x+max.width<=1080);
});

function recordingCanvas(){
 const labels:{text:string;x:number;y:number;font:string;baseline:string}[]=[];
 const photos:{image:unknown;x:number;y:number;w:number;h:number}[]=[];
 const ctx=new Proxy({
  font:'500 30px Arial, sans-serif',textBaseline:'top',
  createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}}),
  measureText(s:string){return {width:s.length*Number(this.font.match(/([\d.]+)px/)?.[1]??30)*.53};},
  fillText(s:string,x:number,y:number){labels.push({text:s,x,y,font:this.font,baseline:this.textBaseline});},
  drawImage(image:unknown,x:number,y:number,w:number,h:number){photos.push({image,x,y,w,h});}
 },{get:(target,key)=>Reflect.get(target,key)??(()=>{})});
 return {canvas:{getContext:()=>ctx} as unknown as HTMLCanvasElement,labels,photos};
}
test('passport characteristic values use one size and facts start directly below their numbers',()=>{
 const items=[{icon:'info' as const,label:'Первый',value:'Кратко'},{icon:'info' as const,label:'Очень длинное название характеристики',value:'Объёмное описание содержит значительно больше слов и должно задавать размер шрифта'},{icon:'info' as const,label:'Третий',value:'Мало'}];
 for(const template of ['space-passport-v1'] as const){
  const {canvas,labels}=recordingCanvas();
  renderSpaceVisual(canvas,{template,brand:'',title:'Экспонат',photo:jpeg,items,facts:['Короткий факт','Обширный факт включает много слов, и потому занимает несколько строк на своей плашке','Третий факт']});
  const first=(prefix:string)=>labels.find(l=>l.text.startsWith(prefix))!;
  assert.equal(first('Кратко').font,first('Объёмное').font);assert.equal(first('Мало').font,first('Объёмное').font);
  assert.equal(first('Первый').font,first('Очень длинное').font);assert.equal(first('Третий').font,first('Первый').font);
  const facts=['Короткий факт','Обширный факт','Третий факт'].map(first);
  assert.ok(facts.every(f=>f.y===794&&f.baseline==='top'&&f.font===facts[0].font));
 }
});
test('universal cover uses a large title and continuation captions share a smaller padded layout',()=>{
 const photo={naturalWidth:900,naturalHeight:400} as HTMLImageElement,logo={naturalWidth:240,naturalHeight:103} as HTMLImageElement;
 const cards=[{caption:'Начало',photo:jpeg},{caption:'Продолжение '+('объёмный текст '.repeat(16)).trim(),photo:jpeg},{caption:'Конец'}];
 const {canvas,labels,photos}=recordingCanvas();
 const universal={template:'space-universal-v1' as const,brand:'',title:'Тема',caption:'Кратко',photo:jpeg,cards};
 const images={photo,logo,card0:photo,card1:photo};
 renderSpaceVisual(canvas,universal,images,0);
 const header=labels.find(l=>l.text==='Тема')!,logoDraw=photos.find(p=>p.image===logo)!;
 assert.equal(header.y,84);assert.equal(header.x,80);assert.ok(logoDraw.x>header.x);
 const mainTitle=labels.find(l=>l.text==='Кратко')!;assert.ok(mainTitle.y>header.y);assert.equal(mainTitle.x,540);
 const coverFont=mainTitle.font;
 const birthday={template:'space-birthday-v1' as const,brand:'',title:'Имя',photo:jpeg,items:Array(3).fill({label:'Дата',value:'1961',icon:'calendar'}),facts:['Факт'],cards};
 for(const current of [universal,birthday]){
  const fonts=cards.map((c,i)=>{labels.length=0;renderSpaceVisual(canvas,current,images,i+1);return labels.find(l=>l.text.startsWith(c.caption.split(' ')[0]))!.font;});
  assert.equal(fonts[0],fonts[1]);assert.equal(fonts[1],fonts[2]);
  assert.notEqual(fonts[0],coverFont);
 }
});

test('winter alone renders wavy snow in both corners, a capped snowman and edge-to-edge garland',()=>{
 const v={template:'space-universal-v1' as const,brand:'',title:'Тема',caption:'Текст',cards:[{caption:'Дальше'}]};
 for(const page of [0,1])for(const season of ['normal','winter'] as const){
  const {canvas,labels}=recordingCanvas();
  const ctx=canvas.getContext('2d')!,translations:{x:number;y:number}[]=[],colors:string[]=[],curves:number[][]=[],fills:unknown[]=[];
  let start:number[]=[];
  ctx.translate=(x,y)=>{translations.push({x,y});};
  ctx.moveTo=(x,y)=>{start=[x,y];};
  ctx.lineTo=(x,y)=>{start=[x,y];};
  ctx.bezierCurveTo=(...args)=>{curves.push([...start,...args]);start=args.slice(-2);};
  ctx.createLinearGradient=()=>({addColorStop:(_offset:number,color:string)=>colors.push(color)}) as unknown as CanvasGradient;
  ctx.fill=()=>{fills.push(ctx.fillStyle);};
  renderSpaceVisual(canvas,{...v,season},{},page);
  assert.ok(labels.some(l=>l.text===(page+1)+'/2'&&l.x<=1000));
  const winter=season==='winter';
  assert.equal(translations.some(p=>p.x===1044&&p.y===1050),winter);
  assert.equal(colors.includes('#C94048'),winter); // red holiday hat
  assert.equal(fills.includes('#F49A46'),winter); // carrot
  const cable=curves.find(c=>c[0]===1052&&c[1]===-18);
  if(winter){
   assert.ok(cable&&cable[1]<0&&cable[6]>1080&&cable[7]>0&&cable[7]<1080);
   assert.equal(colors.filter(c=>c==='#FBFEFF').length,2);
   for(const length of [265,225]){
    const first=curves.find(c=>c[0]===length&&c[1]===0);
    assert.ok(first&&first[5]>first[7]); // first snow mound
    const second=curves.find(c=>c[0]===first[6]&&c[1]===first[7]);
    assert.ok(second&&second[3]<second[1]&&second[5]>second[7]); // second mound and hollow
   }
  }else{
   assert.equal(cable,undefined);assert.ok(!colors.includes('#FBFEFF'));
  }
  assert.ok(!translations.some(p=>p.x===35&&p.y===49||p.x===79&&p.y===43||p.x===123&&p.y===36||p.x===1047&&p.y===1074));
  assert.ok(!colors.includes('#FFF1AF')&&!colors.includes('#AA711D')); // no astronaut
 }
});

test('font settings accept bounded font files and reject invalid payloads',()=>{
 const fake=Buffer.alloc(64);fake.writeUInt32BE(0x00010000,0);fake.writeUInt16BE(1,4);
 const font={name:'Brand.ttf',data:fake.toString('base64')};
 assert.deepEqual(parseSocialFonts({regular:font,bold:font}),{regular:font,bold:font});
 assert.deepEqual(parseSocialFonts({}),{});
 assert.equal(parseSocialFonts({regular:{...font,name:'brand.svg'}}),null);
 assert.equal(parseSocialFonts({regular:{...font,data:Buffer.alloc(64).toString('base64')}}),null);
 assert.equal(parseSocialFonts({regular:{...font,data:'not base64'}}),null);
 assert.equal(parseSocialFonts({regular:{...font,data:'A'.repeat(3*1024*1024)}}),null);
 assert.equal(parseSocialFonts({unknown:font}),null);
});
test('visible logo right edge matches the footer for narrow and wide images',()=>{
 for(const dimensions of [[50,90],[300,100],[512,512]])for(const right of [1000,1012]){
  const rect=alignedLogoRect(dimensions[0],dimensions[1],140,right);
  assert.equal(rect.x+rect.width,right);assert.equal(rect.y+rect.height/2,90);
 }
});
test('continuation preview maps editable regions, the exported font is used for measuring and painting, and padding is vertical as well as horizontal',()=>{
 const {canvas,labels}=recordingCanvas(),regions:VisualRegion[]=[];
 const v={template:'space-universal-v1' as const,brand:'Площадка',title:'Тема',caption:'Обложка',cards:[{caption:'Подпись второй карточки'}]};
 renderSpaceVisual(canvas,v,{},1,{fontFamily:'WorkSocialCustomTest',regions});
 assert.ok(!regions.some(r=>r.field==='title'));
 const c=regions.find(r=>r.field==='caption')!;
 assert.equal(visualRegionAt(regions,c.x+c.width/2,c.y+c.height/2)?.field,'caption');
 const text=labels.find(l=>l.text.startsWith('Подпись'))!;
 assert.match(text.font,/WorkSocialCustomTest/);
 assert.ok(seriesTextPaddingY(false)>=60&&seriesTextPaddingY(true)>=40);
 assert.ok(text.y>c.y+seriesTextPaddingY(false));
 renderSpaceVisual(canvas,v,{},0);
 assert.doesNotMatch(labels.at(-1)!.font,/WorkSocialCustomTest/);
});
test('comparison separate-page crops are validated and drawn independently from cover crops',()=>{
 const v={template:'space-then-now-v1' as const,brand:'',season:'normal' as const,thenPhoto:jpeg,nowPhoto:jpeg,thenTitle:'А',nowTitle:'Б',thenCaption:'Раньше',nowCaption:'Сегодня',changed:'Первый',benefit:'Второй',thenCrop:{x:.5,y:.5,zoom:1},nowCrop:{x:.5,y:.5,zoom:1},thenCardCrop:{x:.1,y:.3,zoom:2},nowCardCrop:{x:.8,y:.7,zoom:2.5}};
 assert.ok(validSpaceVisual(v));assert.deepEqual(parseSocialVisual(v,'space-v1'),v);
 const packed=splitSocialVisual(v);assert.deepEqual(hydrateSocialVisual(packed.visual,packed.photos),v);
 assert.equal(parseSocialVisual({...v,nowCardCrop:{x:1.2,y:.5,zoom:2}},'space-v1'),null);
 const image={naturalWidth:800,naturalHeight:500} as HTMLImageElement,{canvas,photos}=recordingCanvas();
 renderSpaceVisual(canvas,v,{thenPhoto:image,nowPhoto:image},1);const original=photos[0];photos.length=0;
 renderSpaceVisual(canvas,{...v,thenCrop:{x:0,y:0,zoom:2.5}},{thenPhoto:image,nowPhoto:image},1);
 assert.deepEqual(photos[0],original);
});

test('organization branding supplies a logo default without replacing existing snapshots',()=>{
 const v={...visual,template:'space-number-v1' as const,logo:'legacy',logoScale:120};
 const defaults={brand:'Новая площадка',logo:'new-logo',logoScale:145,suggestion:'',logoConfigured:true};
 assert.deepEqual(applyVisualBranding(v,defaults),{...v,brand:defaults.brand});
 assert.equal(applyVisualBranding(v,{...defaults,logo:''}).logo,v.logo);
 assert.equal(applyVisualBranding({...v,logo:undefined,logoScale:undefined},defaults).logo,defaults.logo);
 assert.equal(applyVisualBranding(v,{brand:'',logo:'',suggestion:''}),v);
});

test('logo library migrates the former default, stores multiple named entries, and bounds or rejects malformed input',()=>{
 const first='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jC1sAAAAASUVORK5CYII=';
 const second='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==';
 assert.ok(isSocialLogo(first)&&isSocialLogo(second));
 const entries=[{id:'one',name:'Центр',logo:first,scale:120},{id:'two',name:'ВДНХ',logo:second,scale:145}];
 assert.deepEqual(parseSocialLogoLibrary(entries),entries);
 assert.deepEqual(socialLogoLibrary([],first),[{id:'legacy-default',name:'Основной логотип',logo:first,scale:120}]);
 assert.deepEqual(socialLogoLibrary(entries,first,120),entries);
 assert.equal(parseSocialLogoLibrary([...entries,{...entries[0],id:'duplicate'}]),null);
 assert.equal(parseSocialLogoLibrary([{...entries[0],scale:156}]),null);
 assert.equal(parseSocialLogoLibrary([{...entries[0],logo:'data:image/svg+xml;base64,AAAA'}]),null);
 assert.equal(parseSocialLogoLibrary(Array(MAX_SOCIAL_LOGOS+1).fill(entries[0])),null);
 assert.deepEqual(parseSocialLogoLibrary([]),[]);
});
test('a selected or removed logo is a per-layout snapshot and survives organization default changes',()=>{
 const logo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jC1sAAAAASUVORK5CYII=';
 const input={...visual,template:'space-number-v1' as const,season:'normal' as const,logo,logoScale:125,logoMode:'custom' as const};
 const defaults={brand:input.brand,logo:'new-logo',logoScale:150,suggestion:'',logoConfigured:true};
 assert.ok(validSpaceVisual(input));assert.deepEqual(parseSocialVisual(input,'space-v1'),input);
 const packed=splitSocialVisual(input);assert.deepEqual(hydrateSocialVisual(packed.visual,packed.photos),input);
 assert.equal(applyVisualBranding(input,defaults).logo,logo);
 assert.equal(applyVisualBranding(input,defaults).logoScale,125);
 const removed={...input,logo:undefined,logoMode:'none' as const};
 assert.ok(validSpaceVisual(removed));assert.equal(applyVisualBranding(removed,defaults).logo,undefined);
 assert.equal(parseSocialVisual({...removed,logoMode:'custom'},'space-v1'),null);
 assert.equal(parseSocialVisual({...input,logoMode:'none'},'space-v1'),null);
 assert.equal(parseSocialVisual(removed,'space-v1')?.logoMode,'none');
});
test('visitor answer cards use the universal translucent gradient, white text and four-sided padding',()=>{
 const {canvas}=recordingCanvas(),ctx=canvas.getContext('2d')!,colors:string[]=[],rows:{y:number;width:number;color:unknown;font:string}[]=[];
 ctx.createLinearGradient=()=>({addColorStop:(_offset:number,color:string)=>colors.push(color)}) as CanvasGradient;
 ctx.fillText=(text,x,y,width)=>{if(y>=224&&y<=940&&text!=='Вопрос')rows.push({y,width:width??0,color:ctx.fillStyle,font:ctx.font});};
 const v={template:'space-question-v1' as const,brand:'',question:'Вопрос',slides:[{icon:'none' as const,text:'Краткий ответ'},{icon:'moon' as const,text:('Длинный ответ посетителю о космической станции и её работе. ').repeat(4)}]};
 renderSpaceVisual(canvas,v,{},1);
 assert.ok(colors.includes('rgba(148,200,234,.18)')&&colors.includes('rgba(112,155,205,.07)'));
 assert.ok(rows.length&&rows.every(row=>row.width===792&&row.color==='#FFFFFF'&&row.y>=224+64&&row.y<=940-64));
 const first=rows[0].font;rows.length=0;
 renderSpaceVisual(canvas,v,{},2);
 assert.ok(rows.length&&rows.every(row=>row.font===first&&row.width===792&&row.y>=224+64&&row.y<=940-64));
});

test('number continuations round trip, universal accepts 65 and 120 characters, birthday needs no facts',()=>{
 const number={...visual,template:'space-number-v1' as const,season:'normal' as const,cards:[{caption:'Продолжение',photo:jpeg}]};
 assert.ok(validSpaceVisual(number));assert.equal(visualPageCount(number),2);assert.deepEqual(parseSocialVisual(number,'space-v1'),number);
 const packed=splitSocialVisual(number);assert.deepEqual(hydrateSocialVisual(packed.visual,packed.photos),number);
 const universal={template:'space-universal-v1' as const,brand:'',season:'normal' as const,title:'А'.repeat(65),caption:'Б'.repeat(120),photo:jpeg};
 assert.ok(validSpaceVisual(universal));assert.deepEqual(parseSocialVisual(universal,'space-v1'),universal);
 assert.equal(validSpaceVisual({...universal,title:'А'.repeat(66)}),false);assert.equal(parseSocialVisual({...universal,title:'А'.repeat(66)},'space-v1'),null);
 assert.equal(validSpaceVisual({...universal,caption:'Б'.repeat(121)}),false);assert.equal(parseSocialVisual({...universal,caption:'Б'.repeat(121)},'space-v1'),null);
 const birthday={template:'space-birthday-v1' as const,brand:'',season:'normal' as const,title:'А'.repeat(120),photo:jpeg,items:[],facts:[]};
 assert.ok(validSpaceVisual(birthday));assert.deepEqual(parseSocialVisual(birthday,'space-v1'),birthday);
 assert.equal(validSpaceVisual({...birthday,title:'А'.repeat(121)}),false);assert.equal(parseSocialVisual({...birthday,title:'А'.repeat(121)},'space-v1'),null);
 const {canvas,labels}=recordingCanvas(),regions:VisualRegion[]=[];
 renderSpaceVisual(canvas,number,{},1,{regions});assert.ok(labels.some(l=>l.text==='Продолжение'));
 renderSpaceVisual(canvas,{...birthday,items:[{icon:'info',label:'Старое поле',value:'Старое значение'}],facts:['Старый факт']},{},0,{regions});
 assert.ok(!regions.some(r=>r.field.startsWith('item.')||r.field.startsWith('fact.')));
});

test('universal and birthday covers keep the entire editable text areas outside the photo',()=>{
 const {canvas,labels}=recordingCanvas(),regions:VisualRegion[]=[];
 const photo={naturalWidth:1080,naturalHeight:800} as HTMLImageElement;
 const title=('Космическая станция и её история. '.repeat(5)).slice(0,65);
 const v={template:'space-universal-v1' as const,brand:'',title,caption:'Подзаголовок',photo:jpeg};
 renderSpaceVisual(canvas,v,{photo},0,{regions});
 const field=(key:string)=>regions.find(r=>r.field===key)!;
 assert.ok(field('title').y+field('title').height<field('photo').y);
 assert.ok(field('photo').y+field('photo').height<field('caption').y);
 assert.ok(labels.some(l=>l.text===title.trim()&&l.x===80));
 assert.ok(labels.some(l=>l.text==='Подзаголовок'&&l.x===540));
 const birthday={template:'space-birthday-v1' as const,brand:'',title:'Имя именинника',photo:jpeg,items:[],facts:[]};
 renderSpaceVisual(canvas,birthday,{photo},0,{regions});
 assert.ok(field('photo').y+field('photo').height<field('title').y);
 assert.ok(!regions.some(r=>r.field==='caption'));
});
test('editing number continuation text and photos preserves the cover and other cards',()=>{
 const v={...visual,template:'space-number-v1' as const,season:'normal' as const,cards:[{caption:''},{caption:'Другая карточка'}]};
 const typed=patchVisualCard(v,1,{caption:'Новый текст'});
 assert.equal(typed.template,'space-number-v1');
 if(typed.template!=='space-number-v1')throw Error('wrong template');
 assert.equal(typed.cards?.[0].caption,'Новый текст');
 assert.equal(typed.cards?.[1].caption,'Другая карточка');
 assert.equal(typed.caption,v.caption);assert.equal(v.cards[0].caption,'');
 const updated=patchVisualCard(typed,1,{photo:jpeg,crop:{zoom:1.5,x:.5,y:.5}});
 assert.ok(validSpaceVisual(updated));assert.deepEqual(parseSocialVisual(updated,'space-v1'),updated);
 const packed=splitSocialVisual(updated);assert.deepEqual(hydrateSocialVisual(packed.visual,packed.photos),updated);
 assert.equal(patchVisualCard(updated,0,{caption:'Не обложка'}),updated);
 assert.equal(patchVisualCard(updated,3,{caption:'Нет карточки'}),updated);
});

test('question pagination shares the universal footer and the answer panel extends to 940',()=>{
 const {canvas,labels}=recordingCanvas(),regions:VisualRegion[]=[];
 const question={template:'space-question-v1' as const,brand:'',question:'Вопрос',slides:[{icon:'none' as const,text:'Ответ'}]};
 renderSpaceVisual(canvas,question,{},1,{regions});
 const counter=labels.find(l=>l.text==='2/2')!;
 assert.equal(counter.x,1000);assert.equal(counter.y,1010);
 const panel=regions.find(r=>r.field==='caption')!;
 assert.equal(panel.y+panel.height,940);
});

test('universal cover has an editable standard rubric heading and one large centered title under the photo',()=>{
 const photo={naturalWidth:1080,naturalHeight:800} as HTMLImageElement;
 for(const title of ['', 'Ошибка нейросети','Ш'.repeat(65)]){
  const {canvas,labels}=recordingCanvas(),regions:VisualRegion[]=[];
  const logo={naturalWidth:240,naturalHeight:103} as HTMLImageElement;
  const lines:{x:number;y:number;w:number;h:number}[]=[];
  canvas.getContext('2d')!.fillRect=(x,y,w,h)=>{lines.push({x,y,w,h});};
  const v={template:'space-universal-v1' as const,brand:'',title,caption:'Основной заголовок',photo:jpeg};
  renderSpaceVisual(canvas,v,{photo,logo},0,{regions});
  const header=regions.find(r=>r.field==='title')!,logoRegion=regions.find(r=>r.field==='logo')!,caption=regions.find(r=>r.field==='caption')!,image=regions.find(r=>r.field==='photo')!;
  assert.ok(header.x+header.width<logoRegion.x);
  assert.ok(header.y+header.height<145);
  assert.ok(lines.some(l=>l.x===80&&l.y===145&&l.w===80&&l.h===5));
  assert.ok(image.y+image.height<caption.y);
  const rubric=labels.find(l=>l.text===(title||'УНИВЕРСАЛЬНАЯ'))!;
  const main=labels.find(l=>l.text==='Основной заголовок')!;
  assert.equal(rubric.x,80);assert.equal(rubric.y,84);
  assert.equal(main.x,540);
  const size=(font:string)=>Number(font.match(/([\d.]+)px/)?.[1]);
  assert.ok(size(main.font)>size(rubric.font));
 }
});

test('all four active rubrics serialize for publication and retain photos and continuation cards',()=>{
 const common={brand:'Космос',season:'normal' as const};
 const cases=[
  ['Космос в цифрах',{...common,template:'space-number-v1' as const,value:'1\u202f000+',unit:'км',caption:'',cards:[{caption:'Продолжение'},{caption:'',photo:jpeg}]}],
  ['Универсальная',{...common,template:'space-universal-v1' as const,title:'Новости',caption:'Заголовок',photo:jpeg,cards:[{caption:'Текст'}]}],
  ['День рождения',{...common,template:'space-birthday-v1' as const,title:'Имя',photo:jpeg,items:[],facts:[],cards:[{caption:'Текст'}]}],
  ['Вопрос от посетителя',{...common,template:'space-question-v1' as const,question:'Вопрос?',photo:jpeg,slides:[{icon:'none' as const,text:'Ответ'}]}]
 ] as const;
 for(const [rubric,raw] of cases){
  const v=JSON.parse(JSON.stringify(raw));
  assert.ok(validSpaceVisual(v),rubric);
  const parsed=parseSocialVisual(v,'space-v1',rubric);
  assert.ok(parsed,rubric);
  const packed=splitSocialVisual(parsed);
  assert.deepEqual(hydrateSocialVisual(packed.visual,packed.photos),parsed);
  const cleared=clearVisualDraft(v,null);
  assert.deepEqual(cleared,emptyVisual(v.template,v.brand));
  assert.equal(visualPageCount(v),2+(rubric==='Космос в цифрах'?1:0));
 }
});
test('number captions are optional and common numeric formats are accepted on both sides',()=>{
 for(const value of ['1 000','1\u00a0000','1\u202f000+','≈ 7,9','10–12','10×10','2,5 млн','≥100']){
  const v={...visual,template:'space-number-v1' as const,value,caption:''};
  assert.ok(validSpaceVisual(v),value);assert.ok(parseSocialVisual(v,'space-v1','Космос в цифрах'),value);
 }
 for(const value of ['','текст','<script>','123\n456']){
  const v={...visual,template:'space-number-v1' as const,value,caption:''};
  assert.equal(validSpaceVisual(v),false);assert.equal(parseSocialVisual(v,'space-v1','Космос в цифрах'),null);
 }
});
