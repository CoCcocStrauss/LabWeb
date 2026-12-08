import { postJson } from "../../../lib/dataSubmit";
import type { SubmitExperimentDataInput as Base } from "../../../lib/dataSubmit";
import type { QuestionnaireResponse } from "../data/questionnaire";
import type { VideoMetrics } from "./video";
export * from "../../../lib/dataSubmit";
export type SubmitExperimentDataInput = Omit<
  Base,
  "topicKey" | "pretest" | "posttest"
> & {
  topicKey: "autodrive";
  pretest: QuestionnaireResponse;
  posttest: QuestionnaireResponse;
  experimentVersion: "2026-11-28-v6" | "2026-12-08-v7";
  video: VideoMetrics;
};
export type PretestInput = Pick<
  SubmitExperimentDataInput,
  | "uid"
  | "conditionN"
  | "topicKey"
  | "sessionId"
  | "sessionSecret"
  | "questionnaireVersion"
  | "pretest"
  | "microphonePermission"
>;
export async function savePretest(input: PretestInput) {
  const r = await postJson<{ saved: boolean }>("/api/progress", input);
  if (!r.saved) throw new Error("保存失败，请重试。");
}
export async function submitExperimentData(input: SubmitExperimentDataInput) {
  const r = await postJson<{ completionCode: string }>("/api/submit", input);
  if (!r.completionCode) throw new Error("保存失败，请重试。");
  return r.completionCode;
}
