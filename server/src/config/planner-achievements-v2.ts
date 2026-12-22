import type {EfficiencyBucketKey} from '../services/efficiency-rating.service.js';

export type AchievementMetricV2='workspaceEntry'|'firstTask'|'firstHabit'|'tasks'|'subtasks'|'habitStreak'|'notes'|'goalCreated'|'aiTaskCreated'|'focusMinutes'|'rating'|'goalProgress'|'ratingStreak'|'strikeStreak';
export type AchievementDefinitionV2={key:AchievementMetricV2;title:string;target:number;bonus:number;bucket:EfficiencyBucketKey;help?:string};
export type AchievementLevelV2={level:number;title:string;items:readonly AchievementDefinitionV2[]};
const item=(key:AchievementMetricV2,title:string,target:number,bonus:number,bucket:EfficiencyBucketKey='task',help?:string):AchievementDefinitionV2=>({key,title,target,bonus,bucket,...(help?{help}:{})});
const tasks=(n:number,b:number)=>item('tasks','Выполнить '+n+(n===3?' задачи':' задач'),n,b);
const subtasks=(n:number,b:number)=>item('subtasks','Выполнить '+n+' подзадач',n,b);
const notes=(n:number,b:number)=>item('notes','Создать '+n+(n===3?' заметки':' заметок'),n,b);
const habit=(n:number,b:number)=>item('habitStreak','Серия привычки: '+n+(n>=2&&n<=4?' дня':' дней')+' по расписанию',n,b,'habit');
const rating=(n:number,b:number)=>item('rating','Достичь рейтинга эффективности '+n+'%',n,b);
const strike=(n:number,b:number)=>item('strikeStreak','Удерживать ударный режим '+n+(n===3?' дня':' дней'),n,b,'task','Достигните рейтинга 85% хотя бы один раз в каждый календарный день. Уже засчитанный день не сгорает при снижении рейтинга.');
const focus=(n:number,b:number)=>item('focusMinutes','Провести в режиме фокуса '+n+' минут',n,b,'focus','Откройте задачу, включите режим фокуса, выберите длительность и запустите таймер. Паузы не учитываются.');
const goal=(n:number,b:number)=>item('goalProgress','Выполнить цель на '+n+'%',n,b);
export const ACHIEVEMENT_LEVELS_V2:readonly AchievementLevelV2[]=[
 {level:1,title:'Новобранец',items:[item('workspaceEntry','Зайти в Планировыч AI',1,3),item('firstTask','Создать первую задачу',1,4),item('firstHabit','Создать первую привычку',1,5,'habit')]},
 {level:2,title:'Укротитель задач',items:[tasks(3,3),subtasks(5,4),habit(2,5)]},
 {level:3,title:'Знаток дедлайнов',items:[tasks(5,4),notes(3,5),item('goalCreated','Создать 1 цель',1,6)]},
 {level:4,title:'Мастер концентрации',items:[item('aiTaskCreated','Создать задачу через ИИ',1,5,'ai'),focus(15,6),habit(3,7)]},
 {level:5,title:'Хранитель порядка',items:[notes(10,6),rating(60,7),habit(5,8)]},
 {level:6,title:'Виртуоз продуктивности',items:[rating(80,7),tasks(10,8),item('goalCreated','Создать цель',1,9)]},
 {level:7,title:'Архитектор успеха',items:[habit(7,9),goal(1,10),rating(100,11)]},
 {level:8,title:'Гроссмейстер эффективности',items:[strike(3,11),focus(30,12),subtasks(30,13)]},
 {level:9,title:'Повелитель времени',items:[goal(2,13),tasks(15,14),strike(5,15)]},
 {level:10,title:'Легенда продуктивности',items:[tasks(30,15),habit(14,16),strike(7,17)]}
];
