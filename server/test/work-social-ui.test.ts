import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {socialMonthWeeks,socialMonday,shiftSocialMonth} from '../../client/src/lib/workSocialCalendar.js';
test('month grid includes complete weeks even across year boundary',()=>{
 assert.equal(socialMonthWeeks('2027-01')[0][0],'2026-12-28');
 assert.equal(socialMonthWeeks('2027-01').at(-1)?.at(-1),'2027-01-31');
 assert.equal(socialMonday('2026-12-08'),'2026-12-07');
 assert.equal(shiftSocialMonth('2026-12',1),'2027-01');
});
test('module is integrated with tenant tabs, settings, and permissions',async()=>{
 const read=(name:string)=>readFile(new URL('../../client/src/'+name,import.meta.url),'utf8');
 const [shell,settings,company,role,admin]=await Promise.all(['BusinessApp.tsx','WorkModuleSettings.tsx','WorkCompanyView.tsx','WorkConfigurationPanel.tsx','AdminPage.tsx'].map(read));
 assert.match(shell,/id: 'social'/);
 assert.match(settings,/social\.read/);
 assert.match(company,/WorkSocialView organizationId=\{id\}/);
 assert.match(role,/social\.review/);
 assert.match(admin,/'social'/);
});

test('week opens a document with full post editors and owner-managed roles',async()=>{
 const read=(name:string)=>readFile(new URL('../../client/src/'+name,import.meta.url),'utf8');
 const [view,week,editor,team]=await Promise.all(['WorkSocialView.tsx','WorkSocialWeekDocument.tsx','WorkSocialPostEditor.tsx','WorkSocialTeam.tsx'].map(read));
 assert.match(view,/work-social-week-link/);
 assert.match(view,/commentCount/);
 assert.match(view,/canManageRoles/);
 assert.match(week,/WorkSocialPostEditor inline initialPost/);
 assert.match(editor,/range\.cloneRange\(\)/);
 assert.match(editor,/Одобрить/);
 assert.match(team,/workSocialApi\.setRole/);
});

test('review actions and rubric suggestions are shared by document and calendar',async()=>{
 const read=(name:string)=>readFile(new URL('../../client/src/'+name,import.meta.url),'utf8');
 const [view,week,editor]=await Promise.all(['WorkSocialView.tsx','WorkSocialWeekDocument.tsx','WorkSocialPostEditor.tsx'].map(read));
 assert.match(view,/SocialStatus status=\{post.status\} iconOnly/);
 assert.match(editor,/if\(status==='draft'\)return null/);
 assert.match(editor,/canWrite&&!canReview&&post.status==='needs_fixes'/);
 assert.match(editor,/datalist/);
 assert.match(week,/data\?\.canReview&&data.plan\?\.status!=='reviewed'/);
});

test('creation form embeds visual fields and saves visual with the same post input',async()=>{
 const editor=await readFile(new URL('../../client/src/WorkSocialPostEditor.tsx',import.meta.url),'utf8');
 const route=await readFile(new URL('../src/routes/business-social.ts',import.meta.url),'utf8');
 const renderer=await readFile(new URL('../../client/src/lib/workSocialVisual.ts',import.meta.url),'utf8');
 assert.match(editor,/activeDraft&&<section/);
 assert.match(editor,/onApply=\{visual=>setInput/);
 assert.match(route,/\.\.\.visualInput\(req.body\?\.visual,actor,input\.rubric,staged\.visualFileId\)/);
 assert.match(route,/staged\.visualFileId=file\.id/);
 assert.match(route,/uploadSocialData\(organizationId,'visuals',/);
 assert.match(renderer,/if\(v.season==='winter'\)/);
});

test('photo layouts preserve source photos outside weekly metadata and expose point controls',async()=>{
 const read=(name:string)=>readFile(new URL('../../client/src/'+name,import.meta.url),'utf8');
 const [fields,renderer,route]=await Promise.all([read('WorkSocialPhotoFields.tsx'),read('lib/workSocialVisual.ts'),readFile(new URL('../src/routes/business-social.ts',import.meta.url),'utf8')]);
 assert.match(await read('WorkSocialVisualEditor.tsx'),/getBoundingClientRect/);
 assert.match(fields,/Короткая подпись/);
 assert.doesNotMatch(fields+renderer,/Что изменилось|Что это да[её]т/);
 assert.match(fields,/Описание на сравнении/);
 assert.match(fields,/Добавить вывод/);
 assert.match(renderer,/comparisonPage/);
 assert.match(renderer,/containedPhotoRect/);
 assert.match(renderer,/renderWinterOverlay/);
 assert.match(route,/visualPhotos:photos/);
 const weekly=route.slice(route.indexOf("workSocialRouter.get(root+'/weeks/:weekStart'"),route.indexOf("workSocialRouter.get(root+'/team'"));
 assert.match(weekly,/visual:true/);
 assert.doesNotMatch(weekly,/visualPhotos:true/);
});

test('visual workspace has independent modal, pointer capture, crop sliders and stable rubric chips',async()=>{
 const read=(name:string)=>readFile(new URL('../../client/src/'+name,import.meta.url),'utf8');
 const [visual,photo,editor,view,renderer,chip,css]=await Promise.all(['WorkSocialVisualEditor.tsx','WorkSocialPhotoFields.tsx','WorkSocialPostEditor.tsx','WorkSocialView.tsx','lib/workSocialVisual.ts','WorkSocialRubric.tsx','WorkSocial.css'].map(read));
 assert.match(visual,/WorkCreateDialog wide/);
 assert.match(visual,/setPointerCapture/);
 assert.match(visual,/onPointerMove=\{pointerMove\}/);
 assert.match(visual,/markerStyle:'light'/);
 assert.match(visual,/hidden.length/);
 assert.match(photo,/maxZoom=2\.5/);
 assert.match(photo,/min=\{1\} max=\{maxZoom\}/);
 assert.match(photo,/resetCrop=\{guessPhotoCrop\} maxZoom=\{7\}/);
 assert.match(editor,/SocialVisualDraftDialog/);
 assert.match(view,/WorkSocialRubric rubric=\{post.rubric\}/);
 assert.match(chip,/hash%5/);
 assert.match(renderer,/drawSpaceBackground\(ctx\)/);
 assert.match(renderer,/ctx.roundRect/);
 assert.match(css,/work-social-visual-dialog/);
});

test('visual dialog fixes its chrome and isolates scrolling to settings; weekly days and posts are cards',async()=>{
 const read=(name:string)=>readFile(new URL('../../client/src/'+name,import.meta.url),'utf8');
 const [dialog,visual,css,week,fields]=await Promise.all(['WorkCreateDialog.tsx','WorkSocialVisualEditor.tsx','WorkSocial.css','WorkSocialWeekDocument.tsx','WorkSocialPhotoFields.tsx'].map(read));
 assert.match(dialog,/addEventListener\('wheel'/);
 assert.match(css,/grid-template-rows:auto minmax\(0,1fr\)/);
 assert.match(css,/overflow-y:auto;overscroll-behavior:contain/);
 assert.match(css,/backdrop-filter:blur\(4px\)/);
 assert.match(visual,/removeSelected/);
 assert.match(visual,/archiveDragCoordinates/);
 assert.doesNotMatch(visual,/Изменения макета не сохранены/);
 assert.match(fields,/Что происходит/);
 assert.match(week,/work-social-day-count/);
 assert.match(css,/work-social-document-block\{padding:18px;border:1px solid/);
});

test('review actions ignore empty bodies and footer contains calendar icons under rubric',async()=>{
 const read=(name:string)=>readFile(new URL('../../client/src/'+name,import.meta.url),'utf8');
 const [editor,week,view,fields,renderer,route]=await Promise.all([read('WorkSocialPostEditor.tsx'),read('WorkSocialWeekDocument.tsx'),read('WorkSocialView.tsx'),read('WorkSocialPhotoFields.tsx'),read('lib/workSocialVisual.ts'),readFile(new URL('../src/routes/business-social.ts',import.meta.url),'utf8')]);
 assert.doesNotMatch(editor,/busy\|\|!post.body.trim/);assert.doesNotMatch(week,/p.body.trim/);
 assert.match(route,/weeks\/:weekStart\/review',write\('social.review'/);
 assert.match(view,/WorkSocialRubric rubric=\{post.rubric\}.*work-social-post-icons/);
 assert.match(fields,/PassportPhotoFields/);assert.match(renderer,/renderPassport/);assert.match(renderer,/renderCornerGarland\(ctx\)/);
});

test('all visual editors expose reusable branding, minimum passport rows and numbered facts',async()=>{
 const read=(name:string)=>readFile(new URL('../../client/src/'+name,import.meta.url),'utf8');
 const [editor,branding,photo,renderer,route]=await Promise.all([read('WorkSocialVisualEditor.tsx'),read('WorkSocialBrandingFields.tsx'),read('WorkSocialPhotoFields.tsx'),read('lib/workSocialVisual.ts'),readFile(new URL('../src/routes/business-social.ts',import.meta.url),'utf8')]);
 assert.match(editor,/WorkSocialBrandingFields organizationId=\{organizationId\}/);
 assert.match(branding,/Запомнить логотип/);assert.match(branding,/Подсказка сервиса/);
 assert.match(photo,/value.items.length<=3/);assert.match(renderer,/v\.facts\.forEach\(\(fact,i\)=>/);
 assert.match(renderer,/marker\(ctx,x\+35,y\+36,i\+1/);
 assert.match(route,/visual-branding',handle/);
 assert.match(renderer,/archiveCalloutHeight/);
});

test('social media picker, saved rubric templates and storage cleanup have explicit controls',async()=>{
 const read=(name:string)=>readFile(new URL('../../client/src/'+name,import.meta.url),'utf8');
 const [picker,photo,visual,post,storage,storageApi]=await Promise.all([read('WorkSocialIconPicker.tsx'),read('WorkSocialPhotoFields.tsx'),read('WorkSocialVisualEditor.tsx'),read('WorkSocialPostEditor.tsx'),read('WorkStorageView.tsx'),readFile(new URL('../src/routes/business-storage.ts',import.meta.url),'utf8')]);
 assert.match(picker,/role="dialog"/);assert.match(photo,/WorkSocialIconPicker/);
 assert.match(visual,/Сохранить шаблон/);assert.match(visual,/Удалить шаблон/);
 assert.match(post,/presetVisual/);assert.match(storage,/clearSocial/);
 assert.match(storageApi,/storage\/social\/:area/);assert.match(storageApi,/req\.body\?\.confirm!==true/);
});

test('birthday image upload, white guess cards and social folder nesting remain wired',async()=>{
 const read=(name:string)=>readFile(new URL('../../client/src/'+name,import.meta.url),'utf8');
 const [renderer,fields,editor,storage]=await Promise.all([read('lib/workSocialVisual.ts'),read('WorkSocialPhotoFields.tsx'),read('WorkSocialVisualEditor.tsx'),readFile(new URL('../src/lib/work-social-s3.ts',import.meta.url),'utf8')]);
 assert.match(renderer,/ctx\.fillStyle='#FFFFFF';ctx\.fill\(\);ctx\.strokeStyle='rgba\(224,239,250/);
 assert.match(renderer,/layout\.lines\.forEach\(\(line,lineIndex\)=>ctx\.fillText/);
 assert.doesNotMatch(fields,/'ФИО'/);assert.match(fields,/aria-label="Заголовок под фото"[^>]*maxLength=\{120\}/);
 assert.match(editor,/if\(!dirty&&\(!open\|\|post\.visual\)\)/);
 assert.match(storage,/parentId:socialRootFolderId|parentId,name:socialFolderName/);
 assert.match(storage,/create:\{id:parentId,organizationId,name:'Социальные сети'\}/);
});

test('birthday preview tracks the cover and every additional photo, including replacements',async()=>{
 const {emptyVisual,visualSources,loadTemplateImages,visualImagesReady}=await import('../../client/src/lib/workSocialVisual.js');
 const draft=emptyVisual('space-birthday-v1');
 if(draft.template!=='space-birthday-v1')throw Error('wrong template');
 const value={...draft,photo:'cover',cards:[{caption:'A'},{photo:'portrait',caption:'B'}]};
 const sources=visualSources(value);
 assert.deepEqual(sources,{photo:'cover',card1:'portrait'});
 const images=await loadTemplateImages(value,async src=>({src} as HTMLImageElement));
 assert.ok(visualImagesReady(sources,images));
 assert.equal(visualImagesReady(sources,{}),false);
 assert.equal(visualImagesReady({...sources,photo:'replacement'},images),false);
 assert.equal(visualImagesReady({...sources,card1:'replacement'},images),false);
 assert.equal(visualImagesReady({photo:'cover'},images),false);
});

test('visual selection follows a single active page and edit regions are separate from export',async()=>{
 const read=(name:string)=>readFile(new URL('../../client/src/'+name,import.meta.url),'utf8');
 const [editor,fields,brand,css]=await Promise.all(['WorkSocialVisualEditor.tsx','WorkSocialPhotoFields.tsx','WorkSocialBrandingFields.tsx','WorkSocial.css'].map(read));
 assert.match(editor,/work-social-series-navigation/);assert.match(editor,/key=\{page\}/);
 assert.match(editor,/ThenNowPhotoFields page=\{page\}/);assert.match(fields,/cardCrop/);
 assert.match(editor,/work-social-region-highlight/);assert.match(editor,/visualRegionAt/);
 assert.match(editor,/onFocusCapture=\{regionFromField\}/);
 const headers=[...editor.matchAll(/headerActions=\{<>(.*?)<\/>\} onClose=/gs)];assert.equal(headers.length,2);
 for(const [,header] of headers){assert.match(header,/className="work-social-clear-button"[\s\S]*>Очистить<\/button>[\s\S]*className="work-create-close work-social-settings-button"/);}
 assert.match(brand,/Основной шрифт/);assert.match(brand,/Полужирный шрифт/);
 assert.match(css,/pointer-events:none/);
 assert.match(editor,/renderSpaceVisual\(target,value,loaded,index,\{fontFamily\}\)/);
});

test('series navigation has a fixed pagination row independent of card actions',async()=>{
 const read=(name:string)=>readFile(new URL('../../client/src/'+name,import.meta.url),'utf8');
 const [editor,css,branding,route]=await Promise.all([read('WorkSocialVisualEditor.tsx'),read('WorkSocial.css'),read('WorkSocialBrandingFields.tsx'),readFile(new URL('../src/routes/business-social.ts',import.meta.url),'utf8')]);
 assert.match(editor,/className="work-social-page-navigation"[\s\S]*Далее →[\s\S]*className="work-social-series-actions"/);
 assert.match(css,/\.work-social-page-navigation\{display:grid;grid-template-columns:/);
 assert.match(editor,/page===0\|\|\(value.template==='space-question-v1'/);
 assert.match(branding,/Библиотека логотипов/);assert.match(branding,/logoMode:'custom'/);
 assert.match(branding,/Сделать основным/);assert.match(route,/logosFileId/);
});

test('continuation editor uses the shared card patcher and universal exposes both text fields',async()=>{
 const editor=await readFile(new URL('../../client/src/WorkSocialVisualEditor.tsx',import.meta.url),'utf8');
 assert.match(editor,/patchVisualCard\(value,page,change\)/);
 assert.match(editor,/patchCard\(\{caption:e\.target\.value/);
 assert.match(editor,/Название рубрики/);
 assert.match(editor,/Заголовок под фото/);
});

test('all bounded visual text controls display their character count',async()=>{
 for(const file of ['WorkSocialVisualEditor.tsx','WorkSocialPhotoFields.tsx','WorkSocialBrandingFields.tsx']){
  const source=await readFile(new URL('../../client/src/'+file,import.meta.url),'utf8');
  for(const match of source.matchAll(/<(?:input|textarea)\b[^\n]*?\/>/g)){
   const control=match[0];if(!/maxLength=\{\d+\}/.test(control))continue;
   const after=source.slice(match.index!+control.length);
   assert.match(after,/^<small>/,file+': '+control);
  }
 }
});

test('visual editors clear local drafts before settings and saving is independent from preview fonts',async()=>{
 const editor=await readFile(new URL('../../client/src/WorkSocialVisualEditor.tsx',import.meta.url),'utf8');
 assert.equal((editor.match(/onClick=\{clear\}>Очистить/g)??[]).length,2);
 assert.match(editor,/clearVisualDraft\(v,defaults.current\)/);
 assert.match(editor,/onReady\?\.\(saveReady\)/);
 assert.match(editor,/const saveReady=!pending&&valid/);
});
test('social calendar scrolls to the current week after loading, without repeated jumps',async()=>{
 const calendar=await readFile(new URL('../../client/src/WorkSocialView.tsx',import.meta.url),'utf8');
 assert.match(calendar,/days.includes\(socialToday\(\)\)\?todayWeekLink/);
 assert.match(calendar,/scrollToToday.current=false;todayWeekLink.current\?\.scrollIntoView/);
 assert.match(calendar,/loadedMonth!==month/);
});
