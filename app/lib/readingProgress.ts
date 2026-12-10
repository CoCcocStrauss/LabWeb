"use client";

import { useCallback, useRef } from "react";
import type { ActionLog, PostVisibilitySummary } from "./dataSubmit";
import { EXPERIMENT_VERSION, type CueSession } from "./postCues";

export const PROGRESS_EVENT_LIMIT = 32;
const CHECKPOINT_INTERVAL_MS = 10_000;

export type ReadingBreak = {
  kind: "hidden" | "visible" | "pagehide";
  at: number;
  previewPostIds: string[];
  detailPostIds: string[];
};

type ProgressSession = CueSession & {
  uid: string;
  sessionId: string;
  sessionSecret: string;
  topicKey: "ai" | "fertility" | "autodrive";
  conditionN: number;
};

type ProgressSnapshot = {
  startTime: number;
  savedAt: number;
  posts: { id: string }[];
  actions: ActionLog[];
  postVisibilitySummary: PostVisibilitySummary;
  readingBreaks?: ReadingBreak[];
  metrics?: {
    viewedPostIds: string[];
    detailIntervals: { postId: string; startedAt: number; endedAt: number }[];
    hiddenCount?: number;
    totalHiddenMs?: number;
  };
};

export function useReadingProgress() {
  const lastAttempt = useRef(0);
  const revision = useRef(0);
  return useCallback((
    session: ProgressSession,
    snapshot: ProgressSnapshot,
    urgent = false,
    finishedAt: number | null = null,
  ) => {
    if (session.experimentVersion !== EXPERIMENT_VERSION ||
        !session.cueCondition || !session.postCues || !snapshot.metrics) return;
    const now = Date.now();
    if (!urgent && (document.hidden || now - lastAttempt.current < CHECKPOINT_INTERVAL_MS)) return;
    lastAttempt.current = now;
    revision.current = Math.max(revision.current + 1, now * 1000);

    const detailMs = new Map<string, number>();
    for (const interval of snapshot.metrics.detailIntervals) {
      detailMs.set(interval.postId, (detailMs.get(interval.postId) ?? 0) + interval.endedAt - interval.startedAt);
    }
    const qualified = new Set(snapshot.metrics.viewedPostIds);
    const shared = new Set<string>();
    for (const action of snapshot.actions) {
      if (action.type === "share") shared.add(action.postId);
      if (action.type === "unshare") shared.delete(action.postId);
    }
    const postOrder = snapshot.posts.map((post) => post.id);
    // Best effort. The local draft and final submission remain independent of this request.
    void fetch("/api/reading-progress", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: urgent,
      body: JSON.stringify({
        uid: session.uid,
        sessionId: session.sessionId,
        sessionSecret: session.sessionSecret,
        experimentVersion: session.experimentVersion,
        cueCondition: session.cueCondition,
        postCues: session.postCues,
        topicKey: session.topicKey,
        conditionN: session.conditionN,
        revision: revision.current,
        startedAt: snapshot.startTime,
        observedAt: snapshot.savedAt,
        finishedAt,
        postOrder,
        exposure: Object.fromEntries(postOrder.map((id) => [id, {
          previewMs: snapshot.postVisibilitySummary[id]?.totalVisibleMs ?? 0,
          detailMs: detailMs.get(id) ?? 0,
          qualifiedPreview: qualified.has(id),
        }])),
        visibilityEvents: snapshot.readingBreaks ?? [],
        hiddenCount: snapshot.metrics.hiddenCount ?? 0,
        totalHiddenMs: snapshot.metrics.totalHiddenMs ?? 0,
        sharedPostIds: [...shared],
      }),
    }).catch(() => {});
  }, []);
}
