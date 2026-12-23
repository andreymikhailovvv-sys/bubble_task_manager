import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const economic = read('../src/EconomicApp.tsx');
const economicCss = read('../src/EconomicApp.css');
const rail = read('../src/components/ModuleRail.tsx');
const railCss = read('../src/components/ModuleRail.css');
const mascot = read('../src/components/PlanikMascot.tsx');
const mascotCss = read('../src/components/PlanikMascot.css');

test('module switcher has independent persistent edge icons and hover-only labels in both themes', () => {
  assert.doesNotMatch(rail, /module-rail-handle|module-rail-panel/);
  assert.match(rail, /<nav className="module-rail"/);
  assert.match(rail, /module-rail-link module-rail-planner/);
  assert.match(rail, /module-rail-link module-rail-economic/);
  assert.match(rail, /module-rail-label/);
  assert.match(railCss, /position: fixed;/);
  assert.match(railCss, /top: clamp\(105px, 17vh, 182px\)/);
  assert.match(railCss, /\.module-rail-link:hover \.module-rail-label/);
  assert.match(railCss, /\.module-rail-link:focus-visible \.module-rail-label/);
  // The body carries the actual theme in the fullscreen planner, while
  // both module wrappers remain supported. All three share the same palette.
  assert.match(railCss, /:is\(body\[data-theme="light"\], \.app-shell\[data-theme="light"\], \.econ-light\) \.module-rail \{/);
  assert.match(railCss, /--module-rail-ink: #315374/);
  assert.match(railCss, /\.module-rail-link\.module-rail-economic svg \{ color: #87510f; \}/);
  assert.match(railCss, /\.module-rail-link\.module-rail-economic\.is-active/);
});

test('operations section only has the shared New Operation button', () => {
  assert.match(economic, /className="econ-add-global"[\s\S]*?Добавить/);
  assert.match(economic, /Добавить операцию/);
  assert.match(economic, /Добавить счёт/);
  assert.match(economic, /Добавить кредит/);
  assert.match(economic, /Добавить долг/);
  assert.match(economic, /section !== 'operations' && actions\[section\]/);
  assert.doesNotMatch(economic, /section === 'operations' \? 'Операция'/);
});

test('Economic mascot reuses the real Planik SVG and animations with its own palette', () => {
  assert.match(economic, /<PlanikMascot variant="economic" size="launcher" busy=\{busy\} progress=\{progress\}/);
  assert.doesNotMatch(economic, /econ-robot-metal/);
  assert.match(mascot, /variant\?: 'planner' \| 'economic'/);
  // Explicit props take priority over the managed mascot identity; only
  // an unconfigured mascot falls back to the planner palette.
  assert.match(mascot, /variant: variantOverride/);
  assert.match(mascot, /const identity = useMascotIdentity\(\)/);
  assert.match(mascot, /const baseVariant = variantOverride \?\? identity\?\.variant \?\? 'planner'/);
  // Finance chat temporarily overrides the planner mascot, never the
  // explicit Economic variant; returning to planner restores its own skin.
  assert.match(mascot, /const variant = baseVariant === 'planner' && swap==='economic' \? 'economic' : baseVariant/);
  assert.match(mascot, /const baseSkinId = skinOverride \?\? identity\?\.skinId \?\? 'classic'/);
  assert.match(mascot, /const selectedAppearance = baseVariant === 'planner' && swap==='economic' \? economicSkinId \?\? 'classic' : baseSkinId/);
  assert.match(mascot, /const \{skinId,accessories\}=decodeAccessorySkin\(selectedAppearance\)/);
  assert.match(mascot, /setSwap\('economic'\)/);
  assert.match(mascot, /setSwap\('planner'\)/);
  assert.match(mascotCss, /\.planik-mascot--economic \.planik-body-stop-start/);
  assert.match(mascotCss, /\.planik-eye \{/);
  assert.match(mascotCss, /animation: planik-blink/);
  assert.match(economic, /aria-expanded=\{active\}/);
  assert.match(economicCss, /\.econ-mascot \.planik-body-surface\{pointer-events:visiblePainted\}/);
});

test('visible Economic statuses reflect real async request stages and animate', () => {
  assert.match(economic, /setAssistantStage\(files\.length \? 'reading_files' : 'reading_finances'\)/);
  assert.match(economic, /await askEconomicStream\(question, files, stage => setAssistantStage\(stage\)\)/);
  assert.match(economic, /setAssistantStage\('refreshing_finances'\)/);
  assert.match(economic, /role="status" aria-live="polite" aria-atomic="true"/);
  assert.match(economicCss, /@keyframes econ-status-beat/);
  assert.match(economicCss, /@media\(prefers-reduced-motion:reduce\)/);
  assert.doesNotMatch(economic, /Брюс Хуй/);
});

test('Economych chat opens by mascot click and stays open when the pointer leaves',()=>{
  const app=read('../src/EconomicApp.tsx');
  assert.match(app,/type="button" onClick=\{onClick\}/);
  assert.match(app,/onClick=\{toggleAssistant\}/);
  assert.match(app,/setAssistantOpen\(previous=>!previous\)/);
  assert.doesNotMatch(app,/scheduleAssistantClose|assistantCloseTimer|onHover=\{openAssistant\}/);
  assert.match(app,/onClick=\{closeAssistant\}/);
});

test('all overview finance metrics open centered native-parity details with month-scoped data',()=>{
  const detail=read('../src/EconomicMetricDialog.tsx');
  for(const kind of ['balance','income','expense','category'])assert.ok(economic.includes("setMetricDetail('"+kind+"')"));
  assert.match(economic,/aria-haspopup="dialog"/);
  assert.match(detail,/role="dialog" aria-modal="true"/);
  assert.match(detail,/report\?period=month&offset=0/);
  assert.match(detail,/report\/operations\?/);
  assert.match(detail,/Date.UTC\(year,month,1\)/);
  assert.match(detail,/CREDIT_CARD/);
  assert.match(detail,/График по категориям/);
  assert.match(detail,/Разбивка по категориям/);
  assert.match(economicCss,/\.econ-root \.econ-stat-interactive:hover/);
});


test('Economic overview welcome banner can be collapsed and restored with the existing account preference', () => {
  const app = read('../src/EconomicApp.tsx');
  const styles = read('../src/EconomicApp.css');
  assert.match(app, /localStorage\.getItem\('btm:' \+ user\.id \+ ':economic-banner-hidden'\) === '1'/);
  assert.match(app, /localStorage\.setItem\('btm:' \+ user\.id \+ ':economic-banner-hidden', hidden \? '1' : '0'\)/);
  assert.match(app, /!bannerHidden \? <div className="econ-intro"/);
  assert.match(app, /className="econ-intro-hide" onClick=\{\(\) => setBannerVisibility\(true\)\} aria-expanded="true"/);
  assert.match(app, /: <button type="button" className="econ-intro-restore" onClick=\{\(\) => setBannerVisibility\(false\)\} aria-expanded="false"><ChevronDown size=\{16\}\/> Развернуть приветственный блок/);
  assert.match(styles, /\.econ-root \.econ-intro-restore\{[\s\S]*?min-height:37px/);
  assert.match(styles, /\.econ-root\.econ-light \.econ-intro \.econ-intro-hide/);
});
