import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {scaledDish} from '../src/lib/nutritionPortions';
import {nutritionGoalTransitions,claimNutritionGoalNotice,type NutritionGoalObservation} from '../src/lib/nutritionGoalNotices';
const read=(path:string)=>readFileSync(new URL(path,import.meta.url),'utf8');
test('isolated nutrition entry and beta-only module label',()=>{
  assert.match(read('../nutrition.html'),/src="\/src\/nutrition-main.tsx"/);
  assert.match(read('../src/components/ModuleRail.tsx'),/module-rail-nutrition[\s\S]*?module-beta/);
  assert.match(read('../src/components/PlannerNavigation.tsx'),/href="\/nutrition"/);
  assert.match(read('../src/NutritionApp.tsx'),/ModuleRail active="nutrition"/);
  assert.doesNotMatch(read('../src/NutritionApp.tsx'),/askEconomicStream|ai-chat|setInterval/);
});
test('manual diary has neutral base, sidebar, missing nutrient state and real API calls',()=>{
  const app=read('../src/NutritionApp.tsx'),css=read('../src/NutritionApp.css');
  assert.match(app,/fetch\('\/api\/nutrition'/);assert.match(app,/nu-sidebar/);assert.match(app,/data\.missing\.calories/);
  assert.match(app,/connectWorkspaceChanges/);assert.match(css,/--nu-bg:#171719/);assert.match(css,/--nu-bg:#eef2f7/);
});

test('shared Planner chat, proposal chip and neutral expanded layout',()=>{
  const app=read('../src/NutritionApp.tsx'),css=read('../src/NutritionApp.css'),chat=read('../src/TestPageChat.tsx');
  assert.match(app,/<TestPageChat[\s\S]*nutritionDay=\{day\}/);
  assert.match(app,/nu-primary nu-water-add/);
  assert.match(app,/scaledDish/);
  assert.match(app,/Добавить позицию/);
  assert.match(css,/\.nutrition-root \.nu-card\{background:var\(--nu-panel\)/);
  assert.match(chat,/nutrition-web-chat/);
  assert.match(chat,/NutritionProposalCard/);
  assert.match(read('../src/App.tsx'),/NutritionProposalCard/);
});

test('manual portion changes preserve the original dish and scale each component',()=>{
 const d={id:'dish',name:'Овсяная каша с молоком',grams:300,calories:null,protein:6,fat:4,carbs:16,positions:[]};
 assert.deepEqual(scaledDish(d,450),{...d,grams:450,protein:9,fat:6,carbs:24});
 assert.equal(d.grams,300);assert.equal(scaledDish(d,150).protein,3);
 const multi={...d,positions:[{name:'Овсянка',grams:100,calories:100,protein:6,fat:2,carbs:16},{name:'Молоко',grams:200,calories:80,protein:null,fat:2,carbs:8}]};
 const scaled=scaledDish(multi,450);assert.equal(scaled.positions[0].grams,150);assert.equal(scaled.positions[1].grams,300);assert.equal(scaled.positions[1].protein,null);
});

test('overview uses an isolated neutral canvas, hero, two daily metrics then macros; dates stay in diary',()=>{
 const app=read('../src/NutritionApp.tsx'),css=read('../src/NutritionApp.css');
 assert.match(app,/section==='overview'&&<section className="nu-hero"/);
 assert.match(app,/section==='diary'&&<div className="nu-date"/);
 assert.match(app,/nu-daily-grid[\s\S]*?nu-energy[\s\S]*?nu-water[\s\S]*?nu-macros/);
 assert.match(css,/body:has\(\.nutrition-root\[data-theme="dark"\]\)\{background:#171719!important;background-image:none!important/);
 assert.match(app,/window.confirm\('Удалить эту запись из дневника питания\?'\)/);
 assert.doesNotMatch(app,/confirmDelete|setConfirmDelete/);
});

test('rounded calorie arc and goal/photo controls use existing nutrition chat',()=>{
 const app=read('../src/NutritionApp.tsx'),chat=read('../src/TestPageChat.tsx'),card=read('../src/components/NutritionProposalCard.tsx');
 assert.match(app,/className="nu-ring-value"[\s\S]*?strokeLinecap="round"/);
 assert.match(chat,/Распознай еду на фото и предложи запись/);
 assert.match(card,/function NutritionGoalCard/);
 assert.match(card,/Вернуть прежние цели/);
});

test('nutrition canvas explicitly overrides global main background and header has theme/limit controls',()=>{
 const app=read('../src/NutritionApp.tsx'),css=read('../src/NutritionApp.css');
 assert.match(css,/body\[data-theme\] \.nutrition-root main\.nu-main[\s\S]*?background:transparent!important/);
 assert.match(app,/href="\/test-page"/);
 assert.match(app,/onClick=\{switchTheme\}/);
 assert.doesNotMatch(app,/nu-primary nu-add/);
 assert.match(app,/nu-water nu-metric-interactive[\s\S]*?nu-big[\s\S]*?nu-water-footer[\s\S]*?<Progress[\s\S]*?nu-water-add/);
 assert.match(read('../src/components/ModuleRail.tsx'),/module-beta">Бета/);
});

test('all five overview cards open details and applied chips open the saved entry',()=>{
 const app=read('../src/NutritionApp.tsx'),card=read('../src/components/NutritionProposalCard.tsx');
 assert.match(app,/metricCard\('calories'\)/);assert.match(app,/metricCard\('waterMl'\)/);assert.match(app,/metricCard\(key\)/);
 assert.match(app,/function MetricDetail/);assert.match(app,/Доля в известном дневном итоге/);
 assert.match(card,/function NutritionAutoApply/);assert.match(card,/openNutritionEntry\(item.entryId!/);
});

test('daily calorie and water cards share numeric row and water footer expands the track',()=>{
 const css=read('../src/NutritionApp.css');
 assert.match(css,/grid-template-rows:24px minmax\(43px,1fr\) minmax\(34px,auto\)/);
 assert.match(css,/nu-energy>\.nu-big\{grid-column:1;grid-row:2\}/);
 assert.match(css,/nu-water>\.nu-big\{grid-row:2\}/);
 assert.match(css,/nu-water-footer>\.nu-progress\{flex:1 1 0;min-width:0;width:auto;max-width:none/);
 assert.match(css,/nu-water-footer>\.nu-water-add\{flex:0 0 auto/);
});

test('nutrition goal celebrations only on actual same-day crossing; separate notices and deduplication',()=>{
 const before:NutritionGoalObservation={userId:'a',day:'2026-12-29',goals:{calories:2000,waterMl:1500},total:{calories:1900,waterMl:1400}};
 const after={...before,total:{calories:2100,waterMl:1500}};
 const notices=nutritionGoalTransitions(before,after);
 assert.deepEqual(notices.map(n=>n.metric),['calories','waterMl']);
 assert.equal(nutritionGoalTransitions(null,after).length,0);
 assert.equal(nutritionGoalTransitions(after,after).length,0);
 assert.equal(nutritionGoalTransitions(after,before).length,0);
 assert.equal(nutritionGoalTransitions(before,{...after,day:'2026-12-30'}).length,0);
 assert.equal(nutritionGoalTransitions(before,{...after,userId:'b'}).length,0);
 assert.equal(nutritionGoalTransitions(before,{...before,goals:{calories:1800,waterMl:1000}}).length,0);
 assert.equal(nutritionGoalTransitions({...before,goals:{calories:null,waterMl:null}},after).length,0);
 const map=new Map<string,string>(),storage={getItem:(key:string)=>map.get(key)??null,setItem:(key:string,value:string)=>{map.set(key,value);}};
 const seen=new Set<string>();
 assert.equal(claimNutritionGoalNotice('a',notices[0],seen,storage),true);
 assert.equal(claimNutritionGoalNotice('a',notices[0],seen,storage),false);
 assert.equal(claimNutritionGoalNotice('a',notices[0],new Set(),storage),false);
 assert.equal(claimNutritionGoalNotice('a',notices[1],seen,storage),true);
 assert.equal(claimNutritionGoalNotice('b',notices[0],seen,storage),true);
});
test('nutrition goal notices reuse the central dialog and have rose accents',()=>{
 const central=read('../src/components/RatingCentralNotices.tsx'),css=read('../src/components/RatingCentralNotices.css');
 assert.match(read('../src/nutrition-main.tsx'),/<RatingCentralNotices nutritionOnly\/>/);
 assert.match(read('../src/NutritionApp.tsx'),/btm:central-nutrition-goal/);
 assert.match(central,/kind==='nutrition-goal'/);
 assert.match(central,/if\(nutritionOnly\)return/);
 assert.match(css,/\.central-nutrition-notice\{--cn-accent:#ac3267/);
});

test('USDA catalog picker is available in manual editor and positions; reference recalculates on weight changes',()=>{
 const app=read('../src/NutritionApp.tsx');
 assert.match(app,/function CatalogPicker/);
 assert.match(app,/\/catalog\?q=/);
 assert.match(app,/onChoose=\{chooseCatalog\}/);
 assert.match(app,/choosePositionCatalog\(i,product\)/);
 assert.match(app,/catalogFdcId:positions.length\?undefined:reference\?\.catalogFdcId/);
 assert.match(app,/scaledDish\(p.catalog,grams\)/);
});

test('catalog displays total and loads remaining pages with the Russian name as primary',()=>{
 const app=read('../src/NutritionApp.tsx');
 assert.match(app,/matches\.total\.toLocaleString/);
 assert.match(app,/matches\.nextOffset/);
 assert.match(app,/Показать ещё/);
 assert.match(app,/title=\{product.originalName\}/);
});
