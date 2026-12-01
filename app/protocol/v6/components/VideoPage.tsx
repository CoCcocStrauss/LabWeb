"use client";
import { VideoPlayer } from "./VideoPlayer";
import type { VideoLoadFailure } from "../../../lib/videoFallback";
import { VIDEO_SUMMARY, videoQualified, type VideoMetrics } from "../lib/video";
export function VideoPage({
  metrics,
  onChange,
  onContinue,
  onFailure,
  simulateFailure = false,
}: {
  metrics: VideoMetrics;
  onChange: (v: VideoMetrics) => void;
  onContinue: () => void;
  onFailure: (failure: VideoLoadFailure) => void;
  simulateFailure?: boolean;
}) {
  const qualified = metrics.qualifiedAt !== null && videoQualified(metrics);
  return (
    <div className="study-shell study-screen video-screen">
      <header className="study-header study-pad border-b">
        <h1 className="study-title">请观看这则新闻视频</h1>
      </header>
      <main className="study-scroll study-pad py-4">
        <VideoPlayer
          metrics={metrics}
          onChange={onChange}
          surface="initial"
          autoPlay
          onFailure={onFailure}
          simulateFailure={simulateFailure}
        />
        <p className="study-meta video-summary">{VIDEO_SUMMARY}</p>
      </main>
      <footer className="study-footer study-pad border-t">
        <p className="study-meta mb-2">
          {qualified
            ? "可以继续表达你的初步看法。"
            : "播放满 15 秒或完整观看后可继续。"}
        </p>
        <button
          type="button"
          disabled={!qualified}
          onClick={() => {
            if (qualified) onContinue();
          }}
          className="study-control w-full rounded-full bg-[#0084ff] px-4 py-3 text-white disabled:bg-neutral-200 disabled:text-neutral-400"
        >
          下一步
        </button>
      </footer>
    </div>
  );
}
