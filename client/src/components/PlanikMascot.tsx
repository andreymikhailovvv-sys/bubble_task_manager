import { NUTRITION_FOOD_RECORDED_EVENT } from '../lib/nutritionMascotEvents';
import {useCentralNoticeBusy} from '../lib/centralNoticeState';
import { EconomicMoneyGesture, FINANCIAL_MASCOT_EVENT, FINANCIAL_CHAT_MASCOT_EVENT, type FinancialMascotMode } from './EconomicMoneyGesture';
import { PLANIK_SEND_EVENT, PlanikSendGesture, type PlanikSendMode } from './PlanikSendGesture';
import { memo, useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import './PlanikMascot.css';
import { nutritionSkinId, hasNutritionArrival, NutritionOutfit, NutritionFaceDetails, NutritionHover, NutritionArrival, NutritionSanjiDream, NutritionSanjiServing } from './NutritionMascotSkins';
import { CalendarDays, Check, CheckCircle2, ListChecks } from 'lucide-react';
import type { RatingCelebration } from '../hooks/useRatingCelebration';
import type { CompletionProgress } from '../lib/completionStatistics';
import { useMascotIdentity } from './MascotPresence';
import { MascotArrivalEffects } from './MascotArrivalEffects';
import { CatMascotEars } from './CatMascotEars';
import { KingThrone, KingOutfit, KingGesture } from './KingMascotSkin';
import { MascotAccessoryArtwork, decodeAccessorySkin, hasRewardPolo, RewardPoloArm, RewardGlassesHover } from './MascotAccessories';
import { AchievementCinemaArtwork, AchievementCinemaHover, cinemaSkin } from './AchievementCinemaSkins';
import { MascotSkinArtwork, isScarfSkin } from './MascotSkinArtwork';
import { RefinedSkin, Mitten, NorthernHover, WizardHover, WizardCards } from './RefinedMascotSkins';
import { ShirtOutfit, ShirtArm, ZoomerPhone, BankerMoney } from './ShirtMascotSkins';
import { AdventureOutfit, AdventureArm, AdventureIdle, AdventureHover, PirateMap, SpaceSignal, NinjaNotebook, type AdventureSkin } from './AdventureMascotSkins';

export type PlanikMode = 'idle' | 'hover' | 'thinking' | 'typing' | 'searching' | 'painting' | 'celebrating' | 'clearing' | 'showcase' | 'meal-recorded' | 'income' | 'expense' | PlanikSendMode;

// Fixed particle paths avoid creating random values or timers on every render.
const POPPER_CONFETTI = Array.from({ length: 24 }, (_, index) => ({
  dx: -(55 + (index % 6) * 20 + Math.floor(index / 6) * 14),
  dy: (index % 2 === 0 ? -1 : 1) * (16 + ((index * 19) % 90)),
  rotate: (index % 2 === 0 ? -1 : 1) * (180 + index * 43),
  delay: (index % 5) * 0.025,
  color: ['#ffdf76', '#f39ae5', '#85e6ef', '#a899ff', '#ffd0a0'][index % 5]
}));

type Props = {
  onFilesDrop?: (files: File[]) => void;
  notificationCount?: number;
  typingSignal?: number;
  busy?: boolean;
  responding?: boolean;
  progress?: string | null;
  celebrationKey?: number;
  completion?: CompletionProgress;
  rating?: RatingCelebration;
  size?: 'launcher' | 'composer' | 'sidekick';
  variant?: 'planner' | 'economic';
  className?: string;
  skinId?: string;
  economicSkinId?: string;
  showcase?: boolean;
  previewMode?: Exclude<PlanikMode,'showcase'>;
  arrivalKey?: number;
  trainingPoint?: 'left' | 'right';
};

/**
 * The website's shared, lightweight Planik mascot.
 * It is deliberately independent of task/chat API calls: parent components
 * provide the existing notification, draft, progress and completion signals.
 */
export const PlanikMascot = memo(function PlanikMascot({
  onFilesDrop,
  notificationCount = 0,
  busy = false,
  responding = false,
  progress,
  celebrationKey = 0,
  completion,
  rating,
  size = 'launcher',
  variant: variantOverride,
  className = '',
  skinId: skinOverride,
  economicSkinId: economicSkinOverride,
  showcase = false,
  previewMode,
  arrivalKey: surfaceArrivalKey = 0,
  trainingPoint
}: Props) {
  const [fileHover,setFileHover]=useState(false);
  const identity = useMascotIdentity();
  const baseVariant = variantOverride ?? identity?.variant ?? 'planner';
  const baseSkinId = skinOverride ?? identity?.skinId ?? 'classic';
  const economicSkinId = economicSkinOverride ?? identity?.economicSkinId;
  const [swap,setSwap]=useState<'planner'|'economic'>('planner');
  const [leaving,setLeaving]=useState(false);
  const [swapArrival,setSwapArrival]=useState(0);
  const [financeMode,setFinanceMode]=useState<FinancialMascotMode|null>(null);
  const variant = baseVariant === 'planner' && swap==='economic' ? 'economic' : baseVariant;
  const selectedAppearance = baseVariant === 'planner' && swap==='economic' ? economicSkinId ?? 'classic' : baseSkinId;
  const {skinId,accessories}=decodeAccessorySkin(selectedAppearance);
  const nutritionSkin=nutritionSkinId(skinId);
  const rewardPolo=skinId==='classic'&&hasRewardPolo(accessories,variant);
  const rewardGlasses=skinId==='classic'&&accessories.includes(variant==='economic'?'e-glasses':'p-glasses');
  const arrivalKey = surfaceArrivalKey + swapArrival;
  useEffect(()=>{
    if(baseVariant!=='economic'||previewMode)return;
    let timer=0;
    const listener=(event:Event)=>{
      const mode=(event as CustomEvent).detail;
      if(mode!=='income'&&mode!=='expense')return;
      window.clearTimeout(timer);
      setFinanceMode(null);
      timer=window.setTimeout(()=>{setFinanceMode(mode);timer=window.setTimeout(()=>setFinanceMode(null),4200);},30);
    };
    window.addEventListener(FINANCIAL_MASCOT_EVENT,listener);
    return ()=>{window.removeEventListener(FINANCIAL_MASCOT_EVENT,listener);window.clearTimeout(timer);setFinanceMode(null);};
  },[baseVariant,previewMode]);
  useEffect(() => {
    if (baseVariant !== 'planner' || !economicSkinId || previewMode || showcase) return;
    let timer = 0;
    let active = false;
    const queue: FinancialMascotMode[] = [];
    const next = () => {
      const mode = queue.shift();
      if (!mode) { active=false; return; }
      active=true;
      setLeaving(true);
      timer=window.setTimeout(() => {
        setSwap('economic'); setLeaving(false); setSwapArrival(key=>key+1);
        timer=window.setTimeout(() => {
          setFinanceMode(mode);
          timer=window.setTimeout(() => {
            setFinanceMode(null); setLeaving(true);
            timer=window.setTimeout(() => {
              setSwap('planner'); setLeaving(false); setSwapArrival(key=>key+1);
              timer=window.setTimeout(next,baseSkinId==='pirate'?1600:560);
            },180);
          },4200);
        },economicSkinId==='king'||economicSkinId==='banker'?1600:560);
      },180);
    };
    const listener=(event:Event) => {
      const mode=(event as CustomEvent).detail;
      if(mode!=='income'&&mode!=='expense')return;
      queue.push(mode);
      if(!active)next();
    };
    window.addEventListener(FINANCIAL_CHAT_MASCOT_EVENT,listener);
    return () => { window.removeEventListener(FINANCIAL_CHAT_MASCOT_EVENT,listener); window.clearTimeout(timer); setSwap('planner'); setFinanceMode(null); setLeaving(false); };
  }, [baseVariant,baseSkinId,economicSkinId,previewMode,showcase]);
  const [arriving, setArriving] = useState(false);
  const previousArrivalSkin=useRef(skinId);
  useEffect(() => {
    const changedToDoctor=skinId==='doctor-finance'&&previousArrivalSkin.current!==skinId;
    previousArrivalSkin.current=skinId;
    if (nutritionSkin==='nutrition-chef' || (!arrivalKey&&!changedToDoctor) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setArriving(false); return; }
    setArriving(true);
    const timer = window.setTimeout(() => setArriving(false), nutritionSkin?2000:skinId==='pirate'||skinId==='banker'||skinId==='king'||skinId==='doctor-finance' ? 1600 : 560);
    return () => window.clearTimeout(timer);
  }, [arrivalKey, skinId, nutritionSkin]);
  const gradientSuffix = useId().replace(/:/g, '');
  const [hovered, setHovered] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const [sendGesture, setSendGesture] = useState<{mode: PlanikSendMode; sequence: number} | null>(null);
  useEffect(() => {
    if (baseVariant !== 'planner' || previewMode || showcase) return;
    let timer: number | undefined;
    let sequence = 0;
    const listener = (event: Event) => {
      const mode = (event as CustomEvent<PlanikSendMode>).detail;
      if (mode !== 'telegram-send' && mode !== 'mail-send') return;
      window.clearTimeout(timer);
      setSendGesture({ mode, sequence: ++sequence });
      timer = window.setTimeout(() => setSendGesture(null), 2800);
    };
    window.addEventListener(PLANIK_SEND_EVENT, listener);
    return () => { window.removeEventListener(PLANIK_SEND_EVENT, listener); window.clearTimeout(timer); };
  }, [baseVariant, previewMode, showcase]);
  // Keep the previous number alive while the hand removes and discards it.
  // Starting with zero (or fetching notifications for the first time)
  // must never trigger a fake clearing animation.
  const initialCount = Math.max(0, Math.floor(Number.isFinite(notificationCount) ? notificationCount : 0));
  const priorNotificationCount = useRef(initialCount);
  const [clearingCount, setClearingCount] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const priorCelebration = useRef(celebrationKey);
  const [mealGesture,setMealGesture]=useState(0);
  useEffect(()=>{
    if(nutritionSkin!=='nutrition-sanji'||previewMode||showcase){setMealGesture(0);return;}
    let timer:number|undefined,sequence=0;
    const serve=()=>{window.clearTimeout(timer);setMealGesture(++sequence);timer=window.setTimeout(()=>setMealGesture(0),2600);};
    window.addEventListener(NUTRITION_FOOD_RECORDED_EVENT,serve);
    return()=>{window.removeEventListener(NUTRITION_FOOD_RECORDED_EVENT,serve);window.clearTimeout(timer);};
  },[nutritionSkin,previewMode,showcase]);
  const leftEye = useRef<SVGGElement>(null);
  const rightEye = useRef<SVGGElement>(null);

  useEffect(() => {
    if (celebrationKey === priorCelebration.current) return;
    priorCelebration.current = celebrationKey;
    if (celebrationKey <= 0) return;
    setCelebrating(true);
    const timer = window.setTimeout(() => setCelebrating(false), 2650);
    return () => window.clearTimeout(timer);
  }, [celebrationKey]);

  const count = Math.max(0, Math.floor(Number.isFinite(notificationCount) ? notificationCount : 0));
  useEffect(() => {
    const previous = priorNotificationCount.current;
    priorNotificationCount.current = count;
    if (count > 0) {
      // A new notification supersedes an unfinished throw, avoiding an
      // invisible or incorrect number on the fresh badge.
      setClearingCount(null);
      return;
    }
    if (previous <= 0) return;
    setClearingCount(previous);
    const timer = window.setTimeout(() => setClearingCount(null), 1660);
    return () => window.clearTimeout(timer);
  }, [count]);

  const isPainting = progress === 'generating_image' || progress === 'editing_image';
  const isSearching = Boolean(progress && (/^(searching_|reading_|listing_)/.test(progress) ||
    ['checking_sectors', 'analyzing_subtasks', 'analyzing_web_results', 'analyzing_retrieved_context',
      'editing_document', 'creating_document', 'generating_document', 'working_with_documents', 'refreshing_finances'].includes(progress)));
  // Typing belongs to Planik's answer preparation, never the human draft.
  const isThinking = busy && !responding && (
    progress === 'analyzing_request' || progress === 'using_chat_history' ||
    progress === 'analyzing_retrieved_context' || progress === 'analyzing_subtasks' ||
    progress === 'checking_sectors'
  );
  const centralBusy=useCentralNoticeBusy();
  const showCompletion = variant === 'planner' && !previewMode && !centralBusy && !!(completion||rating);
  const mode: PlanikMode = previewMode ?? financeMode ?? (baseVariant==='planner' && swap==='economic' ? 'idle' : showCompletion ? 'celebrating' : sendGesture ? sendGesture.mode : clearingCount !== null ? 'clearing'
    : celebrating&&!centralBusy ? 'celebrating'
    : mealGesture>0&&nutritionSkin==='nutrition-sanji'&&!centralBusy ? 'meal-recorded'
    : busy && !isPainting && nutritionSkin==='nutrition-sanji' && isThinking ? 'thinking'
    : busy ? (isPainting ? 'painting' : isSearching ? 'searching' : isThinking ? 'thinking' : 'typing')
    : showcase && skinId !== 'classic' ? 'showcase'
    : hovered ? 'hover' : 'idle');
  const badgeNumber = previewMode === 'clearing' ? 3 : clearingCount ?? count;
  const cinema=cinemaSkin(variant,skinId);
  const north = skinId === 'northern', wizard = skinId === 'wizard';
  const refined = north || wizard;
  const zoomer=variant==='planner'&&skinId==='zoomer', banker=variant==='economic'&&skinId==='banker';
  const king=variant==='economic'&&skinId==='king';
  const shirtSkin=zoomer?'zoomer':banker?'banker':null;
  const adventure:AdventureSkin|null=variant==='planner'&&(skinId==='ninja'||skinId==='pirate'||skinId==='space')?skinId:null;
  const ninja=adventure==='ninja',pirate=adventure==='pirate',space=adventure==='space';
  const squint=ninja&&(mode==='idle'||mode==='hover'||mode==='clearing');
  const badgeText = badgeNumber > 99 ? '99+' : String(badgeNumber);

  const gaze = useCallback((x: number, y: number) => {
    const transform = `translate(${x.toFixed(1)} ${y.toFixed(1)})`;
    leftEye.current?.setAttribute('transform', transform);
    rightEye.current?.setAttribute('transform', transform);

  }, []);

  useEffect(() => {
    if (mode === 'thinking' && ninja) gaze(0, 9);
    else if (mode === 'thinking' && pirate) gaze(0, 8);
    else if (mode === 'thinking' && space) gaze(7, -8);
    else if (mode === 'thinking' && nutritionSkin==='nutrition-sanji') gaze(6,-6);
    else if (mode === 'thinking') gaze(-2, 4);
    else if (mode === 'searching') gaze(-9, 5);
    else if (mode === 'typing') gaze(0, 7);
    else if (mode === 'painting') gaze(-6, 4);
    else if (mode === 'celebrating' && showCompletion) gaze(5, -9);
    else if (mode === 'clearing' && ninja) {
      gaze(-5, 6);
      svgRef.current?.querySelectorAll<SVGAnimationElement>('.ninja-notification-throw animate, .ninja-notification-throw animateTransform').forEach(animation => animation.beginElement());
      const turn = window.setTimeout(() => gaze(-10, -2), 835);
      return () => window.clearTimeout(turn);
    }
    else if (mode === 'clearing') gaze(-5, 1);
    else if (mode === 'idle' && zoomer) gaze(0, 7);
    else if (mode !== 'hover' || previewMode) gaze(0, 0);
  }, [mode, gaze, zoomer, previewMode, pirate, space, ninja, showCompletion,nutritionSkin]);

  // Follow the cursor anywhere in the working area, including empty space
  // and modal surfaces. Only the eyes move while idle; the reaching-hands
  // animation still needs a pointer directly over Planik.
  // One rAF per pointer frame avoids React rerenders on every move.
  useEffect(() => {
    if ((ninja && mode === 'hover') || (previewMode && !ninja) || (mode !== 'idle' && mode !== 'hover') || (zoomer && mode === 'idle')) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    let frame = 0;
    let pointerX = 0;
    let pointerY = 0;
    const update = () => {
      frame = 0;
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect?.width || !rect.height) return;
      const limit=ninja?8:5;
      const x = Math.max(-limit, Math.min(limit, (pointerX - (rect.left + rect.width / 2)) / rect.width * 12));
      const y = Math.max(-4, Math.min(4, (pointerY - (rect.top + rect.height / 2)) / rect.height * 10));
      gaze(x, y);
    };
    const onPointerMove = (event: PointerEvent) => {
      pointerX = event.clientX;
      pointerY = event.clientY;
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    document.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      document.removeEventListener('pointermove', onPointerMove);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [mode, gaze, previewMode, zoomer, ninja]);

  return (
    <span
      className={`planik-mascot planik-mascot--${size} ${variant === 'economic' ? 'planik-mascot--economic' : ''} ${className}`}
      data-mode={mode}
      data-file-hover={fileHover||undefined}
      onDragOver={event=>{if(!onFilesDrop||!event.dataTransfer.types.includes('Files'))return;event.preventDefault();event.stopPropagation();event.dataTransfer.dropEffect='copy';setFileHover(true);}}
      onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setFileHover(false);}}
      onDrop={event=>{if(!onFilesDrop||!event.dataTransfer.types.includes('Files'))return;event.preventDefault();event.stopPropagation();setFileHover(false);const files=Array.from(event.dataTransfer.files);if(files.length)onFilesDrop(files);}}
      data-completion={showCompletion ? "true" : undefined}
      data-rating-celebration={showCompletion&&!completion&&rating?"true":undefined}
      data-arriving={arriving}
      data-finance-leaving={leaving || undefined}
      data-skin={skinId}
      data-reward-glasses={rewardGlasses||undefined}
      data-skin-gesture={isScarfSkin(skinId) ? 'scarf' : 'hat'}
      data-has-notifs={count > 0 ? 'true' : 'false'}
      role="img"
      aria-label={variant === 'economic' ? 'Экономыч, анимированный финансовый помощник' : 'Планик, анимированный помощник ИИ'}
    >
      {arriving && <MascotArrivalEffects key={'rear-'+arrivalKey} skinId={skinId} layer="rear"/>}
      {arriving && <MascotArrivalEffects key={'front-'+arrivalKey} skinId={skinId}/> }
      {showCompletion && (completion?<CompletionSign key={completion.sequence} progress={completion}/>:rating?<RatingSign key={rating.sequence} progress={rating}/>:null)}
      <span className="planik-ground-shadow" aria-hidden="true" />
      <svg
        ref={svgRef}
        className="planik-svg"
        viewBox="35 32 345 275"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
      >
        <defs>
          <linearGradient id={`planik-body-${gradientSuffix}`} x1="125" y1="75" x2="300" y2="250" gradientUnits="userSpaceOnUse">
            <stop className="planik-body-stop-start" stopColor="#5e5ca3" /><stop className="planik-body-stop-mid" offset=".55" stopColor="#373965" /><stop className="planik-body-stop-end" offset="1" stopColor="#242e51" />
          </linearGradient>
          <linearGradient id={`planik-rim-${gradientSuffix}`} x1="125" y1="75" x2="300" y2="250" gradientUnits="userSpaceOnUse">
            <stop className="planik-rim-stop-start" stopColor="#9ce4f5" /><stop className="planik-rim-stop-mid" offset=".52" stopColor="#afa8ff" /><stop className="planik-rim-stop-end" offset="1" stopColor="#7a75ca" />
          </linearGradient>
          <linearGradient id={`planik-screen-${gradientSuffix}`} x1="0" y1="0" x2="1" y2="1">
            <stop className="planik-screen-stop-start" stopColor="#212e50" /><stop className="planik-screen-stop-end" offset="1" stopColor="#141d38" />
          </linearGradient>
        </defs>

        <g className="planik-character-rig">
        {skinId==='classic'&&accessories.length>0&&<MascotAccessoryArtwork ids={accessories} suffix={gradientSuffix} variant={variant} layer="rear"/>}
        {cinema && <AchievementCinemaArtwork skin={cinema} suffix={gradientSuffix} layer="rear"/>}
        {nutritionSkin&&<NutritionOutfit skin={nutritionSkin} suffix={gradientSuffix} layer="rear"/>}
        {king && <KingThrone suffix={gradientSuffix}/> }
        {skinId === 'cat' && <CatMascotEars suffix={gradientSuffix} variant={variant}/> }
        {refined && <RefinedSkin skinId={skinId} suffix={gradientSuffix} layer="rear"/>}
        {!nutritionSkin && !refined && !zoomer && !king && cinema!=='potter' && !accessories.some(id=>id.endsWith('cap')) && <><path d="M215 77V58" stroke="#8c8ed3" strokeWidth="7" strokeLinecap="round" />
        <circle className="planik-antenna" cx="215" cy="52" r="9" fill="#88e0ed" /></>}
        <rect className="planik-body-surface" x="122" y="76" width="186" height="174" rx="65" fill={`url(#planik-body-${gradientSuffix})`} stroke={`url(#planik-rim-${gradientSuffix})`} strokeWidth="4" />
        <path d="M148 100Q163 83 192 83" fill="none" stroke="#d0eaff" strokeOpacity=".2" strokeLinecap="round" strokeWidth="4" />
        {nutritionSkin!=='nutrition-bob'&&<rect className="planik-faceplate" x="153" y="118" width="124" height="92" rx="44" fill={`url(#planik-screen-${gradientSuffix})`} stroke="#7f81b1" strokeOpacity=".35" strokeWidth="1" />}
        {nutritionSkin&&<NutritionFaceDetails skin={nutritionSkin}/>}
        <g ref={leftEye} className="planik-eye-left">{nutritionSkin==='nutrition-bob'?<ellipse className="planik-eye" cx="190" cy="162" rx="21" ry="23" fill="#f1f3ff" stroke="#9b742f" strokeWidth="1.5"/>:<ellipse className="planik-eye" cx="190" cy="162" rx="10" ry="15" fill="#f1f3ff" />}{nutritionSkin==='nutrition-bob'&&<><ellipse cx="192" cy="162" rx="10" ry="12" fill="#69b7ed"/><ellipse cx="193" cy="162" rx="5" ry="7" fill="#18283f"/><circle cx="195" cy="158" r="1.8" fill="#fff"/></>}{squint&&<path className="ninja-squint" d="M179 153Q190 158 201 162Q200 174 190 174Q179 174 179 153Z" fill="#f3f4ff"/>}</g>
        <g ref={rightEye} className="planik-eye-right">{nutritionSkin==='nutrition-bob'?<ellipse className="planik-eye" cx="240" cy="162" rx="21" ry="23" fill="#f1f3ff" stroke="#9b742f" strokeWidth="1.5"/>:<ellipse className="planik-eye" cx="240" cy="162" rx="10" ry="15" fill="#f1f3ff" />}{nutritionSkin==='nutrition-bob'&&<><ellipse cx="238" cy="162" rx="10" ry="12" fill="#69b7ed"/><ellipse cx="237" cy="162" rx="5" ry="7" fill="#18283f"/><circle cx="239" cy="158" r="1.8" fill="#fff"/></>}{squint&&<path className="ninja-squint" d="M229 162Q240 158 251 153Q251 174 240 174Q230 174 229 162Z" fill="#f3f4ff"/>}</g>

        {nutritionSkin ? <NutritionOutfit skin={nutritionSkin} suffix={gradientSuffix} layer="front"/> : cinema ? <AchievementCinemaArtwork skin={cinema} suffix={gradientSuffix} layer="front"/> : king ? <KingOutfit suffix={gradientSuffix}/> : refined ? <RefinedSkin skinId={skinId} suffix={gradientSuffix} layer="front"/> : shirtSkin ? <ShirtOutfit skin={shirtSkin} suffix={gradientSuffix}/> : adventure ? <AdventureOutfit skin={adventure} suffix={gradientSuffix}/> : skinId === 'cat' ? null : <MascotSkinArtwork skinId={skinId} suffix={gradientSuffix} />}
        {skinId==='classic'&&accessories.length>0&&<MascotAccessoryArtwork ids={accessories} suffix={gradientSuffix} variant={variant}/>}
        {variant==='economic' && (mode==='income'||mode==='expense') && !(banker&&mode==='income') && <EconomicMoneyGesture mode={mode} skinId={skinId} suffix={gradientSuffix} rewardPolo={rewardPolo}/>}
        {king && (mode==='idle'||mode==='hover'||mode==='thinking'||mode==='showcase') && <KingGesture mode={mode} suffix={gradientSuffix}/>}
        {north && mode === 'idle' && <g pointerEvents="none"><path d="M129 194Q124 218 153 232M301 194Q306 218 277 232" fill="none" stroke="#418d89" strokeWidth="19" strokeLinecap="round"/><Mitten x={153} y={232} dx={29} dy={14} suffix={gradientSuffix}/><Mitten x={277} y={232} dx={-29} dy={14} right suffix={gradientSuffix}/></g>}
        {zoomer && (mode==='idle'||mode==='hover') && <ZoomerPhone key={mode} suffix={gradientSuffix} hide={mode==='hover'}/>}
        {banker && mode==='hover' && <BankerMoney suffix={gradientSuffix}/>}
        {adventure && mode==='idle' && <AdventureIdle skin={adventure}/>}
        {/* Red notification counter sits on the upper-left edge of Planik's body.
            It is visible only while idle. The three animated copies below share
            exactly the same number when notifications are marked read. */}
        <g className="planik-notif-static">
          <circle cx="130" cy="94" r="21" fill="#f43f5e" stroke="#fff" strokeWidth="3.5" />
          <text x="130" y="101.5" textAnchor="middle" fill="#fff" fontFamily="Inter,Arial,sans-serif"
            fontWeight="800" fontSize={badgeNumber > 99 ? 15 : badgeNumber > 9 ? 19 : 22}>{badgeText}</text>
        </g>
        {cinema==='jedi'&&mode==='clearing'&&<g className="jedi-notification-force" pointerEvents="none">
          <g className="jedi-force-arm"><path d="M296 190Q312 204 329 167" fill="none" stroke="#79593f" strokeWidth="21" strokeLinecap="round"/><path d="M296 190Q312 204 329 167" fill="none" stroke="#b68b65" strokeWidth="13" strokeLinecap="round"/><circle cx="329" cy="167" r="10" fill="#d5b68f"/><path d="M326 162l-3-10m9 10 5-9" stroke="#f1dec0" strokeWidth="3" strokeLinecap="round"/>
            <g className="jedi-force-glow" fill="none" stroke="#a9eaff" strokeLinecap="round"><circle cx="329" cy="167" r="16" strokeWidth="2"/><path d="M310 150q18-17 36 0M312 181q18 17 35 0" strokeWidth="2"/></g></g>
          <g className="jedi-force-badge"><circle cx="130" cy="94" r="21" fill="#f43f5e" stroke="#fff" strokeWidth="3.5"/><text x="130" y="101.5" textAnchor="middle" fill="#fff" fontWeight="800" fontSize={badgeNumber>99?15:badgeNumber>9?19:22}>{badgeText}</text></g>
        </g>}
        {ninja && mode === 'clearing' && <g className="ninja-notification-throw" pointerEvents="none">
          {[{ color: '#9693d5', width: 20 }, { color: '#35394f', width: 16 }].map(({color, width}) =>
            <path key={width} d="M132 190 Q135 219 150 224" stroke={color} strokeWidth={width} strokeLinecap="round" fill="none">
              <animate attributeName="d" begin="indefinite" dur="1.66s" fill="freeze"
                keyTimes="0;0.12;0.30;0.40;0.55;0.62;0.68;0.78;1"
                values="M132 190 Q135 219 150 224;M132 190 Q104 160 125 113;M132 190 Q104 160 125 113;M132 190 Q118 188 155 179;M132 190 Q158 214 197 184;M132 190 Q158 214 197 184;M132 190 Q96 179 68 151;M132 190 Q93 180 72 165;M132 190 Q135 219 150 224" />
            </path>)}
          <g>
            <animateTransform attributeName="transform" type="translate" begin="indefinite" dur="1.66s" fill="freeze"
              keyTimes="0;0.12;0.30;0.40;0.55;0.62;0.68;0.78;1"
              values="150 224;125 113;125 113;155 179;197 184;197 184;68 151;72 165;150 224" />
            <circle r="10" fill="#454963" stroke="#292c42" strokeWidth="1.5"/>
            <g className="ninja-notification-held" transform="translate(5 -19)">
              <circle r="21" fill="#f43f5e" stroke="#fff" strokeWidth="3.5"/>
              <text y="7.5" textAnchor="middle" fill="#fff" fontWeight="800" fontSize={badgeNumber > 99 ? 15 : badgeNumber > 9 ? 19 : 22}>{badgeText}</text>
            </g>
          </g>
          <g className="ninja-notification-projectile">
            <g>
              <animateTransform attributeName="transform" type="translate" begin="indefinite" dur="1.66s" fill="freeze"
                keyTimes="0;0.68;0.80;1" values="73 132;73 132;15 116;-145 79"/>
              <g>
                <animateTransform attributeName="transform" type="rotate" begin="indefinite" dur="1.66s" fill="freeze"
                  keyTimes="0;0.68;1" values="0;0;-1440"/>
                <circle r="21" fill="#f43f5e" stroke="#fff" strokeWidth="3.5"/>
                <text y="7.5" textAnchor="middle" fill="#fff" fontWeight="800" fontSize={badgeNumber > 99 ? 15 : badgeNumber > 9 ? 19 : 22}>{badgeText}</text>
              </g>
            </g>
          </g>
        </g>}
        <g className="planik-notif-take-arm">
          {rewardPolo ? <RewardPoloArm variant={variant} d="M133 190Q106 178 106 151Q107 126 125 113" strokeWidth={18}/> : shirtSkin ? <ShirtArm skin={shirtSkin} suffix={gradientSuffix} d="M133 190Q106 178 106 151Q107 126 125 113" strokeWidth="18"/> : adventure ? <AdventureArm skin={adventure} d="M133 190Q106 178 106 151Q107 126 125 113" strokeWidth="18"/> : <path d="M133 190Q106 178 106 151Q107 126 125 113" fill="none" stroke="#7576b9"
            strokeWidth="18" strokeLinecap="round" strokeLinejoin="round" />}
          {ninja ? <circle cx="125" cy="113" r="10" fill="#454963" stroke="#292c42" strokeWidth="1.5"/> : north ? <Mitten x={125} y={113} dx={18} dy={-13} suffix={gradientSuffix}/> : !wizard && <><circle cx="126" cy="112" r="10" fill="#aca6ef" />
          <path d="M120 109L117 102M129 107L134 101" stroke="#d4ceff"
            strokeWidth="3.5" fill="none" strokeLinecap="round" /></>}
          <g className="planik-notif-held">
            <circle cx="130" cy="94" r="21" fill="#f43f5e" stroke="#fff" strokeWidth="3.5" />
            <text x="130" y="101.5" textAnchor="middle" fill="#fff" fontFamily="Inter,Arial,sans-serif"
              fontWeight="800" fontSize={badgeNumber > 99 ? 15 : badgeNumber > 9 ? 19 : 22}>{badgeText}</text>
          </g>
        </g>
        <path className="planik-notif-whoosh" d="M72 156Q52 137 32 149M62 175Q40 172 25 183"
          stroke="#aaa9f0" strokeWidth="3" strokeDasharray="10 9" fill="none" strokeLinecap="round" />
        <g className="planik-notif-flying">
          <circle cx="130" cy="94" r="21" fill="#f43f5e" stroke="#fff" strokeWidth="3.5" />
          <text x="130" y="101.5" textAnchor="middle" fill="#fff" fontFamily="Inter,Arial,sans-serif"
            fontWeight="800" fontSize={badgeNumber > 99 ? 15 : badgeNumber > 9 ? 19 : 22}>{badgeText}</text>
        </g>

        {banker && mode==='income' ? <BankerMoney suffix={gradientSuffix} packing/> : <g className="planik-typing">
          <path d="M156 224H275L309 279H125Z" fill="#242e54" stroke="#a09de1" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M164 233H268L289 264H145Z" fill="#303d6b" />
          <g fill="#59649d">
            <rect x="162" y="238" width="18" height="7" rx="2" />
            <rect className="planik-key-a" x="185" y="238" width="18" height="7" rx="2" />
            <rect x="208" y="238" width="18" height="7" rx="2" />
            <rect x="231" y="238" width="18" height="7" rx="2" />
            <rect x="252" y="238" width="18" height="7" rx="2" />
            <rect x="154" y="251" width="18" height="7" rx="2" />
            <rect x="178" y="251" width="18" height="7" rx="2" />
            <rect x="201" y="251" width="18" height="7" rx="2" />
            <rect className="planik-key-b" x="224" y="251" width="18" height="7" rx="2" />
            <rect x="246" y="251" width="18" height="7" rx="2" />
            <rect x="178" y="267" width="92" height="6" rx="3" />
          </g>
          <g className="planik-type-left">
            {refined ? <><path d="M135 209C144 226 159 240 182 246" fill="none" stroke={north?'#418d89':'#9290d8'} strokeWidth="16" strokeLinecap="round"/>{north && <Mitten x={182} y={246} dx={23} dy={6} suffix={gradientSuffix} scale={.8}/>}</> : <>{rewardPolo ? <RewardPoloArm variant={variant} d="M133 211Q147 224 172 244" strokeWidth={16}/> : shirtSkin ? <ShirtArm skin={shirtSkin} suffix={gradientSuffix} d="M133 211Q147 224 172 244" strokeWidth="16"/> : adventure ? <AdventureArm skin={adventure} d="M133 211Q147 224 172 244" strokeWidth="16"/> : <path d="M133 211Q147 224 172 244" fill="none" stroke="#7777b8" strokeWidth="16" strokeLinecap="round" />}
            <circle cx="176" cy="245" r="8" fill="#aaa6f0" />
            <path d="M179 244L189 241" stroke="#c1bcff" strokeWidth="6" strokeLinecap="round" /></>}
          </g>
          <g className="planik-type-right">
            {refined ? <><path d="M295 209C286 226 271 240 248 246" fill="none" stroke={north?'#418d89':'#9290d8'} strokeWidth="16" strokeLinecap="round"/>{north && <Mitten x={248} y={246} dx={-23} dy={6} right suffix={gradientSuffix} scale={.8}/>}</> : <>{rewardPolo ? <RewardPoloArm variant={variant} d="M298 211Q282 224 264 244" strokeWidth={16}/> : shirtSkin ? <ShirtArm skin={shirtSkin} suffix={gradientSuffix} d="M298 211Q282 224 264 244" strokeWidth="16"/> : adventure ? <AdventureArm skin={adventure} d="M298 211Q282 224 264 244" strokeWidth="16"/> : <path d="M298 211Q282 224 264 244" fill="none" stroke="#7777b8" strokeWidth="16" strokeLinecap="round" />}
            <circle cx="260" cy="245" r="8" fill="#aaa6f0" />
            <path d="M258 244L248 253" stroke="#c1bcff" strokeWidth="6" strokeLinecap="round" /></>}
          </g>
        </g>}

        {(king||nutritionSkin==='nutrition-sanji') && mode==='thinking' ? null : wizard && mode === 'thinking' ? <WizardCards/> : pirate && mode==='thinking' ? <PirateMap suffix={gradientSuffix}/> : space && mode==='thinking' ? <SpaceSignal suffix={gradientSuffix}/> : ninja && mode==='thinking' ? <NinjaNotebook/> : <g className="planik-thinking">
          <g className="planik-scratch-arm">
            {rewardPolo ? <RewardPoloArm variant={variant} d="M301 188Q327 185 330 163Q335 140 309 118" strokeWidth={18}/> : shirtSkin ? <ShirtArm skin={shirtSkin} suffix={gradientSuffix} d="M301 188Q327 185 330 163Q335 140 309 118" strokeWidth="18"/> : adventure ? <AdventureArm skin={adventure} d="M301 188Q327 185 330 163Q335 140 309 118" strokeWidth="18"/> : <path d="M301 188Q327 185 330 163Q335 140 309 118" fill="none" stroke="#7274b4" strokeWidth="18" strokeLinecap="round" />}
            {north ? <Mitten x={309} y={118} dx={-26} dy={-22} right suffix={gradientSuffix}/> : <><circle cx="306" cy="116" r="10" fill="#a8a3ed" />
            <path d="M296 108L291 99M304 106V96M313 107L317 98" fill="none" stroke="#c3bfff" strokeWidth="3.5" strokeLinecap="round" /></>}
          </g>
        </g>}

        <g className="planik-searching">
          {rewardPolo ? <RewardPoloArm variant={variant} d="M130 190Q104 191 102 216" strokeWidth={17}/> : shirtSkin ? <path className="shirt-search-holding-arm" d="M133 194C126 214 126 239 133 252" stroke={banker?'#e2a35f':'#9792d7'} strokeWidth="16" strokeLinecap="round" fill="none"/> : adventure ? <AdventureArm skin={adventure} d="M133 194C126 214 126 239 133 252" strokeWidth={16}/> : <path d="M130 190Q104 191 102 216" fill="none" stroke="#7375b2" strokeWidth="17" strokeLinecap="round" />}
          <rect x="80" y="151" width="103" height="100" rx="10" fill="#484d84" stroke="#a39cf0" strokeWidth="2.5" />
          <path d="M81 168H182" stroke="#c5c0ff" strokeWidth="3" />
          <circle cx="94" cy="159" r="2.8" fill="#efa9c9" /><circle cx="104" cy="159" r="2.8" fill="#e9d689" /><circle cx="114" cy="159" r="2.8" fill="#9ce4ed" />
          <g className="planik-page-one">
            <rect x="91" y="176" width="80" height="62" rx="4" fill="#e4e8fb" />
            <rect x="99" y="184" width="25" height="18" rx="3" fill="#a2b4ef" />
            <path d="M130 186h34M130 194h28M99 210h62M99 218h55M99 226h42" stroke="#9aa5cc" strokeWidth="3" strokeLinecap="round" />
          </g>
          <g className="planik-page-two">
            <rect x="91" y="176" width="80" height="62" rx="4" fill="#f2e6ff" />
            <rect x="99" y="184" width="62" height="12" rx="3" fill="#b39ae7" />
            <path d="M99 204h63M99 213h55M99 222h48M99 230h35" stroke="#b1a6cf" strokeWidth="3" strokeLinecap="round" />
          </g>
          <g className="planik-page-three">
            <rect x="91" y="176" width="80" height="62" rx="4" fill="#e5f6fb" />
            <circle cx="116" cy="201" r="14" fill="#a1dce5" />
            <path d="M136 188h27M136 198h25M99 221h63M99 230h45" stroke="#98bfc7" strokeWidth="3" strokeLinecap="round" />
          </g>
          {shirtSkin ? null : north ? <><path d="M102 216Q131 237 182 222" fill="none" stroke="#418d89" strokeWidth="16" strokeLinecap="round"/><Mitten x={182} y={222} dx={51} dy={-15} suffix={gradientSuffix}/></> : wizard ? <path d="M102 216Q131 237 182 222" fill="none" stroke="#9290d8" strokeWidth="14" strokeLinecap="round"/> : adventure ? null : <circle cx="182" cy="222" r="9" fill="#a9a5ed" />}
          {rewardPolo ? <RewardPoloArm variant={variant} d="M301 191Q279 204 249 244" strokeWidth={18}/> : shirtSkin ? <ShirtArm skin={shirtSkin} suffix={gradientSuffix} d="M301 191Q279 204 249 244" strokeWidth="18"/> : adventure ? <AdventureArm skin={adventure} d="M301 191Q279 204 249 244" strokeWidth="18"/> : <path d="M301 191Q279 204 249 244" fill="none" stroke="#7778b8" strokeWidth="18" strokeLinecap="round" />}
          {north ? <Mitten x={249} y={244} dx={-30} dy={40} right suffix={gradientSuffix}/> : wizard || shirtSkin ? null : <circle cx="248" cy="243" r="9" fill="#aaa5ee" />}
          <g className="planik-loupe">
            <path d="M242 240L210 215" fill="none" stroke="#9e94ef" strokeWidth="11" strokeLinecap="round" />
            <circle cx="191" cy="195" r="25" fill="#a3d8f5" fillOpacity=".2" stroke="#cac3ff" strokeWidth="7" />
            <path d="M180 187Q188 180 196 185" fill="none" stroke="#fff" strokeOpacity=".9" strokeWidth="3" strokeLinecap="round" />
            {shirtSkin && <path d="M252 245l-5-4" stroke={banker?'#e2a35f':'#9792d7'} strokeWidth="13" strokeLinecap="round"/>}
          </g>
        </g>

        <g className="planik-painting">
          {/* A thin, borderless sheet of paper: no tablet rim, bezel or display. */}
          {rewardPolo ? <RewardPoloArm variant={variant} d="M130 197Q109 206 105 233" strokeWidth={17}/> : shirtSkin ? <ShirtArm skin={shirtSkin} suffix={gradientSuffix} d="M130 197Q109 206 105 233" strokeWidth="17"/> : adventure ? <AdventureArm skin={adventure} d="M130 197Q109 206 105 233" strokeWidth="17"/> : <path d="M130 197Q109 206 105 233" fill="none" stroke="#7777b8" strokeWidth="17" strokeLinecap="round" />}
          <path d="M91 159L177 154L183 246L89 252Z" fill="#56608e" fillOpacity=".2" transform="translate(3 5)" />
          <path d="M91 159L177 154L183 246L89 252Z" fill="#fffdf5" stroke="#c9c5e5" strokeWidth="2.3" strokeLinejoin="round" />
          <path d="M165 155L177 154L178 167Z" fill="#f0e8dd" stroke="#d6cce2" strokeWidth="1" />
          {/* The paper begins blank; the landscape is painted in short timed layers. */}
          <g className="planik-paint-sky">
            <path d="M98 179Q123 168 169 173" fill="none" stroke="#a3daf1" strokeWidth="6" strokeLinecap="round" />
            <path d="M101 186Q137 182 172 186" fill="none" stroke="#c6e8f6" strokeWidth="4" strokeLinecap="round" />
            <circle cx="152" cy="183" r="9" fill="#f2c879" />
          </g>
          <g className="planik-paint-mountains">
            <path d="M97 227L119 197L134 214L149 194L173 229" fill="none" stroke="#8a9fd8" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M97 230L119 202L134 217L149 199L174 232" fill="none" stroke="#b8cae8" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          </g>
          <g className="planik-paint-hills">
            <path d="M96 234Q117 217 136 232T176 229" fill="none" stroke="#73b7a1" strokeWidth="7" strokeLinecap="round" />
            <path d="M98 241Q127 229 149 238T177 235" fill="none" stroke="#a5cf94" strokeWidth="5" strokeLinecap="round" />
          </g>
          <g className="planik-paint-details">
            <path d="M113 230V217M106 224L113 215L120 225M108 220L113 212L119 220" fill="none" stroke="#4b8f76" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M159 237V223M153 230L159 219L165 230" fill="none" stroke="#4b8f76" strokeWidth="2.4" strokeLinecap="round" />
          </g>
          {north ? <Mitten x={105} y={233} dx={-4} dy={27} suffix={gradientSuffix}/> : wizard && <path d="M99 231l9 5" stroke="#9290d8" strokeWidth="12" strokeLinecap="round"/>}
          {rewardPolo ? <RewardPoloArm variant={variant} d="M300 196Q276 207 262 216" strokeWidth={18}/> : shirtSkin ? <ShirtArm skin={shirtSkin} suffix={gradientSuffix} d="M300 196Q276 207 262 216" strokeWidth="18"/> : adventure ? <AdventureArm skin={adventure} d="M300 196Q276 207 262 216" strokeWidth="18"/> : <path d="M300 196Q276 207 262 216" fill="none" stroke="#7778b8" strokeWidth="17" strokeLinecap="round" />}
          <g className="planik-paint-brush">
            <path d="M263 216L227 206" stroke="#b79a74" strokeWidth="9" strokeLinecap="round" />
            <path d="M227 206L213 204L216 216L228 212Z" fill="#d4d8ff" stroke="#a99bff" strokeWidth="2" />
            <path d="M213 204Q206 207 208 213L216 216Z" fill="#8476db" />
            {north ? <Mitten x={263} y={216} dx={-13} dy={9} right suffix={gradientSuffix}/> : wizard ? <path d="M266 214l-7 5" stroke="#9290d8" strokeWidth="12" strokeLinecap="round"/> : <circle cx="263" cy="216" r="8" fill="#aaa5ee" />}
          </g>
        </g>

        {showCompletion && (completion||rating) ? <g key={completion?.sequence??rating?.sequence} className="planik-completion-gesture">
          <g className="planik-completion-arm">
            {rewardPolo ? <RewardPoloArm variant={variant} d="M301 203Q348 197 326 153" strokeWidth={17}/> : shirtSkin ? <ShirtArm skin={shirtSkin} suffix={gradientSuffix} d="M301 203Q348 197 326 153" strokeWidth="17"/> : adventure ? <AdventureArm skin={adventure} d="M301 203Q348 197 326 153" strokeWidth="17"/> : <path d="M301 203Q348 197 326 153" fill="none" stroke={north?'#418d89':'#7777b8'} strokeWidth="17" strokeLinecap="round"/>}
          </g>
          {/* The pole and grip rise as one object, aligned with the HTML metric above. */}
          <g className="planik-completion-hold">
            <path className="planik-completion-handle" d="M326 0V174" stroke="#6a638d" strokeWidth="13" strokeLinecap="round"/>
            <path d="M323 1V170" stroke="#c4bce4" strokeWidth="3" strokeLinecap="round" opacity=".8"/>
            {north ? <Mitten x={326} y={153} dx={-5} dy={-4} right suffix={gradientSuffix}/> : <>
              <circle cx="326" cy="153" r="11" fill="#b2aaff"/>
              <path d="M321 148Q327 145 332 149M322 154L330 154" fill="none" stroke="#d4ceff" strokeWidth="2.5" strokeLinecap="round"/>
            </>}
          </g>
        </g> : <g className="planik-celebrating">
          {/* Both arms lift a real party popper, aimed toward the left. */}
          <g className="planik-celebrate-rig">
            {rewardPolo ? <RewardPoloArm variant={variant} d="M132 207Q146 235 173 224" strokeWidth={18}/> : shirtSkin ? <ShirtArm skin={shirtSkin} suffix={gradientSuffix} d="M132 207Q146 235 173 224" strokeWidth="18"/> : adventure ? <AdventureArm skin={adventure} d="M132 207Q146 235 173 224" strokeWidth="18"/> : <path d="M132 207Q146 235 173 224" fill="none" stroke="#7272b3" strokeWidth="19" strokeLinecap="round" />}
            {rewardPolo ? <RewardPoloArm variant={variant} d="M301 208Q281 237 258 230" strokeWidth={18}/> : shirtSkin ? <ShirtArm skin={shirtSkin} suffix={gradientSuffix} d="M301 208Q281 237 258 230" strokeWidth="18"/> : adventure ? <AdventureArm skin={adventure} d="M301 208Q281 237 258 230" strokeWidth="18"/> : <path d="M301 208Q281 237 258 230" fill="none" stroke="#7272b3" strokeWidth="19" strokeLinecap="round" />}
            <path d="M118 132Q103 140 104 163Q105 179 119 190L258 237Q273 232 267 219Z" fill="#8569d0" stroke="#c5a8ff" strokeWidth="3" />
            <path d="M145 140L171 151L202 217L178 207Z" fill="#f5cd70" />
            <path d="M198 176L219 190L241 231L223 224Z" fill="#f5cd70" />
            <path d="M125 145L245 223" stroke="#e9ddff" strokeOpacity=".25" strokeWidth="4" fill="none" />
            <ellipse cx="112" cy="161" rx="15" ry="29" transform="rotate(18 112 161)" fill="#9870e9" stroke="#ded0ff" strokeWidth="3" />
            <ellipse cx="112" cy="161" rx="10" ry="22" transform="rotate(18 112 161)" fill="#292149" />
            {north ? <Mitten x={173} y={224} dx={27} dy={-11} suffix={gradientSuffix}/> : wizard ? <path d="M165 228q7-4 13-10" stroke="#9290d8" strokeWidth="15" strokeLinecap="round" fill="none"/> : <circle cx="173" cy="224" r="11" fill="#a6a0ef" />}
            {north ? <Mitten x={258} y={230} dx={-23} dy={-7} right suffix={gradientSuffix}/> : wizard ? <path d="M266 234q-7-3-12-8" stroke="#9290d8" strokeWidth="15" strokeLinecap="round" fill="none"/> : <circle cx="258" cy="230" r="11" fill="#a6a0ef" />}
          </g>
          {/* Flash and confetti share the same CSS delay: exactly one firing event. */}
          <g className="planik-popper-flash">
            <path d="M105 125L115 146L138 157L115 168L105 193L96 168L73 157L96 146Z" fill="#ffe493" />
            <circle cx="105" cy="157" r="7" fill="#fffdf0" />
          </g>
          <g className="planik-confetti-burst">
            {POPPER_CONFETTI.map((piece, index) => (
              <rect
                key={index}
                className="planik-popper-particle"
                x="101" y="155"
                width={index % 4 === 0 ? 12 : 6}
                height={index % 4 === 0 ? 4 : 8}
                rx="2"
                fill={piece.color}
                style={{
                  '--planik-dx': piece.dx + 'px',
                  '--planik-dy': piece.dy + 'px',
                  '--planik-rotate': piece.rotate + 'deg',
                  '--planik-stagger': piece.delay + 's'
                } as CSSProperties}
              />
            ))}
          </g>
        </g>}

        {(mode === 'telegram-send' || mode === 'mail-send') && <PlanikSendGesture key={sendGesture?.sequence ?? mode} mode={mode} rewardPolo={rewardPolo}
          armColor={north ? '#418d89' : '#7777b8'} handColor={north ? '#70c9bf' : '#b2aaff'}/>}
        {trainingPoint && <g className="planik-training-point" aria-hidden="true" transform={trainingPoint === 'left' ? 'translate(430 0) scale(-1 1)' : undefined}>
          <path d="M300 191Q324 188 340 172" fill="none" stroke="#7777b8" strokeWidth="16" strokeLinecap="round"/>
          <circle cx="340" cy="172" r="9" fill="#b2aaff"/>
          <path d="M343 169L357 158" stroke="#b2aaff" strokeWidth="7" strokeLinecap="round"/>
        </g>}
        {showcase && skinId !== 'classic' && !king && <g className="planik-showcase-arm" aria-hidden="true">
          <path d={isScarfSkin(skinId) ? 'M301 194Q293 225 257 233' : 'M301 194Q329 153 307 115Q293 91 267 83'} fill="none" stroke="#7777b8" strokeWidth="17" strokeLinecap="round"/>
          <circle cx={isScarfSkin(skinId) ? 254 : 265} cy={isScarfSkin(skinId) ? 233 : 83} r="10" fill="#aaa6f0"/>
          <path d={isScarfSkin(skinId) ? 'M252 226l-6 2M251 233l-8 2' : 'M262 75l-4-7M270 76l1-8'} fill="none" stroke="#c4c0f4" strokeWidth="3.5" strokeLinecap="round"/>
        </g>}
        {nutritionSkin==='nutrition-sanji'&&mode==='meal-recorded'&&<NutritionSanjiServing key={mealGesture||'preview'}/>}
        {nutritionSkin&&mode==='hover' ? (arriving?null:<NutritionHover skin={nutritionSkin} suffix={gradientSuffix}/>) : rewardGlasses&&mode==='hover' ? <RewardGlassesHover variant={variant} polo={rewardPolo}/> : cinema && mode==='hover' ? <AchievementCinemaHover skin={cinema} suffix={gradientSuffix}/> : king && mode==='hover' ? null : north && mode === 'hover' ? <NorthernHover suffix={gradientSuffix}/> : wizard && mode === 'hover' ? <WizardHover suffix={gradientSuffix}/> : adventure && mode==='hover' ? <AdventureHover skin={adventure}/> : banker && mode==='hover' ? null : <g className="planik-hover">
          <g className="planik-hover-left"><g>
            {rewardPolo ? <RewardPoloArm variant={variant} d="M129 194Q141 219 170 224" strokeWidth={17}/> : shirtSkin ? <ShirtArm skin={shirtSkin} suffix={gradientSuffix} d="M129 194Q141 219 170 224" strokeWidth="17"/> : adventure ? <AdventureArm skin={adventure} d="M129 194Q141 219 170 224" strokeWidth="17"/> : <path d="M129 194Q141 219 170 224" fill="none" stroke="#7777b8" strokeWidth="17" strokeLinecap="round" />}
            <circle cx="170" cy="224" r="10" fill="#b2aaff" />
          </g></g>
          <g className="planik-hover-right"><g>
            {rewardPolo ? <RewardPoloArm variant={variant} d="M303 194Q283 218 254 225" strokeWidth={17}/> : shirtSkin ? <ShirtArm skin={shirtSkin} suffix={gradientSuffix} d="M303 194Q283 218 254 225" strokeWidth="17"/> : adventure ? <AdventureArm skin={adventure} d="M303 194Q283 218 254 225" strokeWidth="17"/> : <path d="M303 194Q283 218 254 225" fill="none" stroke="#7777b8" strokeWidth="17" strokeLinecap="round" />}
            <circle cx="254" cy="225" r="10" fill="#b2aaff" />
          </g></g>
        </g>}
        </g>
      {nutritionSkin==='nutrition-sanji'&&mode==='thinking'&&!arriving&&<NutritionSanjiDream suffix={gradientSuffix}/>}
      {nutritionSkin&&hasNutritionArrival(nutritionSkin)&&arriving&&<NutritionArrival skin={nutritionSkin} suffix={gradientSuffix}/>}
      {fileHover&&<g className="planik-file-briefcase" aria-hidden="true" pointerEvents="none"><path d="M174 248 L183 210 L247 210 L256 248" fill="#b9afff" stroke="#514785" strokeWidth="5"/><rect x="161" y="246" width="108" height="52" rx="9" fill="#56528c" stroke="#b9afff" strokeWidth="4"/><path d="M202 269h26M215 256v26" stroke="#fff" strokeWidth="5" strokeLinecap="round"/></g>}
      </svg>
      {fileHover&&<span className="planik-file-drop-label">Отпустите файлы</span>}
    </span>
  );
});

function CompletionSign({ progress }: { progress: CompletionProgress }) {
  const { scope, before, after, total } = progress;
  const percent = (count: number) => total ? Math.round(count / total * 100) : 0;
  const title = progress.title ?? (scope === 'today' ? 'За сегодня' : scope === 'subtasks' ? 'Все подзадачи' : 'Все задачи');
  const Icon = scope === 'today' ? CalendarDays : scope === 'subtasks' ? ListChecks : CheckCircle2;
  return <span className="planik-completion-sign">
  <span className="primary-widget-metric planik-completion-card" data-scope={scope} aria-label={title + ': ' + after + ' из ' + total}>
    <span className="primary-widget-metric-title"><Icon size={15}/><span>{title}</span></span>
    <span className="planik-completion-values">
      <strong className="planik-completion-before" aria-hidden="true">{before} из {total}<small>{percent(before)}%</small></strong>
      <strong className="planik-completion-after" aria-hidden="true">{after} из {total}<small>{percent(after)}%</small></strong>
    </span>
    <span className="primary-widget-progress" role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent(after)}>
      <span style={{ '--completion-from': percent(before) + '%', '--completion-to': percent(after) + '%' } as CSSProperties}/>
    </span>
  </span>
  </span>;
}

function RatingSign({progress}:{progress:RatingCelebration}){
 const [value,setValue]=useState(0);
 const gradientId='planik-rating-gain-'+useId().replace(/:/g,'');
 const before=Math.min(100,Math.max(0,progress.before));
 const after=Math.min(100,Math.max(before,progress.after));
 useEffect(()=>{
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){setValue(after);return;}
  let frame=0;const start=performance.now();
  const ease=(n:number)=>1-Math.pow(1-Math.min(1,Math.max(0,n)),3);
  const tick=(now:number)=>{
   const elapsed=now-start;
   const next=elapsed<=0?0:elapsed<850?before*ease(elapsed/850):before+(after-before)*ease((elapsed-850)/700);
   setValue(next);if(elapsed<1550)frame=requestAnimationFrame(tick);
  };
  frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame);
 },[before,after]);
 const circumference=2*Math.PI*26,base=circumference*Math.min(value,before)/100,gain=circumference*Math.max(0,value-before)/100;
 return <span className="planik-completion-sign"><span className="primary-widget-metric planik-completion-card planik-rating-sign" data-scope="rating" aria-label={'Рейтинг эффективности '+after.toFixed(1)}>
 <span className="primary-widget-metric-title">Рейтинг эффективности</span>
 <span className="planik-rating-orb"><svg viewBox="0 0 64 64" aria-hidden="true">
 <defs><linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stopColor="#9561f0"/><stop offset="100%" stopColor="#ef83c9"/></linearGradient></defs>
 <circle cx="32" cy="32" r="26" fill="none" stroke="currentColor" opacity=".14" strokeWidth="5"/>
 <circle className="planik-rating-base" cx="32" cy="32" r="26" fill="none" stroke="#20b99a" strokeWidth="5" strokeDasharray={base+' '+(circumference-base)} transform="rotate(-90 32 32)"/>
 <circle className="planik-rating-gain" cx="32" cy="32" r="26" fill="none" stroke={'url(#'+gradientId+')'} strokeWidth="5" strokeDasharray={gain+' '+(circumference-gain)} strokeDashoffset={-circumference*before/100} transform="rotate(-90 32 32)"/>
 </svg><strong>{after===100&&value>=100?<Check className="planik-rating-complete-check" size={32} strokeWidth={3} aria-label="100 из 100"/>:value.toFixed(1)}</strong></span>
 </span></span>;
}
