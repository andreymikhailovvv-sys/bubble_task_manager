import assert from 'node:assert/strict';
import test from 'node:test';
import {parseSocialVisual,socialRubricKey,normalizeSocialRubric,socialVisualBrand,socialTemplateFor,canonicalSocialRubric,splitSocialVisual,hydrateSocialVisual,isSocialPhoto} from '../src/lib/work-social-visual.js';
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

import {isSpaceRubric,validSpaceVisual,spaceTemplate,templateForRubric,addVisualDetail,containedPhotoRect,emptyVisual} from '../../client/src/lib/workSocialVisual.js';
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
test('interesting details accepts one to five points and captions only up to three',()=>{
 assert.equal(canonicalSocialRubric('Три детали'),'Интересные детали');
 assert.equal(templateForRubric('Три детали')?.id,'space-details-v1');
 assert.deepEqual(parseSocialVisual(details,'space-v1','Интересные детали'),details);
 assert.equal(validSpaceVisual(details),true);
 assert.equal(parseSocialVisual({...details,details:[]},'space-v1'),null);
 assert.equal(parseSocialVisual({...details,details:Array.from({length:6},()=>point)},'space-v1'),null);
 assert.equal(parseSocialVisual({...details,details:[{...point,x:1.01}]},'space-v1'),null);
 assert.equal(parseSocialVisual({...details,details:[{...point,y:NaN}]},'space-v1'),null);
 assert.equal(parseSocialVisual({...details,details:Array.from({length:4},()=>point)},'space-v1'),null);
 const five={...details,details:Array.from({length:5},()=>({...point,caption:''}))};
 assert.deepEqual(parseSocialVisual(five,'space-v1'),five);
 assert.equal(validSpaceVisual(five),true);
 const four=addVisualDetail([point,point,point],.4,.8);
 assert.equal(four.length,4);assert.ok(four.every(p=>p.caption===''));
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
