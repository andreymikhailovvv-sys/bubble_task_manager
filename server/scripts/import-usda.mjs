import {buildCatalog} from './usda-catalog.mjs';
const [directory,...args]=process.argv.slice(2);
if(!directory||directory.startsWith('--')||args.some((arg,i)=>arg!=='--apply'&&arg!=='--translations'&&args[i-1]!=='--translations')||(args.includes('--translations')&&(!args[args.indexOf('--translations')+1]||args[args.indexOf('--translations')+1].startsWith('--')))){
 console.error('Usage: node server/scripts/import-usda.mjs /path/to/csv [--translations /path/to/translations.csv] [--apply]');
 process.exitCode=1;
}else{
 const {rows,report}=await buildCatalog(directory,args.includes('--translations')?args[args.indexOf('--translations')+1]:undefined);
 console.log(JSON.stringify(report,null,2));
 if(!args.includes('--apply'))console.log('Dry run only. Add --apply to import into DATABASE_URL.');
 else{
  if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL must be explicitly configured');
  const {PrismaClient,Prisma}=await import('@prisma/client');
  const db=new PrismaClient();
  try{
   // Atomic import; update by stable FDC ID. Never delete entries or user data.
   await db.$transaction(async tx=>{
    for(let i=0;i<rows.length;i+=500){
     const batch=rows.slice(i,i+500);
     const values=Prisma.join(batch.map(p=>Prisma.sql`(${p.fdcId},${p.name},${p.originalName},${p.categoryId},${p.category},${p.searchKey},${p.calories},${p.protein},${p.fat},${p.carbs},${p.source})`));
     await tx.$executeRaw(Prisma.sql`INSERT INTO "NutritionCatalogProduct" ("fdcId","name","originalName","categoryId","category","searchKey","calories","protein","fat","carbs","source") VALUES ${values}
      ON CONFLICT ("fdcId") DO UPDATE SET
        "name"=CASE WHEN EXCLUDED."name"=EXCLUDED."originalName" AND "NutritionCatalogProduct"."name"<>"NutritionCatalogProduct"."originalName" THEN "NutritionCatalogProduct"."name" ELSE EXCLUDED."name" END,
        "searchKey"=CASE WHEN EXCLUDED."name"=EXCLUDED."originalName" AND "NutritionCatalogProduct"."name"<>"NutritionCatalogProduct"."originalName" THEN "NutritionCatalogProduct"."searchKey" ELSE EXCLUDED."searchKey" END,
        "originalName"=EXCLUDED."originalName","categoryId"=EXCLUDED."categoryId","category"=EXCLUDED."category","calories"=EXCLUDED."calories","protein"=EXCLUDED."protein","fat"=EXCLUDED."fat","carbs"=EXCLUDED."carbs","source"=EXCLUDED."source"`);
    }
   },{timeout:180000});
   console.log('Imported '+rows.length+' products.');
  }finally{await db.$disconnect();}
 }
}
