import { assignFive } from "../../../lib/postCues";
import { assignCondition as oldAssign } from "../../v5/lib/conditionAssignment";
function hash(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
export function assignExperiment(
  uid: string,
  videoEnabled = false,
  weights = { fertility: 1, ai: 1, autodrive: 1 },
) {
  if (!videoEnabled) return oldAssign(uid);
  const topics = Object.entries(weights).filter(
    ([, w]) => Number.isFinite(w) && w > 0,
  );
  const total = topics.reduce((sum, [, w]) => sum + w, 0);
  if (!total) throw new Error("No enabled topics");
  let position = (hash(uid + ":topic") / 4294967296) * total;
  const topic = topics.find(([, w]) => {
    position -= w;
    return position < 0;
  })![0];
  return { topic, ...assignFive(uid) };
}
