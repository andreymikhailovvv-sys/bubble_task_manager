import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {scaledDish} from '../src/lib/nutritionPortions';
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
