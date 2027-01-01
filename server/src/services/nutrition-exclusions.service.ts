import {prisma} from '../db/prisma.js';
import {nutritionNameKey,nutritionDescription,nutritionExclusionMatches} from '../lib/nutrition.js';
import {publishWorkspaceChange} from '../lib/workspace-changes.js';
export async function readNutritionExclusions(userId:string){
 return prisma.nutritionExclusion.findMany({where:{userId},orderBy:{nameKey:'asc'},take:300,select:{id:true,name:true,reason:true,note:true}});
}
export async function rememberNutritionExclusion(userId:string,raw:unknown){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Некорректные данные продукта');
 const {name,reason,note}=raw as Record<string,unknown>;
 if(typeof name!=='string'||!name.trim()||name.trim().length>150||typeof reason!=='string'||!['allergy','restriction','preference'].includes(reason))throw new Error('Укажите продукт и причину ограничения');
 const nameKey=nutritionNameKey(name);
 const data={name:name.trim(),reason,note:nutritionDescription(note)};
 const existing=await prisma.nutritionExclusion.findUnique({where:{userId_nameKey:{userId,nameKey}}});
 if(!existing&&await prisma.nutritionExclusion.count({where:{userId}})>=300)throw new Error('Не более 300 исключённых продуктов');
 // A preference must not silently downgrade an existing allergy.
 if(existing?.reason==='allergy'&&reason!=='allergy')throw new Error('Сначала удалите существующее ограничение аллергии вручную');
 const row=await prisma.nutritionExclusion.upsert({where:{userId_nameKey:{userId,nameKey}},create:{userId,nameKey,...data},update:data});
 publishWorkspaceChange(userId);return {id:row.id,name:row.name,reason:row.reason,note:row.note};
}
export async function nutritionWarnings(userId:string,food:{name?:unknown;description?:unknown;positions?:unknown}){
 return nutritionExclusionMatches(food,await readNutritionExclusions(userId));
}
export function nutritionWarningText(warnings:ReadonlyArray<{name:string;reason:string}>){
 return 'Возможное совпадение с исключёнными продуктами: '+warnings.map(w=>w.name+(w.reason==='allergy'?' (аллергия)':'')).join(', ')+'. Проверьте состав. Проверка не выявляет скрытые ингредиенты и следы аллергенов.';
}
