import {buildCatalog} from './usda-catalog.mjs';
import {PrismaClient} from '@prisma/client';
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
  const db=new PrismaClient();
  try{
   // Atomic import; update by stable FDC ID. Never delete entries or user data.
   await db.$transaction(async tx=>{
    for(let i=0;i<rows.length;i+=200){
     const batch=rows.slice(i,i+200);
     await Promise.all(batch.map(row=>tx.nutritionCatalogProduct.upsert({where:{fdcId:row.fdcId},create:row,update:row.name===row.originalName?Object.fromEntries(Object.entries(row).filter(([k])=>!['name','searchKey'].includes(k))):row})));
    }
   },{timeout:180000});
   console.log('Imported '+rows.length+' products.');
  }finally{await db.$disconnect();}
 }
}
