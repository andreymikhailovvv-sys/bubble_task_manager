import test from 'node:test';
import assert from 'node:assert/strict';
import {isNutritionDay,parseNutritionEntry,parseNutritionGoals,summarizeNutrition,sumNutritionPositions,nutritionNameKey} from '../src/lib/nutrition.js';
test('valid calendar dates, including leap day',()=>{
  assert.equal(isNutritionDay('2028-02-29'),true);assert.equal(isNutritionDay('2026-02-29'),false);assert.equal(isNutritionDay('2026-12-32'),false);
});
test('manual portion values are preserved and unknown is not zero',()=>{
  const entry=parseNutritionEntry({day:'2026-12-28',kind:'food',name:' Тост ',meal:'breakfast',grams:60,calories:150,protein:5.1,fat:0});
  assert.equal(entry.name,'Тост');assert.equal(entry.carbs,null);
  const water=parseNutritionEntry({day:'2026-12-28',kind:'water',waterMl:250});
  const result=summarizeNutrition([entry,water]);
  assert.deepEqual(result.total,{calories:150,protein:5.1,fat:0,carbs:0,waterMl:250});assert.equal(result.missing.carbs,1);assert.equal(result.missing.fat,0);
});
test('reject invalid inputs, goals must be explicit or unset',()=>{
  assert.throws(()=>parseNutritionEntry({day:'2026-12-28',kind:'water',waterMl:-1}));
  assert.throws(()=>parseNutritionEntry({day:'2026-12-28',kind:'food',name:'x',meal:'other'}));
  assert.throws(()=>parseNutritionEntry({day:'2026-12-28',kind:'food',name:'x',meal:'lunch',calories:Infinity}));
  assert.throws(()=>parseNutritionGoals({calories:0}));
  assert.deepEqual(parseNutritionGoals({calories:null,protein:null,fat:null,carbs:null,waterMl:null}),{calories:null,protein:null,fat:null,carbs:null,waterMl:null});
});

test('composite meals are calculated from the positions, not forged totals',()=>{
 const e=parseNutritionEntry({day:'2026-12-29',kind:'food',meal:'breakfast',name:'Каша',grams:999,calories:999,positions:[{name:'Овсянка',grams:100,calories:100,protein:6,fat:2,carbs:16},{name:'Молоко',grams:200,calories:80,protein:null,fat:2,carbs:8}]});
 assert.equal(e.grams,300);assert.equal(e.calories,180);assert.equal(e.protein,null);assert.equal(e.fat,4);assert.equal(e.carbs,24);
 assert.equal(sumNutritionPositions(e.positions).calories,180);
 assert.equal(nutritionNameKey('  Овсянка   с МОЛОКОМ '),'овсянка с молоком');
});
