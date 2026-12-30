import { useTestPageWindowExiting } from '../TestPageWindowPresence';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, LockKeyhole, Shirt, X } from 'lucide-react';
import { api, type WardrobeVariant, type MascotAccessory, type MascotWardrobeState } from '../lib/api';
import { PlanikMascot, type PlanikMode } from './PlanikMascot';
import { hasNutritionArrival } from './NutritionMascotSkins';
import type {AchievementReward} from '../lib/achievementChanges';
import { accessorySkin, MascotAccessoryThumbnail } from './MascotAccessories';
import './MascotWardrobe.css';

export function useMascotWardrobe(userId?:string, plan?:string, expiresAt?:string|null) {
  const [data,setData]=useState<MascotWardrobeState|null>(null);
  const [error,setError]=useState('');
  const [open,setOpen]=useState(false);
  const [reward,setReward]=useState<AchievementReward|null>(null);
  const owner=useRef(userId);
  owner.current=userId;
  const sequence=useRef(0);
  const refresh=useCallback(async()=>{
    if(!userId)return;
    const call=++sequence.current;
    try {
      const result=await api.getMascotWardrobe();
      if(call===sequence.current&&owner.current===userId&&result.userId===userId){setData(result);setError('');}
    } catch(cause) {
      if(call===sequence.current&&owner.current===userId)setError(cause instanceof Error?cause.message:'Не удалось загрузить гардероб.');
    }
  },[userId]);
  useEffect(()=>{
    setOpen(false);setReward(null);
    setData(null);
    setError('');
    return ()=>{sequence.current++;};
  },[userId,refresh]);
  useEffect(()=>{if(userId)void refresh();},[plan,expiresAt,refresh,userId]);
  useEffect(()=>{
    if(!userId)return;
    const focus=()=>void refresh();
    window.addEventListener('focus',focus);window.addEventListener('btm:central-level',focus);
    return()=>{window.removeEventListener('focus',focus);window.removeEventListener('btm:central-level',focus);};
  },[userId,refresh]);
  const current=data?.userId===userId?data:null;
  useEffect(()=>{
    if(!current?.expiresAt||!current.rank)return;
    const delay=Math.max(0,new Date(current.expiresAt).getTime()-Date.now());
    const timer=window.setTimeout(()=>void refresh(),Math.min(delay+50,2_147_000_000));
    return()=>window.clearTimeout(timer);
  },[current?.expiresAt,current?.rank,refresh]);
  const rank=current?.expiresAt&&new Date(current.expiresAt).getTime()>Date.now()?current.rank:0;
  const selected=(variant:WardrobeVariant)=>{
    const id=current?.selected[variant]??'classic';
    const skin=current?.catalog.find(item=>item.id===id&&item.variant===variant);
    return skin&&!skin.comingSoon&&(skin.achievementLevel!==undefined?skin.unlocked===true:skin.rank<=rank)?id:'classic';
  };
  const accessories=(variant:WardrobeVariant)=>variant==='nutrition'?[]:current?.selectedAccessories?.[variant]??[];
  const rendered=(variant:WardrobeVariant)=>accessorySkin(selected(variant),accessories(variant));
  const show=useCallback(()=>{setReward(null);setOpen(true);void refresh();},[refresh]);
  const showReward=useCallback((target:AchievementReward)=>{setReward(target);setOpen(true);void refresh();},[refresh]);
  const save=useCallback(async(variant:WardrobeVariant,skinId:string,accessoryIds?:string[])=>{
    if(!userId)throw new Error('Войдите в аккаунт.');
    const call=++sequence.current;
    const result=await api.equipMascotSkin(variant,skinId,accessoryIds);
    if(owner.current!==userId||result.userId!==userId)throw new Error('Аккаунт изменился.');
    if(call===sequence.current){setData(result);setError('');}
    else void refresh();
    return result;
  },[userId,refresh]);
  return {data:current,error,rank,selected,accessories,rendered,open:open&&Boolean(userId),show,showReward,reward,close:()=>{setOpen(false);setReward(null);},save,refresh};
}
export type MascotWardrobeController=ReturnType<typeof useMascotWardrobe>;
export function MascotWardrobeTrigger({onClick}:{onClick:()=>void}) {
  const button=useRef<HTMLButtonElement>(null);
  const [hovered,setHovered]=useState(false);
  const hideTimer=useRef<number|undefined>(undefined);
  const cancelHide=()=>window.clearTimeout(hideTimer.current);
  useEffect(()=>{
    const anchor=button.current?.closest('.mascot-wardrobe-anchor');
    if(!anchor)return;
    const isTarget=(target:EventTarget|null)=>target instanceof Element &&
      Boolean(target.closest('.planik-body-surface,.mascot-wardrobe-trigger'));
    const enter=(event:Event)=>{if(isTarget(event.target)){window.clearTimeout(hideTimer.current);setHovered(true);}};
    const leave=(event:Event)=>{
      const pointer=event as PointerEvent;
      if(isTarget(pointer.target)&&!isTarget(pointer.relatedTarget)){
        window.clearTimeout(hideTimer.current);
        // Briefly bridge the small gap between the painted torso and the button.
        hideTimer.current=window.setTimeout(()=>setHovered(false),220);
      }
    };
    anchor.addEventListener('pointerover',enter);
    anchor.addEventListener('pointerout',leave);
    return()=>{anchor.removeEventListener('pointerover',enter);anchor.removeEventListener('pointerout',leave);window.clearTimeout(hideTimer.current);};
  },[]);
  return <button ref={button} type="button" className="mascot-wardrobe-trigger" data-hovered={hovered}
    aria-haspopup="dialog" onClick={event=>{
      event.stopPropagation();
      cancelHide();setHovered(false);
      // Pointer activation must not leave a sticky focus-within state on return.
      // Keyboard activation retains the native dialog focus restoration.
      if(event.detail>0)event.currentTarget.blur();
      onClick();
    }}><Shirt size={12}/>Аксессуары и скины</button>;
}
const tier=(rank:number)=>rank===3?'Максимум':rank===2?'Про':'Бесплатно';
export function MascotWardrobeDialog({wardrobe,variant:initialVariant,theme,training}:{wardrobe:MascotWardrobeController;variant:WardrobeVariant;theme:'light'|'dark';training?: {skin?:string;onSkin:()=>void;onAnimation:()=>void}}) {
  const [variant,setVariant]=useState(wardrobe.reward?.variant??initialVariant);
  const dialog=useRef<HTMLDialogElement>(null);
  const titleId=useId();
  const exiting=useTestPageWindowExiting();
  const [selected,setSelected]=useState(()=>wardrobe.selected(variant));
  const [displayed,setDisplayed]=useState(selected);
  const [section,setSection]=useState<'skins'|'accessories'>('skins');
  const [draft,setDraft]=useState<string[]>(()=>wardrobe.accessories(variant));
  const [activeAccessory,setActiveAccessory]=useState<MascotAccessory|null>(null);
  const initialized=useRef(Boolean(wardrobe.data));
  useEffect(()=>{if(!initialized.current&&wardrobe.data){initialized.current=true;const id=wardrobe.selected(variant);setSelected(id);setDisplayed(id);setDraft(wardrobe.accessories(variant));}},[wardrobe.data,variant]);
  const [phase,setPhase]=useState<'idle'|'leaving'|'entering'|'showing'>('idle');
  const [previewMode,setPreviewMode]=useState<Exclude<PlanikMode,'showcase'>>('idle');
  const [replay,setReplay]=useState(0);
  const [saving,setSaving]=useState(false);
  const [saveError,setSaveError]=useState('');
  const timers=useRef<number[]>([]);
  const close=wardrobe.close;
  const closeRef=useRef(close);
  closeRef.current=close;
  useEffect(()=>{
    const element=dialog.current;
    if(!element)return;
    const previous=document.activeElement as HTMLElement|null;
    if(training) element.show(); else element.showModal();
    return()=>{if(element.open)element.close();previous?.focus({preventScroll:true});};
  },[]);
  useEffect(()=>()=>timers.current.forEach(id=>window.clearTimeout(id)),[]);
  const select=(id:string)=>{
    if(id===selected||saving)return;
    timers.current.forEach(timer=>window.clearTimeout(timer));timers.current=[];
    setSelected(id);setSaveError('');setPreviewMode('idle');
    training?.onSkin();
    if(id==='nutrition-chef'||window.matchMedia('(prefers-reduced-motion: reduce)').matches){setDisplayed(id);setPhase('idle');return;}
    setPhase('leaving');
    timers.current.push(window.setTimeout(()=>{
      setDisplayed(id);setPhase('entering');
      timers.current.push(window.setTimeout(()=>setPhase('idle'),hasNutritionArrival(id)?2000:id==='pirate'||id==='banker'||id==='king'||id==='doctor-finance'?1600:560));
    },220));
  };
  useEffect(()=>{ if(training?.skin) select(training.skin); },[training?.skin]);
  const switchVariant=(next:WardrobeVariant)=>{
    if(next===variant||saving)return;
    timers.current.forEach(timer=>window.clearTimeout(timer));timers.current=[];
    const id=wardrobe.selected(next);
    setDraft(wardrobe.accessories(next));setActiveAccessory(null);setSection('skins');
    setVariant(next);setSelected(id);setDisplayed(id);setPhase('idle');setPreviewMode('idle');setSaveError('');setReplay(v=>v+1);
    if(list.current)list.current.scrollTop=0;
  };
  const catalog=wardrobe.data?.catalog.filter(skin=>skin.variant===variant).sort((a,b)=>a.rank-b.rank)??[];
  const list=useRef<HTMLElement>(null);
  const [moreBelow,setMoreBelow]=useState(false);
  const updateListFade=useCallback(()=>{
    const element=list.current;
    if(element)setMoreBelow(element.scrollHeight-element.clientHeight-element.scrollTop>2);
  },[]);
  useEffect(()=>{
    const element=list.current;
    if(!element)return;
    updateListFade();
    const observer=new ResizeObserver(updateListFade);
    observer.observe(element);
    // Items can load or change height independently of the viewport.
    Array.from(element.children).forEach(child=>observer.observe(child));
    return()=>observer.disconnect();
  },[catalog.length,section,wardrobe.data?.accessories?.length,updateListFade]);
  const accessoryCatalog=wardrobe.data?.accessories?.filter(a=>a.variant===variant)??[];
  const toggleAccessory=(accessory:MascotAccessory)=>{
    timers.current.forEach(timer=>window.clearTimeout(timer));timers.current=[];
    setSelected('classic');setDisplayed('classic');setPhase('idle');setPreviewMode('idle');setActiveAccessory(accessory);setSaveError('');
    setDraft(old=>old.includes(accessory.id)?old.filter(id=>id!==accessory.id):[...old.filter(id=>accessoryCatalog.find(a=>a.id===id)?.category!==accessory.category),accessory.id]);
  };
  const openAccessories=()=>{setSection('accessories');timers.current.forEach(timer=>window.clearTimeout(timer));timers.current=[];setSelected('classic');setDisplayed('classic');setPhase('idle');setSaveError('');};
  const rewardApplied=useRef<AchievementReward|null>(null);
  useEffect(()=>{
    const reward=wardrobe.reward;if(!reward||!wardrobe.data||rewardApplied.current===reward)return;
    if(reward.kind==='accessory'&&!wardrobe.data.accessories?.some(a=>a.variant===reward.variant&&a.id===reward.id))return;
    if(reward.kind==='skin'&&!wardrobe.data.catalog.some(a=>a.variant===reward.variant&&a.id===reward.id))return;
    rewardApplied.current=reward;timers.current.forEach(timer=>window.clearTimeout(timer));timers.current=[];
    setVariant(reward.variant);setPhase('idle');setPreviewMode('idle');setSaveError('');
    if(reward.kind==='accessory'){
      const a=wardrobe.data.accessories!.find(a=>a.variant===reward.variant&&a.id===reward.id)!;
      setSection('accessories');setSelected('classic');setDisplayed('classic');setDraft([a.id]);setActiveAccessory(a);
    }else{setSection('skins');setSelected(reward.id);setDisplayed(reward.id);setDraft(wardrobe.accessories(reward.variant));setActiveAccessory(null);}
  },[wardrobe.reward,wardrobe.data]);
  useEffect(()=>{if(wardrobe.reward&&rewardApplied.current===wardrobe.reward){const target=list.current?.querySelector('[data-reward-id="'+wardrobe.reward.id+'"]');target?.scrollIntoView({block:'nearest'});}},[variant,section,selected,activeAccessory,wardrobe.reward,wardrobe.data]);
  const skin=catalog.find(item=>item.id===selected);
  const lockedAccessories=selected==='classic'&&draft.some(id=>!accessoryCatalog.find(a=>a.id===id)?.unlocked);
  const comingSoon=Boolean(skin?.comingSoon);
  const lockedSkin=Boolean(skin?.achievementLevel!==undefined&&skin.unlocked!==true);
  const allowed=Boolean(skin&&skin.rank<=wardrobe.rank)&&!lockedAccessories&&!lockedSkin&&!comingSoon;
  // Preview the same thinking reaction used during real AI requests. Even
  // locked outfits can be previewed; only applying an outfit requires its tier.
  const specialModes: Exclude<PlanikMode,'showcase'>[] = variant==='economic'
    ? ['idle','hover','thinking','income','expense']
    : ['wizard','pirate','space','ninja','northern','zoomer'].includes(selected)
      ? ['idle','hover','thinking','telegram-send','mail-send']
      : ['idle','thinking','telegram-send','mail-send'];
  if (variant === 'planner' && selected === 'ninja') specialModes.push('clearing');
  const isEquipped=selected===wardrobe.selected(variant)&&(selected!=='classic'||[...draft].sort().join(',')===[...wardrobe.accessories(variant)].sort().join(','));
  const modes=variant==='nutrition'?(['idle','hover','thinking',...(selected==='nutrition-sanji'?['meal-recorded' as const]:[])] as const):section==='accessories'||skin?.achievementLevel!==undefined?Array.from(new Set<Exclude<PlanikMode,'showcase'>>(['idle','hover','thinking',...specialModes])):specialModes;
  const equip=async()=>{
    if(training||!allowed||isEquipped||saving)return;
    setSaving(true);setSaveError('');
    try {await wardrobe.save(variant,selected,selected==='classic'&&variant!=='nutrition'?draft:undefined);}
    catch(cause){setSaveError(cause instanceof Error?cause.message:'Не удалось сохранить образ.');void wardrobe.refresh();}
    finally{setSaving(false);}
  };
  return createPortal(<dialog ref={dialog} data-tp-exiting={exiting?'true':undefined} className="mascot-wardrobe-dialog" data-guided-wardrobe={training ? "true" : undefined} data-theme={theme} aria-labelledby={titleId}
    onCancel={event=>{event.preventDefault();closeRef.current();}} onClick={event=>{if(event.target===event.currentTarget)close();}}>
    <section className="mascot-wardrobe-shell">
      <header className="mascot-wardrobe-header"><div><span className="mascot-wardrobe-kicker">ГАРДЕРОБ · {variant==='nutrition'?'РАЦИОНЫЧ':variant==='planner'?'ПЛАНИК':'ЭКОНОМЫЧ'}</span><h2 id={titleId}>Аксессуары и скины</h2><p>Примеряйте любые образы и выбирайте свой стиль.</p></div><button type="button" className="mascot-wardrobe-close" onClick={close} aria-label="Закрыть гардероб"><X size={20}/></button></header>
      <div className="mascot-wardrobe-content">
        <div className="mascot-wardrobe-list-wrap" data-more-below={moreBelow}>
        <nav ref={list} onScroll={updateListFade} className="mascot-wardrobe-list" aria-label="Скины">
          <span className="mascot-wardrobe-list-label">СКИНЫ</span>
          <div className="mascot-wardrobe-module-switch wardrobe-mascot-switch" role="group" aria-label="Маскот"><button type="button" aria-pressed={variant==='planner'} disabled={saving} onClick={()=>switchVariant('planner')}>Планик</button><button type="button" aria-pressed={variant==='economic'} disabled={saving} onClick={()=>switchVariant('economic')}>Экономыч</button>{!training&&<button type="button" aria-pressed={variant==='nutrition'} disabled={saving} onClick={()=>switchVariant('nutrition')}>Рационыч</button>}</div>
          {!training&&variant!=='nutrition'&&<div className="mascot-wardrobe-module-switch wardrobe-section-switch" role="group" aria-label="Коллекция"><button type="button" aria-pressed={section==='skins'} onClick={()=>{setSection('skins');setActiveAccessory(null);}}>Скины</button><button type="button" aria-pressed={section==='accessories'} onClick={openAccessories}>Аксессуары</button></div>}
          {section==='accessories'&&<><span className="mascot-wardrobe-list-label">НАГРАДЫ ЗА УРОВНИ</span>{accessoryCatalog.map(a=><button type="button" key={a.id} data-reward-id={a.id} aria-pressed={draft.includes(a.id)} className={'mascot-wardrobe-option wardrobe-accessory-option'+(draft.includes(a.id)?' is-selected':'')} disabled={saving} onClick={()=>toggleAccessory(a)}><MascotAccessoryThumbnail id={a.id}/><span><span className="mascot-wardrobe-option-title">{a.name}{draft.includes(a.id)&&<Check size={14}/>}</span><span className="mascot-wardrobe-tier">{!a.unlocked&&<LockKeyhole size={10}/>}Уровень {a.level}</span></span></button>)}<button type="button" className="wardrobe-clear" disabled={saving} onClick={()=>{setDraft([]);setActiveAccessory(null);}}>Снять все аксессуары</button></>}
          {section==='skins'&&catalog.map(item=><button type="button" key={item.id} data-reward-id={item.id} aria-pressed={item.id===selected} className={'mascot-wardrobe-option'+(item.id===selected?' is-selected':'')} onClick={()=>select(item.id)} disabled={saving}>
            <span className="mascot-wardrobe-option-title">{item.name}{item.id===wardrobe.selected(variant)?<Check size={14} aria-label="Выбран"/>:null}</span>
            <span className={'mascot-wardrobe-tier tier-'+item.rank}>{(item.comingSoon||(item.achievementLevel!==undefined?item.unlocked!==true:item.rank>wardrobe.rank))?<LockKeyhole size={10}/>:null}{item.comingSoon?'Скоро появится':item.achievementLevel!==undefined?'Уровень '+item.achievementLevel:tier(item.rank)}</span>
          </button>)}
          {!catalog.length&&<p className="mascot-wardrobe-message">{wardrobe.error||'Загружаем образы…'}</p>}
        </nav>
        <span className="mascot-wardrobe-list-fade" aria-hidden="true"/>
        </div>
        <div className="mascot-wardrobe-preview">
          <div className="mascot-wardrobe-stage" aria-label={'Примерка: '+(skin?.name??'Классический')}>
            <div key={variant+':'+displayed} className={'mascot-wardrobe-character phase-'+phase} data-arrival-outfit={displayed}>
              <PlanikMascot key={variant+':'+replay} variant={variant==='nutrition'?'planner':variant} skinId={accessorySkin(displayed,draft)} previewMode={previewMode} arrivalKey={phase==='entering' && (hasNutritionArrival(displayed)||['northern','zoomer','pirate','wizard','ninja','space','banker','king','doctor-finance'].includes(displayed))?1:0}/>
            </div>
          </div>
          <div className="mascot-wardrobe-details"><span className={'mascot-wardrobe-tier tier-'+(skin?.rank??0)}>{section==='accessories'?'Награды за достижения':comingSoon?'Скоро появится':skin?.achievementLevel!==undefined?'Уровень '+skin.achievementLevel:tier(skin?.rank??0)}</span><h3>{section==='accessories'?(activeAccessory?.name??'Ваш комплект'):(skin?.name??'Классический')}</h3><p>{section==='accessories'?(activeAccessory?.description??'Нажимайте на предметы, чтобы надевать и снимать их. Один предмет каждой категории.'):(skin?.description??'Выберите образ из коллекции.')}</p></div>
          {modes.length>0&&<div className="mascot-wardrobe-animations" aria-label="Особые анимации">
            <span>Особые анимации:</span>
            <div>{variant==='nutrition'&&hasNutritionArrival(displayed)&&<button type="button" disabled={phase==='leaving'||phase==='entering'} onClick={()=>{setPreviewMode('idle');setReplay(v=>v+1);setPhase('entering');timers.current.push(window.setTimeout(()=>setPhase('idle'),2000));}}>Появление</button>}{modes.map(mode=>{
              return <button key={mode} type="button" aria-pressed={previewMode===mode} disabled={phase==='leaving'||phase==='entering'} onClick={()=>{setPreviewMode(mode);setReplay(v=>v+1);training?.onAnimation();}}>{mode==='idle'?'Ожидание':mode==='hover'?'Наведение курсора':mode==='typing'?'Формирует ответ':mode==='meal-recorded'?'Запись приёма пищи':mode==='income'?'Запись дохода':mode==='expense'?'Запись расхода':mode==='telegram-send'?'Отправка в Telegram':mode==='mail-send'?'Отправка письма':mode==='clearing'?'Прочтение уведомления':'Думает'}</button>;
            })}</div>
          </div>}
          <div className="mascot-wardrobe-actions">
            <button type="button" className="mascot-wardrobe-apply" disabled={Boolean(training)||!allowed||isEquipped||saving||phase==='leaving'||phase==='entering'} onClick={()=>void equip()}>{saving?'Сохраняем…':comingSoon?<><LockKeyhole size={15}/>Скоро появится</>:lockedSkin?<><LockKeyhole size={15}/>Завершите уровень {skin?.achievementLevel}</>:lockedAccessories?<><LockKeyhole size={15}/>Завершите нужный уровень</>:!allowed&&skin?<><LockKeyhole size={15}/>Тариф «{tier(skin.rank)}»</>:isEquipped?<><Check size={16}/>Уже выбран</>:'Применить образ'}</button>
            <p role={saveError?'alert':undefined}>{training?'Учебная примерка — образ не сохраняется.':saveError||(comingSoon?'Образ станет наградой за будущий уровень.':lockedSkin?'Этот скин открывается за достижения, а не за подписку.':lockedAccessories?'Можно примерить любую награду. Для сохранения снимите закрытые предметы или завершите нужный уровень.':!allowed&&skin?'Примерка доступна всем. Для применения нужна подписка.':'Выбор сохраняется в вашем аккаунте.')}</p>
          </div>
        </div>
      </div>
    </section>
  </dialog>,document.body);
}
