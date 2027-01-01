import test from 'node:test';
import assert from 'node:assert/strict';
import {isNutritionDay,parseNutritionEntry,parseNutritionGoals,summarizeNutrition,sumNutritionPositions,nutritionNameKey,scaleNutritionPortion,nutritionRememberedPositions,nutritionCalendarTotals,nutritionPlannedAt,nutritionExclusionMatches} from '../src/lib/nutrition.js';
test('valid calendar dates, including leap day',()=>{
  assert.equal(isNutritionDay('2028-02-29'),true);assert.equal(isNutritionDay('2026-02-29'),false);assert.equal(isNutritionDay('2026-12-32'),false);
});
test('manual portion values are preserved and unknown is not zero',()=>{
  const entry=parseNutritionEntry({day:'2026-12-28',kind:'food',name:' Тост ',meal:'breakfast',grams:60,calories:150,protein:5.1,fat:0});
  assert.equal(entry.name,'Тост');assert.equal(entry.carbs,null);
  const water=parseNutritionEntry({day:'2026-12-28',kind:'water',waterMl:250});
  assert.equal(water.mealTime,null);assert.equal(parseNutritionEntry({day:'2026-12-28',kind:'water',waterMl:250,mealTime:'12:00'}).mealTime,null);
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

test('saved dish portion is recalculated from the original, preserving missing values',()=>{
  const reference={grams:300,calories:null,protein:6,fat:4,carbs:16,positions:[]};
  const scaled=scaleNutritionPortion(reference,450);
  assert.deepEqual(scaled,{grams:450,calories:null,protein:9,fat:6,carbs:24,positions:[]});
  assert.equal(reference.grams,300);
  const composite=scaleNutritionPortion({grams:300,calories:180,protein:6,fat:4,carbs:24,positions:[{name:'Овсянка',grams:100,calories:100,protein:6,fat:2,carbs:16},{name:'Молоко',grams:200,calories:80,protein:0,fat:2,carbs:8}]},450);
  assert.equal(composite.positions[0].grams,150);assert.equal(composite.positions[1].grams,300);
  assert.equal(sumNutritionPositions(composite.positions).calories,270);
  assert.throws(()=>scaleNutritionPortion(reference,0));
});

test('SR Legacy importer reads quoted CSV, joins by FDC ID, preserves missing values and translates without changing nutrients',async()=>{
 const {mkdtemp,writeFile,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');const {join}=await import('node:path');
 const {buildCatalog,csvRows}=await import('../scripts/usda-catalog.mjs');
 assert.deepEqual([...csvRows('a,b\r\n"one, two","a ""quote""\nnext"\r\n')],[['a','b'],['one, two','a "quote"\nnext']]);
 const dir=await mkdtemp(join(tmpdir(),'usda-test-'));
 try{
  await writeFile(join(dir,'food.csv'),'fdc_id,data_type,description,food_category_id,publication_date\n167512,sr_legacy_food,"Pasta, dry",20,2019-04-01\n167513,sr_legacy_food,"Pasta, cooked",20,2019-04-01\n');
  await writeFile(join(dir,'food_category.csv'),'id,code,description\n20,2000,Cereal Grains and Pasta\n');
  await writeFile(join(dir,'nutrient.csv'),'id,name,unit_name,nutrient_nbr,rank\n1008,Energy,KCAL,208,300\n1003,Protein,G,203,600\n1004,Total lipid,G,204,800\n1005,Carbohydrate,G,205,1110\n');
  await writeFile(join(dir,'food_nutrient.csv'),'id,fdc_id,nutrient_id,amount\n1,167512,1008,371\n2,167512,1003,13\n3,167512,1004,1.5\n4,167512,1005,74.7\n5,167513,1008,158\n6,167513,1003,5.8\n7,167513,1004,0\n8,167513,1005,\n9,167512,9999,100\n');
  const translations=join(dir,'translations.csv');await writeFile(translations,'fdc_id,name_ru\n167512,"Макароны, сухие"\n');
  const {rows,report}=await buildCatalog(dir,translations);
  assert.equal(report.importable,2);assert.equal(report.complete,1);assert.equal(report.translated,1);
  assert.equal(rows[0].name,'Макароны, сухие');assert.equal(rows[0].originalName,'Pasta, dry');assert.equal(rows[0].calories,371);
  assert.match(rows[1].searchKey,/макароны/);assert.match(rows[1].searchKey,/вареные/);assert.equal(rows[1].fat,0);assert.equal(rows[1].carbs,null);
  await writeFile(join(dir,'nutrient.csv'),'id,name,unit_name\n1008,Energy,KJ\n1003,Protein,G\n1004,Fat,G\n1005,Carbohydrate,G\n');
  await assert.rejects(()=>buildCatalog(dir),/Unexpected unit/);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('nutrition meal time validation and legacy entries',()=>{
 const body={day:'2026-12-29',kind:'food',meal:'lunch',name:'Суп'};
 assert.equal(parseNutritionEntry({...body,mealTime:'00:05'}).mealTime,'00:05');
 assert.equal(parseNutritionEntry(body).mealTime,null);
 assert.throws(()=>parseNutritionEntry({...body,mealTime:'24:00'}));
 assert.throws(()=>parseNutritionEntry({...body,mealTime:'12:60'}));
});

test('remembering a composite saves independently reusable positions, without altering the diary entry',()=>{
 const entry=parseNutritionEntry({day:'2026-12-29',kind:'food',meal:'lunch',name:'Обед',positions:[{name:'Рис',grams:100,calories:130,protein:3},{name:' Курица ',grams:150,calories:240,protein:35},{name:'рис',grams:50,calories:65,protein:null}]});
 assert.deepEqual(nutritionRememberedPositions(entry),[
  {name:'Рис',grams:150,calories:195,protein:null,fat:null,carbs:null,positions:[]},
  {name:'Курица',grams:150,calories:240,protein:35,fat:null,carbs:null,positions:[]}
 ]);
 assert.equal(entry.name,'Обед');assert.equal(entry.positions.length,3);assert.equal(entry.calories,435);
 assert.equal(nutritionRememberedPositions(parseNutritionEntry({day:'2026-12-29',kind:'food',meal:'lunch',name:'Суп',grams:300,calories:160}))[0].name,'Суп');
});
test('calendar totals include water, preserve local day separation and skip unknown calories',()=>{
 const a=parseNutritionEntry({day:'2026-12-29',kind:'food',meal:'lunch',name:'Рис',grams:100,calories:130});
 const water=parseNutritionEntry({day:'2026-12-29',kind:'water',waterMl:250});
 const b=parseNutritionEntry({day:'2026-12-30',kind:'water',waterMl:1000});
 assert.deepEqual(nutritionCalendarTotals([a,water,b,{...a,calories:null}]),{'2026-12-29':{calories:130,waterMl:250},'2026-12-30':{calories:0,waterMl:1000}});
});

test('planned meals validate account time zone and never enter actual nutrition totals',()=>{
 const now=new Date('2026-12-30T15:00:00Z');
 assert.equal(nutritionPlannedAt('2026-12-30','18:00','Europe/Warsaw',now).toISOString(),'2026-12-30T17:00:00.000Z');
 assert.throws(()=>nutritionPlannedAt('2026-12-30','15:00','Europe/Warsaw',now),/прошлом/);
 assert.throws(()=>nutritionPlannedAt('2027-03-28','02:30','Europe/Warsaw',now),/перевода часов/);
 const meal=parseNutritionEntry({day:'2026-12-30',kind:'food',meal:'dinner',name:'Суп',calories:250});
 const planned={...meal,plannedAt:new Date('2026-12-30T17:00:00Z')};
 assert.equal(summarizeNutrition([planned,meal]).total.calories,250);
 assert.deepEqual(nutritionCalendarTotals([planned,meal]),{'2026-12-30':{calories:250,waterMl:0}});
});

test('descriptions survive portions and exclusion warnings match names and ingredients',()=>{
 const meal=parseNutritionEntry({day:'2027-01-01',kind:'food',meal:'lunch',name:'Суп',description:'Рецепт',positions:[{name:'Молоко',description:'Добавить при подаче',grams:100}]});
 assert.equal(meal.description,'Рецепт');assert.equal(meal.positions[0].description,'Добавить при подаче');
 assert.equal(nutritionRememberedPositions(meal)[0].description,'Добавить при подаче');
 assert.equal(nutritionExclusionMatches(meal,[{name:'молоко',reason:'allergy'}]).length,1);
 assert.equal(nutritionExclusionMatches({name:'Рис с молоком'},[{name:'молоко',reason:'allergy'}]).length,1);
 assert.equal(nutritionExclusionMatches({name:'Морис'},[{name:'рис',reason:'preference'}]).length,0);
 assert.throws(()=>parseNutritionEntry({...meal,description:'x'.repeat(4001)}));
});
