import {
  createSession as createTextSession,
  saveSession as saveTextSession,
  storageKey as textKey,
  type ExperimentSession as TextSession,
} from "../../v5/lib/experimentSession";
import { emptyResponse } from "../../v5/data/questionnaire";
import {
  validVideoFallback,
  type VideoFallbackRecord,
} from "../../../lib/videoFallback";
import type { ExperimentSession } from "./experimentSession";

/** The target draft is the single durable assignment: no second random draw on reload. */
export function readTextFallback(
  uid: string,
  n: number,
): VideoFallbackRecord | null {
  const raw = localStorage.getItem(textKey(uid));
  if (!raw) return null;
  const saved = JSON.parse(raw) as TextSession;
  if (!saved.assignmentFallback) return null;
  if (
    !validVideoFallback(saved.assignmentFallback, {
      uid,
      sessionId: saved.sessionId,
      conditionN: n,
      topicKey: saved.topicKey,
    }) ||
    saved.conditionN !== n
  )
    throw new Error("转组记录与此链接不一致，请保留进度并联系实验员。");
  return saved.assignmentFallback;
}
export function prepareTextFallback(
  source: ExperimentSession,
  record: VideoFallbackRecord,
): VideoFallbackRecord {
  if (
    !validVideoFallback(record, {
      uid: source.uid,
      sessionId: source.sessionId,
      conditionN: source.conditionN,
    })
  )
    throw new Error("转组记录无效，请联系实验员。");
  const existing = localStorage.getItem(textKey(source.uid));
  if (existing) {
    const saved = JSON.parse(existing) as TextSession;
    if (
      !saved.assignmentFallback ||
      JSON.stringify(saved.assignmentFallback) !== JSON.stringify(record) ||
      saved.sessionId !== source.sessionId ||
      saved.conditionN !== source.conditionN ||
      saved.topicKey !== record.assignedTopic
    )
      throw new Error("此 UID 已有另一份文字议题进度，请联系实验员。");
    return saved.assignmentFallback;
  }
  const target = createTextSession({
    uid: source.uid,
    conditionN: source.conditionN,
    topic: record.assignedTopic,
    returnUrl: source.returnUrl,
    cueCondition: source.cueCondition,
  });
  target.sessionId = source.sessionId;
  target.sessionSecret = source.sessionSecret;
  target.phase = "pretest";
  target.pretest = emptyResponse("pretest");
  target.microphonePermission = source.microphonePermission;
  target.rules = {
    ...target.rules,
    demoLabelSelections: source.rules.demoLabelSelections,
    demoLabelSelectionVersion: source.rules.demoLabelSelectionVersion,
  };
  target.assignmentFallback = record;
  saveTextSession(target);
  return record;
}
export function textFallbackUrl(
  current: string,
  record: VideoFallbackRecord,
): string {
  const url = new URL(current);
  url.searchParams.set("topic", record.assignedTopic);
  url.searchParams.set("n", String(record.conditionN));
  return url.toString();
}
