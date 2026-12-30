
import { prisma } from '../db/prisma.js';
import { effectiveSubscriptionRank, SubscriptionAccessError } from './subscription-access.service.js';
import { MASCOT_SKINS, effectiveMascotSkin, findMascotSkin, mascotSkinUnlocked } from '../config/mascot-skins.js';

import { MASCOT_ACCESSORIES, accessorySelection } from '../config/mascot-accessories.js';

const selection = { id:true, subscriptionPlan:true, subscriptionExpiresAt:true, plannerMascotSkin:true, economicMascotSkin:true, nutritionMascotSkin:true, plannerMascotAccessories:true, economicMascotAccessories:true } as const;
type WardrobeUser = { id:string; subscriptionPlan:string; subscriptionExpiresAt:Date|null; plannerMascotSkin:string; economicMascotSkin:string; nutritionMascotSkin?:string; plannerMascotAccessories?:string[]; economicMascotAccessories?:string[] };
export function wardrobeState(user: WardrobeUser, now = new Date(), completed:ReadonlySet<number>=new Set()) {
  const rank = effectiveSubscriptionRank(user, now);
  return { userId:user.id, rank, expiresAt:user.subscriptionExpiresAt?.toISOString() ?? null,
    selected:{ planner:effectiveMascotSkin('planner',user.plannerMascotSkin,rank,completed),
      economic:effectiveMascotSkin('economic',user.economicMascotSkin,rank,completed), nutrition:effectiveMascotSkin('nutrition',user.nutritionMascotSkin??'classic',rank,completed) },
    catalog:MASCOT_SKINS.map(skin=>({...skin,unlocked:mascotSkinUnlocked(skin,rank,completed)})),
    accessories:MASCOT_ACCESSORIES.map(a=>({...a,unlocked:completed.has(a.level)})),
    selectedAccessories:{planner:accessorySelection('planner',user.plannerMascotAccessories??[],completed),economic:accessorySelection('economic',user.economicMascotAccessories??[],completed)} };
}
async function completedLevels(userId:string){
  const rows=await prisma.plannerAchievementProgress.findMany({where:{userId,completedAt:{not:null}},select:{level:true}});
  return new Set(rows.map(r=>r.level));
}
export async function getMascotWardrobe(userId:string) {
  const user = await prisma.user.findUniqueOrThrow({ where:{id:userId}, select:selection });
  return wardrobeState(user,new Date(),await completedLevels(userId));
}
export async function equipMascotSkin(userId:string, variant:unknown, skinId:unknown, accessories?:unknown) {
  const skin = findMascotSkin(variant,skinId);
  if (!skin) throw new TypeError('Неизвестный образ маскота.');
  if(skin.comingSoon)throw new TypeError('Скоро появится');
  const user = await prisma.user.findUniqueOrThrow({ where:{id:userId}, select:selection });
  const rank = effectiveSubscriptionRank(user);
  const completed=await completedLevels(userId);
  if(skin.achievementLevel!==undefined&&!completed.has(skin.achievementLevel))throw new TypeError('Завершите уровень '+skin.achievementLevel+', чтобы получить этот образ.');
  if (rank < skin.rank) throw new SubscriptionAccessError(skin.rank === 2 ? 'pro' : 'max', 'Образ «'+skin.name+'»');
  if(accessories!==undefined&&(skin.id!=='classic'||skin.variant==='nutrition'))throw new TypeError('Аксессуары доступны для классического образа.');
  const equipped=accessories===undefined?undefined:accessorySelection(skin.variant,accessories,completed,true);
  const accessoryKey=skin.variant==='planner'?'plannerMascotAccessories':'economicMascotAccessories';
  const key = skin.variant === 'nutrition' ? 'nutritionMascotSkin' : skin.variant === 'planner' ? 'plannerMascotSkin' : 'economicMascotSkin';
  // Compare the entitlement snapshot in the write itself; a concurrent admin
  // change or expiry must never persist a newly locked choice.
  const updated = await prisma.user.updateMany({ where:{id:userId, subscriptionPlan:user.subscriptionPlan,
    ...(skin.rank > 0 ? { subscriptionExpiresAt:{equals:user.subscriptionExpiresAt,gt:new Date()} } :
      {subscriptionExpiresAt:user.subscriptionExpiresAt})}, data:{[key]:skin.id,...(equipped===undefined?{}:{[accessoryKey]:equipped})} });
  return updated.count === 1 ? getMascotWardrobe(userId) : null;
}
