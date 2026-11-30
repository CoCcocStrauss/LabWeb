export const CONDITION_N_VALUES = [8, 24, 48] as const;
export type ConditionN = (typeof CONDITION_N_VALUES)[number];
export function assignCondition(uid: string) {
  let h = 2166136261;
  for (const c of uid) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return {
    conditionN: CONDITION_N_VALUES[(h >>> 0) % 3],
    topic: "autodrive" as const,
  };
}
