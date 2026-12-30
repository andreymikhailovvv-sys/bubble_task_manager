
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MASCOT_SKINS, effectiveMascotSkin, findMascotSkin } from '../src/config/mascot-skins.js';
import { wardrobeState } from '../src/services/mascot-wardrobe.service.js';
const read=(path:string)=>readFileSync(new URL(path,import.meta.url),'utf8');
test('only released skins are available; maestro requires level six and max inherits northern',()=>{
 assert.deepEqual(MASCOT_SKINS.filter(s=>s.variant!=='nutrition').map(s=>[s.variant,s.id,s.rank]),[['planner','classic',0],['planner','cat',0],['planner','northern',2],['planner','maestro',0],['planner','zoomer',2],['planner','pirate',2],['planner','wizard',3],['planner','ninja',3],['planner','space',3],['planner','gandalf',0],['planner','potter',0],['planner','jedi',0],['economic','classic',0],['economic','cat',0],['economic','king',3],['economic','banker',2],['economic','doctor-finance',0]]);
 assert.equal(findMascotSkin('planner','aviator'),undefined);
 assert.equal(effectiveMascotSkin('planner','maestro',0),'classic');
 assert.equal(effectiveMascotSkin('planner','maestro',3),'classic');
 assert.equal(effectiveMascotSkin('planner','maestro',0,new Set([6])),'maestro');
 assert.equal(effectiveMascotSkin('planner','northern',1),'classic');
 assert.equal(effectiveMascotSkin('planner','northern',2),'northern');
 assert.equal(effectiveMascotSkin('planner','wizard',2),'classic');
 assert.equal(effectiveMascotSkin('planner','wizard',3),'wizard');
 assert.equal(effectiveMascotSkin('economic','reserve',3),'classic');
 for(const [variant,id] of [['planner','zoomer'],['economic','banker']] as const){
  assert.equal(effectiveMascotSkin(variant,id,0),'classic');
  assert.equal(effectiveMascotSkin(variant,id,2),id);
  assert.equal(effectiveMascotSkin(variant,id,3),id);
 }
 assert.equal(findMascotSkin('economic','zoomer'),undefined);
 assert.equal(findMascotSkin('planner','banker'),undefined);
});
test('expired or downgraded user sees classic but stored preference remains untouched',()=>{
 const base={id:'u',subscriptionPlan:'max',subscriptionExpiresAt:new Date('2026-12-01'),plannerMascotSkin:'wizard',economicMascotSkin:'reserve'};
 const active=wardrobeState(base,new Date('2026-11-24'));
 assert.deepEqual(active.selected,{planner:'wizard',economic:'classic',nutrition:'classic'});
 const expired=wardrobeState(base,new Date('2026-12-01'));
 assert.deepEqual(expired.selected,{planner:'classic',economic:'classic',nutrition:'classic'});
 assert.equal(expired.catalog.length,22);
 assert.equal(base.plannerMascotSkin,'wizard');
 assert.equal(wardrobeState({...base,subscriptionPlan:'pro'},new Date('2026-11-24')).selected.economic,'classic');
});
test('each catalogue outfit has SVG art and the original rig stays in front of it',()=>{
 const art=read('../../client/src/components/MascotSkinArtwork.tsx');
 const rig=read('../../client/src/components/PlanikMascot.tsx');
 const modal=read('../../client/src/components/MascotWardrobe.tsx');
 const css=read('../../client/src/components/MascotWardrobe.css');
 assert.ok(art.includes("case 'maestro'"));
 const refined=read('../../client/src/components/RefinedMascotSkins.tsx');
 assert.match(refined,/skinId==='northern'/);
 assert.match(refined,/wizard-cape-back/);
 assert.ok(rig.indexOf('layer="rear"')<rig.indexOf('className="planik-body-surface"'));
 assert.ok(rig.indexOf('layer="front"')>rig.indexOf('className="planik-body-surface"'));
 assert.ok(rig.indexOf('<MascotSkinArtwork')<rig.indexOf('className="planik-notif-static"'));
 assert.match(rig,/planik-showcase-arm/);
 assert.match(modal,/skin\.rank<=wardrobe\.rank/);
 assert.match(modal,/element\.showModal\(\)/);
 assert.match(css,/wardrobe-leave/);
 assert.match(css,/wardrobe-enter/);
 assert.match(css,/prefers-reduced-motion/);
 const route=read('../src/routes/api.ts');
 assert.match(route,/put\('\/mascot-wardrobe', requireAuth, taskProposalSameOrigin/);
 const service=read('../src/services/mascot-wardrobe.service.ts');
 assert.match(service,/rank < skin.rank/);
 assert.match(service,/subscriptionExpiresAt:\{equals:user.subscriptionExpiresAt,gt:new Date\(\)\}/);
});

test('wardrobe hover is pointer-driven, and catalogue fade only indicates remaining scroll content',()=>{
 const modal=read('../../client/src/components/MascotWardrobe.tsx');
 const css=read('../../client/src/components/MascotWardrobe.css');
 assert.match(modal,/event\.detail>0\)event\.currentTarget\.blur\(\)/);
 assert.match(modal,/pointerover/);
 assert.match(modal,/scrollHeight-element\.clientHeight-element\.scrollTop>2/);
 assert.match(css,/scrollbar-width:none/);
 assert.match(css,/data-more-below="true"\] \.mascot-wardrobe-list-fade/);
 assert.doesNotMatch(css,/\.mascot-wardrobe-anchor:focus-within/);
});

test('approved skins override only their selected normal reactions and preview never equips',()=>{
 const rig=read('../../client/src/components/PlanikMascot.tsx');
 const modal=read('../../client/src/components/MascotWardrobe.tsx');
 const art=read('../../client/src/components/RefinedMascotSkins.tsx');
 assert.match(rig,/north && mode === 'hover' \? <NorthernHover/);
 assert.match(rig,/wizard && mode === 'hover' \? <WizardHover/);
 assert.match(rig,/wizard && mode === 'thinking' \? <WizardCards/);
 assert.match(modal,/previewMode=\{previewMode\}/);
 assert.match(modal,/setReplay\(v=>v\+1\)/);
 assert.match(art,/Math\.atan2\(dy,dx\)/);
 assert.match(art,/\[0,1,2,3\]/);
});

test('shirt outfits share the classic viewport and retain normal hover after the phone is hidden',()=>{
 const rig=read('../../client/src/components/PlanikMascot.tsx');
 const art=read('../../client/src/components/ShirtMascotSkins.tsx');
 const css=read('../../client/src/components/PlanikMascot.css');
 const wardrobe=read('../../client/src/components/MascotWardrobe.css');
 assert.match(rig,/viewBox="35 32 345 275"/);
 assert.doesNotMatch(rig,/viewBox=\{refined/);
 assert.doesNotMatch(wardrobe,/aspect-ratio:394\/325/);
 assert.match(rig,/zoomer && \(mode==='idle'\|\|mode==='hover'\)/);
 assert.match(rig,/banker && mode==='income' \? <BankerMoney/);
 assert.match(css,/zoomer-restore-hover 1\.3s steps\(1,end\) both/);
 assert.match(art,/className="zoomer-phone-back"/);
 assert.match(art,/className="shirt-collar"/);
 assert.ok(rig.indexOf('shirt-search-holding-arm')<rig.indexOf('<rect x="80" y="151"'));
 assert.match(rig,/shirtSkin \? null : north \? <><path d="M102 216/);
});

test('adventure skins respect tiers, keep the covered eye hidden outside hover and reuse the original body',()=>{
 for(const [id,rank] of [['pirate',2],['ninja',3],['space',3]] as const){
  assert.equal(effectiveMascotSkin('planner',id,rank-1),'classic');
  assert.equal(effectiveMascotSkin('planner',id,rank),id);
  assert.equal(findMascotSkin('economic',id),undefined);
 }
 const rig=read('../../client/src/components/PlanikMascot.tsx');
 const css=read('../../client/src/components/PlanikMascot.css');
 const art=read('../../client/src/components/AdventureMascotSkins.tsx');
 assert.match(rig,/viewBox="35 32 345 275"/);
 assert.match(rig,/pirate && mode==='thinking' \? <PirateMap/);
 assert.match(rig,/space && mode==='thinking' \? <SpaceSignal/);
 assert.match(css,/\[data-skin=pirate\] \.planik-eye-right\{visibility:hidden\}/);
 assert.match(css,/ninja-scan 2\.1s ease-in-out infinite/);
 assert.match(art,/className="ninja-notebook-scene"/);
 assert.match(art,/className="ninja-chopsticks-arm"/);
 assert.doesNotMatch(art,/className="ninja-bomb"/);
 assert.match(css,/space-weightless 7s ease-in-out infinite/);
 assert.match(art,/className="pirate-eye-patch"/);
 assert.match(art,/className="ninja-ready"/);
});

test('both cat outfits require level five, persist after expiry and preserve independent selections',()=>{
 for(const variant of ['planner','economic'] as const){
  assert.equal(findMascotSkin(variant,'cat')?.rank,0);
  for(const rank of [0,1,2,3]){assert.equal(effectiveMascotSkin(variant,'cat',rank),'classic');assert.equal(effectiveMascotSkin(variant,'cat',rank,new Set([5])),'cat');}
 }
 const base={id:'u',subscriptionPlan:'pro',subscriptionExpiresAt:new Date('2026-11-01'),plannerMascotSkin:'cat',economicMascotSkin:'cat'};
 assert.deepEqual(wardrobeState(base,new Date('2026-11-24')).selected,{planner:'classic',economic:'classic',nutrition:'classic'});
 assert.deepEqual(wardrobeState(base,new Date('2026-11-24'),new Set([5])).selected,{planner:'cat',economic:'cat',nutrition:'classic'});
 assert.deepEqual(wardrobeState({...base,economicMascotSkin:'classic'},new Date('2026-11-24'),new Set([5])).selected,{planner:'cat',economic:'classic',nutrition:'classic'});
 const rig=read('../../client/src/components/PlanikMascot.tsx');
 const art=read('../../client/src/components/CatMascotEars.tsx');
 const css=read('../../client/src/components/PlanikMascot.css');
 const modal=read('../../client/src/components/MascotWardrobe.tsx');
 assert.ok(rig.includes('<CatMascotEars suffix={gradientSuffix} variant={variant}/>'));
 assert.ok(rig.indexOf('<CatMascotEars')<rig.indexOf('className="planik-body-surface"'));
 assert.match(rig,/viewBox="35 32 345 275"/);
 assert.match(art,/className="cat-ear-left"/);
 assert.match(art,/className="cat-ear-right"/);
 assert.match(art,/translate\(430 0\) scale\(-1 1\)/);
 assert.match(css,/\[data-skin="cat"\]\[data-mode="thinking"\] \.cat-ear-left\{animation:cat-ear-left-think 2\.8s/);
 assert.match(css,/\[data-skin="cat"\]\[data-mode="thinking"\] \.cat-ear-right\{animation:cat-ear-right-think 3\.5s ease-in-out -\.9s/);
 // Cat uses the shared planner preview list, including both confirmed-send gestures.
 assert.match(modal,/const specialModes:[^\n]+\n\s*\? \['idle','hover','thinking','income','expense'\]\s*:\s*\['wizard','pirate','space','ninja','northern','zoomer'\]\.includes\(selected\)\s*\? \['idle','hover','thinking','telegram-send','mail-send'\]\s*:\s*\['idle','thinking','telegram-send','mail-send'\]/);
});

test('managed desktop mascots retain selected skin and switch to modal or embedded chat anchors',()=>{
 const app=read('../../client/src/App.tsx');
 const econ=read('../../client/src/EconomicApp.tsx');
 const frame=read('../../client/src/components/QuickAiLauncherFrame.tsx');
 const rig=read('../../client/src/components/PlanikMascot.tsx');
 const wardrobe=read('../../client/src/components/MascotWardrobe.tsx');
 const css=read('../../client/src/components/PlanikMascot.css');
 const econCss=read('../../client/src/EconomicApp.css');
 assert.ok(app.includes('modalMascot={mascotSurface.modal}'));
 assert.ok(app.includes('embeddedChatTarget={hasGeneralAiPane ? fullscreenChatTarget : null}'));
 assert.ok(app.includes('showPlanik={false}'));
 assert.ok(frame.includes('--mascot-chat-bottom'));
 assert.ok(econ.includes('arrivalKey={mascotSurface.arrivalKey}'));
 assert.ok(rig.includes("skinOverride ?? identity?.skinId ?? 'classic'"));
 assert.ok(rig.includes("banker && mode==='hover' && <BankerMoney"));
 assert.ok(!rig.includes("banker && mode==='idle' && <BankerMoney"));
 assert.ok(wardrobe.includes('.sort((a,b)=>a.rank-b.rank)'));
 for (const animation of ['snow','phone','gold','portal','smoke','beam']) assert.ok(css.includes('@keyframes mascot-'+animation+'-enter'),animation);
 assert.ok(econCss.includes('.econ-root.econ-dialog-layer{background:transparent!important}'));
});

test('split timeline, modal rails and money cloud keep their explicit surface rules',()=>{
 const css=read('../../client/src/styles.css');
 const mascot=read('../../client/src/components/PlanikMascot.css');
 const art=read('../../client/src/components/MascotArrivalEffects.tsx');
 const frame=read('../../client/src/components/QuickAiLauncherFrame.tsx');
 const app=read('../../client/src/App.tsx');
 assert.ok(css.includes('.timeline-canvas-inner>*{margin:0!important}'));
 assert.ok(mascot.includes('mascot-money-cloud'));
 assert.ok(art.includes('mascot-money-piece'));
 assert.ok(frame.includes('data-quick-hover={hovered}'));
 assert.ok(app.includes('hideToggle={Boolean((focusedTask && !embeddedFocusActive) || isFocusModeOpen)}'));
});

test('royal Economic outfit requires Maximum and renders its three poses',()=>{
 assert.equal(findMascotSkin('planner','king'),undefined);
 for(const rank of [0,1,2]) assert.equal(effectiveMascotSkin('economic','king',rank),'classic');
 assert.equal(effectiveMascotSkin('economic','king',3),'king');
 const base={id:'u',subscriptionPlan:'max',subscriptionExpiresAt:new Date('2026-12-01'),plannerMascotSkin:'classic',economicMascotSkin:'king'};
 assert.equal(wardrobeState(base,new Date('2026-11-25')).selected.economic,'king');
 assert.equal(wardrobeState({...base,subscriptionPlan:'pro'},new Date('2026-11-25')).selected.economic,'classic');
 const rig=read('../../client/src/components/PlanikMascot.tsx');
 const art=read('../../client/src/components/KingMascotSkin.tsx');
 const css=read('../../client/src/components/PlanikMascot.css');
 for(const name of ['KingThrone','KingOutfit','KingGesture']) assert.ok(rig.includes(name));
 assert.ok(art.includes("mode==='thinking'"));
 assert.ok(css.includes('king-tip-crown'));
 assert.ok(css.includes('king-ruby-glow'));
});
test('money arrivals use front and rear clouds with different materials and delayed particles',()=>{
 const rig=read('../../client/src/components/PlanikMascot.tsx');
 const art=read('../../client/src/components/MascotArrivalEffects.tsx');
 const css=read('../../client/src/components/PlanikMascot.css');
 assert.ok(rig.includes('layer="rear"'));
 assert.ok(art.includes("skinId==='banker'?'is-note':'is-coin'"));
 assert.ok(art.includes("skinId==='king'"));
 assert.ok(css.includes('[data-skin=king]'));
 assert.ok(art.includes('animationDelay:'));
 assert.ok(art.includes('animationDuration:'));
 assert.ok(css.includes('mascot-money-drift'));
 assert.ok(css.includes('mascot-cloud-reveal'));
});

test('thinking is available in wardrobe previews for both modules and every outfit',()=>{
 const modal=read('../../client/src/components/MascotWardrobe.tsx');
 assert.match(modal,/variant==='economic'\s*\? \['idle','hover','thinking','income','expense'\]/);
 assert.match(modal,/\? \['idle','hover','thinking','telegram-send','mail-send'\]\s*: \['idle','thinking','telegram-send','mail-send'\]/);
 assert.match(modal,/onClick=\{\(\)=>\{setPreviewMode\(mode\);setReplay\(v=>v\+1\);training\?\.onAnimation\(\);\}\}/);
 assert.match(modal,/previewMode=\{previewMode\}/);
});

test('successful delivery triggers a real plane or mailbox gesture, with no fake animation on a pending reply', () => {
  const rig=read('../../client/src/components/PlanikMascot.tsx');
  const gesture=read('../../client/src/components/PlanikSendGesture.tsx');
  const css=read('../../client/src/components/PlanikMascot.css');
  const telegram=read('../../client/src/components/TelegramAiReplySuggestionCard.tsx');
  const mail=read('../../client/src/components/MailAiReplySuggestionCard.tsx');
  assert.match(rig,/window\.addEventListener\(PLANIK_SEND_EVENT, listener\)/);
  assert.match(gesture,/planik-paper-plane/);
  assert.match(gesture,/planik-mailbox/);
  assert.match(gesture,/planik-mail-letter/);
  assert.match(telegram,/if\(result\.status === 'SENT'\) announcePlanikSend\('telegram-send',reply\.eventId\)/);
  assert.match(mail,/if\(response\.status === 'SENT'\) announcePlanikSend\('mail-send',reply\.eventId\)/);
  assert.match(css,/@keyframes planik-completion-shine/);
  assert.match(css,/translateY\(-110%\)/);
  assert.match(css,/translateY\(110%\)/);
});

test('full general chat mounts the single mascot in the composer while split chat keeps its measured anchor', () => {
 const app=read('../../client/src/App.tsx');
 const frame=read('../../client/src/components/QuickAiLauncherFrame.tsx');
 const chat=read('../../client/src/components/ExpandedAiChat.tsx');
 const css=read('../../client/src/components/PlanikMascot.css');
 assert.ok(app.includes('composerMascot={useExpandedChatMascot ? renderPlanikLauncher(true) : undefined}'));
 assert.ok(app.includes('{!useExpandedChatMascot ? renderPlanikLauncher(false) : null}'));
 assert.ok(app.includes('(!mascotSurface.modal || mascotSurface.expandedChat)'));
 assert.ok(frame.includes('const chatTarget = modalMascot ? null : embeddedChatTarget'));
 assert.ok(frame.includes("chatTarget.querySelector<HTMLElement>('.ai-chat-expanded-composer-wrap')"));
 assert.ok(chat.includes('className="ai-chat-expanded-composer-wrap">\n            {composerMascot ? <div className="planik-chat-mascot-slot"'));
 assert.ok(css.includes('.ai-chat-expanded-composer-wrap > .planik-chat-mascot-slot'));
 assert.ok(css.includes('bottom:calc(100% + 4px)'));
});
test('confirmed Telegram status changes trigger the gesture without replaying initial history', () => {
 const reply=read('../../client/src/components/TelegramAiReplySuggestionCard.tsx');
 const card=read('../../client/src/components/TelegramInlineSendCard.tsx');
 assert.ok(reply.includes("previous.eventId === reply.eventId && previous.status !== 'SENT' && reply.status === 'SENT'"));
 assert.ok(card.includes('initiatedSend.current && result.sentCount > 0'));
 assert.ok(card.includes("announcePlanikSend('telegram-send', result.id)"));
});

test('ninja notification animation uses an independent hand path and spinning projectile',()=>{
  const rig=read('../../client/src/components/PlanikMascot.tsx');
  const css=read('../../client/src/components/PlanikMascot.css');
  assert.match(rig,/ninja-notification-throw/);
  assert.match(rig,/150 224;125 113;125 113;155 179;197 184;197 184;68 151/);
  assert.match(rig,/values="0;0;-1440"/);
  assert.match(rig,/animation\.beginElement\(\)/);
  assert.match(css,/ninja-notification-release/);
});

test('only the four approved cinema rewards unlock at their exact levels, irrespective of subscription',()=>{
 const expected=[['planner','gandalf',8],['planner','potter',9],['planner','jedi',10],['economic','doctor-finance',10]] as const;
 for(const [variant,id,level] of expected){
  assert.equal(findMascotSkin(variant,id)?.achievementLevel,level);
  assert.equal(effectiveMascotSkin(variant,id,3,new Set([level-1])),'classic');
  assert.equal(effectiveMascotSkin(variant,id,0,new Set([level])),id);
  assert.equal(findMascotSkin(variant==='planner'?'economic':'planner',id),undefined);
 }
 const art=read('../../client/src/components/AchievementCinemaSkins.tsx');
 const rig=read('../../client/src/components/PlanikMascot.tsx');
 const css=read('../../client/src/components/AchievementCinemaSkins.css');
 assert.ok(rig.indexOf('<AchievementCinemaArtwork skin={cinema} suffix={gradientSuffix} layer="rear"/>')<rig.indexOf('className="planik-body-surface"'));
 assert.ok(rig.indexOf('<AchievementCinemaArtwork skin={cinema} suffix={gradientSuffix} layer="front"/>')>rig.indexOf('className="planik-body-surface"'));
 assert.match(rig,/cinema && mode==='hover' \? <AchievementCinemaHover/);
 assert.match(art,/cinema-time-stone/);
 assert.match(art,/cinema-wand-glow/);
 assert.match(art,/cinema-saber-blade/);
 assert.match(css,/prefers-reduced-motion/);
 assert.match(css,/data-mode=hover.*cinema-potter-scar/);
});

test('accessory and cinema refinements keep idle clean and rating separate',()=>{
 const rig=read('../../client/src/components/PlanikMascot.tsx'),art=read('../../client/src/components/MascotAccessories.tsx'),cinema=read('../../client/src/components/AchievementCinemaSkins.tsx'),arrival=read('../../client/src/components/MascotArrivalEffects.tsx');
 assert.doesNotMatch(rig,/reward-idle-arms/);
 assert.match(rig,/rewardGlasses&&mode==='hover' \? <RewardGlassesHover/);
 assert.match(rig,/cinema!=='potter'/);
 assert.match(art,/PlannerMark/);assert.match(art,/reward-chain-back/);assert.match(art,/RewardPoloArm/);
 assert.match(cinema,/cinema-gandalf-staff/);assert.match(arrival,/cinema-arrival-ring/);
 assert.doesNotMatch(read('../../client/src/TestPageRating.tsx'),/AchievementRoadmap/);
 const app=read('../../client/src/App.tsx');
 assert.match(app,/achievement-professional-dialog/);
 assert.match(app,/onOpenAchievements=\{\(\)=>\{setIsEfficiencyDetailsOpen\(false\);setIsAchievementDetailsOpen\(true\)/);
 for(const row of app.split('\n').filter(l=>l.includes('efficiency-details-popover')))assert.doesNotMatch(row,/<AchievementRoadmap/);
});

test('reward polo sleeves belong to the moving arm, never the idle mascot outfit',()=>{
 const art=read('../../client/src/components/MascotAccessories.tsx');
 const rig=read('../../client/src/components/PlanikMascot.tsx');
 const finance=read('../../client/src/components/EconomicMoneyGesture.tsx');
 assert.match(art,/function Paint\(\{id,suffix,thumbnail=false\}/);
 assert.match(art,/\{thumbnail&&<g className="reward-polo-thumbnail-sleeves"/);
 assert.match(art,/<Paint key=\{id\} id=\{id\} suffix=\{suffix\+'-'\+id\}\/>/);
 assert.match(art,/<Paint id=\{id\} suffix=\{suffix\} thumbnail\/>/);
 assert.match(art,/className="reward-polo-arm"/);
 assert.match(art,/data-arm=\{part\?part\+'-sleeve'/);
 assert.match(art,/data-arm=\{part\?part\+'-cuff'/);
 assert.doesNotMatch(rig,/reward-idle-arms/);
 assert.match(finance,/<RewardPoloArm variant="economic" part=\{side\}/);
 assert.match(finance,/\[data-arm=.*-sleeve.*-cuff/);
});

test('reward polo covers the rounded shoulder and both chain variants wrap the body',()=>{
 const art=read('../../client/src/components/MascotAccessories.tsx');
 const finance=read('../../client/src/components/EconomicMoneyGesture.tsx');
 assert.match(art,/data-arm=\{part\?part\+'-shoulder':undefined\} d=\{d\} pathLength="100" stroke=\{cloth\} strokeWidth=\{strokeWidth\+9\} strokeDasharray="1 200" strokeLinecap="round"/);
 assert.match(art,/strokeDasharray="46 200"/);
 assert.match(art,/strokeDasharray="5 200" strokeDashoffset="-41"/);
 assert.match(finance,/\[data-arm=.*-shoulder.*-sleeve.*-cuff/);
 assert.match(art,/x=119\+t\*192,yy=185\+\(y-185\)/);
 assert.match(art,/const chain=valid\.find\(id=>id\.endsWith\('silver'\)\|\|id\.endsWith\('gold'\)\)/);
 assert.match(art,/stroke=\{gold\?'#80501a':'#202631'\}/);
 assert.match(art,/size=\{18\} color="#252d3b" weight=\{2\.8\}/);
});

test('nutrition wardrobe has independent selections and enforces tiers and coming-soon locks',()=>{
 const base={id:'u',subscriptionPlan:'max',subscriptionExpiresAt:new Date('2027-01-31'),plannerMascotSkin:'wizard',economicMascotSkin:'king',nutritionMascotSkin:'nutrition-panda'};
 const now=new Date('2026-12-30');
 assert.equal(wardrobeState(base,now).selected.nutrition,'nutrition-panda');
 assert.equal(wardrobeState({...base,subscriptionPlan:'pro'},now).selected.nutrition,'classic');
 assert.equal(wardrobeState({...base,nutritionMascotSkin:'nutrition-sanji',subscriptionPlan:'pro'},now).selected.nutrition,'nutrition-sanji');
 assert.equal(wardrobeState(base,new Date('2027-02-01')).selected.nutrition,'classic');
 assert.equal(effectiveMascotSkin('planner','nutrition-sanji',3),'classic');
 for(const id of ['nutrition-chef','nutrition-bob']){
  assert.equal(effectiveMascotSkin('nutrition',id,3,new Set([1,2,3,4,5,6,7,8,9,10])),'classic');
  assert.equal(wardrobeState(base,now).catalog.find(s=>s.id===id)?.unlocked,false);
 }
 assert.equal(wardrobeState(base,now).selected.planner,'wizard');
 assert.equal(wardrobeState(base,now).selected.economic,'king');
});

test('nutrition polish keeps entrances independent from hover and fits all three wardrobe switches',()=>{
 const art=read('../../client/src/components/NutritionMascotSkins.tsx');
 const css=read('../../client/src/components/NutritionMascotSkins.css');
 const rig=read('../../client/src/components/PlanikMascot.tsx');
 const modal=read('../../client/src/components/MascotWardrobe.tsx');
 const layout=read('../../client/src/components/MascotWardrobe.css');
 const arrival=art.slice(art.indexOf('export function NutritionArrival'));
 assert.match(art,/nutrition-chef-jacket/);
 assert.doesNotMatch(art,/M176 140L202 145|M179 187Q189 205/);
 assert.match(rig,/nutritionSkin!=='nutrition-bob'&&<rect className="planik-faceplate"/);
 assert.match(rig,/nutritionSkin==='nutrition-chef' \|\|/);
 assert.match(modal,/hasNutritionArrival\(displayed\)&&<button/);
 assert.doesNotMatch(arrival,/nutrition-cloche|nutrition-kick|nutrition-lapel|nutrition-panda-stance|<Dumpling/);
 assert.match(arrival,/nutrition-arrival-flame/);
 assert.match(css,/animation:nutrition-ring-flicker/);
 assert.match(arrival,/nutrition-dragon-scroll/);
 assert.match(arrival,/nutrition-scroll-spark/);
 assert.match(art,/nutrition-stick-a/);
 assert.match(layout,/width:min\(740px,calc\(100vw - 28px\)\)/);
 assert.match(layout,/\.wardrobe-mascot-switch\{flex-direction:column\}/);
});

test('Sanji daydream and serving gesture use only the nutrition skin and successful food writes',()=>{
 const art=read('../../client/src/components/NutritionMascotSkins.tsx');
 const css=read('../../client/src/components/NutritionMascotSkins.css');
 const rig=read('../../client/src/components/PlanikMascot.tsx');
 const modal=read('../../client/src/components/MascotWardrobe.tsx');
 const app=read('../../client/src/NutritionApp.tsx');
 const proposal=read('../../client/src/components/NutritionProposalCard.tsx');
 const chat=read('../../client/src/TestPageChat.tsx');
 const events=read('../../client/src/lib/nutritionMascotEvents.ts');
 assert.match(art,/nutrition-sanji-brow[\s\S]*?stroke="#151419"/);
 assert.match(art,/export function NutritionSanjiDream/);assert.match(art,/nutrition-nami-mini/);
 assert.match(art,/export function NutritionSanjiServing/);assert.match(css,/animation:nutrition-sanji-serve/);
 assert.match(rig,/nutritionSkin==='nutrition-sanji'&&mode==='thinking'&&!arriving&&<NutritionSanjiDream/);
 assert.match(rig,/nutritionSkin==='nutrition-sanji'&&mode==='meal-recorded'&&<NutritionSanjiServing/);
 assert.match(modal,/selected==='nutrition-sanji'\?\['meal-recorded' as const\]/);
 assert.match(app,/if\(editor.kind==='food'&&!planned&&!entry&&!editor.saveDishOnly\)signalNutritionFoodRecorded/);
 assert.match(app,/\/confirm','POST',\{\}\);signalNutritionFoodRecorded/);
 assert.match(proposal,/action==='apply'&&item.status==='PENDING'&&isAppliedNutritionFood\(next\)/);
 assert.match(chat,/answer.nutritionProposals\?\.some\(isAppliedNutritionFood\)/);
 assert.match(events,/proposal.status==='APPLIED'/);assert.match(events,/p.kind==='water'\|\|p.kind==='goals'/);assert.match(events,/p.planned===true/);
});
