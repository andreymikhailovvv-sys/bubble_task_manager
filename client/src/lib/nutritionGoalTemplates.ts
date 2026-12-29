// Estimated starting targets for healthy adults; not a medical diet.
export type NutritionTemplate='maintain'|'loss'|'gain';
export type NutritionTemplateInput={sex:'male'|'female';age:number;height:number;weight:number;activity:1.4|1.6|1.8|2;eligible:boolean;strengthTraining:boolean};
export const nutritionTemplateInfo={
 maintain:{name:'Здоровое питание',description:'Поддержание веса и сбалансированный рацион'},
 loss:{name:'Снижение веса',description:'Умеренный дефицит энергии'},
 gain:{name:'Набор мышечной массы',description:'Небольшой профицит и силовые тренировки'}
} as const;
export type NutritionTemplateResult={calories:number;waterMl:number;protein:number;fat:number;carbs:number;maintenance:number;ratios:{protein:number;fat:number;carbs:number}};
const round=Math.round;
export function calculateNutritionTemplate(template:NutritionTemplate,input:NutritionTemplateInput):NutritionTemplateResult{
 const {sex,age,height,weight,activity,eligible,strengthTraining}=input;
 if(!['maintain','loss','gain'].includes(template)||!['male','female'].includes(sex)||!Number.isInteger(age)||age<19||age>78||!Number.isFinite(height)||height<120||height>230||!Number.isFinite(weight)||weight<35||weight>250||![1.4,1.6,1.8,2].includes(activity))throw new Error('Проверьте данные: расчёт доступен взрослым 19–78 лет в пределах указанного диапазона.');
 if(!eligible)throw new Error('Подтвердите, что вам подходит общий расчёт для здоровых взрослых.');
 const bmi=weight/(height/100)**2;
 if(bmi<18.5||bmi>=40)throw new Error('Для этих параметров лучше определить цели вместе со специалистом.');
 if(template==='loss'&&bmi<25)throw new Error('Шаблон снижения веса предназначен для взрослых с ИМТ от 25. При нормальном весе выберите поддержание или обсудите цель со специалистом.');
 if(template==='gain'&&!strengthTraining)throw new Error('Набор мышечной массы предполагает регулярные силовые тренировки.');
 // Mifflin–St Jeor: PMID 2305711; EFSA PAL factors.
 const resting=10*weight+6.25*height-5*age+(sex==='male'?5:-161);
 const maintenance=round(resting*activity);
 // Conservative application defaults, not fixed official prescriptions.
 const energy=template==='loss'?maintenance-Math.min(500,maintenance*.15):template==='gain'?maintenance*1.05:maintenance;
 const calories=round(energy/10)*10;
 if(calories<Math.max(resting,sex==='male'?1500:1200)||calories>6000)throw new Error('Расчёт вне безопасного диапазона этого шаблона. Нужна индивидуальная оценка специалиста.');
 // NASEM AMDR: P 10–35%, F 20–35%, C 45–65%. Protein for gain:
 // ISSN 1.4–2.0 g/kg/day, choose 1.6; baseline >=0.8 g/kg.
 const minProtein=template==='gain'?1.6*weight:.8*weight;
 const desiredProtein=template==='gain'?Math.max(minProtein,calories*.1/4):Math.max(minProtein,calories*(template==='loss'?.25:.2)/4);
 const protein=Math.ceil(desiredProtein);
 // For gain let fat adapt so remaining carbohydrate stays within AMDR.
 const fatShare=Math.max(.2,Math.min(.3,.55-protein*4/calories));
 const fat=Math.round(calories*fatShare/9);
 const carbs=Math.round((calories-protein*4-fat*9)/4);
 const ratios={protein:protein*4/calories*100,fat:fat*9/calories*100,carbs:carbs*4/calories*100};
 if(ratios.protein<9.5||ratios.protein>35.5||ratios.fat<19.5||ratios.fat>35.5||ratios.carbs<44.5||ratios.carbs>65.5||carbs<130||(template==='gain'&&protein/weight>2.05))throw new Error('Не удалось подобрать сбалансированное соотношение БЖУ. Обсудите индивидуальные цели со специалистом.');
 // NASEM total water 2.7/3.7 L; ~80% from all beverages (not plain water alone).
 const waterMl=sex==='male'?3000:2200;
 return {calories,waterMl,protein,fat,carbs,maintenance,ratios};
}
