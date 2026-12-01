"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { VideoLoadFailure } from "../../../lib/videoFallback";
import {
  DESKTOP_VIDEO_URL,
  VIDEO_URL,
  videoQualified,
  type VideoMetrics,
  type VideoSurface,
} from "../lib/video";
export function VideoPlayer({
  metrics,
  onChange,
  surface,
  autoPlay = false,
  loop = false,
  onFailure,
  simulateFailure = false,
}: {
  metrics: VideoMetrics;
  onChange: (v: VideoMetrics) => void;
  surface: VideoSurface;
  autoPlay?: boolean;
  loop?: boolean;
  onFailure?: (failure: VideoLoadFailure) => void;
  simulateFailure?: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null),
    latest = useRef({ metrics, onChange }),
    last = useRef<{ wall: number; media: number } | null>(null),
    wasEnded = useRef(false),
    autoStartAttempted = useRef(false);
  latest.current = { metrics, onChange };
  const [error, setError] = useState(false);
  const [autoPlayBlocked, setAutoPlayBlocked] = useState(false);
  const [layout, setLayout] = useState<"landscape" | "portrait" | null>(null);
  useEffect(() => {
    // Choose once on mount: do not fetch the wrong file during hydration or
    // interrupt playback when a phone rotates or the window is resized.
    setLayout(
      window.matchMedia(
        "(min-width: 768px) and (hover: hover) and (pointer: fine)",
      ).matches
        ? "landscape"
        : "portrait",
    );
  }, []);
  const attemptAutoPlay = useCallback(() => {
    const el = video.current;
    if (!autoPlay || !el || autoStartAttempted.current || document.visibilityState !== "visible") return;
    autoStartAttempted.current = true;
    // 静音、行内播放更适合跨域 iframe；被浏览器拦截不属于媒体加载失败。
    el.defaultMuted = true;
    el.muted = true;
    void el.play().catch((failure: unknown) => {
      if (failure instanceof DOMException && failure.name === "NotAllowedError")
        setAutoPlayBlocked(true);
    });
  }, [autoPlay]);
  const update = useCallback(
    (patch: Partial<VideoMetrics>) => {
      const v = { ...latest.current.metrics, ...patch };
      if (surface === "initial" && videoQualified(v) && v.qualifiedAt === null)
        v.qualifiedAt = Date.now();
      latest.current.metrics = v;
      latest.current.onChange(v);
      return v;
    },
    [surface],
  );
  const reset = useCallback(() => {
    last.current = video.current
      ? { wall: performance.now(), media: video.current.currentTime }
      : null;
  }, []);
  const sample = useCallback(() => {
    const el = video.current,
      prev = last.current;
    reset();
    if (
      !el ||
      !prev ||
      el.paused ||
      el.seeking ||
      document.visibilityState !== "visible"
    )
      return;
    const delta = Math.floor(
      Math.max(
        0,
        Math.min(
          performance.now() - prev.wall,
          (el.currentTime - prev.media) * 1000,
          1500,
        ),
      ),
    );
    if (delta === 0) return;
    const v = latest.current.metrics;
    update({
      playedMs: v.playedMs + delta,
      initialPlayedMs: v.initialPlayedMs + (surface === "initial" ? delta : 0),
      surfaces: { ...v.surfaces, [surface]: v.surfaces[surface] + delta },
    });
  }, [reset, surface, update]);
  useEffect(() => {
    const timer = setInterval(sample, 250);
    const changed = () => {
      if (document.visibilityState === "hidden") video.current?.pause();
      else attemptAutoPlay();
      reset();
    };
    document.addEventListener("visibilitychange", changed);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", changed);
    };
  }, [sample, reset, attemptAutoPlay]);
  return (
    <section
      className={`video-player video-player-${surface}${layout ? ` video-player-${layout}` : ""}`}
      aria-label="雨夜智驾新闻视频"
    >
      <video
        ref={video}
        src={
          !layout
            ? undefined
            : simulateFailure
            ? "/videos/qa-initial-video-unavailable.mp4"
            : layout === "landscape"
              ? DESKTOP_VIDEO_URL
              : VIDEO_URL
        }
        controls
        playsInline
        preload={surface === "initial" ? "auto" : "metadata"}
        autoPlay={autoPlay}
        loop={loop}
        muted={autoPlay ? true : undefined}
        onLoadStart={() => {
          autoStartAttempted.current = false;
          setAutoPlayBlocked(false);
        }}
        onCanPlay={attemptAutoPlay}
        onLoadedData={() => {
          setError(false);
          update({ videoLoaded: true, muted: video.current?.muted ?? false });
        }}
        onLoadedMetadata={() => {
          const duration = video.current?.duration;
          if (duration && Number.isFinite(duration))
            update({ durationMs: Math.round(duration * 1000) });
        }}
        onPlay={() => {
          setAutoPlayBlocked(false);
          if (wasEnded.current) {
            update({ replayCount: latest.current.metrics.replayCount + 1 });
            wasEnded.current = false;
          }
          reset();
        }}
        onPlaying={reset}
        onSeeking={reset}
        onSeeked={reset}
        onVolumeChange={() => update({ muted: video.current?.muted ?? false })}
        onEnded={() => {
          wasEnded.current = true;
          update({ completed: true });
        }}
        onError={() => {
          setError(true);
          const snapshot = update({
            loadErrors: latest.current.metrics.loadErrors + 1,
          });
          const failure = video.current?.error;
          if (failure && surface === "initial")
            onFailure?.({
              code: failure.code,
              message: failure.message || "Video media load failed",
              failedAt: Date.now(),
              video: snapshot,
            });
        }}
      />
      {autoPlayBlocked && !error ? (
        <button
          type="button"
          className="study-control mt-2 rounded-full bg-[#0084ff] px-5 py-2 text-white"
          onClick={() => {
            void video.current?.play().catch(() => setAutoPlayBlocked(true));
          }}
        >
          点击播放视频
        </button>
      ) : null}
      <div className="video-controls">
        <button
          type="button"
          onClick={() => {
            const el = video.current;
            if (el) {
              el.muted = !el.muted;
              update({ muted: el.muted });
            }
          }}
        >
          {metrics.muted ? "打开声音" : "静音"}
        </button>
        <button
          type="button"
          onClick={() => {
            const el = video.current;
            if (el) {
              wasEnded.current = false;
              update({ replayCount: latest.current.metrics.replayCount + 1 });
              el.currentTime = 0;
              reset();
              void el.play().catch(() => {});
            }
          }}
        >
          重播视频
        </button>
      </div>
      {error ? (
        <div role="alert" className="study-meta text-red-700">
          视频暂时加载失败，请检查网络后重试。
          <button
            type="button"
            className="ml-3 underline"
            onClick={() => {
              setError(false);
              video.current?.load();
            }}
          >
            重新加载视频
          </button>
        </div>
      ) : null}
    </section>
  );
}
