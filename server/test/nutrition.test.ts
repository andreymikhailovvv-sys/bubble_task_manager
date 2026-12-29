import test from 'node:test';
import assert from 'node:assert/strict';
import {isNutritionDay,parseNutritionEntry,parseNutritionGoals,summarizeNutrition} from '../src/lib/nutrition.js';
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
