"use client";
import { useEffect, useRef, useState } from "react";
import { useTutorialFit } from "../../../lib/useTutorialFit";
import { CompactPostCard } from "../../../components/CompactPostCard";
import { pinCardToViewport } from "../../../lib/scrollPinning";
import { DualZoneFeed } from "../../../components/DualZoneFeed";
import type { RulesResponse } from "../lib/readingProtocol";
import { TUTORIAL_POSTS } from "../data/tutorial";
import { ReadingStatus } from "./ReadingStatus";

// Only the original certified example needs a persisted label selection.
// Extra neutral cards are low-source, with no randomly assigned labels.
const POSTS = [
  TUTORIAL_POSTS[0],
  { id: "practice-b", displayName: "示例用户B", sourceLevel: "low" as const,
    content: "周末在家读书很放松。读几页喜欢的书，慢慢享受安静的时间。" },
];

export function TutorialPreview({
  stepIndex,
  selections,
  onRunningChange,
}: {
  stepIndex: number;
  onRunningChange?: (running: boolean) => void;
  selections: RulesResponse["demoLabelSelections"];
}) {
  const runningCallback = useRef(onRunningChange);
  runningCallback.current = onRunningChange;
  const [replay, setReplay] = useState(0);
  const [running, setRunning] = useState(stepIndex < 2);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [shared, setShared] = useState<string[]>([]);
  const [liked, setLiked] = useState<string[]>([]);
  const [remaining, setRemaining] = useState(100000);
  const [cursor, setCursor] = useState({
    x: 16,
    y: 24,
    visible: false,
    ripple: 0,
  });
  const root = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const cardCount = useTutorialFit(viewport);
  const anchor = useRef<{ id: string; top: number } | null>(null);
  const [read, setRead] = useState<string[]>([]);
  const toggleExpanded = (id: string) => {
    const card = root.current?.querySelector(`[data-post-id="${id}"]`);
    if (card) anchor.current = { id, top: card.getBoundingClientRect().top };
    setRead((ids) => [...new Set([...ids, ...expanded])]);
    setExpanded((ids) => (ids.includes(id) ? [] : [id]));
  };
  const toggle = (ids: string[], id: string) =>
    ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];



  useEffect(() => {
    if (stepIndex !== 2) return;
    const start = performance.now();
    const timer = setInterval(
      () =>
        setRemaining(
          100000 - Math.min(10000, (performance.now() - start) % 11000),
        ),
      100,
    );
    return () => clearInterval(timer);
  }, [stepIndex]);

  useEffect(() => {
    if (stepIndex === 2) return;
    setRunning(true);
    runningCallback.current?.(true);
    setExpanded([]);
    setShared([]);
    setLiked([]);
    setRead([]);
    if (viewport.current) viewport.current.scrollTop = 0;
    setCursor({ x: 16, y: 24, visible: true, ripple: 0 });
    const secondId = () => viewport.current?.querySelector('[data-post-id="practice-b"]') ? "practice-b" : String(POSTS[0].id);
    const target = (second = false) =>
      root.current?.querySelector<HTMLElement>(
        stepIndex === 1
          ? ".feed-card > .feed-actions button:last-child"
          : `[data-post-id="${second ? secondId() : POSTS[0].id}"] .feed-content-button`,
      );
    const move = (second = false) => {
      const el = target(second),
        box = root.current?.getBoundingClientRect();
      if (!el || !box) return;
      // Keep the next target inside the preview, including two-column touch tablets.
      const scroller = viewport.current;
      if (scroller) {
        const bounds = scroller.getBoundingClientRect(),
          rect = el.getBoundingClientRect();
        if (rect.top < bounds.top + 8)
          scroller.scrollTop -= bounds.top + 8 - rect.top;
        else if (rect.bottom > bounds.bottom - 8)
          scroller.scrollTop += rect.bottom - bounds.bottom + 8;
      }
      const rect = el.getBoundingClientRect();
      setCursor((old) => ({
        ...old,
        x: rect.left - box.left + Math.min(60, rect.width / 2),
        y: rect.top - box.top + Math.min(20, rect.height / 2),
      }));
    };
    const tap = (second = false) => {
      move(second);
      setCursor((old) => ({ ...old, ripple: old.ripple + 1 }));
      target(second)?.click();
    };
    const timers = [
      setTimeout(() => move(), 180),
      setTimeout(() => tap(), 850),
      setTimeout(() => move(true), 2050),
      setTimeout(() => tap(true), 2300),
      setTimeout(() => setCursor((old) => ({ ...old, visible: false })), 3100),
      setTimeout(() => {
        setRunning(false);
        runningCallback.current?.(false);
      }, 3400),
    ];
    return () => timers.forEach(clearTimeout);
  }, [stepIndex, replay]);

  return (
    <section className="tutorial-practice" aria-label="真实阅读页练习">
      <div
        className="tutorial-demo"
        ref={root}
        data-demo-step={`step_${stepIndex + 1}`}
        data-manual={!running} data-card-count={cardCount}
        aria-busy={running}
        onClickCapture={(event) => {
          if (running && event.nativeEvent.isTrusted) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
        onKeyDownCapture={(event) => {
          if (running && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
      >
        {stepIndex < 2 ? (
          <button
            className="tutorial-replay"
            type="button"
            disabled={running}
            onClick={() => setReplay((v) => v + 1)}
          >
            重播演示
          </button>
        ) : null}
        <ReadingStatus
          title="周末生活分享"
          remainingMs={remaining}
          shares={shared.length}
          annotate={stepIndex === 2}
        />
        <div
          ref={viewport}
          className="tutorial-preview-feed reading-feed"
          tabIndex={0}
          aria-label="示例卡片练习区"
        >
          <DualZoneFeed
            onLayout={() => {
              const saved = anchor.current,
                scroller = viewport.current;
              if (!saved || !scroller) return;
              const card = root.current?.querySelector(
                `[data-post-id="${saved.id}"]`,
              );
              if (card)
                pinCardToViewport(card as HTMLElement, saved.top, scroller);
              anchor.current = null;
            }}
            items={POSTS.slice(0, cardCount).map((original) => {
              const id = String(original.id),
                post = { ...original, ...selections?.[id] };
              return {
                id,
                pinned: anchor.current?.id === id,
                expanded: expanded.includes(id),
                node: (
                  <CompactPostCard
                    post={post}
                    expanded={expanded.includes(id)}
                    read={read.includes(id)}
                    liked={liked.includes(id)}
                    shared={shared.includes(id)}
                    shareDisabled={false}
                    onOpen={() => toggleExpanded(id)}
                    onCollapse={() => toggleExpanded(id)}
                    onLike={() => setLiked((ids) => toggle(ids, id))}
                    onShare={() => setShared((ids) => toggle(ids, id))}
                  />
                ),
              };
            })}
          />
        </div>
        {stepIndex < 2 ? (
          <div
            className={`tutorial-cursor${cursor.visible ? " is-visible" : ""}`}
            aria-hidden="true"
            style={{ left: cursor.x, top: cursor.y }}
          >
            {cursor.ripple > 0 ? (
              <span key={cursor.ripple} className="tutorial-click-ripple" />
            ) : null}
            <svg width="32" height="38" viewBox="0 0 32 38" fill="none">
              <path
                d="M3 2L27 22L16 24L11 34L3 2Z"
                fill="#0084ff"
                stroke="white"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        ) : null}
      </div>
      <div className="tutorial-demo-caption">
        <span role="status">
          {running ? "正在演示，请稍候…" : "现在你可以自由点击卡片试试看"}
        </span>
      </div>
    </section>
  );
}
