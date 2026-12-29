type Nutrients={calories:number|null;protein:number|null;fat:number|null;carbs:number|null};
type Position=Nutrients&{name:string;grams:number};
type Reference=Position&{positions:Position[]|null};
const scale=(n:number|null,ratio:number)=>n===null?null:Math.round(n*ratio*1000)/1000;
export function scaledDish<T extends Reference>(d:T,grams:number):T{
  if(!Number.isFinite(grams)||grams<=0||!Number.isFinite(d.grams)||d.grams<=0)throw new Error('Некорректный вес порции');
  const ratio=grams/d.grams;
  return {...d,grams,calories:scale(d.calories,ratio),protein:scale(d.protein,ratio),fat:scale(d.fat,ratio),carbs:scale(d.carbs,ratio),positions:(d.positions||[]).map(p=>({...p,grams:scale(p.grams,ratio)!,calories:scale(p.calories,ratio),protein:scale(p.protein,ratio),fat:scale(p.fat,ratio),carbs:scale(p.carbs,ratio)}))};
}
