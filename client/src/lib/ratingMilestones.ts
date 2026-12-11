export const MILESTONES=[30,50,80,100] as const;
export type Milestone=typeof MILESTONES[number];
export function crossedRatingMilestones(before:number,after:number,seen:readonly number[]){
 return MILESTONES.filter(n=>before<n&&after>=n&&!seen.includes(n));
}
