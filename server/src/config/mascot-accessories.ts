import type { MascotVariant } from './mascot-skins.js';

export type AccessoryCategory='hat'|'glasses'|'clothes'|'chain';
export type MascotAccessory={id:string;variant:MascotVariant;category:AccessoryCategory;level:number;name:string;description:string};
export const MASCOT_ACCESSORIES:readonly MascotAccessory[]=[
 {id:'p-cap',variant:'planner',category:'hat',level:1,name:'Фирменная бейсболка',description:'Лавандовая бейсболка с фирменным календарём и звездой.'},
 {id:'p-glasses',variant:'planner',category:'glasses',level:2,name:'Солнечные очки',description:'Дымчатые линзы и серебристая оправа.'},
 {id:'p-vest',variant:'planner',category:'clothes',level:3,name:'Лавандовое поло',description:'Фирменное поло с контрастным воротником и короткими рукавами.'},
 {id:'p-silver',variant:'planner',category:'chain',level:4,name:'Серебряная цепочка',description:'Серебряная цепочка вокруг корпуса с фирменным медальоном.'},
 {id:'p-gold',variant:'planner',category:'chain',level:7,name:'Золотой медальон',description:'Золотая цепочка вокруг корпуса с эмалевым фирменным медальоном.'},
 {id:'e-cap',variant:'economic',category:'hat',level:1,name:'Кепка для гольфа',description:'Изумрудный текстиль с золотой монограммой.'},
 {id:'e-glasses',variant:'economic',category:'glasses',level:2,name:'Золотые солнечные очки',description:'Тёмные линзы в золотой оправе.'},
 {id:'e-polo',variant:'economic',category:'clothes',level:3,name:'Изумрудное поло',description:'Контрастный воротник и короткие рукава.'},
 {id:'e-silver',variant:'economic',category:'chain',level:4,name:'Серебряная монета',description:'Серебряная цепочка с круглым медальоном ₽.'},
 {id:'e-gold',variant:'economic',category:'chain',level:7,name:'Золотая цепь',description:'Крупные золотые звенья и круглый медальон ₽.'},
];
export function accessorySelection(variant:MascotVariant,ids:unknown,completed:ReadonlySet<number>,strict=false):string[]{
 if(!Array.isArray(ids)||ids.length>4){if(strict)throw new TypeError('Некорректный комплект аксессуаров.');return [];}
 const chosen=new Set<AccessoryCategory>(),result:string[]=[];
 for(const id of ids){
  const accessory=MASCOT_ACCESSORIES.find(a=>a.variant===variant&&a.id===id);
  if(!accessory||!completed.has(accessory.level)||chosen.has(accessory.category)){
   if(strict)throw new TypeError('Аксессуар недоступен или категория уже занята.');continue;
  }
  chosen.add(accessory.category);result.push(accessory.id);
 }
 return result.sort();
}
