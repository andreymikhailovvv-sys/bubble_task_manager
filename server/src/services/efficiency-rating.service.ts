export const EFFICIENCY_BUCKET_ORDER = ['task', 'habit', 'ai', 'focus'] as const;

export type EfficiencyBucketKey = typeof EFFICIENCY_BUCKET_ORDER[number];
export type EfficiencyBucketScores = Record<EfficiencyBucketKey, number>;

const clampBucketScore = (value: number) => Math.max(0, Number(value.toFixed(6)));

/**
 * Списывает штраф последовательно: сначала из задач, затем из привычек,
 * работы с ИИ и режима концентрации. Неиспользованный остаток штрафа
 * переносится в следующую категорию.
 */
export const deductEfficiencyPenalty = (
  scores: EfficiencyBucketScores,
  penalty: number
): EfficiencyBucketScores => {
  const next = { ...scores };
  let remainingPenalty = Math.max(0, penalty);

  for (const bucket of EFFICIENCY_BUCKET_ORDER) {
    if (remainingPenalty <= 0) break;
    const deducted = Math.min(next[bucket], remainingPenalty);
    next[bucket] = clampBucketScore(next[bucket] - deducted);
    remainingPenalty = clampBucketScore(remainingPenalty - deducted);
  }

  return next;
};

// Adjust every penalty path consistently, without resetting existing scores.
export const EFFICIENCY_GAIN_MULTIPLIER = 0.847;
export const EFFICIENCY_PENALTY_MULTIPLIER = 0.74025;

/** A profile read is not activity. Project inactivity from the last real
 * action without mutating its timestamp or repeatedly charging the same hour. */
export function projectEfficiencyScores(scores:EfficiencyBucketScores,lastActivityAt:Date|string|null|undefined,now:Date,timeZone:string):EfficiencyBucketScores {
  const from=lastActivityAt==null?now.getTime():new Date(lastActivityAt).getTime();
  const hourMs=3600000;
  const hours=Math.floor((now.getTime()-from)/hourMs)-3;
  let next={...scores};
  if(!Number.isFinite(hours)||hours<=0)return next;
  let formatter:Intl.DateTimeFormat|undefined;
  try{formatter=new Intl.DateTimeFormat('en-US',{timeZone,hour:'2-digit',hourCycle:'h23'});}catch{/* UTC fallback */}
  for(let i=1;i<=hours&&EFFICIENCY_BUCKET_ORDER.some(bucket=>next[bucket]>0);i++){
    const date=new Date(from+(3+i)*hourMs);
    const hour=formatter?Number(formatter.format(date)):date.getUTCHours();
    next=deductEfficiencyPenalty(next,(hour<8?0.5:1)*EFFICIENCY_BUCKET_ORDER.length*EFFICIENCY_PENALTY_MULTIPLIER);
  }
  return next;
}

/** Independently configured rewards previously bypassed the ordinary 0.8 factor. */
export const EFFICIENCY_DIRECT_GAIN_MULTIPLIER = EFFICIENCY_GAIN_MULTIPLIER / 0.8;
