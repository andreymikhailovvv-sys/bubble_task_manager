import {rememberNutritionExclusion,readNutritionExclusions,nutritionWarnings} from '../src/services/nutrition-exclusions.service.js';
import {dispatchNutritionPlanReminders} from '../src/services/nutrition-plan-worker.service.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {prisma} from '../src/db/prisma.js';
import {prepareNutritionFood,prepareNutritionPlan,saveNutritionProposals,mutateNutritionProposal,nutritionProposalsById,appendNutritionHistory,nutritionHistory,searchNutritionDishes,prepareNutritionGoals,readNutritionGoals,mergeNutritionGoalPatch,prepareNutritionWater,readNutritionProgress} from '../src/services/nutrition-ai.service.js';

test('nutrition AI uses owner-only saved dishes and atomic editable approval with undo',async()=>{
 assert.ok(process.env.DATABASE_URL?.startsWith('postgresql://'),'Requires ephemeral PostgreSQL');
 const suffix=randomUUID();
 const [a,b]=await Promise.all([prisma.user.create({data:{email:'nutrition-a-'+suffix+'@example.test'}}),prisma.user.create({data:{email:'nutrition-b-'+suffix+'@example.test'}})]);
 try{
  const dish=await prisma.nutritionDish.create({data:{userId:a.id,name:'Овсяная каша с молоком',nameKey:'овсяная каша с молоком',grams:300,protein:6,fat:4,carbs:16,positions:[]}});
  assert.equal((await searchNutritionDishes(a.id,'овсяная каша'))[0]?.id,dish.id);
  assert.equal((await searchNutritionDishes(b.id,'овсяная каша')).length,0);
  const request=JSON.stringify([{savedDishId:dish.id,day:'2026-12-29',meal:'breakfast',grams:450,name:'не используется',protein:999}]);
  await assert.rejects(()=>prepareNutritionFood(b.id,request),/не найдено/);
  const prepared=await prepareNutritionFood(a.id,request);
  assert.equal(prepared[0].source,'saved');assert.equal(prepared[0].grams,450);assert.equal(prepared[0].protein,9);assert.equal(prepared[0].fat,6);assert.equal(prepared[0].carbs,24);
  const [proposal]=await saveNutritionProposals(a.id,prepared);
  assert.equal(await prisma.nutritionEntry.count({where:{userId:a.id}}),0);
  assert.equal((await nutritionProposalsById(b.id,[proposal.id])).size,0);
  await assert.rejects(()=>mutateNutritionProposal(b.id,proposal.id,'apply'),/не найдено/);
  const raced=await Promise.allSettled([mutateNutritionProposal(a.id,proposal.id,'apply',{expectedUpdatedAt:proposal.updatedAt}),mutateNutritionProposal(a.id,proposal.id,'apply',{expectedUpdatedAt:proposal.updatedAt})]);
  assert.ok(raced.some(x=>x.status==='fulfilled'));
  assert.equal(await prisma.nutritionEntry.count({where:{userId:a.id}}),1);
  const applied=(await nutritionProposalsById(a.id,[proposal.id])).get(proposal.id)!;
  assert.equal(applied.status,'APPLIED');
  const undone=await mutateNutritionProposal(a.id,proposal.id,'undo',{expectedUpdatedAt:applied.updatedAt});
  assert.equal(undone.status,'UNDONE');assert.equal(await prisma.nutritionEntry.count({where:{userId:a.id}}),0);
  const [another]=await saveNutritionProposals(a.id,prepared);
  const edited=await mutateNutritionProposal(a.id,another.id,'edit',{...another.payload,name:'Уточнённая каша',calories:200,expectedUpdatedAt:another.updatedAt});
  assert.equal(edited.payload.calories,200);
  const stored=await mutateNutritionProposal(a.id,another.id,'apply',{expectedUpdatedAt:edited.updatedAt});
  await prisma.nutritionEntry.update({where:{id:stored.entryId!},data:{name:'Ручная правка',updatedAt:new Date(Date.now()+1000)}});
  await assert.rejects(()=>mutateNutritionProposal(a.id,another.id,'undo'),/изменена или удалена/);
  assert.equal((await nutritionProposalsById(a.id,[another.id])).get(another.id)?.status,'APPLIED');
  await appendNutritionHistory(a.id,'Запиши кашу',{answer:'Подготовил',billing:{creditsSpentMilli:0},nutritionProposals:[stored],webSearchUsed:false,webSources:[],webCitations:[]});
  const history=await nutritionHistory(a.id);assert.equal(history.length,2);assert.equal(history[1].nutritionProposals[0].id,another.id);assert.equal((await nutritionHistory(b.id)).length,0);
 }finally{await prisma.user.deleteMany({where:{id:{in:[a.id,b.id]}}});await prisma.$disconnect();}
});

test('goal proposals retain unspecified values, require approval and can be reverted safely',async()=>{
 const suffix=randomUUID();const a=await prisma.user.create({data:{email:'nutrition-goal-'+suffix+'@example.test'}});
 try{
  const empty=await readNutritionGoals(a.id);
  assert.throws(()=>mergeNutritionGoalPatch(empty.goals,{waterMl:-1}));
  assert.throws(()=>mergeNutritionGoalPatch(empty.goals,{unknown:1}));
  const [p]=await saveNutritionProposals(a.id,[await prepareNutritionGoals(a.id,JSON.stringify({calories:2200,protein:110,waterMl:1800}))]);
  assert.equal((await readNutritionGoals(a.id)).goals.calories,null);
  const applied=await mutateNutritionProposal(a.id,p.id,'apply');
  assert.equal((await readNutritionGoals(a.id)).goals.calories,2200);
  assert.equal((await readNutritionGoals(a.id)).goals.fat,null);
  const [next]=await saveNutritionProposals(a.id,[await prepareNutritionGoals(a.id,JSON.stringify({waterMl:2000}))]);
  await mutateNutritionProposal(a.id,next.id,'apply');
  assert.equal((await readNutritionGoals(a.id)).goals.protein,110);
  await assert.rejects(()=>mutateNutritionProposal(a.id,applied.id,'undo'),/Цели уже изменены/);
  await mutateNutritionProposal(a.id,next.id,'undo');
  assert.equal((await readNutritionGoals(a.id)).goals.waterMl,1800);
  assert.equal(await prisma.nutritionEntry.count({where:{userId:a.id}}),0);
 }finally{await prisma.user.delete({where:{id:a.id}});await prisma.$disconnect();}
});

test('explicit nutrition autoapply persists a normal reversible proposal',async()=>{
 const suffix=randomUUID();const a=await prisma.user.create({data:{email:'nutrition-auto-'+suffix+'@example.test'}});
 try{
  assert.equal(a.nutritionAiAutoApply,false);
  const prepared=await prepareNutritionFood(a.id,JSON.stringify([{day:'2026-12-29',meal:'breakfast',name:'Каша',grams:100,calories:120,protein:4,fat:2,carbs:20}]));
  const [pending]=await saveNutritionProposals(a.id,prepared);assert.equal(pending.status,'PENDING');
  await prisma.user.update({where:{id:a.id},data:{nutritionAiAutoApply:true}});
  const [applied]=await saveNutritionProposals(a.id,prepared,true);
  assert.equal(applied.status,'APPLIED');assert.ok(applied.entryId);
  assert.equal(await prisma.nutritionEntry.count({where:{userId:a.id}}),1);
  await mutateNutritionProposal(a.id,applied.id,'undo');
  assert.equal(await prisma.nutritionEntry.count({where:{userId:a.id}}),0);
 }finally{await prisma.user.delete({where:{id:a.id}});await prisma.$disconnect();}
});

test('catalog search and AI use authoritative per-100g nutrients, keep missing values, and scale composite entries',async()=>{
 const {searchNutritionCatalog,catalogPortion}=await import('../src/services/nutrition-catalog.service.js');
 const suffix=randomUUID();const a=await prisma.user.create({data:{email:'nutrition-catalog-'+suffix+'@example.test'}});
 const product=await prisma.nutritionCatalogProduct.create({data:{fdcId:2147483646,name:'Макароны тестовые '+suffix,originalName:'Pasta cooked '+suffix,searchKey:'макароны тестовые '+suffix.replace(/-/g,' '),calories:158,protein:5.8,fat:0.9,carbs:null}});
 try{
  const found=await searchNutritionCatalog('макароны '+suffix);
  assert.ok(found.some(p=>p.fdcId===product.fdcId));
  assert.deepEqual(catalogPortion(product,250),{name:product.name,grams:250,calories:395,protein:14.5,fat:2.25,carbs:null,positions:[]});
  const prepared=await prepareNutritionFood(a.id,JSON.stringify([{day:'2026-12-29',meal:'lunch',catalogFdcId:product.fdcId,grams:250,calories:1}]));
  assert.equal(prepared[0].source,'catalog');assert.equal(prepared[0].calories,395);assert.equal(prepared[0].carbs,null);
  const mixed=await prepareNutritionFood(a.id,JSON.stringify([{day:'2026-12-29',meal:'lunch',name:'Макароны с добавкой',positions:[{catalogFdcId:product.fdcId,grams:100},{name:'Добавка',grams:10,calories:20,protein:1,fat:1,carbs:1}]}]));
  assert.equal(mixed[0].calories,178);assert.equal(mixed[0].carbs,null);assert.equal(mixed[0].grams,110);
  await assert.rejects(()=>prepareNutritionFood(a.id,JSON.stringify([{day:'2026-12-29',meal:'lunch',catalogFdcId:product.fdcId,grams:0}])),/вес/);
 }finally{await prisma.nutritionCatalogProduct.delete({where:{fdcId:product.fdcId}});await prisma.user.delete({where:{id:a.id}});await prisma.$disconnect();}
});

test('catalog pagination covers every matching row and Russian inflections without substring noise',async()=>{
 const {searchNutritionCatalogPage}=await import('../src/services/nutrition-catalog.service.js');
 const suffix='пагинация'+randomUUID().replace(/-/g,'');
 const ids=Array.from({length:47},(_,i)=>2147483000+i);
 try{
  await prisma.nutritionCatalogProduct.createMany({data:ids.map((fdcId,i)=>({fdcId,name:'Макароны вареные '+i+' '+suffix,originalName:'Pasta cooked '+i,searchKey:'макароны вареные '+suffix,calories:158}))});
  const page=await searchNutritionCatalogPage('макаронов '+suffix);
  assert.equal(page.total,47);assert.equal(page.products.length,40);assert.equal(page.nextOffset,40);
  const next=await searchNutritionCatalogPage('макаронов '+suffix,page.nextOffset!);
  assert.equal(next.total,47);assert.equal(next.products.length,7);assert.equal(next.nextOffset,null);
  assert.equal(new Set([...page.products,...next.products].map(p=>p.fdcId)).size,47);
  assert.equal((await searchNutritionCatalogPage('кароны '+suffix)).total,0);
  assert.equal((await searchNutritionCatalogPage('макароны '+suffix,100)).total,47);
 }finally{await prisma.nutritionCatalogProduct.deleteMany({where:{fdcId:{in:ids}}});await prisma.$disconnect();}
});

test('AI water proposals edit, apply once, autoapply and undo with owner-only live goal progress',async()=>{
 const suffix=randomUUID(),day='2026-12-29',otherDay='2026-12-28';
 const [a,b]=await Promise.all([prisma.user.create({data:{email:'nutrition-water-a-'+suffix+'@example.test'}}),prisma.user.create({data:{email:'nutrition-water-b-'+suffix+'@example.test'}})]);
 try{
  await prisma.nutritionProfile.create({data:{userId:a.id,calories:2000,protein:100,waterMl:1500}});
  const food=await prepareNutritionFood(a.id,JSON.stringify([{day,meal:'lunch',name:'Каша',grams:200,calories:500,protein:25,fat:null,carbs:80}]));
  await saveNutritionProposals(a.id,food,true);
  const batch=prepareNutritionWater(JSON.stringify([{day,waterMl:500}]));
  assert.equal(batch[0].kind,'water');assert.equal(batch[0].waterMl,500);assert.equal(batch[0].calories,null);
  for(const waterMl of [0,-5,1.5,10001,'500',null])assert.throws(()=>prepareNutritionWater(JSON.stringify([{day,waterMl}])));
  assert.throws(()=>prepareNutritionWater(JSON.stringify([{day:'2026-02-31',waterMl:500}])));
  const [pending]=await saveNutritionProposals(a.id,batch);
  assert.equal((await readNutritionProgress(a.id,day)).progress.waterMl.consumed,0);
  await assert.rejects(()=>mutateNutritionProposal(b.id,pending.id,'apply'),/не найдено/);
  const edit=await mutateNutritionProposal(a.id,pending.id,'edit',{day,waterMl:750,kind:'food',expectedUpdatedAt:pending.updatedAt});
  assert.equal(edit.payload.kind,'water');assert.equal(edit.payload.waterMl,750);
  const applied=await mutateNutritionProposal(a.id,pending.id,'apply');
  await mutateNutritionProposal(a.id,pending.id,'apply');
  const [automatic]=await saveNutritionProposals(a.id,prepareNutritionWater(JSON.stringify([{day,waterMl:900}])),true);
  assert.equal(automatic.status,'APPLIED');
  await saveNutritionProposals(a.id,prepareNutritionWater(JSON.stringify([{day:otherDay,waterMl:1000}])),true);
  await saveNutritionProposals(b.id,prepareNutritionWater(JSON.stringify([{day,waterMl:123}])),true);
  const progress=await readNutritionProgress(a.id,day);
  assert.equal(progress.foodEntries,1);assert.equal(progress.waterEntries,2);
  assert.equal(progress.progress.waterMl.consumed,1650);assert.equal(progress.progress.waterMl.percent,110);assert.equal(progress.progress.waterMl.remaining,0);assert.equal(progress.progress.waterMl.excess,150);
  assert.equal(progress.progress.calories.consumed,500);assert.equal(progress.progress.calories.remaining,1500);assert.equal(progress.progress.calories.percent,25);
  assert.equal(progress.progress.fat.missingEntries,1);assert.equal(progress.progress.fat.goal,null);assert.equal(progress.progress.fat.percent,null);
  assert.equal((await readNutritionProgress(b.id,day)).progress.waterMl.consumed,123);
  assert.equal((await readNutritionProgress(a.id,otherDay)).progress.waterMl.consumed,1000);
  await mutateNutritionProposal(a.id,applied.id,'undo');
  assert.equal((await readNutritionProgress(a.id,day)).progress.waterMl.consumed,900);
 }finally{await prisma.user.deleteMany({where:{id:{in:[a.id,b.id]}}});await prisma.$disconnect();}
});

test('nutrition proposal defaults to selected day and account-local meal time',async()=>{
 const a=await prisma.user.create({data:{email:'nutrition-default-'+randomUUID()+'@example.test',timeZone:'Europe/Tallinn'}});
 try{
  const defaults={day:'2026-12-29',now:new Date('2026-12-30T10:47:00Z')};
  const [food]=await prepareNutritionFood(a.id,JSON.stringify([{day:null,mealTime:null,meal:'lunch',name:'Суп',grams:250,calories:150}]),defaults);
  assert.equal(food.day,defaults.day);assert.equal(food.mealTime,'12:47');
  const [proposal]=await saveNutritionProposals(a.id,[food],true);
  assert.equal(proposal.status,'APPLIED');
  const stored=await prisma.nutritionEntry.findUniqueOrThrow({where:{id:proposal.entryId!}});
  assert.equal(stored.mealTime,'12:47');assert.equal(stored.day,defaults.day);
  await assert.rejects(()=>prepareNutritionFood(a.id,JSON.stringify([{day:'2026-02-31',mealTime:'12:00',meal:'lunch',name:'Суп'}]),defaults),/дата/);
 }finally{await prisma.user.delete({where:{id:a.id}});await prisma.$disconnect();}
});

test('planned AI meals remain pending with autoapply, are excluded from actual progress and produce one owner-only manual reminder',async()=>{
 const suffix=randomUUID();
 const [a,b]=await Promise.all([prisma.user.create({data:{email:'plan-a-'+suffix+'@example.test',timeZone:'UTC'}}),prisma.user.create({data:{email:'plan-b-'+suffix+'@example.test',timeZone:'UTC'}})]);
 try{
  const day='2099-12-29';
  const batch=await prepareNutritionPlan(a.id,JSON.stringify([{day,mealTime:'12:00',meal:'lunch',name:'Суп',grams:300,calories:200}]));
  await assert.rejects(()=>prepareNutritionPlan(a.id,JSON.stringify([{day:'2000-01-01',mealTime:'12:00',meal:'lunch',name:'Суп'}])),/прошлом/);
  const [proposal]=await saveNutritionProposals(a.id,batch,true);
  assert.equal(proposal.status,'PENDING');
  const applied=await mutateNutritionProposal(a.id,proposal.id,'apply');
  assert.equal((await readNutritionProgress(a.id,day)).total.calories,0);
  const entry=await prisma.nutritionEntry.findUniqueOrThrow({where:{id:applied.entryId!}});
  assert.equal(entry.plannedAt?.toISOString(),day+'T12:00:00.000Z');
  await prisma.nutritionEntry.update({where:{id:entry.id},data:{plannedAt:new Date(Date.now()-1000)}});
  await Promise.all([dispatchNutritionPlanReminders(new Date(),a.id),dispatchNutritionPlanReminders(new Date(),a.id)]);
  const notices=await prisma.systemNotification.findMany({where:{userId:a.id,eventKey:{startsWith:'nutrition-meal:'}}});
  assert.equal(notices.length,1);assert.ok(notices[0].pushDispatchedAt);assert.ok(notices[0].iosPushDispatchedAt);
  const chip=notices[0].eventKey.slice('nutrition-meal:'.length);
  assert.equal((await nutritionProposalsById(b.id,[chip])).size,0);
  await assert.rejects(()=>mutateNutritionProposal(b.id,chip,'apply'),/не найдено/);
  assert.equal((await readNutritionProgress(a.id,day)).total.calories,0);
  const confirmed=await mutateNutritionProposal(a.id,chip,'apply');
  assert.equal(confirmed.entryId,entry.id);
  assert.equal(await prisma.nutritionEntry.count({where:{userId:a.id}}),1);
  assert.equal((await readNutritionProgress(a.id,day)).total.calories,200);
  await dispatchNutritionPlanReminders(new Date(),a.id);
  assert.equal(await prisma.systemNotification.count({where:{userId:a.id,eventKey:{startsWith:'nutrition-meal:'}}}),1);
 }finally{await prisma.user.deleteMany({where:{id:{in:[a.id,b.id]}}});await prisma.$disconnect();}
});

test('descriptions, exclusions and independent nutrition chips are owner scoped',async()=>{
 const suffix=randomUUID();const [a,b]=await Promise.all([prisma.user.create({data:{email:'exclusions-a-'+suffix+'@example.test',timeZone:'UTC'}}),prisma.user.create({data:{email:'exclusions-b-'+suffix+'@example.test',timeZone:'UTC'}})]);
 try{
  await rememberNutritionExclusion(a.id,{name:'Молоко',reason:'allergy',note:'Проверять состав'});
  await rememberNutritionExclusion(a.id,{name:'  молоко  ',reason:'allergy',note:'Не употребляет'});
  assert.equal((await readNutritionExclusions(a.id)).length,1);
  assert.equal((await readNutritionExclusions(b.id)).length,0);
  await assert.rejects(()=>rememberNutritionExclusion(a.id,{name:'молоко',reason:'preference'}),/аллергии/);
  const items=[{day:'2027-01-01',meal:'breakfast',name:'Каша с молоком',grams:200,description:'Рецепт',positions:[{name:'Молоко',grams:100,description:'В составе'}]},{day:'2027-01-01',meal:'lunch',name:'Рис',grams:150,calories:200,description:'Варёный рис'}];
  const prepared=await prepareNutritionFood(a.id,JSON.stringify(items));
  assert.equal((await nutritionWarnings(a.id,prepared[0])).length,1);
  assert.equal((await nutritionWarnings(b.id,prepared[0])).length,0);
  await assert.rejects(()=>prepareNutritionPlan(a.id,JSON.stringify([{...items[0],day:'2099-01-01',mealTime:'12:00'}])),/исключёнными продуктами/);
  const chips=await saveNutritionProposals(a.id,prepared,true);
  assert.equal(chips.length,2);assert.equal(chips[0].status,'PENDING');assert.equal(chips[1].status,'APPLIED');
  const edited=await mutateNutritionProposal(a.id,chips[0].id,'edit',{...chips[0].payload,description:'Рецепт уточнён',expectedUpdatedAt:chips[0].updatedAt});
  const applied=await mutateNutritionProposal(a.id,edited.id,'apply',{expectedUpdatedAt:edited.updatedAt});
  assert.equal(applied.status,'APPLIED');assert.notEqual(applied.entryId,chips[1].entryId);
  const entries=await prisma.nutritionEntry.findMany({where:{userId:a.id}});
  assert.equal(entries.length,2);
  assert.equal(entries.find(e=>e.id===applied.entryId)?.description,'Рецепт уточнён');
  assert.equal(entries.find(e=>e.id===chips[1].entryId)?.description,'Варёный рис');
 }finally{await prisma.user.deleteMany({where:{id:{in:[a.id,b.id]}}});}
});
