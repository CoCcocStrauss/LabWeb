export const VIDEO_ASSET_VERSION = "2026-12-09";
export const VIDEO_URL = "/videos/autodrive_news.mp4?v=4a47e20b684f";
export const DESKTOP_VIDEO_URL = "/videos/autodrive_news_desktop.mp4?v=bb8ca52e38fd";
export const VIDEO_SUMMARY =
  "某市雨夜，一车主开启智驾以约 30 公里/小时撞上路面施工隔离桩（轻微刮痕、人无碍）。车主称系统未减速避让，厂家称碰撞前 2 秒已亮黄色接管提示，双方各执一词。";
export type VideoSurface = "initial" | "pretest" | "reading";
export type VideoMetrics = {
  assetVersion?: string;
  enteredAt: number | null;
  videoLoaded: boolean;
  playedMs: number;
  initialPlayedMs: number;
  muted: boolean;
  replayCount: number;
  completed: boolean;
  durationMs: number | null;
  qualifiedAt: number | null;
  loadErrors: number;
  surfaces: Record<VideoSurface, number>;
};
export const newVideo = (): VideoMetrics => ({
  assetVersion: VIDEO_ASSET_VERSION,
  enteredAt: null,
  videoLoaded: false,
  playedMs: 0,
  initialPlayedMs: 0,
  muted: false,
  replayCount: 0,
  completed: false,
  durationMs: null,
  qualifiedAt: null,
  loadErrors: 0,
  surfaces: { initial: 0, pretest: 0, reading: 0 },
});
export function videoQualified(v: VideoMetrics) {
  return (
    v.initialPlayedMs >= 15000 ||
    (v.completed &&
      v.durationMs !== null &&
      v.initialPlayedMs >= Math.max(0, v.durationMs - 350))
  );
}
export function validVideo(x: unknown): x is VideoMetrics {
  if (!x || typeof x !== "object") return false;
  const v = x as VideoMetrics;
  const n = (x: unknown) => Number.isSafeInteger(x) && Number(x) >= 0;
  return (
    typeof v.videoLoaded === "boolean" &&
    v.videoLoaded &&
    typeof v.muted === "boolean" &&
    typeof v.completed === "boolean" &&
    n(v.playedMs) &&
    n(v.initialPlayedMs) &&
    v.playedMs >= v.initialPlayedMs &&
    n(v.replayCount) &&
    n(v.loadErrors) &&
    n(v.enteredAt) &&
    Number(v.enteredAt) > 0 &&
    n(v.qualifiedAt) &&
    Number(v.qualifiedAt) >= Number(v.enteredAt) &&
    n(v.durationMs) &&
    Number(v.durationMs) > 0 &&
    Number(v.qualifiedAt) - Number(v.enteredAt) >=
      Math.min(15000, Number(v.durationMs) - 350) - 500 &&
    videoQualified(v) &&
    !!v.surfaces &&
    [v.surfaces.initial, v.surfaces.pretest, v.surfaces.reading].every(n) &&
    v.surfaces.initial === v.initialPlayedMs &&
    Math.abs(
      Object.values(v.surfaces).reduce((a, b) => a + b, 0) - v.playedMs,
    ) <= 3
  );
}

/** Partial video progress is valid before the initial-view gate has been reached. */
export function validVideoDraft(value: unknown): value is VideoMetrics {
  if (!value || typeof value !== "object") return false;
  const v = value as VideoMetrics;
  const n = (x: unknown) => Number.isSafeInteger(x) && Number(x) >= 0;
  return (
    [v.videoLoaded, v.muted, v.completed].every(
      (x) => typeof x === "boolean",
    ) &&
    [v.playedMs, v.initialPlayedMs, v.replayCount, v.loadErrors].every(n) &&
    v.playedMs >= v.initialPlayedMs &&
    (v.enteredAt === null || (n(v.enteredAt) && v.enteredAt > 0)) &&
    (v.durationMs === null || (n(v.durationMs) && v.durationMs > 0)) &&
    (v.qualifiedAt === null ||
      (n(v.qualifiedAt) &&
        v.enteredAt !== null &&
        v.qualifiedAt >= v.enteredAt &&
        videoQualified(v))) &&
    !!v.surfaces &&
    [v.surfaces.initial, v.surfaces.pretest, v.surfaces.reading].every(n) &&
    v.initialPlayedMs === v.surfaces.initial &&
    Math.abs(
      Object.values(v.surfaces).reduce((a, b) => a + b, 0) - v.playedMs,
    ) <= 3
  );
}
