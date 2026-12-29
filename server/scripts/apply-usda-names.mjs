import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {csvObjects} from './usda-catalog.mjs';

const args=process.argv.slice(2);
const apply=args.includes('--apply');
const paths=args.filter(arg=>arg!=='--apply');
if(paths.length>1||paths.some(p=>p.startsWith('--')))throw new Error('Usage: node server/scripts/apply-usda-names.mjs [translations.csv] [--apply]');
if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL must be explicitly configured');
const path=paths[0]??fileURLToPath(new URL('./usda-names-ru.csv',import.meta.url));
const names=new Map();
for(const row of csvObjects(await readFile(path,'utf8'),['fdc_id','name_ru'])){
 const id=Number(row.fdc_id),name=row.name_ru.trim();
 if(!/^\d+$/.test(row.fdc_id)||!Number.isSafeInteger(id)||id<1||id>2147483647||!name||name.length>1000||names.has(id))throw new Error('Invalid or duplicate translated row: '+row.fdc_id);
 names.set(id,name);
}
const {PrismaClient,Prisma}=await import('@prisma/client');
const db=new PrismaClient();
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
try{
 const catalog=await db.nutritionCatalogProduct.findMany({where:{source:'USDA SR Legacy'},select:{fdcId:true,name:true,originalName:true,searchKey:true}});
 if(!catalog.length)throw new Error('USDA catalog is empty');
 const missing=catalog.filter(p=>!names.has(p.fdcId));
 const ids=new Set(catalog.map(p=>p.fdcId));
 const unknown=[...names.keys()].filter(id=>!ids.has(id));
 if(missing.length||unknown.length)throw new Error('Translation/catalog ID mismatch: missing '+missing.length+', unknown '+unknown.length);
 const changes=catalog.map(p=>{
  const name=names.get(p.fdcId);
  const searchKey=norm([name,p.originalName,p.searchKey].join(' '));
  const dedup=[...new Set(searchKey.split(' '))].join(' ');
  return {fdcId:p.fdcId,name,searchKey:dedup,changed:name!==p.name||dedup!==p.searchKey};
 }).filter(p=>p.changed);
 console.log(JSON.stringify({catalog:catalog.length,translationRows:names.size,withCyrillic:[...names.values()].filter(n=>/[\u0400-\u04ff]/.test(n)).length,changed:changes.length},null,2));
 if(!apply)console.log('Dry run only. Add --apply to update names.');
 else{
  await db.$transaction(async tx=>{
   for(let i=0;i<changes.length;i+=500){
    const batch=changes.slice(i,i+500);
    const values=Prisma.join(batch.map(p=>Prisma.sql`(${p.fdcId}::int,${p.name}::text,${p.searchKey}::text)`));
    const updated=await tx.$executeRaw(Prisma.sql`UPDATE "NutritionCatalogProduct" AS p SET "name"=v.name,"searchKey"=v.search_key
      FROM (VALUES ${values}) AS v(id,name,search_key) WHERE p."fdcId"=v.id AND p."source"='USDA SR Legacy'`);
    if(updated!==batch.length)throw new Error('Catalog changed during update; rerun dry run');
   }
  },{timeout:180000});
  console.log('Updated '+changes.length+' product names. Nutrient values unchanged.');
 }
}finally{await db.$disconnect();}
