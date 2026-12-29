import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';

const select={fdcId:true,name:true,originalName:true,category:true,calories:true,protein:true,fat:true,carbs:true,source:true} as const;
export const catalogSearchKey=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
type CatalogProduct={fdcId:number;name:string;originalName:string;category:string|null;calories:number|null;protein:number|null;fat:number|null;carbs:number|null;source:string};
export async function searchNutritionCatalogPage(raw:unknown,offset=0,limit=40){
 if(typeof raw!=='string'||raw.length>150||!Number.isSafeInteger(offset)||offset<0||offset>100000||!Number.isSafeInteger(limit)||limit<1||limit>100)throw new Error('Некорректный запрос каталога');
 const query=catalogSearchKey(raw);
 if(query.length<2)return {products:[] as CatalogProduct[],total:0,nextOffset:null as number|null};
 const words=[...new Set(query.split(' '))];
 // Prefix of a word (not arbitrary substring) and Russian morphological forms.
 // Every search word must match; the entire catalog participates before paging.
 const conditions=words.map(word=>/[\u0400-\u04ff]/.test(word)?Prisma.sql`(strpos(' ' || "searchKey", ${' '+word})>0 OR to_tsvector('russian', "searchKey") @@ plainto_tsquery('russian', ${word}))`:Prisma.sql`strpos(' ' || "searchKey", ${' '+word})>0`);
 const where=Prisma.join(conditions,' AND ');
 const rows=await prisma.$queryRaw<(CatalogProduct&{total:bigint})[]>(Prisma.sql`SELECT "fdcId","name","originalName","category","calories","protein","fat","carbs","source",count(*) OVER() AS "total"
  FROM "NutritionCatalogProduct" WHERE ${where}
  ORDER BY CASE WHEN lower(replace("name",'ё','е'))=${query} THEN 0
    WHEN strpos(lower(replace("name",'ё','е')),${query})=1 THEN 1
    WHEN strpos(' ' || lower(replace("name",'ё','е')),${' '+query})>0 THEN 2 ELSE 3 END,
    char_length("name"),"name","fdcId" LIMIT ${limit} OFFSET ${offset}`);
 const total=rows.length?Number(rows[0].total):offset?Number((await prisma.$queryRaw<{total:bigint}[]>(Prisma.sql`SELECT count(*) AS "total" FROM "NutritionCatalogProduct" WHERE ${where}`))[0]?.total??0):0;
 return {products:rows.map(({total:_,...product})=>product),total,nextOffset:offset+rows.length<total?offset+rows.length:null};
}
// Keep the assistant tool bounded; the manual picker can browse every match.
export async function searchNutritionCatalog(raw:unknown){return (await searchNutritionCatalogPage(raw,0,15)).products;}
export function getNutritionCatalogProduct(id:unknown){
 if(typeof id!=='number'||!Number.isInteger(id)||id<1||id>2147483647)throw new Error('Некорректный ID продукта');
 return prisma.nutritionCatalogProduct.findUnique({where:{fdcId:id},select});
}
export function catalogPortion(product:{name:string;calories:number|null;protein:number|null;fat:number|null;carbs:number|null},grams:unknown){
 if(typeof grams!=='number'||!Number.isFinite(grams)||grams<.1||grams>20000)throw new Error('Укажите вес продукта');
 const scale=(value:number|null)=>value===null?null:Math.round(value*grams/100*1000)/1000;
 return {name:product.name.slice(0,150),grams,calories:scale(product.calories),protein:scale(product.protein),fat:scale(product.fat),carbs:scale(product.carbs),positions:[]};
}
