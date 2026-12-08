import { shuffleArray, type PostItem } from "./blockRandomize";
export const EXPERIMENT_VERSION = "2026-12-08-v7";
export const CUE_CONDITIONS = ["none", "ai_label", "social_proof"] as const;
export type CueCondition = typeof CUE_CONDITIONS[number];
export type PostCue = { aiLabeled: boolean; socialProofTier: "none" | "low" | "medium" | "high"; displayedLikes: number | null; displayedShares: number | null };
export type CueSession = { experimentVersion?: string; cueCondition?: CueCondition; postCues?: Record<string, PostCue> };
function hash(s: string) { let h=2166136261; for(const c of s) h=Math.imul(h^c.charCodeAt(0),16777619); return h>>>0; }
/** UID is random at entry; independent salts keep topic and condition independent. */
export function assignCueCondition(uid: string, n: number, explicit: string | null = null): CueCondition {
  if(n!==48) return "none";
  if(explicit!==null) {
    if(!CUE_CONDITIONS.includes(explicit as CueCondition)) throw new Error("无效的线索分组");
    return explicit as CueCondition;
  }
  return CUE_CONDITIONS[hash(uid+":cue-v7")%3];
}
export function assignFive(uid: string) {
  const i=hash(uid+":load-v7")%5;
  return {conditionN: [8,24,48,48,48][i] as 8|24|48, cueCondition: (["none","none","none","ai_label","social_proof"] as const)[i]};
}
export function resolveCueParams(uid: string, n: string | null, cue: string | null) {
  const assigned=assignFive(uid);
  const conditionN=n===null?(cue && cue!=="none"?48:assigned.conditionN):Number(n) as 8|24|48;
  if(![8,24,48].includes(conditionN)) throw new Error("无效的材料数量");
  return {conditionN, cueCondition: conditionN!==48?"none":cue!==null?assignCueCondition(uid,conditionN,cue):n!==null?assignCueCondition(uid,conditionN):assigned.cueCondition};
}
const empty=():PostCue=>({aiLabeled:false,socialProofTier:"none",displayedLikes:null,displayedShares:null});
const integer=(min:number,max:number)=>min+Math.floor(Math.random()*(max-min+1));
export function generatePostCues(posts: PostItem[], cue: CueCondition): Record<string,PostCue> {
  const result=Object.fromEntries(posts.map(p=>[p.id,empty()]));
  if(cue==="none") return result;
  const cells=new Map<string,PostItem[]>();
  for(const p of posts) { const k=[p.stance,p.quality,p.sourceLevel].join(":"); cells.set(k,[...(cells.get(k)??[]),p]); }
  if(posts.length!==48||cells.size!==8||[...cells.values()].some(c=>c.length!==6)) throw new Error("线索分组需要8个Cell各6条材料");
  for(const cell of cells.values()) {
    const shuffled=shuffleArray([...cell]);
    if(cue==="ai_label") for(const p of shuffled.slice(0,3)) result[p.id].aiLabeled=true;
    else for(const [i,tier] of (["low","medium","high"] as const).entries()) {
      const likes=tier==="low"?integer(3,30):tier==="medium"?integer(800,3500):integer(10000,35000);
      const shares=tier==="low"?integer(0,Math.min(5,likes-1)):tier==="medium"?integer(120,700):integer(1500,6000);
      result[shuffled[i].id]={aiLabeled:false,socialProofTier:tier,displayedLikes:likes,displayedShares:shares};
    }
  }
  return result;
}
export function formatSocialCount(n: number): string { return n<1000?String(n):(n<10000?(n/1000).toFixed(1)+"k":(n/10000).toFixed(1)+"w").replace(".0",""); }
export function cueMetadata(session: CueSession) {
  return session.experimentVersion===EXPERIMENT_VERSION?{experimentVersion:EXPERIMENT_VERSION,cueCondition:session.cueCondition??"none",postCues:session.postCues??{}}:{};
}

/** Validate saved exposure assignment independently of the old questionnaire protocol. */
export function validCuePayload(value: unknown, materials: PostItem[]): boolean {
  const b=value as CueSession & { conditionN: number; postOrder: string[]; readingMetrics: CueSession };
  if(!b || b.experimentVersion!==EXPERIMENT_VERSION) return !b?.cueCondition && !b?.postCues;
  if(!CUE_CONDITIONS.includes(b.cueCondition!) || (b.conditionN!==48 && b.cueCondition!=="none") || !b.postCues || !Array.isArray(b.postOrder)) return false;
  if(Object.keys(b.postCues).length!==b.conditionN || new Set(b.postOrder).size!==b.conditionN) return false;
  const byId=new Map(materials.map(p=>[p.id,p]));
  const cells=new Map<string,PostCue[]>();
  for(const id of b.postOrder) {
    const p=byId.get(id), c=b.postCues[id];
    if(!p||!c||typeof c.aiLabeled!=="boolean") return false;
    const k=[p.stance,p.quality,p.sourceLevel].join(":"); cells.set(k,[...(cells.get(k)??[]),c]);
    if(b.cueCondition!=="ai_label" && c.aiLabeled) return false;
    if(b.cueCondition!=="social_proof" || c.socialProofTier==="none") {
      if(c.socialProofTier!=="none" || c.displayedLikes!==null || c.displayedShares!==null) return false;
    } else {
      const ranges={low:[3,30,0,5],medium:[800,3500,120,700],high:[10000,35000,1500,6000]}[c.socialProofTier];
      if(!ranges || !Number.isInteger(c.displayedLikes) || !Number.isInteger(c.displayedShares)) return false;
      if(c.displayedLikes!<ranges[0] || c.displayedLikes!>ranges[1] || c.displayedShares!<ranges[2] || c.displayedShares!>ranges[3] || c.displayedShares!>=c.displayedLikes!) return false;
    }
  }
  if(b.cueCondition!=="none") {
    if(cells.size!==8 || [...cells.values()].some(c=>c.length!==6)) return false;
    for(const c of cells.values()) {
      if(b.cueCondition==="ai_label" && c.filter(p=>p.aiLabeled).length!==3) return false;
      if(b.cueCondition==="social_proof" && ["none","low","medium","high"].some(t=>c.filter(p=>p.socialProofTier===t).length!==(t==="none"?3:1))) return false;
    }
  }
  const meta=b.readingMetrics;
  return !!meta && meta.experimentVersion===b.experimentVersion && meta.cueCondition===b.cueCondition && JSON.stringify(meta.postCues)===JSON.stringify(b.postCues);
}
