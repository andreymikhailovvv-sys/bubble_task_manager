import {BookOpen,BriefcaseBusiness,Dumbbell,Flag,GraduationCap,Heart,House,PiggyBank,Plane,Rocket,Target,Trophy} from 'lucide-react';

export const GOAL_ICON_OPTIONS=[
 {name:'target',label:'Цель',Icon:Target},
 {name:'flag',label:'Флаг',Icon:Flag},
 {name:'trophy',label:'Кубок',Icon:Trophy},
 {name:'graduation-cap',label:'Обучение',Icon:GraduationCap},
 {name:'dumbbell',label:'Спорт',Icon:Dumbbell},
 {name:'briefcase-business',label:'Работа',Icon:BriefcaseBusiness},
 {name:'piggy-bank',label:'Финансы',Icon:PiggyBank},
 {name:'heart',label:'Здоровье',Icon:Heart},
 {name:'plane',label:'Путешествие',Icon:Plane},
 {name:'book-open',label:'Чтение',Icon:BookOpen},
 {name:'house',label:'Дом',Icon:House},
 {name:'rocket',label:'Развитие',Icon:Rocket}
] as const;
export function GoalIcon({name,size=23}:{name?:string|null;size?:number}){
 const entry=GOAL_ICON_OPTIONS.find(item=>item.name===name);
 const Icon=entry?.Icon??Target;
 return <Icon size={size}/>;
}
