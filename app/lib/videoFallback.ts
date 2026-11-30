import {
  validVideoDraft,
  videoQualified,
  type VideoMetrics,
} from "../protocol/v6/lib/video";

export type TextTopic = "fertility" | "ai";
export function localVideoFailureTest(
  hostname: string,
  uid: string,
  flag: string | null,
): boolean {
  return (
    ["127.0.0.1", "localhost", "[::1]"].includes(hostname) &&
    uid.startsWith("test_") &&
    flag === "1"
  );
}
export type VideoLoadFailure = {
  code: number;
  message: string;
  failedAt: number;
  video: VideoMetrics;
};
export type VideoFallbackRecord = {
  version: "initial-video-error-text-v1";
  uid: string;
  sessionId: string;
  originalTopic: "autodrive";
  originalExperimentVersion: "2026-11-28-v6";
  assignedTopic: TextTopic;
  conditionN: 8 | 24 | 48;
  reason: "initial_video_load_error";
  failureCount: 1;
  randomDraw: number;
  failedAt: number;
  error: { code: number; message: string };
  video: VideoMetrics;
};
const uuid = (x: unknown): x is string =>
  typeof x === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    x,
  );
export function eligibleVideoFailure(
  phase: string,
  failure: VideoLoadFailure,
  pretestStarted = false,
): boolean {
  return (
    phase === "video" &&
    !pretestStarted &&
    [2, 3, 4].includes(failure.code) &&
    validVideoDraft(failure.video) &&
    failure.video.enteredAt !== null &&
    failure.video.qualifiedAt === null &&
    !videoQualified(failure.video)
  );
}
export function makeVideoFallback(
  input: { uid: string; sessionId: string; conditionN: 8 | 24 | 48 },
  failure: VideoLoadFailure,
  draw = crypto.getRandomValues(new Uint32Array(1))[0],
): VideoFallbackRecord {
  return {
    version: "initial-video-error-text-v1",
    uid: input.uid,
    sessionId: input.sessionId,
    conditionN: input.conditionN,
    originalTopic: "autodrive",
    originalExperimentVersion: "2026-11-28-v6",
    assignedTopic: draw < 0x80000000 ? "fertility" : "ai",
    reason: "initial_video_load_error",
    failureCount: 1,
    randomDraw: draw,
    failedAt: failure.failedAt,
    error: { code: failure.code, message: failure.message.slice(0, 500) },
    video: JSON.parse(JSON.stringify(failure.video)),
  };
}
export function validVideoFallback(
  raw: unknown,
  expected: {
    uid: string;
    sessionId: string;
    conditionN: number;
    topicKey?: string;
    pretestStartedAt?: number;
  },
): raw is VideoFallbackRecord {
  if (!raw || typeof raw !== "object") return false;
  const r = raw as VideoFallbackRecord;
  return (
    r.version === "initial-video-error-text-v1" &&
    r.originalTopic === "autodrive" &&
    r.originalExperimentVersion === "2026-11-28-v6" &&
    r.uid === expected.uid &&
    r.sessionId === expected.sessionId &&
    uuid(r.sessionId) &&
    r.conditionN === expected.conditionN &&
    [8, 24, 48].includes(r.conditionN) &&
    ["fertility", "ai"].includes(r.assignedTopic) &&
    (expected.topicKey === undefined ||
      r.assignedTopic === expected.topicKey) &&
    r.reason === "initial_video_load_error" &&
    r.failureCount === 1 &&
    Number.isSafeInteger(r.randomDraw) &&
    r.randomDraw >= 0 &&
    r.randomDraw <= 0xffffffff &&
    r.assignedTopic === (r.randomDraw < 0x80000000 ? "fertility" : "ai") &&
    Number.isSafeInteger(r.failedAt) &&
    typeof r.error?.message === "string" &&
    r.error.message.length <= 500 &&
    eligibleVideoFailure("video", {
      ...r.error,
      failedAt: r.failedAt,
      video: r.video,
    }) &&
    r.failedAt >= r.video.enteredAt! &&
    r.video.loadErrors >= 1 &&
    r.video.surfaces.pretest === 0 &&
    r.video.surfaces.reading === 0 &&
    (expected.pretestStartedAt === undefined ||
      r.failedAt <= expected.pretestStartedAt)
  );
}
