import type {NutritionProposal} from '../components/NutritionProposalCard';
export const NUTRITION_FOOD_RECORDED_EVENT='btm:nutrition-food-recorded';
export function signalNutritionFoodRecorded(){window.dispatchEvent(new Event(NUTRITION_FOOD_RECORDED_EVENT));}
export function isAppliedNutritionFood(proposal:NutritionProposal):boolean{
 const p=proposal.payload;
 return proposal.status==='APPLIED'&&!!proposal.entryId&&
  !('kind' in p&&(p.kind==='water'||p.kind==='goals'))&&
  !('planned' in p&&p.planned===true);
}
