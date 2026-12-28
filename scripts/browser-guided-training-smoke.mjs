#!/usr/bin/env node
/**
 * Real Chromium regression test of guided training, with mock API
 * responses isolated to this browser. No user or server data is touched.
 * Requires an existing client build, playwright and Chromium.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const port = Number(process.env.PLANNER_BROWSER_SMOKE_PORT ?? '4188');
const baseUrl = 'http://127.0.0.1:' + port;
const telegramEnabled = process.env.PLANNER_SMOKE_TELEGRAM_ENABLED === 'true';
const startedAt = '2026-11-19T08:00:00.000Z';
const user = {
  id:'browser-smoke-user',email:'smoke@example.invalid',name:'Проверка интерфейса',
  username:'smoke',emailVerified:true,isGuest:false,aiCredits:1000,
  aiCreditsMilli:1000000,timeZone:'Europe/Moscow',
  // These lessons belong to the professional workspace. Exercise the saved
  // account preference at the normal homepage, rather than bypassing routing.
  plannerWorkspaceMode:'professional',
  browserNotificationsEnabled:false,completedLessonIds:['basic-onboarding-v1-seen']
};
const spheres = [{id:'browser-smoke-sphere',name:'Тестовые задачи',color:'#8b5cf6',icon:'briefcase'}];
const tasks = Array.from({length:Number(process.env.PLANNER_BROWSER_SMOKE_TASKS ?? 35)}, (_, index) => ({
  id:index===0?'smoke-primary-task':index===1?'smoke-event-task':'smoke-task-'+index,
  title:index===0?'Проверка открытия задачи':index===1?'Проверка открытия события':'Проверка нагрузки '+index,
  description:index===0?'Описание исходной задачи':'Простое тестовое описание',
  status:'TODO',taskType:index===1?'EVENT':'TASK',
  importance:3,urgency:3,priorityScore:9+index,parentTaskId:null,
  sphereId:spheres[0].id,dueDate:null,createdAt:startedAt,updatedAt:startedAt,
  isRecurring:false,aiNotificationsEnabled:false,aiMonitoringEnabled:false,
  notifyBeforeMinutes:0,linkedTaskIds:[]
}));

const failures=[];
let previewOutput='';
const preview=spawn('npm',[
  'run','preview','--workspace','client','--',
  '--host','127.0.0.1','--port',String(port),'--strictPort'
],{stdio:['ignore','pipe','pipe']});
preview.stdout.on('data',chunk=>{previewOutput+=chunk.toString().slice(-2000);});
preview.stderr.on('data',chunk=>{previewOutput+=chunk.toString().slice(-2000);});

let browser;
try {
  let ready=false;
  for(let attempt=0;attempt<75;attempt++){
    if(preview.exitCode!==null) throw new Error('Vite preview exited: '+previewOutput);
    try{
      const response=await fetch(baseUrl+'/?enter=1');
      if(response.ok){ready=true;break;}
    }catch{ /* Not ready yet */ }
    await delay(400);
  }
  if(!ready)throw new Error('Vite preview not ready: '+previewOutput);

  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const context=await browser.newContext({viewport:{width:1440,height:900},locale:'ru-RU'});
  const page=await context.newPage();
  page.setDefaultTimeout(12000);
  page.setDefaultNavigationTimeout(20000);
  page.on('pageerror',error=>failures.push(error.stack??error.message));
  page.on('console',message=>{
    if(message.type()==='error'&&/react|render|hook|TypeError|Ошибка рендера/i.test(message.text()))
      failures.push(message.text().slice(0,600));
  });
  let storageNavigationSmoke=false;
  const storageFiles=[
    {id:'storage-task',kind:'task',name:'app-logs-'+('249577-2026-12-15T09-36-26-828Z-').repeat(6)+'.txt',mimeType:'text/plain',size:4096,taskId:tasks[0].id,taskTitle:tasks[0].title},
    {id:'storage-user',kind:'chat',name:'Пользователь.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',size:2048,chatId:'quick-ai-requests',messageId:'storage-user-message',ordinal:0},
    {id:'storage-image',kind:'image',name:'Изображение.png',mimeType:'image/png',size:70},
    {id:'storage-pdf',kind:'document',name:'Отчёт.pdf',mimeType:'application/pdf',size:1024},
  ].map(file=>({createdAt:startedAt,taskId:null,taskTitle:null,projectId:null,chatId:null,messageId:null,ordinal:null,...file,category:file.kind==='image'?'ai':file.kind==='document'?'deleted':file.kind}));
  let writes=0;
  let wardrobeWrites=0;
  const quickHistory=[];
  let taskContextSmokeEnabled=false,taskContextWrites=0;
  const taskContextHistory=[];
  const smokeNotices=[];
  let quickWrites=0;
  const modeWrites=[];
  const wardrobe={userId:user.id,rank:2,expiresAt:'2099-01-01T00:00:00.000Z',selected:{planner:'classic',economic:'classic'},catalog:[{id:'classic',variant:'planner',name:'Верный помощник',description:'Базовый',rank:0},{id:'cat',variant:'planner',name:'Котик концентрации',description:'Ушки',rank:0},{id:'northern',variant:'planner',name:'Полярник фокуса',description:'Шарф и варежки',rank:2},{id:'maestro',variant:'planner',name:'Маэстро привычек',description:'Берет',rank:0},{id:'zoomer',variant:'planner',name:'Зумер рабочего потока',description:'Телефон',rank:2},{id:'pirate',variant:'planner',name:'Расхититель задач',description:'Карта сокровищ',rank:2},{id:'wizard',variant:'planner',name:'Астролог приоритетов',description:'Шляпа',rank:3},{id:'ninja',variant:'planner',name:'Ниндзя дедлайнов',description:'Дым',rank:3},{id:'space',variant:'planner',name:'Космонавт продуктивности',description:'Спутник',rank:3},{id:'classic',variant:'economic',name:'Верный казначей',description:'Базовый',rank:0},{id:'cat',variant:'economic',name:'Котик накоплений',description:'Ушки',rank:0},{id:'banker',variant:'economic',name:'Хранитель бюджета',description:'Портфель',rank:2},{id:'king',variant:'economic',name:'Король',description:'Корона',rank:3}]};
  await page.route('**/api/**',async route=>{
    const request=route.request();
    const path=new URL(request.url()).pathname;
    const method=request.method();
    let payload={};
    if(path==='/api/features')payload={telegramIntegrations:telegramEnabled};
    else if(path==='/api/workspace/events'){await route.fulfill({status:204});return;}
    else if(path==='/api/auth/me'||path==='/api/economic/session')payload={user};
    else if(path==='/api/economic/snapshot')payload={accounts:[],recent:[],debts:[],loans:[],categories:[],assistantMessages:[],totals:{balanceMinor:'0',monthIncomeMinor:'0',monthExpenseMinor:'0',operationCount:0,topExpenseCategory:null,topExpenseCategoryMinor:'0'}};
    // The overview fetches its own paginated operations after the snapshot.
    // Return the same empty-account contract as the real Economic API.
    else if(path==='/api/economic/operations'&&method==='GET')payload={operations:[],nextCursor:null,totals:{receivedMinor:'0',spentMinor:'0',netMinor:'0'}};
    else if(/^\/api\/training\/windows\/[^/]+\/claim$/.test(path)){
      const lesson=path.split('/')[4],marker=lesson+'-seen-v1';
      const show=!user.completedLessonIds.includes(marker)&&!user.completedLessonIds.includes('window-training-disabled-v1');
      if(show)user.completedLessonIds.push(marker);
      payload={show,markers:user.completedLessonIds};
    }
    else if(path==='/api/training/windows/disable'){
      if(!user.completedLessonIds.includes('window-training-disabled-v1'))user.completedLessonIds.push('window-training-disabled-v1');
      payload={markers:user.completedLessonIds};
    }
    else if(/^\/api\/training\/lessons\/[^/]+\/complete$/.test(path)){
      const lesson=path.split('/')[4];
      if(!user.completedLessonIds.includes(lesson))user.completedLessonIds.push(lesson);
      payload={awarded:false,reward:0,user};
    }
    else if(path==='/api/mail-assistant/accounts')payload={available:true,accounts:[]};
    else if(path==='/api/mascot-wardrobe'){
      if(method==='PUT'){
        const body=request.postDataJSON();
        if(wardrobeWrites===0)assert.deepEqual(body,{variant:'planner',skinId:'northern'});
        else if(wardrobeWrites===1)assert.deepEqual(body,{variant:'economic',skinId:'cat'});
        else if(wardrobeWrites===2)assert.deepEqual(body,{variant:'planner',skinId:'cat'});
        else assert.fail('Unexpected wardrobe write');
        const outfit=wardrobe.catalog.find(s=>s.variant===body.variant&&s.id===body.skinId);
        assert.ok(outfit&&outfit.rank<=wardrobe.rank);
        wardrobe.selected[body.variant]=body.skinId;wardrobeWrites++;
      }
      payload=wardrobe;
    }
    else if(path==='/api/user/settings'&&method==='PATCH'&&request.postDataJSON()?.plannerWorkspaceMode){
      const mode=request.postDataJSON().plannerWorkspaceMode;
      assert.ok(mode==='simple'||mode==='professional');
      modeWrites.push(mode);user.plannerWorkspaceMode=mode;payload={user};
    }
    else if(path==='/api/planner/achievements')payload={level:1,activatedAt:startedAt,tasks:0,subtasks:0,habitStreak:0};
    else if(path==='/api/tasks/smoke-primary-task/share'&&method==='POST'){
      Object.assign(tasks[0],{isCollaborative:true,collaborationOwner:true,collaborationColor:'#8b5cf6',collaborationMembers:[{userId:user.id,name:user.name,color:'#8b5cf6',isOwner:true}]});
      payload={token:'smoke-invite-token'};
    }
    else if(path==='/api/task-shares/smoke-invite-token')payload={title:tasks[0].title,description:tasks[0].description,subtaskCount:0,ownerName:user.name};
    else if(path==='/api/task-shares/smoke-invite-token/accept'&&method==='POST')payload={taskId:tasks[0].id};
    else if(path==='/api/user/attachments/storage')payload={usedBytes:storageFiles.reduce((n,f)=>n+f.size,0),limitBytes:50*1024*1024,count:storageFiles.length,overLimit:false,plan:'free',categories:storageFiles.map(f=>({kind:f.kind,count:1,usedBytes:f.size})),managerCategories:storageFiles.map(f=>({kind:f.category,count:1,usedBytes:f.size}))};
    else if(path==='/api/user/files'){
      const query=new URL(request.url()).searchParams;
      const kinds=(query.get('kinds')??'task,chat,image,document').split(',');
      const categories=(query.get('categories')??'task,chat,ai,deleted').split(',');
      await delay(120);
      const search=(query.get('search')??'').toLowerCase();
      payload={files:storageFiles.filter(f=>kinds.includes(f.kind)&&categories.includes(f.category)&&f.name.toLowerCase().includes(search)),nextOffset:null};
    }
    else if(path==='/api/ai-documents/storage-image/download'){
      await route.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aK9sAAAAASUVORK5CYII=','base64')});return;
    }
    else if(path==='/api/tasks')payload=tasks;
    else if(tasks[6]&&path==='/api/tasks/'+tasks[6].id&&method==='PATCH'&&typeof request.postDataJSON()?.dueDate==='string'){
      Object.assign(tasks[6],request.postDataJSON());payload=tasks[6];
    }
    else if(/^\/api\/tasks\/[^/]+\/attachments$/.test(path))payload=storageNavigationSmoke&&path==='/api/tasks/'+tasks[0].id+'/attachments'?[storageFiles[0]]:[];
    else if(path==='/api/spheres')payload=spheres;
    else if(path==='/api/habits'||path==='/api/notes'||path==='/api/note-groups')payload=[];
    else if(path==='/api/ai-chat/projects')payload={projects:[]};
    else if(path==='/api/ai-general-chat')payload={messages:storageNavigationSmoke?[{id:'storage-user-message',role:'user',content:'Проверка вложения\\n\\n📎 Файлы: Пользователь.docx',createdAt:startedAt},...quickHistory]:quickHistory};
    else if(path==='/api/ai-chat'&&method==='POST'){
      const body=request.postDataJSON();
      assert.equal(body.chatId,'quick-ai-requests');quickWrites++;
      quickHistory.push({id:'smoke-saved-user',role:'user',content:body.question,createdAt:new Date().toISOString()},{id:'smoke-saved-answer',role:'assistant',content:'Ответ из сохранённой истории',createdAt:new Date(Date.now()+1).toISOString()});
      const events=[{type:'delta',text:'Быстрое вступление'},{type:'reset'},{type:'delta',text:'Ответ из сохранённой истории'},{type:'result',result:{answer:'Ответ из сохранённой истории'}}];
      await route.fulfill({status:200,contentType:'application/x-ndjson',body:events.map(event=>JSON.stringify(event)).join('\n')+'\n'});return;
    }
    else if(path==='/api/system-notifications')payload={notifications:smokeNotices};
    else if(/\/api\/tasks\/[^/]+\/ai-chat$/.test(path)){
      if(taskContextSmokeEnabled&&method==='POST'){
        assert.equal(path,'/api/tasks/'+tasks[0].id+'/ai-chat');
        const body=request.postDataJSON();assert.equal(body.interactionContext,'focus');taskContextWrites++;
        taskContextHistory.push({id:body.clientRequestId,role:'user',content:body.userMessage,createdAt:new Date().toISOString()},{id:'smoke-task-answer',role:'assistant',content:'Ответ только по этой задаче',createdAt:new Date().toISOString()});
        await route.fulfill({status:200,contentType:'application/x-ndjson',body:JSON.stringify({type:'result',result:{answer:'Ответ только по этой задаче'}})+'\n'});return;
      }
      payload={messages:taskContextSmokeEnabled?taskContextHistory:[]};
    }
    else if(/\/api\/tasks\/[^/]+\/monitoring\/triggers$/.test(path))payload=[];
    else if(/\/api\/tasks\/[^/]+\/monitoring\/statuses\/unread$/.test(path))payload={unreadCount:0};
    else if(/\/api\/tasks\/[^/]+\/monitoring\/statuses$/.test(path))payload=[];
    else if(path==='/api/client-performance'||path==='/api/client-error')payload={ok:true};
    else if(method!=='GET'){
      writes++;
      payload={task:tasks[0],success:true,notifications:[],user};
    }else if(path.includes('/inbox'))payload={messages:[],chats:[],items:[],events:[]};
    await route.fulfill({status:200,contentType:'application/json',
      headers:{'cache-control':'no-store'},body:JSON.stringify(payload)});
  });

  const metrics={taskCount:tasks.length,browser:'headless Chromium'};
  await page.goto(baseUrl+'/?enter=1',{waitUntil:'domcontentloaded'});
  const primary=page.locator('[data-bubble-task-id="smoke-primary-task"]').first();
  await primary.waitFor({state:'visible',timeout:30000});
  // Fresh Chromium profiles have not accepted cookies yet. Complete the
  // actual consent interaction before testing the launcher underneath it.
  const cookieNotice=page.getByRole('complementary',{name:'Уведомление об использовании cookies'});
  await cookieNotice.getByRole('button',{name:'Принять',exact:true}).click({timeout:12000});
  await cookieNotice.waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>localStorage.getItem('planirovych_cookie_consent')),'v1');

  const overlay = page.locator('[data-basic-training-overlay]');
  const waitStep = async id => {
    await page.locator('[data-training-step="' + id + '"]').waitFor({state:'visible'});
    // Wait for the animated card to leave the previous control.
    await delay(550);
    console.log('[Guided browser] ' + id);
  };
  const assertContext = async selector => {
    await page.locator(selector).first().waitFor({state:'visible'});
    await overlay.locator('.basic-planik-spotlight').waitFor({state:'visible'});
    assert.equal(await overlay.evaluate(el=>el.classList.contains('is-centered')),false);
    assert.equal(await overlay.locator('.basic-planik-dim').count(),0);
  };
  const next = async id => {
    await overlay.getByRole('button',{name:'Далее',exact:true}).click();
    await waitStep(id);
  };
  const start = async title => {
    await page.getByRole('button',{name:'Открыть обновления и обучение'}).click();
    await page.locator('.updates-lesson').filter({has:page.getByRole('heading',{name:title,exact:true})}).getByRole('button',{name:'Пройти',exact:true}).click();
  };
  const assertLauncher = async () => {
    const actual = page.locator('[data-guided-launcher] .planik-mascot');
    await actual.waitFor({state:'visible'});
    const styles = await actual.evaluate(el=>({
      visibility:getComputedStyle(el).visibility,opacity:getComputedStyle(el).opacity
    }));
    assert.deepEqual(styles,{visibility:'visible',opacity:'1'});
    await page.locator('[data-guided-launcher] .planik-launcher-button').click({trial:true});
  };
  // Opening the chat must not start any tutorial. Lessons are manual.
  await page.locator('.planik-launcher-button .planik-body-surface').first().hover();
  await delay(400);
  assert.equal(await overlay.count(),0,'Hover must not launch training');
  await start('Общий чат с ИИ');
  await waitStep('ai-intro');
  await assertContext('[data-tour="quick-ai"]');
  // Local intro actions must retain their hierarchy and alignment on every card.
  const introLayout = await overlay.locator('.basic-planik-actions--local-intro').evaluate(el => {
    const [skip,next,disable] = [...el.querySelectorAll('button')];
    const a=skip.getBoundingClientRect(),b=next.getBoundingClientRect(),c=disable.getBoundingClientRect();
    return {aligned:Math.abs(a.top-b.top)<1 && Math.abs(a.height-b.height)<1,
      equalWidth:Math.abs(a.width-b.width)<1,right:b.left>=a.right,
      optOutBelow:c.top>=Math.max(a.bottom,b.bottom),
      optOutFullWidth:Math.abs(c.left-a.left)<1 && Math.abs(c.right-b.right)<1,
      distinctColor:getComputedStyle(skip).color!==getComputedStyle(disable).color};
  });
  assert.deepEqual(introLayout,{aligned:true,equalWidth:true,right:true,optOutBelow:true,optOutFullWidth:true,distinctColor:true});
  await overlay.getByRole('button',{name:'Пропустить',exact:true}).click();
  await overlay.waitFor({state:'hidden'});
  await page.locator('.planik-launcher-button .planik-body-surface').first().hover();
  await delay(400);
  assert.equal(await overlay.count(),0);
  await start('Общий чат с ИИ');
  await waitStep('ai-intro');
  await next('ai-quick-chat');
  await next('ai-open-chat');
  await assertLauncher();
  await page.locator('[data-guided-launcher] .planik-launcher-button').click();
  await waitStep('ai-full-chat');
  await page.locator('[data-tour="ai-full-chat"]').waitFor({state:'visible'});
  await next('window-ai-model');
  await next('window-ai-projects');
  await next('window-ai-chats');
  await overlay.getByRole('button',{name:'Готово',exact:true}).click();
  await overlay.waitFor({state:'hidden'});
  await page.getByRole('button',{name:'Закрыть чат',exact:true}).click();

  await page.locator('[data-tour="feature-focus-button"]:visible').first().click();
  await page.locator('[data-tour="feature-focus-setup"]').waitFor({state:'visible'});
  await delay(400);
  assert.equal(await overlay.count(),0,'Opening focus must not launch training');
  await page.locator('[data-tour="feature-focus-setup"]').getByRole('button',{name:'Отмена',exact:true}).click();
  await start('Режим фокуса');
  await waitStep('window-focus-intro');
  await assertContext('[data-tour="feature-focus-setup"]');
  await next('feature-focus-setup');
  await page.locator('.focus-task-pick').nth(0).click();
  await page.locator('.focus-task-pick').nth(1).click();
  await page.locator('[data-guided-focus-start]').click();
  await waitStep('feature-focus-timer');
  await page.locator('[data-guided-focus-play]').click();
  await page.waitForFunction(()=>document.querySelector('[data-tour="feature-focus-timer"] .tabular-nums')?.textContent==='24:59');
  await next('feature-focus-task');
  await overlay.getByRole('button',{name:'Готово',exact:true}).click();
  await overlay.waitFor({state:'hidden'});
  await page.locator('[data-tour="feature-focus-setup"]').getByRole('button',{name:'Отмена',exact:true}).click();
  await start('Интеграции');
  await waitStep('window-integrations-intro');
  await assertContext('.integration-menu__popup');
  const openAssistant = async (kind,id) => {
    const target=page.locator('[data-tour="integration-'+kind+'"]:visible').first();
    await target.locator(':scope > button').click();
    await target.getByRole('button',{name:'Настроить ассистента'}).click();
    await waitStep(id);
  };
  if(telegramEnabled){
    await next('feature-telegram-button');
    await next('feature-telegram-qr');
    await next('feature-integration-send');
    await next('feature-open-telegram-assistant');
    await openAssistant('assistant','feature-integration-telegram-ai');
    await page.locator('[data-guided-assistant="telegram"]').waitFor({state:'visible'});
    await next('feature-telegram-conversation');
    await next('feature-telegram-tasks');
    await page.waitForFunction(()=>{
      const section=document.querySelector('[data-guided-assistant="telegram"] .telegram-ai-settings-section--tasks');
      const scroll=section?.closest('.telegram-ai-settings-scroll');
      const spot=document.querySelector('.basic-planik-spotlight');
      if(!section?.open||!scroll||!spot)return false;
      const a=scroll.getBoundingClientRect(),b=spot.getBoundingClientRect();
      return scroll.scrollTop>0 && b.top>=a.top-2 && b.bottom<=a.bottom+2;
    });
    await next('feature-telegram-summaries');
    await next('feature-telegram-general');
  }else{
    assert.equal(await page.locator('[data-tour="integration-bot"], [data-tour="integration-messages"], [data-tour="integration-assistant"]').count(),0);
    assert.equal(await page.locator('[data-tour="integration-email"]:visible').count(),1);
  }
  await next('feature-open-mail-assistant');
  await openAssistant('email','feature-integration-mail');
  await page.locator('[data-guided-assistant="mail"]').waitFor({state:'visible'});
  await next('feature-mail-conversation');
  await next('feature-mail-tasks');
  await next('feature-mail-summaries');
  await next('feature-mail-general');
  await overlay.getByRole('button',{name:'Готово',exact:true}).click();
  await overlay.waitFor({state:'hidden'});

  await start('Фокус задачи');
  await waitStep('window-task-intro');
  await assertContext('.focused-task-editor-shell');
  await next('window-task-settings-open');
  await page.getByRole('button',{name:'Открыть настройки задачи',exact:true}).click();
  await waitStep('window-task-settings');
  await next('window-task-calendar');
  await next('window-task-share');
  await next('ai-task-help');
  await next('ai-monitor-button');
  await next('ai-monitor-model');
  await assertContext('[data-tour="ai-monitor-window"]');
  assert.match(await overlay.locator('.basic-planik-meta').innerText(),/8\s*\/\s*8/);
  const doneButton=overlay.getByRole('button',{name:'Готово',exact:true});
  await doneButton.hover();
  await page.mouse.down();
  await delay(300);
  // Pointerdown on the guide must not close the portal or move its spotlight.
  assert.equal(await page.locator('[data-tour="ai-monitor-window"]').isVisible(),true);
  await page.mouse.up();
  await overlay.waitFor({state:'hidden'});
  await page.locator('[data-tour="ai-monitor-window"]').waitFor({state:'hidden'});
  assert.equal(await page.locator('.focused-task-editor-shell').isVisible(),true);
  await page.locator('[data-tour="ai-task-help"]').getByRole('button',{name:'Закрыть окно',exact:true}).click();
  // Global opt-out is available even during a manually replayed lesson.
  await page.getByRole('button',{name:'Открыть обновления и обучение'}).click();
  await page.locator('.updates-lesson').filter({has:page.getByRole('heading',{name:'Общий чат с ИИ',exact:true})}).getByRole('button',{name:'Пройти снова',exact:true}).click();
  await waitStep('ai-intro');
  await overlay.getByRole('button',{name:'Отключить все обучения',exact:true}).click();
  await overlay.waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.body.textContent.includes('Автозапуск обучений отключён'));
  // Verify the normal wardrobe, separately from the tutorial, for every
  // catalogue entry, including locked outfits and both mascots.
  const launcher = page.locator('.planik-launcher-button').first();
  await launcher.locator('.planik-body-surface').hover();
  await page.locator('.mascot-wardrobe-anchor').filter({has:launcher}).getByRole('button',{name:'Аксессуары и скины'}).click();
  const normalWardrobe = page.getByRole('dialog',{name:'Аксессуары и скины'});
  const markers = { wizard: '.wizard-deck', pirate: '.pirate-map-scene', ninja: '.ninja-notebook-scene', space: '.space-signal-scene', cat: '.cat-ear-left' };
  for (const variant of ['planner','economic']) {
    await normalWardrobe.getByRole('group',{name:'Маскот'}).getByRole('button',{name:variant==='planner'?'Планик':'Экономыч',exact:true}).click();
    for (const outfit of wardrobe.catalog.filter(item=>item.variant===variant)) {
      await normalWardrobe.getByRole('button',{name:new RegExp(outfit.name)}).click();
      const avatar=normalWardrobe.locator('[data-skin="'+outfit.id+'"]');
      await normalWardrobe.locator('.mascot-wardrobe-character.phase-idle').waitFor({state:'visible'});
      await avatar.waitFor({state:'visible'});
      await normalWardrobe.getByRole('button',{name:'Думает',exact:true}).click();
      await normalWardrobe.locator('[data-skin="'+outfit.id+'"][data-mode="thinking"]').waitFor({state:'visible'});
      if(markers[outfit.id]) await avatar.locator(markers[outfit.id]).waitFor({state:'visible'});
      if(outfit.id==='cat') assert.equal(await avatar.locator('.cat-ear-left').evaluate(el=>getComputedStyle(el).animationName),'cat-ear-left-think');
      await normalWardrobe.getByRole('button',{name:'Ожидание',exact:true}).click();
      await normalWardrobe.locator('[data-skin="'+outfit.id+'"][data-mode="idle"]').waitFor({state:'visible'});
      console.log('[Wardrobe thinking] '+variant+'/'+outfit.id+' PASS');
    }
  }
  await page.keyboard.press('Escape');
  await normalWardrobe.waitFor({state:'hidden'});
  // Expanded chat owns its mascot locally, independent of the viewport.
  await launcher.locator('.planik-body-surface').click();
  await page.locator('.ai-chat-expanded-backdrop:not(.ai-chat-expanded-embedded)').waitFor({state:'visible'});
  const checkComposerAnchor = async () => {
    try {
      await page.waitForFunction(()=>{
        const avatar=document.querySelector('[data-managed-chat-mascot=planner] .mascot-wardrobe-anchor');
        const main=document.querySelector('.ai-chat-expanded-backdrop:not(.ai-chat-expanded-embedded) .ai-chat-expanded-main');
        const composer=main?.querySelector('.ai-chat-expanded-composer-wrap');
        if(!avatar||!main||!composer||getComputedStyle(avatar).visibility!=='visible')return false;
        const a=avatar.getBoundingClientRect(),m=main.getBoundingClientRect(),c=composer.getBoundingClientRect();
        return composer.contains(avatar) && !document.querySelector('[data-managed-mascot-launcher=planner] .planik-mascot') &&
          a.width>0 && a.height>0 && a.left>=m.left-2 && a.top>=m.top-2 &&
          Math.abs(a.right-c.right)<=2 && Math.abs(a.bottom-(c.top-4))<=2;
      });
    } catch (error) {
      console.error('[Composer anchor diagnostics]',await page.evaluate(()=>{
        const root=document.querySelector('[data-managed-mascot-launcher=planner]');
        const main=document.querySelector('.ai-chat-expanded-main');
        const composer=main?.querySelector('.ai-chat-expanded-composer-wrap');
        return JSON.stringify({surface:root?.getAttribute('data-mascot-surface'),anchored:root?.getAttribute('data-mascot-chat-embedded'),right:root?.style.getPropertyValue('--mascot-chat-right'),bottom:root?.style.getPropertyValue('--mascot-chat-bottom'),root:root?.getBoundingClientRect().toJSON(),avatar:document.querySelector('[data-managed-chat-mascot=planner] .mascot-wardrobe-anchor')?.getBoundingClientRect().toJSON(),main:main?.getBoundingClientRect().toJSON(),composer:composer?.getBoundingClientRect().toJSON()});
      }));
      throw error;
    }
  };
  await checkComposerAnchor();
  await page.setViewportSize({width:1280,height:800});
  await checkComposerAnchor();
  const chatMascot = page.locator('[data-managed-chat-mascot=planner]');
  const chatInput = page.locator('.ai-chat-expanded-composer-wrap textarea');
  await chatInput.fill('Первая строка\nВторая строка\nТретья строка\nЧетвёртая строка');
  await checkComposerAnchor();
  await chatMascot.locator('.planik-body-surface').click();
  assert.equal(await chatInput.evaluate(el=>document.activeElement===el),true);
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('planirovych:confirmed-send',{detail:'telegram-send'})));
  await chatMascot.locator('[data-mode="telegram-send"] .planik-paper-plane').waitFor({state:'visible'});
  await page.getByRole('button',{name:'Закрыть чат',exact:true}).click();
  await page.locator('[data-managed-mascot-launcher=planner] .planik-mascot').waitFor({state:'visible'});
  assert.equal(wardrobeWrites,0);

  console.log('[Guided browser] PASS: launcher, countdown, assistant navigation, scrolling, full wardrobe');

  // Run viewport hit-testing after the guided lessons, not before their first
  // hover: Playwright trial clicks and resizes can affect pointer/hover state
  // and modal ownership. Each width starts with a fresh document and the
  // account's professional preference, with no pending lesson or chat.
  for (const width of [1440,1280,1100]) {
    await page.setViewportSize({width,height:900});
    await page.goto(baseUrl+'/?enter=1',{waitUntil:'domcontentloaded'});
    await primary.waitFor({state:'visible',timeout:30000});
    const toolbar=page.locator('.fullscreen-workspace-toolbar--one-row');
    await toolbar.locator('[data-tour="feature-focus-button"]').click({trial:true});
    await toolbar.getByRole('button',{name:'Настройки',exact:true}).click({trial:true});
    await toolbar.locator('[data-tour="feature-telegram-button"] button').first().click({trial:true});
    console.log('[Workspace toolbar] '+width+'px PASS');
  }
  await page.setViewportSize({width:1440,height:900});

  // Legacy/new account without an explicit preference must open the simple
  // workspace. Switch using the real buttons, then revisit the homepage to
  // verify that both directions use the preference returned by the account API.
  delete user.plannerWorkspaceMode;
  await page.goto(baseUrl+'/?enter=1',{waitUntil:'domcontentloaded'});
  await page.locator('.tp-main .tp-board').waitFor({state:'visible',timeout:30000});
  assert.equal(await page.locator('[data-bubble-task-id]').count(),0);
  await page.locator('.tp-actions').getByRole('button',{name:'Настройки',exact:true}).click();
  const simpleSettings=page.getByRole('dialog',{name:'Настройки Планировыча'});
  await simpleSettings.getByRole('button',{name:'Вложения',exact:true}).click();
  const storage=simpleSettings.locator('.personal-storage-manager');
  const cards=storage.locator('.personal-storage-category');
  const rows=storage.locator('.personal-storage-file');
  await rows.first().waitFor();
  assert.equal(await cards.count(),4);
  assert.equal(await storage.locator('.personal-storage-category[aria-pressed=true]').count(),4);
  assert.equal(await rows.count(),4);
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:900});
    assert.ok(await storage.evaluate(root=>{
      const cards=[...root.querySelectorAll('.personal-storage-category')].map(e=>e.getBoundingClientRect());
      const rows=[...root.querySelectorAll('.personal-storage-file')];
      const rect=root.getBoundingClientRect();
      return cards.length===4&&cards.every(e=>e.width>60)&&Math.abs(cards[0].top-cards[1].top)<2&&Math.abs(cards[2].top-cards[3].top)<2&&cards[2].top>cards[0].top&&
        rows.every(row=>{const box=row.getBoundingClientRect(),link=row.querySelector('.personal-storage-file-copy > a');return box.height<120&&box.right<=rect.right+1&&link.clientWidth>12&&getComputedStyle(link).textOverflow==='ellipsis';});
    }), 'Attachment layout at '+width+'px');
  }
  await page.setViewportSize({width:1440,height:900});
  const userCategory=cards.filter({hasText:'Пользовательские вложения в чате'});
  const beforeFilter=await simpleSettings.boundingBox();
  await userCategory.click();
  assert.equal(await storage.locator('.personal-storage-list').getAttribute('aria-busy'),'true');
  assert.equal(await rows.count(),4);
  await page.waitForFunction(()=>document.querySelectorAll('.personal-storage-file').length===3);
  const afterFilter=await simpleSettings.boundingBox();
  assert.ok(Math.abs(beforeFilter.height-afterFilter.height)<2&&Math.abs(beforeFilter.y-afterFilter.y)<2,'Storage window stays put');
  await userCategory.click();
  await page.waitForFunction(()=>document.querySelectorAll('.personal-storage-file').length===4);
  await storage.getByRole('button',{name:'Выделить все',exact:true}).click();
  await page.waitForFunction(()=>document.querySelectorAll('.personal-storage-file input:checked').length===4);
  await storage.getByRole('button',{name:'Удалить выбранные файлы (4)',exact:true}).click();
  await storage.getByRole('button',{name:'Отмена',exact:true}).click();
  await storage.getByRole('button',{name:'Снять выделение',exact:true}).click();
  assert.equal(await storage.locator('.personal-storage-file input:checked').count(),0);
  await storage.getByRole('textbox',{name:'Поиск по вложениям'}).fill('app-logs');
  await page.waitForFunction(()=>document.querySelectorAll('.personal-storage-file').length===1);
  assert.ok(await rows.first().locator('.personal-storage-file-copy > a').isVisible());
  storageNavigationSmoke=true;
  await rows.first().getByRole('button',{name:/Показать источник/}).click();
  await page.locator('.tp-focus-dialog').waitFor({state:'visible'});
  await page.locator('.tp-focus-dialog').getByRole('button',{name:'Закрыть',exact:true}).click();
  await simpleSettings.waitFor({state:'visible'});
  assert.equal(await storage.getByRole('textbox',{name:'Поиск по вложениям'}).inputValue(),'app-logs');
  await storage.getByRole('textbox',{name:'Поиск по вложениям'}).fill('Пользователь');
  await rows.filter({hasText:'Пользователь.docx'}).waitFor();
  await rows.filter({hasText:'Пользователь.docx'}).getByRole('button',{name:/Показать источник/}).click();
  await page.locator('.tp-assistant:not([hidden]) [data-personal-message="storage-user-message"]').waitFor({state:'visible'});
  await page.locator('.tp-assistant:not([hidden])').getByRole('button',{name:'Закрыть чат'}).click();
  await simpleSettings.waitFor({state:'visible'});
  assert.equal(await storage.getByRole('textbox',{name:'Поиск по вложениям'}).inputValue(),'Пользователь');
  storageNavigationSmoke=false;
  await simpleSettings.getByRole('button',{name:'Назад к настройкам'}).click();
  await simpleSettings.getByRole('button',{name:'Режим интерфейса',exact:true}).click();
  await simpleSettings.locator('.planner-mode-info.is-current').getByText('Упрощённый',{exact:true}).waitFor();
  assert.equal(await simpleSettings.locator('.planner-mode-illustration').count(),2);
  await simpleSettings.getByRole('button',{name:'Профессиональный режим',exact:true}).click();
  await page.waitForURL('**/professional');
  await primary.waitFor({state:'visible',timeout:30000});
  await page.goto(baseUrl+'/?enter=1',{waitUntil:'domcontentloaded'});
  await primary.waitFor({state:'visible',timeout:30000});
  const moduleRail=page.getByRole('navigation',{name:'Переключение модулей'});
  await moduleRail.getByRole('link',{name:'Экономыч AI'}).click();
  await page.waitForURL('**/economic');
  await page.locator('.econ-main').waitFor({state:'visible',timeout:30000});
  await moduleRail.getByRole('link',{name:'Планировыч AI'}).click();
  await page.waitForURL('**/?enter=1');
  await primary.waitFor({state:'visible',timeout:30000});
  await page.locator('.fullscreen-workspace-toolbar--one-row').getByRole('button',{name:'Настройки',exact:true}).click();
  const professionalSettings=page.getByRole('dialog',{name:'Настройки',exact:true});
  await professionalSettings.getByRole('button',{name:'Режим интерфейса',exact:true}).click();
  await professionalSettings.getByRole('button',{name:'Упрощённый режим',exact:true}).click();
  await page.waitForURL('**/test-page');
  await page.locator('.tp-main .tp-board').waitFor({state:'visible',timeout:30000});
  // Assign dates only after the professional training scenarios have completed.
  const dayNow=Date.now(),dayMs=86400000;
  tasks[0].dueDate=new Date(dayNow).toISOString();
  if(tasks[2])tasks[2].dueDate=new Date(dayNow+dayMs).toISOString();
  if(tasks[3])tasks[3].dueDate=new Date(dayNow+3*dayMs).toISOString();
  if(tasks[4])Object.assign(tasks[4],{parentTaskId:tasks[0].id,sphereId:null,dueDate:new Date(dayNow).toISOString()});
  if(tasks[5])Object.assign(tasks[5],{parentTaskId:tasks[0].id,dueDate:new Date(dayNow+dayMs).toISOString()});
  await page.goto(baseUrl+'/?enter=1',{waitUntil:'domcontentloaded'});
  await page.locator('.tp-main .tp-board').waitFor({state:'visible',timeout:30000});
  await moduleRail.getByRole('link',{name:'Экономыч AI'}).click();
  await page.waitForURL('**/economic');
  await page.locator('.econ-main').waitFor({state:'visible',timeout:30000});
  await moduleRail.getByRole('link',{name:'Планировыч AI'}).click();
  await page.waitForURL('**/?enter=1');
  await page.locator('.tp-main .tp-board').waitFor({state:'visible',timeout:30000});
  assert.deepEqual(modeWrites,['professional','simple']);
  console.log('[Workspace mode] PASS: default, both switches and Economic round trips preserve account choice');
  const period=page.getByRole('group',{name:'Период задач на обзоре'});
  const myRows=page.locator('.tp-overview-task-list .tp-task-open');
  const upcomingRows=page.locator('.tp-upcoming-list .tp-task-open');
  await myRows.filter({hasText:tasks[0].title}).waitFor();
  assert.equal(await period.getByRole('button',{name:'На неделю',exact:true}).getAttribute('aria-pressed'),'true');
  await period.getByRole('button',{name:'Сегодня',exact:true}).click();
  if(tasks[2]&&tasks[3]&&tasks[4]&&tasks[5]){
    assert.equal(await myRows.filter({hasText:tasks[2].title}).count(),0);
    await upcomingRows.filter({hasText:tasks[4].title}).waitFor();
    await period.getByRole('button',{name:'Завтра',exact:true}).click();
    await myRows.filter({hasText:tasks[2].title}).waitFor();
    await upcomingRows.filter({hasText:tasks[5].title}).waitFor();
    assert.equal(await myRows.filter({hasText:tasks[0].title}).count(),0);
    await period.getByRole('button',{name:'На неделю',exact:true}).click();
    await myRows.filter({hasText:tasks[0].title}).waitFor();
    await myRows.filter({hasText:tasks[3].title}).waitFor();
    await period.getByRole('button',{name:'Сегодня',exact:true}).click();
  }
  // The actual overdue list is separate from the overview. The fixture's first
  // task and its first child have just passed their deadlines.
  if(tasks[4]){
    const parentRow=page.locator('.tp-overview-task-list .tp-task-row').filter({hasText:tasks[0].title});
    await parentRow.locator('.tp-row-deadline').getByText(/1 подзадача просрочена/).waitFor();
    assert.ok(await parentRow.evaluate(node=>node.classList.contains('is-overdue')));
    await page.locator('.tp-overdue-indicator').click();
    const overdue=page.getByRole('dialog',{name:'Все просроченные задачи и подзадачи'});
    await overdue.getByText(tasks[4].title,{exact:true}).waitFor();
    assert.ok(await overdue.getByRole('button',{name:'Отложить',exact:true}).count()>0);
    await overdue.getByRole('button',{name:'Закрыть',exact:true}).click();
    await overdue.waitFor({state:'hidden'});
  }
  await page.getByRole('button',{name:'Фильтры обзора',exact:true}).click();
  const filters=page.getByRole('dialog',{name:'Фильтры обзора'});
  const importanceControl=filters.getByRole('combobox',{name:'Важность',exact:true});
  await importanceControl.selectOption('desc');
  assert.equal(await importanceControl.inputValue(),'desc');
  await filters.getByRole('button',{name:'Готово',exact:true}).click();
  await filters.waitFor({state:'hidden'});
  await myRows.filter({hasText:tasks[0].title}).waitFor(); // sorting must not hide less-important tasks
  assert.equal(await page.locator('.tp-overview-filter-trigger .tp-filter-count').innerText(),'1');
  await page.getByRole('button',{name:'Фильтры обзора',exact:true}).click();
  await filters.getByRole('button',{name:'Сбросить всё',exact:true}).click();
  await filters.getByRole('button',{name:'Готово',exact:true}).click();
  await filters.waitFor({state:'hidden'});
  await myRows.filter({hasText:tasks[0].title}).waitFor();
  console.log('[Simple overdue and filters] PASS');
  await page.locator('.tp-global-add-button').click();
  await page.getByRole('button',{name:'Напоминание',exact:true}).click();
  const reminder=page.getByRole('dialog',{name:'Напоминание',exact:true});
  await reminder.waitFor();
  assert.ok(await reminder.evaluate(node=>node.classList.contains('tp-reminder-dialog')));
  await reminder.getByRole('button',{name:'Закрыть',exact:true}).click();
  await reminder.waitFor({state:'hidden'});
  console.log('[Simple overview] PASS: today, tomorrow, week and compact reminder');
  // Validate actual browser paint, not merely a token in the CSS source.
  const readPaint=locator=>locator.evaluate(node=>{const style=getComputedStyle(node);return {background:style.backgroundColor,image:style.backgroundImage,color:style.color,shadow:style.boxShadow,filter:style.filter};});
  const filledCreate=page.locator('.tp-global-add-button');
  const inlineCreate=page.locator('.tp-overview-tasks-card .tp-add-inline');
  const settingsButton=page.locator('.tp-actions .tp-settings-action');
  const white='rgb(255, 255, 255)',violet='rgb(112, 65, 200)';
  const assertFilled=async(locator,background,name)=>{
    const paint=await readPaint(locator);
    assert.equal(paint.background,background,name+' fill');
    assert.equal(paint.color,white,name+' text');
    return paint;
  };
  for(const [theme,label,panel,canvas,brand,hover,panelPaint,textPaint] of [
    ['dark','Тёмная','#272036','#191426','rgb(128, 83, 213)','rgb(112, 64, 192)','rgb(39, 32, 54)','rgb(249, 245, 255)'],
    ['light','Светлая','#fcfbff','#eeedf8',violet,'rgb(96, 50, 180)','rgb(252, 251, 255)','rgb(24, 21, 37)']
  ]){
    await page.locator('.tp-actions').getByRole('button',{name:'Настройки',exact:true}).click();
    await simpleSettings.getByRole('button',{name:'Тема интерфейса',exact:true}).click();
    await simpleSettings.getByRole('button',{name:label,exact:true}).click();
    await page.locator('.tp-workspace.tp-'+theme).waitFor();
    await simpleSettings.getByRole('button',{name:'Закрыть',exact:true}).click();
    await simpleSettings.waitFor({state:'hidden'});
    const root=page.locator('.tp-workspace');
    assert.equal(await root.evaluate(node=>getComputedStyle(node).getPropertyValue('--tp-panel').trim()),panel);
    assert.equal(await root.evaluate(node=>getComputedStyle(node).getPropertyValue('--tp-bg').trim()),canvas);
    await page.mouse.move(1,1);
    await assertFilled(filledCreate,brand,'Global create');
    const settingsPaint=await readPaint(settingsButton);
    assert.equal(settingsPaint.background,panelPaint,'Settings neutral fill');
    assert.equal(settingsPaint.color,textPaint,'Settings text');
    const selectedPeriod=await readPaint(period.locator('button[aria-pressed=true]'));
    assert.equal(selectedPeriod.background,panelPaint,'Selected period uses a neutral base');
    assert.equal(selectedPeriod.color,textPaint,'Selected period text');
    assert.equal(selectedPeriod.image,'none','Selected period is matte');
    assert.notEqual(selectedPeriod.shadow,'none');
    assert.equal(settingsPaint.image,'none','Settings is matte');
    assert.notEqual(settingsPaint.shadow,'none');
    const globalPaint=await readPaint(filledCreate);
    assert.equal(globalPaint.image,'none','Global create is matte');
    assert.notEqual(globalPaint.shadow,'none');
    await inlineCreate.scrollIntoViewIfNeeded();
    const inline=await assertFilled(inlineCreate,brand,'Inline create');
    const before=await inlineCreate.boundingBox();
    await inlineCreate.hover();
    await page.waitForFunction(expected=>getComputedStyle(document.querySelector('.tp-overview-tasks-card .tp-add-inline')).backgroundColor===expected,hover);
    const hovered=await readPaint(inlineCreate);
    assert.equal(hovered.color,inline.color);
    assert.equal(hovered.image,'none','Hover remains matte');
    assert.notEqual(hovered.shadow,'none','Raised finish remains on hover');
    assert.equal(hovered.shadow,inline.shadow,'Hover does not add a glow');
    assert.equal(hovered.filter,'none');
    assert.deepEqual(await inlineCreate.boundingBox(),before,'Hover must not move or resize the button');
    await page.mouse.move(1,1);
    const hoverCard=page.locator('.tp-overview-duo > .tp-rating-card');
    const cardPaint=await readPaint(hoverCard);
    await hoverCard.hover();
    await page.waitForFunction(old=>getComputedStyle(document.querySelector('.tp-overview-duo > .tp-rating-card')).boxShadow!==old,cardPaint.shadow);
    await page.mouse.move(1,1);
  }
  console.log('[Reference canvas] PASS: both themes, action hierarchy and stable hover');
  const habitCard=page.locator('.tp-overview-duo > .tp-habits-card');
  const ratingCard=page.locator('.tp-overview-duo > .tp-rating-card');
  const assertDuo=async(stacked)=>{
    const habit=await habitCard.boundingBox(),rating=await ratingCard.boundingBox();
    assert.ok(habit&&rating);
    assert.ok(stacked?rating.y>=habit.y+habit.height-1:Math.abs(habit.y-rating.y)<2&&rating.x>=habit.x+habit.width-1,'Habit and rating grid geometry');
    if(stacked){
      const shell=await page.locator('.tp-shell').evaluate(node=>({display:getComputedStyle(node).display,width:node.clientWidth,viewport:innerWidth}));
      assert.equal(shell.display,'block','Mobile shell must stack sidebar and content');
      assert.ok(shell.width<=shell.viewport,'Mobile shell must fit the viewport');
      const sidebar=await page.locator('.tp-sidebar').boundingBox();
      const main=await page.locator('.tp-main').boundingBox();
      assert.ok(sidebar&&main&&main.y>=sidebar.y+sidebar.height-1,'Mobile main must sit below the sidebar');
      assert.ok(main.width>=shell.width-2,'Mobile main must use the full shell width');
    }
    const layout=await page.locator('.tp-main').evaluate(node=>{
      const bounds=node.getBoundingClientRect();
      const overflowing=[...node.querySelectorAll('*')].filter(el=>{
        const rect=el.getBoundingClientRect();
        return rect.width>0&&(rect.right>bounds.right+2||rect.left<bounds.left-2);
      }).slice(0,15).map(el=>({tag:el.tagName,cls:el.getAttribute('class'),left:Math.round(el.getBoundingClientRect().left),right:Math.round(el.getBoundingClientRect().right)}));
      return {clientWidth:node.clientWidth,scrollWidth:node.scrollWidth,overflowing};
    });
    assert.ok(layout.scrollWidth<=layout.clientWidth+2,'Workspace must not overflow horizontally: '+JSON.stringify(layout));
  };
  await assertDuo(false);
  await page.setViewportSize({width:390,height:844});
  await assertDuo(true);
  await page.setViewportSize({width:1440,height:900});
  const hero=page.locator('.tp-hero');
  assert.ok(await hero.evaluate(node=>{
    const art=node.querySelector('.tp-hero-art');
    return art&&Math.abs(art.getBoundingClientRect().width-node.clientWidth)<=2;
  }),'Hero artwork must cover the banner without a clipped left edge');
  assert.match(await page.locator('.tp-progress-local').first().locator('.tp-progress-track>span').evaluate(node=>getComputedStyle(node).backgroundImage),/rgb\(8, 125, 85\).*rgb\(25, 187, 162\)/);
  assert.deepEqual(await ratingCard.locator('linearGradient stop').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('stop-color'))),['#42d4b5','#17a87e','#08734e']);
  assert.equal(await hero.locator('h2 em').evaluate(node=>getComputedStyle(node).color),'rgb(8, 119, 85)','Hero subtitle is green');
  const incompleteAchievement=page.locator('.tp-achievement:not(.is-complete) .tp-progress-track>span').first();
  assert.match(await incompleteAchievement.evaluate(node=>getComputedStyle(node).backgroundImage),/rgb\(67, 169, 206\).*rgb\(22, 141, 159\)/);
  await page.getByRole('button',{name:'План на сегодня',exact:true}).click();
  const todayDialog=page.getByRole('dialog',{name:'План на сегодня',exact:true});
  await todayDialog.waitFor({state:'visible'});
  assert.equal(await todayDialog.locator('.tp-progress-task-group').count(),2);
  await todayDialog.getByRole('button',{name:'Закрыть',exact:true}).click();
  await todayDialog.waitFor({state:'hidden'});
  await page.getByRole('button',{name:'Общий прогресс',exact:true}).click();
  const totalDialog=page.getByRole('dialog',{name:'Общий прогресс',exact:true});
  await totalDialog.waitFor({state:'visible'});
  assert.ok(await totalDialog.locator('.tp-progress-sector').count()>0);
  await totalDialog.getByRole('button',{name:'Посмотреть невыполненные задачи'}).click();
  await totalDialog.waitFor({state:'hidden'});
  await page.locator('.tp-topbar').getByRole('heading',{name:'Задачи',exact:true}).waitFor();
  await page.locator('.tp-work-area .tp-filters').waitFor({state:'visible'});
  assert.equal(await page.getByRole('heading',{name:'Все задачи',exact:true}).count(),0,'Task view must not repeat its title');
  assert.equal(await page.locator('.tp-sidebar').getByRole('button',{name:'Задачи',exact:true}).getAttribute('aria-current'),'page');
  await page.locator('.tp-sidebar').getByRole('button',{name:'Обзор',exact:true}).click();
  await ratingCard.waitFor({state:'visible'});
  const ratingOpen=ratingCard.getByRole('button',{name:'Подробнее о рейтинге эффективности'});
  await ratingOpen.click();
  const ratingModal=page.getByRole('dialog',{name:'Подробности рейтинга эффективности'});
  await ratingModal.waitFor({state:'visible'});
  assert.equal(await ratingModal.locator('.tp-rating-breakdown').count(),4);
  await page.keyboard.press('Escape');
  await ratingModal.waitFor({state:'hidden'});
  assert.ok(await ratingOpen.evaluate(node=>document.activeElement===node),'Rating dialog restores keyboard focus');
  console.log('[Reference dashboard] PASS: desktop and mobile layout, rating dialog and Escape');
  // Exercise the real simplified workspace; the API mock uses the same IDs
  // and contracts as production, without modifying a real account.
  await page.locator('.tp-task-open').filter({hasText:tasks[0].title}).first().click();
  const focus=page.getByRole('dialog',{name:'Фокус задачи'});
  await focus.waitFor({state:'visible'});
  await focus.evaluate(async n=>{await Promise.allSettled(n.getAnimations().map(a=>a.finished));});
  const taskBeforeTimer=await focus.boundingBox();
  await focus.getByRole('button',{name:'Режим концентрации',exact:true}).click();
  const focusTimer=page.locator('.tp-simple-focus-side');
  await focusTimer.waitFor({state:'visible'});
  const taskWithTimer=await focus.boundingBox(),timerBox=await focusTimer.boundingBox();
  assert.ok(taskBeforeTimer&&taskWithTimer&&timerBox);
  assert.ok(Math.abs(taskBeforeTimer.x-taskWithTimer.x)<2&&Math.abs(taskBeforeTimer.width-taskWithTimer.width)<2,'Timer must not shift or resize the centered task');
  assert.ok(timerBox.x+timerBox.width<=taskWithTimer.x,'Timer is in the left gutter');
  const timerSurface=focusTimer.locator('.tp-simple-focus-timer');
  assert.equal(await timerSurface.evaluate(n=>getComputedStyle(n).overflow),'hidden','Round surface clips inner paint, not outer shadow');
  await page.mouse.move(1,1);
  const closeGeometry=locator=>locator.evaluate(async n=>{await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));await Promise.allSettled(n.getAnimations().map(a=>a.finished));const s=getComputedStyle(n);return [s.width,s.height,s.borderRadius,s.backgroundColor,s.borderColor,s.color,s.boxShadow];});
  assert.deepEqual(await closeGeometry(focusTimer.getByRole('button',{name:'Закрыть таймер'})),await closeGeometry(focus.getByRole('button',{name:'Закрыть',exact:true})));
  await focusTimer.getByRole('combobox',{name:'Длительность фокус-сессии'}).selectOption('5');
  await focusTimer.getByRole('button',{name:'Запустить таймер'}).click();
  await focus.getByRole('button',{name:'Закрыть',exact:true}).click();
  const exitWarning=page.locator('.tp-focus-exit-warning');
  await exitWarning.waitFor({state:'visible'});
  const warningBox=await exitWarning.boundingBox(),closeAnchor=await focus.getByRole('button',{name:'Закрыть',exact:true}).boundingBox();
  assert.ok(warningBox&&closeAnchor&&Math.abs(warningBox.x+warningBox.width/2-closeAnchor.x-closeAnchor.width/2)<25,'Warning is anchored to attempted close control');
  assert.equal(await focusTimer.getByRole('alert').count(),0,'Exit warning is detached from timer');
  assert.ok(await focus.isVisible(),'Running timer blocks closing');
  await focusTimer.getByRole('button',{name:'Приостановить таймер'}).click();
  await focus.getByRole('button',{name:'Сохранить и закрыть',exact:true}).click();
  assert.ok(await focus.isVisible(),'Paused timer blocks saving and closing');
  await focusTimer.getByRole('button',{name:'Закрыть таймер'}).click();
  await focusTimer.waitFor({state:'hidden'});
  await focus.getByRole('button',{name:'Режим концентрации',exact:true}).click();
  await focusTimer.waitFor({state:'visible'});
  await focusTimer.getByRole('button',{name:'Запустить таймер'}).click();
  await focusTimer.getByRole('button',{name:'Закрыть таймер'}).click();
  await focusTimer.waitFor({state:'hidden'});
  assert.equal(await exitWarning.count(),0,'Closing the session clears the exit warning and stops the running timer');
  const deletePaint=await readPaint(focus.getByRole('button',{name:'Удалить',exact:true}));
  assert.equal(deletePaint.color,'rgb(182, 61, 77)','focus delete must be red');
  assert.equal(deletePaint.background,'rgba(0, 0, 0, 0)','focus delete must be unfilled');
  assert.notEqual(deletePaint.shadow,'none','Delete has depth');
  const assertAction=async(locator,expected)=>{
    await page.mouse.move(1,1);
    await locator.waitFor({state:'visible'});
    // Wait for CSS transitions to finish, not for an expected color to appear.
    const paint=await locator.evaluate(async node=>{
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      await Promise.allSettled(node.getAnimations().map(animation=>animation.finished));
      const style=getComputedStyle(node);
      return {background:style.backgroundColor,image:style.backgroundImage,shadow:style.boxShadow,role:style.getPropertyValue('--tp-control-final-fill').trim(),legacy:style.getPropertyValue('--tp-reference-paint').trim(),className:node.className};
    });
    assert.equal(paint.background,expected,'Action paint: '+JSON.stringify(paint));
    assert.equal(paint.image,'none');
    assert.notEqual(paint.shadow,'none');
  };
  await assertAction(focus.getByRole('button',{name:'Настроить задачу',exact:true}),'rgb(40, 91, 166)');
  await assertAction(focus.getByRole('button',{name:'Редактировать описание',exact:true}),'rgba(0, 0, 0, 0)');
  await assertAction(focus.getByRole('button',{name:'Спросить ИИ',exact:true}),'rgb(163, 66, 120)');
  const confirm=focus.getByRole('button',{name:'Сохранить и закрыть',exact:true});
  const close=focus.getByRole('button',{name:'Закрыть',exact:true});
  const confirmBox=await confirm.boundingBox(),closeBox=await close.boundingBox();
  assert.equal(confirmBox.width,closeBox.width);
  assert.equal(confirmBox.height,closeBox.height);
  const confirmPaint=await readPaint(confirm);
  await confirm.hover();
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.tp-focus-dialog .tp-save-close')).backgroundColor==='rgb(208, 238, 219)');
  assert.notEqual((await readPaint(confirm)).background,confirmPaint.background);
  await page.mouse.move(1,1);
  await focus.getByRole('button',{name:'Настроить задачу',exact:true}).click();
  const taskSettings=page.getByRole('dialog',{name:'Настройки задачи'});
  await assertAction(taskSettings.getByRole('button',{name:'Редактировать описание',exact:true}),'rgba(0, 0, 0, 0)');
  await assertAction(taskSettings.getByRole('button',{name:'Выбрать в таймлайне',exact:true}),'rgb(163, 66, 120)');
  await taskSettings.locator('#tp-task-shared').click();
  await page.getByRole('button',{name:'Создать ссылку-приглашение'}).click();
  const invite=page.getByRole('textbox',{name:'Ссылка-приглашение'});
  await invite.waitFor({state:'visible'});
  assert.equal(await invite.inputValue(),baseUrl+'/test-page?joinTask=smoke-invite-token');
  await page.getByRole('dialog',{name:'Участники задачи'}).getByRole('button',{name:'Закрыть',exact:true}).click();
  await taskSettings.getByRole('button',{name:'Закрыть',exact:true}).click();
  await focus.getByRole('button',{name:'Редактировать описание'}).click();
  await page.locator('.notes-editor-panel').waitFor({state:'visible'});
  // The actual shared editor must never insert a checklist inside a checkbox.
  const richPanel=page.locator('.notes-editor-panel');
  const richEditor=richPanel.locator('.notes-editor-content');
  const previousHtml=await richEditor.evaluate(node=>node.innerHTML);
  const selectRich=async()=>richEditor.evaluate(node=>{
    node.focus();const range=document.createRange();range.selectNodeContents(node);
    const selection=getSelection();selection.removeAllRanges();selection.addRange(range);
  });
  await richEditor.evaluate(node=>{
    node.innerHTML='<div><strong>Первая строка</strong></div><div>Вторая строка</div>';
    node.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await selectRich();
  await richPanel.getByRole('button',{name:'Чекбоксы',exact:true}).click();
  assert.equal(await richEditor.locator('.note-checkbox-item').count(),2);
  assert.equal(await richEditor.locator('.note-checkbox-item .note-checkbox-item').count(),0);
  await richEditor.locator('.note-checkbox-item > span').first().click();
  await richPanel.getByRole('button',{name:'Чекбоксы',exact:true}).click();
  assert.equal(await richEditor.locator('.note-checkbox-item').count(),2,'Applying checkboxes twice must not nest a list');
  await selectRich();
  await richPanel.getByRole('button',{name:'Обычный текст',exact:true}).click();
  assert.equal(await richEditor.locator('.note-checklist,strong,b,h1,h2,u,em,s').count(),0);
  assert.equal(await richEditor.innerText(),'Первая строка\nВторая строка');
  await richEditor.evaluate(node=>{
    node.innerHTML='<div class="note-checklist"><div class="note-checkbox-item"><input type="checkbox" contenteditable="false"><span>Начало конец</span></div><div class="note-checkbox-item"><input type="checkbox" contenteditable="false"><span>Соседняя строка</span></div></div>';
    node.focus();const range=document.createRange();range.setStart(node.querySelector('.note-checkbox-item > span').firstChild,7);range.collapse(true);
    getSelection().removeAllRanges();getSelection().addRange(range);
    const clipboardData=new DataTransfer();clipboardData.setData('text/plain','Первая\nВторая\nТретья');
    node.dispatchEvent(new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true}));
  });
  assert.equal(await richEditor.locator('.note-checkbox-item').count(),4,'Multiline paste should create sibling items');
  assert.equal(await richEditor.locator('.note-checkbox-item .note-checkbox-item').count(),0);
  assert.deepEqual(await richEditor.locator('.note-checkbox-item > span').allTextContents(),['Начало Первая','Вторая','Третьяконец','Соседняя строка']);
  await richEditor.evaluate(node=>{
    node.innerHTML='<div><strong>До <em>выделение</em> после</strong></div>';
    node.focus();const range=document.createRange();range.selectNodeContents(node.querySelector('em'));
    getSelection().removeAllRanges();getSelection().addRange(range);
  });
  await richPanel.getByRole('button',{name:'Обычный текст',exact:true}).click();
  assert.equal(await richEditor.innerText(),'До выделение после');
  assert.deepEqual(await richEditor.locator('strong').allTextContents(),['До ',' после']);
  assert.equal(await richEditor.locator('em').count(),0);
  await richEditor.evaluate((node,html)=>{node.innerHTML=html;node.dispatchEvent(new Event('input',{bubbles:true}));},previousHtml);
  console.log('[Rich editor] PASS: flat checklist, repeat format and reset');
  const simpleLauncher=page.locator('.tp-floating-layer .tp-mascot');
  await simpleLauncher.hover();
  assert.equal(await page.locator('.tp-floating-layer .tp-assistant:visible').count(),0,'Hover must not open chat');
  await simpleLauncher.click();
  const simpleChat=page.locator('.tp-floating-layer .tp-assistant:not([hidden])');
  await simpleChat.waitFor({state:'visible'});
  // Trial hit-testing verifies that the notes editor does not intercept clicks.
  await simpleChat.locator('textarea').click({trial:true});
  await simpleChat.getByRole('button',{name:'Закрыть чат'}).click();
  await page.locator('.notes-editor-panel').getByRole('button',{name:'Закрыть заметки'}).click();
  taskContextSmokeEnabled=true;
  taskContextHistory.push({id:'smoke-task-history',role:'assistant',content:'История именно этой задачи',createdAt:new Date().toISOString()});
  await focus.getByRole('button',{name:'Спросить ИИ'}).click();
  const contextSpeech=page.locator('.tp-task-context-speech');
  await contextSpeech.getByText('Загружаю контекст задачи',{exact:true}).waitFor();
  await simpleChat.getByText('История именно этой задачи',{exact:true}).waitFor({timeout:8000});
  assert.equal(await page.locator('.tp-task-chat:visible').count(),0);
  assert.equal(await page.locator('.tp-chat-modal-backdrop:visible').count(),0);
  const selectedChat=page.locator('.tp-floating-layer .tp-assistant:not([hidden]):not([data-tp-exiting="true"])');
  const contextTrigger=selectedChat.locator('.tp-chat-context-trigger');
  await contextTrigger.waitFor({state:'visible'});
  assert.equal(await contextTrigger.innerText(),tasks[0].title);
  assert.ok(await contextTrigger.evaluate(node=>{const title=node.querySelector('span'),heading=node.closest('.tp-chat-heading'),cap=heading?.parentElement?.querySelector('.tp-chat-capabilities-button');return !!title&&!!cap&&getComputedStyle(title).whiteSpace==='nowrap'&&node.getBoundingClientRect().right<=cap.getBoundingClientRect().left+1;}),'Context title must remain on one line without overlapping chat capabilities');
  await simpleChat.locator('textarea').fill('Контекстный вопрос');
  await simpleChat.getByRole('button',{name:'Отправить',exact:true}).click();
  await simpleChat.getByText('Ответ только по этой задаче',{exact:true}).waitFor();
  assert.equal(taskContextWrites,1);
  // Both panels stay mounted; wait for the selected panel, not the outgoing
  // panel during the short exit animation.
  await contextTrigger.click();
  await selectedChat.locator('.tp-chat-context-menu').getByRole('button',{name:'Общий чат',exact:true}).click();
  await selectedChat.locator('.tp-chat-context-trigger[title="Общий чат"]').waitFor({state:'visible'});
  assert.equal(await selectedChat.getByText('История именно этой задачи',{exact:true}).count(),0);
  assert.equal(await selectedChat.getByText('Ответ только по этой задаче',{exact:true}).count(),0);
  await contextTrigger.click();
  await selectedChat.locator('.tp-chat-context-menu').getByRole('button',{name:tasks[0].title,exact:true}).click();
  await selectedChat.getByText('Ответ только по этой задаче',{exact:true}).waitFor();
  assert.equal(await contextTrigger.innerText(),tasks[0].title);
  assert.equal(taskContextWrites,1,'Context changes must not repeat the task request');
  await page.waitForFunction(()=>document.querySelectorAll('.tp-floating-layer .tp-assistant:not([hidden])').length===1);
  // Close the chat first because the ordinary floating panel can cover the
  // right edge of the centered focus window at this viewport.
  await simpleChat.getByRole('button',{name:'Закрыть чат'}).click();
  await simpleChat.waitFor({state:'hidden'});
  await focus.getByRole('button',{name:'Закрыть',exact:true}).click();
  await focus.waitFor({state:'hidden'});
  await simpleLauncher.click();
  await simpleChat.getByText('Помощник по задачам',{exact:true}).waitFor();
  assert.equal(await simpleChat.getByText('История именно этой задачи',{exact:true}).count(),0);
  assert.equal(await simpleChat.getByText('Ответ только по этой задаче',{exact:true}).count(),0);
  await simpleChat.getByRole('button',{name:'Закрыть чат'}).click();
  await simpleChat.waitFor({state:'hidden'});
  await page.locator('.tp-task-open').filter({hasText:tasks[0].title}).first().click();
  await focus.getByRole('button',{name:'Спросить ИИ'}).click();
  await contextSpeech.waitFor({state:'visible'});
  await focus.getByRole('button',{name:'Закрыть',exact:true}).click();
  await contextSpeech.waitFor({state:'hidden'});
  await page.waitForTimeout(2600);
  assert.equal(await simpleChat.count(),0,'Closing focus must cancel the pending chat opening');
  taskContextSmokeEnabled=false;
  console.log('[Simple contextual Planik] PASS: floating task history, scoped send, general reset and cancelled intro');
  await page.goto(baseUrl+'/test-page?joinTask=smoke-invite-token',{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'Принять приглашение'}).click();
  await page.getByRole('dialog',{name:'Фокус задачи'}).waitFor({state:'visible'});
  await page.locator('.tp-task-open').filter({hasText:tasks[0].title}).first().locator('.tp-shared-icon').waitFor({state:'visible'});
  console.log('[Simple collaboration] PASS: share, invitation, row icon and chat above description');
  smokeNotices.push({id:'smoke-system-notice',eventKey:'monitoring:smoke',content:'Системное уведомление из истории',createdAt:new Date().toISOString(),readAt:new Date().toISOString()});
  await page.goto(baseUrl+'/test-page',{waitUntil:'domcontentloaded'});
  await page.locator('.tp-main .tp-board').waitFor({state:'visible'});
  quickHistory.push({id:'pre-reset-old',role:'assistant',content:'Старая переписка до очистки',createdAt:startedAt},{id:'smoke-checkup',role:'assistant',content:'Плановый ИИ-чекап из истории',createdAt:new Date().toISOString()});
  const longUserText='Длинное сообщение пользователя: '+('Проверяем перенос текста и ширину сообщения. '.repeat(12)).trim();
  quickHistory.push({id:'smoke-long-user',role:'user',content:longUserText,createdAt:new Date().toISOString()},
    {id:'smoke-inline-ref',role:'assistant',content:'Первый шаг [[task_ref='+tasks[0].id+']]\nВторой шаг без ссылки',createdAt:new Date(Date.now()+1).toISOString()});
  await simpleLauncher.click();
  await simpleChat.getByText('Плановый ИИ-чекап из истории',{exact:true}).waitFor();
  const userBubble=simpleChat.locator('.tp-chat-turn.mine > .tp-chat-message').filter({hasText:'Длинное сообщение пользователя:'});
  await userBubble.waitFor();
  assert.ok(await userBubble.evaluate(node=>{const body=node.querySelector('.tp-message-body');return body&&body.scrollWidth<=body.clientWidth+2&&node.scrollWidth<=node.clientWidth+2&&node.getBoundingClientRect().width>100;}),'User message must wrap without clipping');
  const inlineRef=simpleChat.locator('.tp-chat-message').filter({hasText:'Первый шаг'});
  const linkedButton=inlineRef.getByRole('button',{name:tasks[0].title,exact:true});
  await linkedButton.waitFor();
  assert.ok(await inlineRef.evaluate(node=>{const link=node.querySelector('.tp-task-references');const next=[...node.querySelectorAll('div')].find(el=>el.textContent==='Второй шаг без ссылки');return !!link&&!!next&&!!(link.compareDocumentPosition(next)&Node.DOCUMENT_POSITION_FOLLOWING);}), 'Task link should precede the next text line');
  assert.equal(await simpleChat.getByText('Старая переписка до очистки',{exact:true}).count(),1,'Account history must include messages from before this browser opened the chat');
  const chatScroll=simpleChat.locator('.tp-chat-list');
  assert.ok(await chatScroll.evaluate(node=>node.scrollHeight-node.clientHeight-node.scrollTop<=3),'Opening history must scroll to the latest message');
  await simpleChat.getByText('Системное уведомление из истории',{exact:true}).waitFor();
  await simpleChat.locator('textarea').fill('Проверка сохранения сообщения');
  await simpleChat.getByRole('button',{name:'Отправить',exact:true}).click();
  await simpleChat.getByText('Ответ из сохранённой истории',{exact:true}).waitFor();
  // Final text can render before the stream completion event is committed.
  // Wait for the real terminal state; a stuck stream still fails this test.
  await simpleChat.locator('.tp-chat-message.is-streaming').waitFor({state:'hidden',timeout:10000});
  assert.equal(quickWrites,1);
  assert.equal(await simpleChat.locator('.tp-chat-message.is-streaming').count(),0);
  assert.equal(await simpleChat.getByText('Быстрое вступление',{exact:true}).count(),0);
  await page.locator('.tp-topbar h1').click();
  await simpleChat.waitFor({state:'hidden'});
  await page.reload({waitUntil:'domcontentloaded'});
  await simpleLauncher.click();
  await simpleChat.getByText('Проверка сохранения сообщения',{exact:true}).waitFor();
  await simpleChat.getByText('Старая переписка до очистки',{exact:true}).waitFor();
  await simpleChat.getByText('Плановый ИИ-чекап из истории',{exact:true}).waitFor();
  assert.ok(await chatScroll.evaluate(node=>node.scrollHeight-node.clientHeight-node.scrollTop<=3),'Reopening history after reload must scroll to the bottom');
  assert.equal(await simpleChat.getByText('Ответ из сохранённой истории',{exact:true}).count(),1);
  await simpleChat.getByText('Системное уведомление из истории',{exact:true}).waitFor();
  assert.equal(await simpleChat.locator('.tp-chat-system-notice').count(),1);
  assert.equal(await simpleChat.locator('.tp-chat-message .tp-message-actions').count(),0,'Actions must be below the message, not in its card');
  assert.ok(await simpleChat.locator('.tp-chat-turn > .tp-message-actions').count()>0);
  console.log('[Simple quick chat] PASS: account history, initial bottom scroll, persisted new messages, external actions, checkup and reload');
  await simpleChat.getByRole('button',{name:'Закрыть чат'}).click();
  await simpleChat.waitFor({state:'hidden'});
  await page.locator('.tp-sidebar').getByRole('button',{name:'Заметки',exact:true}).click();
  const noteCreate=page.locator('.tp-notes-area .standalone-notes-create').first();
  await noteCreate.waitFor({state:'visible'});
  await page.mouse.move(1,1);
  await assertFilled(noteCreate,violet,'New note');
  const groupPaint=await readPaint(page.locator('.tp-notes-area .standalone-group-add'));
  assert.equal(groupPaint.background,'rgb(252, 251, 255)','New group must use neutral surface');
  console.log('[Simple note controls] PASS');
  if(tasks[6]){
    // Use a stable middle-of-day Moscow time rather than the CI runner's
    // current hour (which may put the drag next to the sticky header or
    // the end of the scrollable grid).
    const calendarDay=new Intl.DateTimeFormat('sv-SE',{timeZone:user.timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    tasks[6].dueDate=new Date(calendarDay+'T12:15:00+03:00').toISOString();
    // Force several tasks into the same hour to exercise intrinsic track sizing.
    for(const task of tasks.slice(7,11))task.dueDate=tasks[6].dueDate;
    await page.goto(baseUrl+'/test-page',{waitUntil:'domcontentloaded'});
    await page.locator('.tp-overview-task-list').waitFor();
    assert.equal(await page.locator('.tp-calendar-view-switch').count(),0,'Overview no longer embeds the calendar');
    await page.locator('.tp-sidebar').getByRole('button',{name:'Календарь',exact:true}).click();
    assert.equal(await page.getByRole('button',{name:'Месяц',exact:true}).getAttribute('aria-pressed'),'true');
    await page.getByRole('button',{name:'Неделя',exact:true}).click();
    const week=page.locator('.tp-full-calendar .tp-calendar-week');
    if(tasks[4]){
      const subtask=week.locator('[data-tp-calendar-task="'+tasks[4].id+'"]');
      await subtask.waitFor();
      assert.equal(await subtask.evaluate(node=>node.style.getPropertyValue('--tp-calendar-task-color')),spheres[0].color,'Subtask without a stored sector inherits the parent color');
      const paint=await subtask.evaluate(node=>{
        const stripe=node.querySelector('.tp-calendar-entry-mark');
        const root=node.closest('.tp-workspace');
        const style=getComputedStyle(node);
        return {background:style.backgroundColor,border:style.borderTopColor,stripe:getComputedStyle(stripe).backgroundColor,light:root.classList.contains('tp-light')};
      });
      assert.equal(paint.stripe,'rgb(139, 92, 246)','Only the stripe uses the inherited sector color');
      assert.equal(paint.background,paint.light?'rgb(241, 245, 249)':'rgb(48, 58, 72)','Subtask background remains neutral');
    }
    const card=week.locator('[data-tp-calendar-task="'+tasks[6].id+'"]');
    await card.waitFor();
    const original=tasks[6].dueDate;
    const source=await card.evaluate(node=>({day:node.closest('[data-calendar-day]').dataset.calendarDay,time:node.closest('[data-calendar-drop-time]').dataset.calendarDropTime}));
    const hour=Number(source.time.slice(0,2));
    const nextTime=String(hour===23?22:hour+1).padStart(2,'0')+':00';
    const target=week.locator('[data-calendar-day="'+source.day+'"] [data-calendar-drop-time="'+nextTime+'"]');
    const hourLayout=await card.evaluate(node=>{
      const slot=node.closest('[data-calendar-drop-time]');
      const bounds=slot.getBoundingClientRect();
      return Array.from(slot.querySelectorAll('[data-tp-calendar-task]')).map(entry=>{
        const rect=entry.getBoundingClientRect();return rect.top>=bounds.top-1&&rect.bottom<=bounds.bottom+1;
      });
    });
    assert.ok(hourLayout.every(Boolean),'All task cards must fit inside the hour track, including in the taller scroll viewport');
    // Center both rows inside the actual scrolling grid before beginning the
    // native mouse drag. Playwright dragTo may scroll the target after
    // mousedown, moving the source or putting it below the sticky header.
    await target.evaluate((node,id)=>{
      const grid=node.closest('.tp-calendar-grid');
      const source=grid.querySelector('[data-tp-calendar-task="'+id+'"]');
      const outer=grid.getBoundingClientRect(),a=source.getBoundingClientRect(),b=node.getBoundingClientRect();
      grid.scrollTop+=((a.top+b.bottom)/2)-(outer.top+outer.height/2);
    },tasks[6].id);
    const from=await card.boundingBox(),to=await target.boundingBox();
    assert.ok(from&&to,'Both drag endpoints must have geometry');
    const start={x:from.x+from.width/2,y:from.y+from.height/2};
    const end={x:to.x+to.width/2,y:to.y+to.height/2};
    const hits=await page.evaluate(({start,end,id,time})=>({
      source:document.elementFromPoint(start.x,start.y)?.closest('[data-tp-calendar-task]')?.getAttribute('data-tp-calendar-task')===id,
      target:document.elementFromPoint(end.x,end.y)?.closest('[data-calendar-drop-time]')?.getAttribute('data-calendar-drop-time')===time
    }),{start,end,id:tasks[6].id,time:nextTime});
    assert.deepEqual(hits,{source:true,target:true},'Both drag endpoints must be unobstructed');
    await page.mouse.move(start.x,start.y);
    await page.mouse.down();
    try{
      await page.mouse.move(start.x+4,start.y+8,{steps:4});
      await page.mouse.move(end.x,end.y,{steps:12});
      // Chromium needs a second mousemove over the target to send dragover.
      await page.mouse.move(end.x+1,end.y);
      await page.waitForFunction(({day,time})=>document.querySelector('[data-calendar-day="'+day+'"] [data-calendar-drop-time="'+time+'"]')?.classList.contains('is-drop-active'),{day:source.day,time:nextTime});
      const request=page.waitForRequest(req=>req.method()==='PATCH'&&new URL(req.url()).pathname==='/api/tasks/'+tasks[6].id);
      await page.mouse.up();
      const saved=await request;
      assert.equal(saved.postDataJSON().dueDate,new Date(source.day+'T'+nextTime+':00+03:00').toISOString(),'Drag must submit the exact local hour');
    }finally{await page.mouse.up();}
    await page.waitForFunction(({id,time})=>document.querySelector('[data-tp-calendar-task="'+id+'"]')?.closest('[data-calendar-drop-time]')?.getAttribute('data-calendar-drop-time')===time,{id:tasks[6].id,time:nextTime});
    assert.notEqual(tasks[6].dueDate,original,'Week drag must persist the actual new deadline');
    console.log('[Simple weekly drag] PASS: precise hour drop persisted');
    await target.locator('.tp-calendar-slot-label').click();
    const slotMenu=page.getByRole('group',{name:'Что добавить',exact:true});
    await slotMenu.waitFor({state:'visible'});
    const layers=await slotMenu.evaluate(menu=>{
      const mascot=document.querySelector('.tp-floating-layer .tp-mascot-dressing');
      return {menu:Number(getComputedStyle(menu).zIndex),mascot:mascot?Number(getComputedStyle(mascot).zIndex):null};
    });
    assert.ok(layers.mascot!==null&&layers.menu>layers.mascot,'Calendar creation menu must be above floating Planik at every selected hour');
    await slotMenu.getByRole('button',{name:'Задачу',exact:true}).click();
    const newTask=page.getByRole('dialog',{name:'Настройки задачи'});
    assert.equal(await newTask.locator('#tp-task-due').inputValue(),source.day+'T'+nextTime);
    await newTask.getByRole('button',{name:'Закрыть',exact:true}).click();
    await newTask.waitFor({state:'hidden'});
    await target.locator('.tp-calendar-slot-label').click();
    await slotMenu.getByRole('button',{name:'Событие',exact:true}).click();
    const newEvent=page.getByRole('dialog',{name:'Событие календаря'});
    assert.equal(await newEvent.locator('input[type=datetime-local]').inputValue(),source.day+'T'+nextTime);
    await newEvent.getByRole('button',{name:'Закрыть',exact:true}).click();
    await newEvent.waitFor({state:'hidden'});
    await target.locator('.tp-calendar-slot-label').click();
    await slotMenu.getByRole('button',{name:'Напоминание',exact:true}).click();
    const newReminder=page.getByRole('dialog',{name:'Напоминание'});
    assert.equal(await newReminder.locator('input[type=datetime-local]').inputValue(),source.day+'T'+nextTime);
    await newReminder.getByRole('button',{name:'Закрыть',exact:true}).click();
    console.log('[Simple calendar slot] PASS: all three creation types inherit the selected hour');
  }
  assert.deepEqual(failures,[],'Browser runtime errors: '+failures.join('\n'));
}catch(error){
  console.error('[Guided browser] FAIL '+(error.stack??error));
  // Distinguish a hidden launcher from a genuine missing mascot or covering
  // modal when CI fails; retain the real pointer interaction and assertions.
  try {
    const activePage=browser?.contexts()[0]?.pages()[0];
    if(activePage) console.error('[Browser state]',JSON.stringify(await activePage.evaluate(()=>({
      path:location.pathname, viewport:[innerWidth,innerHeight],
      launcher:[...document.querySelectorAll('.planik-launcher-button .planik-body-surface')].map(el=>({
        visibility:getComputedStyle(el).visibility,rect:el.getBoundingClientRect().toJSON(),
        surface:el.closest('[data-mascot-surface]')?.getAttribute('data-mascot-surface')
      })),
      dialogs:[...document.querySelectorAll('[aria-modal="true"],.modal-backdrop,.ai-chat-expanded-backdrop,.integration-menu__popup')].map(el=>({
        className:String(el.className),visibility:getComputedStyle(el).visibility,
        rect:el.getBoundingClientRect().toJSON()
      }))
    }))));
  } catch { /* Diagnostics must not replace the original failure. */ }
  if(failures.length) console.error(failures.slice(0,8).join('\n'));
  console.error(previewOutput.slice(-1500));
  process.exitCode=1;
}finally{
  await browser?.close();
  preview.kill('SIGTERM');
  process.exit(process.exitCode ?? 0);
}
