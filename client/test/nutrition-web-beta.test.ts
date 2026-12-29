import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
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
  assert.match(app,/connectWorkspaceChanges/);assert.match(css,/--nu-bg:#0b0c0e/);assert.match(css,/--nu-bg:#fff/);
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
