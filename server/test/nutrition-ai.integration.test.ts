import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {prisma} from '../src/db/prisma.js';
import {prepareNutritionFood,saveNutritionProposals,mutateNutritionProposal,nutritionProposalsById,appendNutritionHistory,nutritionHistory,searchNutritionDishes} from '../src/services/nutrition-ai.service.js';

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
