import {readFile} from 'node:fs/promises';
import {join} from 'node:path';

// The official CSV files use quoted fields, doubled quotes and possibly embedded
// newlines. Do not split on commas or on physical lines.
export function* csvRows(text) {
 text=text.replace(/^\uFEFF/,'');
 let row=[],field='',quoted=false,closed=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=c;continue;}
  if(c==='"'&&!field&&!closed){quoted=true;continue;}
  if(c===','||c==='\n'||c==='\r'){
   row.push(field);field='';closed=false;
   if(c!==','){if(c==='\r'&&text[i+1]==='\n')i++;if(row.some(v=>v!==''))yield row;row=[];}
   continue;
  }
  if(closed||c==='"')throw new Error('Malformed CSV quoting');
  field+=c;
 }
 if(quoted)throw new Error('Unclosed CSV quote');
 if(field||row.length||closed){row.push(field);if(row.some(v=>v!==''))yield row;}
}
export function* csvObjects(text,required){
 const rows=csvRows(text),first=rows.next();
 if(first.done)throw new Error('Empty CSV');
 const header=first.value;
 if(new Set(header).size!==header.length||required.some(k=>!header.includes(k)))throw new Error('Missing/duplicate CSV headers: '+required.join(', '));
 for(const row of rows){if(row.length!==header.length)throw new Error('Unexpected CSV column count');yield Object.fromEntries(header.map((k,i)=>[k,row[i]]));}
}
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const aliases=[
 [/\b(pasta|macaroni|spaghetti|noodles|vermicelli|fettuccine|linguine)\b/i,'макароны макарон паста спагетти лапша вермишель'],
 [/\b(rice)\b/i,'рис'],[/\b(oats|oatmeal)\b/i,'овсянка овсяная каша овес'],[/\b(buckwheat|groats)\b/i,'гречка гречневая крупа'],[/\b(chicken)\b/i,'курица куриная куриный'],[/\b(breast)\b/i,'грудка грудки'],[/\b(beef)\b/i,'говядина говяжий'],[/\b(pork)\b/i,'свинина свиной'],[/\b(turkey)\b/i,'индейка'],[/\b(egg|eggs)\b/i,'яйцо яйца'],[/\b(milk)\b/i,'молоко молочный'],[/\b(cheese)\b/i,'сыр'],[/\b(cottage cheese)\b/i,'творог'],[/\b(yogurt)\b/i,'йогурт'],[/\b(butter)\b/i,'масло сливочное'],[/\b(olive oil)\b/i,'оливковое масло'],[/\b(potato|potatoes)\b/i,'картофель картошка'],[/\b(tomato|tomatoes)\b/i,'помидор томат'],[/\b(cucumber|cucumbers)\b/i,'огурец огурцы'],[/\b(carrot|carrots)\b/i,'морковь'],[/\b(apple|apples)\b/i,'яблоко яблоки'],[/\b(banana|bananas)\b/i,'банан бананы'],[/\b(orange|oranges)\b/i,'апельсин'],[/\b(bread)\b/i,'хлеб'],[/\b(salmon)\b/i,'лосось семга'],[/\b(tuna)\b/i,'тунец'],[/\b(cod)\b/i,'треска'],[/\b(shrimp)\b/i,'креветки'],[/\b(lentils)\b/i,'чечевица'],[/\b(beans)\b/i,'фасоль бобы'],[/\b(sugar)\b/i,'сахар'],[/\b(honey)\b/i,'мед'],[/\b(chocolate)\b/i,'шоколад'],[/\b(coffee)\b/i,'кофе'],[/\b(tea)\b/i,'чай'],
 [/\b(dry|uncooked)\b/i,'сухой сухие сухая сухих'],[/\b(raw)\b/i,'сырой сырые сырая'],[/\b(cooked|boiled)\b/i,'приготовленный вареный вареные отварной отварные отварная'],[/\b(fried)\b/i,'жареный жареные жареная'],[/\b(baked|roasted)\b/i,'запеченный запеченные запеченная']
];
const categoryNames=['','Молочные продукты и яйца','Специи и травы','Детское питание','Жиры и масла','Птица','Супы и соусы','Колбасы и мясные изделия','Сухие завтраки','Фрукты и соки','Свинина','Овощи','Орехи и семена','Говядина','Напитки','Рыба и морепродукты','Бобовые','Баранина и дичь','Выпечка','Сладости','Крупы и макароны','Фастфуд','Готовые блюда и гарниры','Снеки','Традиционные продукты','Ресторанные блюда','Брендированные продукты','Контрольные образцы','Алкогольные напитки'];
const nutrients={1008:['calories','KCAL'],1003:['protein','G'],1004:['fat','G'],1005:['carbs','G']};
function positiveId(raw){return /^\d+$/.test(raw)&&Number.isSafeInteger(Number(raw))&&Number(raw)>0&&Number(raw)<=2147483647?Number(raw):null;}
export async function buildCatalog(directory,translationPath){
 const load=name=>readFile(join(directory,name+'.csv'),'utf8');
 const [foods,amounts,definitions,categories,translations]=await Promise.all([load('food'),load('food_nutrient'),load('nutrient'),load('food_category'),translationPath?readFile(translationPath,'utf8'):Promise.resolve(null)]);
 const valid=new Map();
 for(const r of csvObjects(definitions,['id','name','unit_name']))if(nutrients[r.id]){
  const [key,unit]=nutrients[r.id];if(r.unit_name.trim().toUpperCase()!==unit)throw new Error('Unexpected unit for nutrient '+r.id);
  valid.set(r.id,key);
 }
 if(valid.size!==4)throw new Error('Expected SR Legacy nutrients 1008, 1003, 1004, 1005');
 const cats=new Map([...csvObjects(categories,['id','description'])].map(r=>[positiveId(r.id),r.description]));
 const names=new Map(translations?[...csvObjects(translations,['fdc_id','name_ru'])].filter(r=>r.name_ru.trim()).map(r=>[positiveId(r.fdc_id),r.name_ru.trim()]):[]);
 const products=new Map();
 for(const r of csvObjects(foods,['fdc_id','data_type','description','food_category_id'])){
  if(r.data_type!=='sr_legacy_food')continue;
  const fdcId=positiveId(r.fdc_id),categoryId=positiveId(r.food_category_id);
  if(!fdcId||!r.description.trim()||products.has(fdcId))throw new Error('Invalid or duplicate SR Legacy food ID: '+r.fdc_id);
  const originalName=r.description.trim(),name=names.get(fdcId)||originalName;
  const category=categoryNames[categoryId]&&cats.has(categoryId)?categoryNames[categoryId]:cats.get(categoryId)||null;
  const searchKey=norm([name,originalName,...aliases.filter(([pattern])=>pattern.test(originalName)).map(([,label])=>label)].join(' '));
  products.set(fdcId,{fdcId,name,originalName,categoryId,category,searchKey,calories:null,protein:null,fat:null,carbs:null,source:'USDA SR Legacy'});
 }
 const conflicts=new Set();let duplicates=0;
 for(const r of csvObjects(amounts,['fdc_id','nutrient_id','amount'])){
  const product=products.get(positiveId(r.fdc_id)),key=valid.get(r.nutrient_id);if(!product||!key||r.amount.trim()==='')continue;
  const n=Number(r.amount);if(!Number.isFinite(n)||n<0||n>(key==='calories'?1000:100))throw new Error('Invalid amount: '+r.fdc_id+' / '+r.nutrient_id);
  const id=product.fdcId+':'+key;if(conflicts.has(id))continue;
  if(product[key]!==null&&product[key]!==n){product[key]=null;conflicts.add(id);duplicates++;continue;}
  product[key]=n;
 }
 const rows=[...products.values()].filter(p=>[p.calories,p.protein,p.fat,p.carbs].some(n=>n!==null)&&p.categoryId!==27);
 if(!rows.length)throw new Error('No usable SR Legacy rows');
 return {rows,report:{foods:products.size,importable:rows.length,translated:rows.filter(p=>p.name!==p.originalName).length,complete:rows.filter(p=>[p.calories,p.protein,p.fat,p.carbs].every(n=>n!==null)).length,conflictingNutrients:duplicates}};
}
