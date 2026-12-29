import { prisma } from '../db/prisma.js';

const select={fdcId:true,name:true,originalName:true,category:true,calories:true,protein:true,fat:true,carbs:true,source:true} as const;
export const catalogSearchKey=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export async function searchNutritionCatalog(raw:unknown){
 if(typeof raw!=='string'||raw.length>150)throw new Error('Некорректный запрос каталога');
 const query=catalogSearchKey(raw);
 if(query.length<2)return [];
 const words=[...new Set(query.split(' '))].slice(0,8);
 // SR Legacy is a small, local catalog (~8k rows); no external API, no AI.
 const rows=await prisma.nutritionCatalogProduct.findMany({where:{AND:words.map(word=>({searchKey:{contains:word}}))},select,orderBy:{name:'asc'},take:120});
 const score=(r:typeof rows[number])=>{const name=catalogSearchKey(r.name),original=catalogSearchKey(r.originalName);return (name===query||original===query?100:name.startsWith(query)||original.startsWith(query)?50:name.includes(query)||original.includes(query)?25:0)+(r.calories!==null&&r.protein!==null&&r.fat!==null&&r.carbs!==null?5:0);};
 return rows.sort((a,b)=>score(b)-score(a)||a.name.localeCompare(b.name)).slice(0,15);
}
export function getNutritionCatalogProduct(id:unknown){
 if(typeof id!=='number'||!Number.isInteger(id)||id<1||id>2147483647)throw new Error('Некорректный ID продукта');
 return prisma.nutritionCatalogProduct.findUnique({where:{fdcId:id},select});
}
export function catalogPortion(product:{name:string;calories:number|null;protein:number|null;fat:number|null;carbs:number|null},grams:unknown){
 if(typeof grams!=='number'||!Number.isFinite(grams)||grams<.1||grams>20000)throw new Error('Укажите вес продукта');
 const scale=(value:number|null)=>value===null?null:Math.round(value*grams/100*1000)/1000;
 return {name:product.name.slice(0,150),grams,calories:scale(product.calories),protein:scale(product.protein),fat:scale(product.fat),carbs:scale(product.carbs),positions:[]};
}
