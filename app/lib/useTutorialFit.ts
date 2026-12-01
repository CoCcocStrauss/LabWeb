"use client";
import { useLayoutEffect, useState, type RefObject } from "react";

/** Keep the neutral practice material inside its allocated single-screen preview. */
export function useTutorialFit(viewport: RefObject<HTMLDivElement>) {
  const [cardCount, setCardCount] = useState(1);
  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const fit = () => setCardCount(element.clientHeight >= 390 ? 2 : 1);
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    fit();
    return () => observer.disconnect();
  }, [viewport]);
  return cardCount;
}
