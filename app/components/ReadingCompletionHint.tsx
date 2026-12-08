"use client";

/** Mirrors the manual-completion gate; timeout still follows the existing flow. */
export function ReadingCompletionHint({ remainingMs, shares, unlockRemainingMs }: {
  remainingMs: number;
  shares: number;
  unlockRemainingMs: number;
}) {
  const waitSeconds = Math.max(0, Math.ceil((remainingMs - unlockRemainingMs) / 1000));
  const shareHint = shares === 0 ? "转发至少 2 条" : "再转发 1 条";
  const message = remainingMs <= 0
    ? "阅读时间结束，正在进入下一步"
    : waitSeconds > 0
      ? shares < 2
        ? `再阅读 ${waitSeconds} 秒并${shareHint}，可进入下一步`
        : `再阅读 ${waitSeconds} 秒，即可完成浏览并进入下一步`
      : shares < 2
        ? `请${shareHint}，即可完成浏览并进入下一步`
        : "现在可点击「完成浏览」，进入下一步";
  return <p className="reading-completion-hint" aria-label="进入下一步提示">{message}</p>;
}
