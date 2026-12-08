import assert from 'node:assert/strict';
import test from 'node:test';
import {parseSocialVisual,socialRubricKey,normalizeSocialRubric} from '../src/lib/work-social-visual.js';
const visual={template:'space-number-v1',value:'7,9',unit:'км/с',caption:'Первая космическая скорость',brand:'Космос'};
test('template requires explicit organization package and valid fields',()=>{
 assert.deepEqual(parseSocialVisual(visual,'space-v1'),visual);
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

import {isSpaceRubric,validSpaceVisual,spaceTemplate} from '../../client/src/lib/workSocialVisual.js';
test('client and server agree on template validation and dimensions',()=>{
 const input={template:'space-number-v1' as const,value:'7,9',unit:'км/с',caption:'Первая космическая скорость',brand:'Космос'};
 assert.equal(validSpaceVisual(input),true);
 assert.equal(validSpaceVisual({...input,caption:'x'.repeat(161)}),false);
 assert.equal(isSpaceRubric(' КОСМОС  В ЦИФРАХ '),true);
 assert.equal(isSpaceRubric('Архивный кадр'),false);
 assert.equal(spaceTemplate.width,1080);assert.equal(spaceTemplate.height,1080);
});
