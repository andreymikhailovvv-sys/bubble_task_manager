import test from 'node:test';
import assert from 'node:assert/strict';
import {achievementChanges,completedAchievementLevel,type AchievementProgress} from './achievementChanges';
const baseline:AchievementProgress={level:1,activatedAt:'2026-12-01T00:00:00Z',tasks:2,subtasks:9,habitStreak:4};
test('achievement progress never celebrates the initial snapshot or the same progress again',()=>{
 assert.deepEqual(achievementChanges(null,baseline),[]);
 assert.deepEqual(achievementChanges(baseline,baseline),[]);
 assert.deepEqual(achievementChanges(baseline,{...baseline,level:2,tasks:5}),[]);
 assert.deepEqual(achievementChanges(baseline,{...baseline,activatedAt:'2026-12-02T00:00:00Z',tasks:5}),[]);
});
test('partial and completed achievements use actual bounded server deltas',()=>{
 const changes=achievementChanges(baseline,{...baseline,tasks:3,subtasks:15,habitStreak:3});
 assert.deepEqual(changes.map(({before,after,total})=>({before,after,total})),[{before:2,after:3,total:5},{before:9,after:10,total:10}]);
});

test('level transition celebrates completed previous level rather than comparing unrelated goals',()=>{
 const next:AchievementProgress={...baseline,level:2,activatedAt:'2026-12-02T00:00:00Z',items:[{key:'notes',title:'Создать 5 заметок',target:5,value:0}],previousCompleted:{level:1,items:[{key:'tasks',title:'Выполнить 5 задач',target:5,value:5},{key:'subtasks',title:'Выполнить 10 подзадач',target:10,value:10},{key:'habitStreak',title:'Серия привычки',target:10,value:10}]}};
 assert.deepEqual(achievementChanges(baseline,next).map(c=>c.after),[5,10,10]);
 assert.deepEqual(achievementChanges(next,next),[]);
});

test('level completion fires once, including final level, never on initial load',()=>{
 const items=['a','b','c'].map(key=>({key,title:key,target:1,value:1}));
 const old={...baseline,level:9,items:items.map(i=>({...i,value:0}))};
 const next={...baseline,level:10,previousCompleted:{level:9,title:'Повелитель времени',items}};
 assert.equal(completedAchievementLevel(old,next)?.level,9);
 assert.equal(completedAchievementLevel(null,next),null);
 assert.equal(completedAchievementLevel(next,next),null);
 const final={...next,items,finished:true,levelTitle:'Легенда продуктивности'};
 assert.equal(completedAchievementLevel(next,final)?.level,10);
 assert.equal(completedAchievementLevel(final,final),null);
});

 test('completed level carries the rewards of that level rather than the next one',()=>{
 const items=['a','b','c'].map(key=>({key,title:key,target:1,value:1}));
 const reward={id:'earned',variant:'planner' as const,kind:'accessory' as const,name:'Награда'};
 const next:AchievementProgress={...baseline,level:2,previousCompleted:{level:1,items},levels:[{level:1,title:'Первый',status:'completed',items,rewards:[reward]},{level:2,title:'Второй',status:'active',items:[],rewards:[{...reward,id:'later'}]}]};
 assert.deepEqual(completedAchievementLevel(baseline,next)?.rewards,[reward]);
 });
