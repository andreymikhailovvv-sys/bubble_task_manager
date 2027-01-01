import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calculateNutritionTemplate} from '../src/lib/nutritionGoalTemplates';
import {scaledDish} from '../src/lib/nutritionPortions';
import {nutritionGoalTransitions,claimNutritionGoalNotice,type NutritionGoalObservation} from '../src/lib/nutritionGoalNotices';
const read=(path:string)=>readFileSync(new URL(path,import.meta.url),'utf8');
test('isolated nutrition entry and beta-only module label',()=>{
  assert.match(read('../nutrition.html'),/src="\/src\/nutrition-main.tsx"/);
  assert.match(read('../src/components/ModuleRail.tsx'),/module-rail-nutrition[\s\S]*?module-beta/);
  assert.match(read('../src/components/PlannerNavigation.tsx'),/href="\/nutrition"/);
  assert.match(read('../src/NutritionApp.tsx'),/ModuleRail active="nutrition"/);
  assert.doesNotMatch(read('../src/NutritionApp.tsx'),/askEconomicStream|ai-chat|setInterval/);
});
test('manual diary has neutral base, sidebar, missing nutrient state and real API calls',()=>{
  const app=read('../src/NutritionApp.tsx'),css=read('../src/NutritionApp.css');
  assert.match(app,/fetch\('\/api\/nutrition'/);assert.match(app,/nu-sidebar/);assert.match(app,/data\.missing\.calories/);
  assert.match(app,/connectWorkspaceChanges/);assert.match(css,/--nu-bg:#171719/);assert.match(css,/--nu-bg:#eef2f7/);
});

test('shared Planner chat, proposal chip and neutral expanded layout',()=>{
  const app=read('../src/NutritionApp.tsx'),css=read('../src/NutritionApp.css'),chat=read('../src/TestPageChat.tsx');
  assert.match(app,/<TestPageChat[\s\S]*nutritionDay=\{day\}/);
  assert.match(app,/nu-primary nu-water-add/);
  assert.match(app,/scaledDish/);
  assert.match(app,/Добавить позицию/);
  assert.match(css,/\.nutrition-root \.nu-card\{background:var\(--nu-panel\)/);
  assert.match(chat,/nutrition-web-chat/);
  assert.match(chat,/NutritionProposalCard/);
  assert.match(read('../src/App.tsx'),/NutritionProposalCard/);
});

test('manual portion changes preserve the original dish and scale each component',()=>{
 const d={id:'dish',name:'Овсяная каша с молоком',grams:300,calories:null,protein:6,fat:4,carbs:16,positions:[]};
 assert.deepEqual(scaledDish(d,450),{...d,grams:450,protein:9,fat:6,carbs:24});
 assert.equal(d.grams,300);assert.equal(scaledDish(d,150).protein,3);
 const multi={...d,positions:[{name:'Овсянка',grams:100,calories:100,protein:6,fat:2,carbs:16},{name:'Молоко',grams:200,calories:80,protein:null,fat:2,carbs:8}]};
 const scaled=scaledDish(multi,450);assert.equal(scaled.positions[0].grams,150);assert.equal(scaled.positions[1].grams,300);assert.equal(scaled.positions[1].protein,null);
});

test('overview uses an isolated neutral canvas, hero, two daily metrics then macros; dates stay in diary',()=>{
 const app=read('../src/NutritionApp.tsx'),css=read('../src/NutritionApp.css');
 assert.match(app,/section==='overview'&&<section className="nu-hero"/);
 assert.match(app,/section==='diary'&&<div className="nu-date"/);
 assert.match(app,/nu-daily-grid[\s\S]*?nu-energy[\s\S]*?nu-water[\s\S]*?nu-macros/);
 assert.match(css,/body:has\(\.nutrition-root\[data-theme="dark"\]\)\{background:#171719!important;background-image:none!important/);
 assert.match(app,/window.confirm\('Удалить эту запись из дневника питания\?'\)/);
 assert.doesNotMatch(app,/confirmDelete|setConfirmDelete/);
});

test('rounded calorie arc and goal/photo controls use existing nutrition chat',()=>{
 const app=read('../src/NutritionApp.tsx'),chat=read('../src/TestPageChat.tsx'),card=read('../src/components/NutritionProposalCard.tsx');
 assert.match(app,/className="nu-ring-value"[\s\S]*?strokeLinecap="round"/);
 assert.match(chat,/Распознай еду на фото и предложи запись/);
 assert.match(card,/function NutritionGoalCard/);
 assert.match(card,/Вернуть прежние цели/);
});

test('nutrition canvas explicitly overrides global main background and header has theme/limit controls',()=>{
 const app=read('../src/NutritionApp.tsx'),css=read('../src/NutritionApp.css');
 assert.match(css,/body\[data-theme\] \.nutrition-root main\.nu-main[\s\S]*?background:transparent!important/);
 assert.match(app,/href="\/\?enter=1&openCredits=1"/);
 const planner=read('../src/TestPage.tsx');
 assert.match(planner,/params\.get\('openCredits'\)!=='1'/);
 assert.match(planner,/params\.delete\('openCredits'\)[\s\S]*?void openCredits\(\)/);
 assert.match(app,/onClick=\{switchTheme\}/);
 assert.doesNotMatch(app,/nu-primary nu-add/);
 assert.match(app,/nu-water nu-metric-interactive[\s\S]*?nu-big[\s\S]*?nu-water-footer[\s\S]*?<Progress[\s\S]*?nu-water-add/);
 assert.match(read('../src/components/ModuleRail.tsx'),/module-beta">Бета/);
});

test('all five overview cards open details and applied chips open the saved entry',()=>{
 const app=read('../src/NutritionApp.tsx'),card=read('../src/components/NutritionProposalCard.tsx');
 assert.match(app,/metricCard\('calories'\)/);assert.match(app,/metricCard\('waterMl'\)/);assert.match(app,/metricCard\(key\)/);
 assert.match(app,/function MetricDetail/);assert.match(app,/Доля в известном дневном итоге/);
 assert.match(card,/function NutritionAutoApply/);assert.match(card,/openNutritionEntry\(item.entryId!/);
});

test('daily calorie and water cards share numeric row and water footer expands the track',()=>{
 const css=read('../src/NutritionApp.css');
 assert.match(css,/grid-template-rows:24px minmax\(43px,1fr\) minmax\(34px,auto\)/);
 assert.match(css,/nu-energy>\.nu-big\{grid-column:1;grid-row:2\}/);
 assert.match(css,/nu-water>\.nu-big\{grid-row:2\}/);
 assert.match(css,/nu-water-footer>\.nu-progress\{flex:1 1 0;min-width:0;width:auto;max-width:none/);
 assert.match(css,/nu-water-footer>\.nu-water-add\{flex:0 0 auto/);
});

test('nutrition goal celebrations only on actual same-day crossing; separate notices and deduplication',()=>{
 const before:NutritionGoalObservation={userId:'a',day:'2026-12-29',goals:{calories:2000,waterMl:1500},total:{calories:1900,waterMl:1400}};
 const after={...before,total:{calories:2100,waterMl:1500}};
 const notices=nutritionGoalTransitions(before,after);
 assert.deepEqual(notices.map(n=>n.metric),['calories','waterMl']);
 assert.equal(nutritionGoalTransitions(null,after).length,0);
 assert.equal(nutritionGoalTransitions(after,after).length,0);
 assert.equal(nutritionGoalTransitions(after,before).length,0);
 assert.equal(nutritionGoalTransitions(before,{...after,day:'2026-12-30'}).length,0);
 assert.equal(nutritionGoalTransitions(before,{...after,userId:'b'}).length,0);
 assert.equal(nutritionGoalTransitions(before,{...before,goals:{calories:1800,waterMl:1000}}).length,0);
 assert.equal(nutritionGoalTransitions({...before,goals:{calories:null,waterMl:null}},after).length,0);
 const map=new Map<string,string>(),storage={getItem:(key:string)=>map.get(key)??null,setItem:(key:string,value:string)=>{map.set(key,value);}};
 const seen=new Set<string>();
 assert.equal(claimNutritionGoalNotice('a',notices[0],seen,storage),true);
 assert.equal(claimNutritionGoalNotice('a',notices[0],seen,storage),false);
 assert.equal(claimNutritionGoalNotice('a',notices[0],new Set(),storage),false);
 assert.equal(claimNutritionGoalNotice('a',notices[1],seen,storage),true);
 assert.equal(claimNutritionGoalNotice('b',notices[0],seen,storage),true);
});
test('nutrition goal notices reuse the central dialog and have rose accents',()=>{
 const central=read('../src/components/RatingCentralNotices.tsx'),css=read('../src/components/RatingCentralNotices.css');
 assert.match(read('../src/nutrition-main.tsx'),/<RatingCentralNotices nutritionOnly\/>/);
 assert.match(read('../src/NutritionApp.tsx'),/btm:central-nutrition-goal/);
 assert.match(central,/kind==='nutrition-goal'/);
 assert.match(central,/if\(nutritionOnly\)return/);
 assert.match(css,/\.central-nutrition-notice\{--cn-accent:#ac3267/);
});

test('USDA catalog picker is available in manual editor and positions; reference recalculates on weight changes',()=>{
 const app=read('../src/NutritionApp.tsx');
 assert.match(app,/function CatalogPicker/);
 assert.match(app,/\/catalog\?q=/);
 assert.match(app,/onChoose=\{chooseCatalog\}/);
 assert.match(app,/Введите блюдо или продукт/);assert.match(app,/onChooseDish=/);assert.match(app,/Star size=\{15\}/);
 assert.match(app,/choosePositionCatalog\(i,product\)/);
 assert.match(app,/catalogFdcId:positions.length\?undefined:reference\?\.catalogFdcId/);
 assert.match(app,/scaledDish\(p.catalog,grams\)/);
});

test('catalog displays total and loads remaining pages with the Russian name as primary',()=>{
 const app=read('../src/NutritionApp.tsx');
 assert.match(app,/matches\.total\.toLocaleString/);
 assert.match(app,/matches\.nextOffset/);
 assert.match(app,/Показать ещё/);
 assert.match(app,/title=\{product.originalName\}/);
});

test('goal templates use a conservative estimated energy balance, macros and beverage targets',()=>{
 const input={sex:'male' as const,age:35,height:180,weight:85,activity:1.6 as const,eligible:true,strengthTraining:true};
 const maintain=calculateNutritionTemplate('maintain',input),loss=calculateNutritionTemplate('loss',input),gain=calculateNutritionTemplate('gain',input);
 assert.equal(maintain.maintenance,2888);assert.equal(maintain.calories,2890);
 assert.equal(loss.calories,2450);assert.equal(gain.calories,3030);
 assert.equal(maintain.waterMl,3000);assert.equal(loss.waterMl,maintain.waterMl);assert.equal(gain.protein,136);
 for(const result of [maintain,loss,gain]){
  assert.ok(Math.abs(result.calories-(4*result.protein+9*result.fat+4*result.carbs))<=2);
  assert.ok(result.ratios.protein>=9.5&&result.ratios.protein<=35.5);assert.ok(result.ratios.fat>=19.5&&result.ratios.fat<=35.5);assert.ok(result.ratios.carbs>=44.5&&result.ratios.carbs<=65.5);
 }
 assert.equal(calculateNutritionTemplate('maintain',{...input,sex:'female'}).waterMl,2200);
 assert.throws(()=>calculateNutritionTemplate('loss',{...input,weight:65}),/ИМТ/);
 assert.throws(()=>calculateNutritionTemplate('gain',{...input,strengthTraining:false}),/силовые/);
 assert.throws(()=>calculateNutritionTemplate('maintain',{...input,eligible:false}),/Подтвердите/);
 assert.throws(()=>calculateNutritionTemplate('maintain',{...input,age:17}),/19–78/);
});
test('goal layout groups calories with water and the three macros; templates require explicit apply then save',()=>{
 const app=read('../src/NutritionApp.tsx');
 assert.match(app,/nu-goal-energy-fields[\s\S]*?field\('calories'[\s\S]*?field\('waterMl'/);
 assert.match(app,/nu-goal-macro-fields[\s\S]*?field\('protein'[\s\S]*?field\('fat'[\s\S]*?field\('carbs'/);
 assert.match(app,/function GoalTemplateForm/);
 assert.match(app,/Применить/);
 assert.match(read('../src/NutritionApp.css'),/nu-goal-macro-fields\{display:grid;grid-template-columns:repeat\(3/);
});
test('nutrition chat uses the Planner history selector without unbounded smart context',()=>{
 const service=read('../../server/src/services/ai-assistant.service.ts');
 assert.match(service,/if\(nutritionOnly\)\{[\s\S]*?resolveTaskChatActiveHistoryLimits/);
 assert.match(service,/history=selected\.historyBudgetExceededBySingleMessage\?\[\]:selected\.messages/);
 assert.match(service,/if \(!quick && !nutritionOnly && process.env.AI_CHAT_SMART_CONTEXT_ENABLED/);
});

test('catalog overlay stays in the dialog top layer and uses available height rather than an inline 230px list',()=>{
 const app=read('../src/NutritionApp.tsx'),css=read('../src/NutritionApp.css');
 assert.match(app,/createPortal\(<div ref=\{popupRef\} className="nu-catalog-results nu-catalog-overlay"/);
 assert.match(app,/popup\.showPopover\(\)/);assert.match(app,/dialog\.getBoundingClientRect/);
 assert.match(css,/nu-catalog-overlay\{position:fixed/);assert.doesNotMatch(css,/nu-catalog-results\{[^}]*max-height:230px/);
});
test('form dialogs share the NotesEditor pointer-press guard across web entrypoints',()=>{
 const app=read('../src/NutritionApp.tsx'),guard=read('../src/lib/formBackdropGuard.ts');
 assert.match(app,/backdropPressRef\.current=e\.target===e\.currentTarget&&e\.button===0/);
 assert.match(app,/const dismiss=backdropPressRef\.current&&e\.target===e\.currentTarget/);
 assert.match(guard,/pressedInside\.has\(event\.target\)/);
 for(const entry of ['main','economic-main','nutrition-main','work-entry'])assert.match(read('../src/'+entry+'.tsx'),/installFormBackdropGuard\(\)/);
 assert.match(read('../../BRANDBOOK.md'),/Защита окон с полями ввода от случайного закрытия/);
});
test('water proposals render their own reversible card and progress reads are restricted to nutrition chat',()=>{
 const card=read('../src/components/NutritionProposalCard.tsx'),tools=read('../../server/src/services/ai-chat-tools.service.ts'),assistant=read('../../server/src/services/ai-assistant.service.ts');
 assert.match(card,/isWater\(initial\)\?<NutritionWaterCard/);
 assert.match(card,/Вода записана/);assert.match(card,/openNutritionEntry\(item\.entryId!/);
 assert.match(tools,/name==='propose_nutrition_water'\?prepareNutritionWater/);
 assert.match(tools,/!nutritionOnly&&\(name==='read_nutrition_goals'\|\|name==='propose_nutrition_goals'\|\|name==='read_nutrition_progress'\)/);
 assert.match(tools,/readNutritionProgress\(input\.userId,args\.day\?\?input\.nutritionDay/);
 assert.match(assistant,/nutritionEnabled,nutritionOnly,nutritionDay:input\.nutritionDay/);
});

test('nutrition diary and calendar use scoped record styling, day rings and compact overflow',()=>{
 const app=read('../src/NutritionApp.tsx'),css=read('../src/NutritionApp.css'),calendar=read('../src/components/NutritionCalendar.tsx'),ring=read('../src/components/NutritionGoalRing.tsx');
 assert.match(app,/nu-diary-progress-button/);assert.match(app,/setMetricDetail\(metric\)/);
 assert.match(app,/nu-entry nu-record-card/);assert.match(app,/nu-saved-row nu-record-card/);
 assert.match(css,/--nu-record-bg:#fff/);assert.match(css,/--nu-record-bg:linear-gradient/);
 assert.match(calendar,/MONTH_LIMIT=3/);assert.match(calendar,/rows\.slice\(0,limit\)/);assert.match(calendar,/nu-calendar-modes/);assert.match(calendar,/current\.totals\[day\]/);
 assert.match(ring,/ratio!==null&&ratio>=1/);assert.match(css,/\.nu-calendar-food\{height:24px/);
});

test('meal planning uses existing entry editor and manual system notification chips',()=>{
 const app=read('../src/NutritionApp.tsx'),calendar=read('../src/components/NutritionCalendar.tsx'),css=read('../src/NutritionApp.css'),reminder=read('../src/components/NutritionMealReminder.tsx'),card=read('../src/components/NutritionProposalCard.tsx');
 assert.match(calendar,/nu-calendar-day-plus/);assert.match(calendar,/Запланировать еду/);assert.match(calendar,/menu.day<currentDay/);
 assert.match(app,/planned,name:values.name/);assert.match(app,/actual=items.filter\(e=>!e.plannedAt\)/);assert.match(app,/NutritionMealReminders/);
 assert.match(css,/data-planned=true/);assert.match(css,/border:1px dashed/);assert.match(reminder,/NutritionProposalCard/);assert.match(card,/!payload.planned&&!payload.planEntryId/);
});

test('native nutrition is a real Compose workspace with shared owner APIs and guarded native chat',()=>{
 const root='../../android-app/app/src/main/java/ru/planirovych/app/';
 const home=read(root+'feature/home/HomeScreen.kt'),workspace=read(root+'feature/home/ModernWorkspace.kt');
 const page=read(root+'feature/home/NativeNutritionPage.kt'),editor=read(root+'feature/home/NativeNutritionEditor.kt'),calendar=read(root+'feature/home/NativeNutritionCalendar.kt'),data=read(root+'feature/home/NativeNutritionData.kt'),api=read(root+'core/network/PlanirovychApi.kt');
 const controller=read('../../server/src/controllers/ai.controller.ts'),assistant=read('../../server/src/services/ai-assistant.service.ts');
 assert.match(home,/pageCount=\{7\}/);assert.match(home,/Triple\("Рационыч",Icons\.Default\.Restaurant/);assert.match(home,/getString\(navKey,"0,1,2,3"\)/);
 assert.match(workspace,/6 -> NativeNutritionPage/);assert.match(workspace,/workspaceRevision=state\.workspaceRevision/);
 assert.match(page,/EcoPanel\(colors/);assert.match(page,/dashboardCardShadow/);assert.match(page,/api\.nutritionDay/);assert.match(page,/readNutritionModuleStream\(api/);assert.match(page,/api\.nutritionProposalAction/);
 assert.match(page,/ActivityResultContracts\.GetContent/);assert.match(editor,/ModalBottomSheet/);assert.match(editor,/api\.nutritionCatalog/);assert.match(editor,/Нельзя запланировать еду в прошлом/);
 assert.match(calendar,/repeat\(6\)/);assert.match(calendar,/repeat\(7\)/);assert.match(calendar,/records\.take\(3\)/);assert.match(calendar,/NuRing/);assert.match(data,/"month"->42/);
 assert.doesNotMatch(page+editor+calendar,/android\.webkit|AndroidView\(|WebView\(/);
 assert.match(api,/@Headers\("Sec-Fetch-Site: same-origin"\)\s*@POST\("api\/nutrition\/entries"\)/);
 assert.match(controller,/req\.body\?\.clientSurface!=='web'&&req\.body\?\.clientSurface!=='android'/);
 assert.match(controller,/nutritionRequested&&[\s\S]*?req\.body\?\.androidDevice!=null[\s\S]*?telegramChatRequestIsSameOrigin/);
 assert.match(assistant,/input\.clientSurface==='web'\|\|input\.clientSurface==='android'/);
});

test('native module polish reuses the Planner chat and keeps nutrition proposals in the general conversation',()=>{
 const root='../../android-app/app/src/main/java/ru/planirovych/app/';
 const home=read(root+'feature/home/HomeScreen.kt'),page=read(root+'feature/home/NativeNutritionPage.kt'),editor=read(root+'feature/home/NativeNutritionEditor.kt'),calendar=read(root+'feature/home/NativeNutritionCalendar.kt');
 const chat=read(root+'feature/home/NativeModuleChat.kt'),bubble=read(root+'feature/home/NativeTaskAiChat.kt'),chip=read(root+'feature/home/NativeNutritionAiProposalCard.kt'),model=read(root+'data/model/GeneralAiModels.kt'),vm=read(root+'feature/home/HomeViewModel.kt'),repo=read(root+'data/repository/WorkspaceRepository.kt');
 const controller=read('../../server/src/controllers/ai.controller.ts'),assistant=read('../../server/src/services/ai-assistant.service.ts'),tools=read('../../server/src/services/ai-chat-tools.service.ts');
 assert.match(home,/getString\(navKey,"0,1,2,3"\)/);assert.match(home,/stored==listOf\(0,1,2,3,6\)/);assert.match(home,/visibleTabs\.size<=5/);assert.match(home,/label=tabLabel/);
 assert.match(home,/Настройки → Нижняя панель → Добавить Рационыч → Готово/);
 assert.match(editor,/Text\(label,color=colors.muted,fontSize=11.sp/);assert.doesNotMatch(editor,/label=\{Text\(label/);
 assert.match(editor,/positions=positions\+nuPosition\(\);searchTarget=-2/);assert.match(editor,/searchTarget==-1&&query.trim\(\).length>=2/);
 assert.match(editor,/searchTarget==index&&query.trim\(\).length>=2/);assert.match(editor,/Мои блюда[\s\S]*?Каталог продуктов/);
 assert.doesNotMatch(editor,/AlertDialog\(onDismissRequest=\{searchTarget/);
 assert.match(editor,/shape=RoundedCornerShape\(50\)/);assert.match(calendar,/if\(large\)94.dp/);assert.match(page,/NuRing\(value,goal,color,colors,large=true\)/);
 assert.match(page,/TaskChatBubble\(message,c,context/);assert.match(page,/NativeModuleComposer/);assert.match(page,/uncheckedThumbColor=/);
 assert.match(chat,/NativeAiComposerBar/);assert.match(chat,/TaskChatBubble\(message,c,context/);assert.match(chat,/api\.economicAskStream/);
 assert.match(bubble,/message\.nutritionProposals\?\.forEach/);assert.match(bubble,/NativeNutritionAiProposalCard/);assert.match(chip,/api\.nutritionProposalAction/);assert.match(chip,/expectedUpdatedAt/);
 assert.match(model,/nutritionProposals=item\["nutritionProposals"\]/);assert.match(vm,/"economicProposals","nutritionProposals"/);
 assert.match(repo,/put\("clientSurface",if\(telegramRead==null\)"android" else "miniapp"\)/);
 assert.match(controller,/req\.body\?\.clientSurface==='android'&&!telegramContinuation&&telegramChatRequestIsSameOrigin/);
 assert.match(assistant,/input\.clientSurface==='android'\|\|nutritionOnly/);
 assert.match(tools,/if\(isNutritionTool\(name\)\)\{\s*if\(input\.device\?\.privateRead\)/);
 assert.match(tools,/nutritionAutoApply=!input\.device\?\.privateRead/);
});

test('native module chats use pull refresh, overlaid composer, attachment tiles and real progress streams',()=>{
 const root='../../android-app/app/src/main/java/ru/planirovych/app/';
 const page=read(root+'feature/home/NativeNutritionPage.kt'),economic=read(root+'feature/home/NativeEconomicCompose.kt'),chat=read(root+'feature/home/NativeModuleChat.kt'),calendar=read(root+'feature/home/NativeNutritionCalendar.kt'),api=read(root+'core/network/PlanirovychApi.kt');
 assert.doesNotMatch(page,/Icons.Default.Refresh/);assert.doesNotMatch(economic,/Обновить финансовый обзор/);assert.doesNotMatch(chat,/Icons.Default.Refresh/);
 assert.doesNotMatch(page,/Планы питания и напоминания всегда подтверждаются вручную/);
 assert.match(page,/dayCompletedRevision==revision/);assert.match(page,/calendarCompletedRevision==revision/);
 assert.match(economic,/snapshotCompletedRevision==revision/);assert.match(economic,/operationsCompletedRevision==revision/);
 assert.match(chat,/PullToRefreshBox\(isRefreshing=refreshing/);assert.match(chat,/Modifier.align\(Alignment.BottomCenter\)/);assert.match(chat,/onSizeChanged\{composerHeightPx=it.height\}/);
 assert.match(page,/NativeAiAttachmentTiles\(listOfNotNull\(photo\)/);assert.match(chat,/NativeAiAttachmentTiles\(files,c\)/);
 assert.match(page,/pendingMessage=TaskAiChatMessage/);assert.match(chat,/pendingMessage=TaskAiChatMessage/);
 assert.match(page,/NativeTaskAiProgressChip\(progressStatus,c\)/);assert.match(chat,/NativeTaskAiProgressChip\(if\(busy\)progressStatus/);
 assert.match(api,/@Headers\("Accept: application\/x-ndjson","Sec-Fetch-Site: same-origin"\)\s*@POST\("api\/ai-chat"\) suspend fun nutritionAskStream/);
 assert.match(api,/@Headers\("Accept: text\/event-stream","Sec-Fetch-Site: same-origin"\)\s*@POST\("api\/economic\/assistant\/chat"\) suspend fun economicAskStream/);
 assert.match(chat,/api.nutritionAskStream\(payload\)/);assert.match(chat,/api.economicAskStream\(payload\)/);
 assert.equal((calendar.match(/\.background\(nuCalendarRecordBrush\(record,colors,now\)\)/g)||[]).length,2);
});

test('nutrition descriptions and exclusions are shared by both native and web clients; drag is version guarded',()=>{
 const root='../../android-app/app/src/main/java/ru/planirovych/app/';
 const page=read(root+'feature/home/NativeNutritionPage.kt'),editor=read(root+'feature/home/NativeNutritionEditor.kt'),calendar=read(root+'feature/home/NativeNutritionCalendar.kt'),chip=read(root+'feature/home/NativeNutritionAiProposalCard.kt'),bubble=read(root+'feature/home/NativeTaskAiChat.kt');
 const app=read('../src/NutritionApp.tsx'),proposal=read('../src/components/NutritionProposalCard.tsx');
 const routes=read('../../server/src/routes/nutrition.ts'),ai=read('../../server/src/services/nutrition-ai.service.ts');
 assert.match(app,/Описание \/ рецепт/);assert.match(app,/NutritionExclusions rows=/);assert.match(app,/check-exclusions/);
 assert.match(proposal,/draft.description/);assert.match(editor,/NuDescription\("Описание позиции"/);assert.match(editor,/nutritionCheckExclusions/);
 assert.match(editor,/NuButton\("Подтвердить приём",dark,due/);assert.match(page,/onConfirm=request.record\?\.takeIf\{nuPlanned\(it\)\}/);
 assert.match(calendar,/detectDragGesturesAfterLongPress/);assert.match(calendar,/targetAt\(point\)/);assert.match(calendar,/nuCalendarPast\(record,now\)/);
 assert.match(page,/api\.nutritionSchedule/);assert.match(routes,/expectedUpdatedAt!==row.updatedAt.toISOString\(\)/);
 assert.match(chip,/api\.nutritionEntry\(entryId\)/);assert.match(bubble,/key\("nutrition-"\+proposal.ecoText\("id"\)\)/);
 assert.match(ai,/remember_nutrition_exclusion/);assert.match(ai,/nutritionWarnings\(userId,payload\)/);
});
