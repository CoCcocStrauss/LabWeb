export const TOPIC_KEYS = ["autodrive"] as const;
export type TopicKey = "autodrive";
export const isTopicKey = (value: string): value is TopicKey =>
  value === "autodrive";
export const TOPIC_LABELS = { autodrive: "雨夜智驾碰撞" };
