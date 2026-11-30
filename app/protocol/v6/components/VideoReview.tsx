"use client";
import { useState } from "react";
import { VideoPlayer } from "./VideoPlayer";
import type { VideoMetrics } from "../lib/video";
export function VideoReview({
  metrics,
  onChange,
}: {
  metrics: VideoMetrics;
  onChange: (v: VideoMetrics) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="video-review study-pad">
      <button
        type="button"
        className="video-revisit"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        重看视频
      </button>
      {open ? (
        <VideoPlayer metrics={metrics} onChange={onChange} surface="pretest" />
      ) : null}
    </div>
  );
}
