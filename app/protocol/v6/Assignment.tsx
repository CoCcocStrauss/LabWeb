"use client";
import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { resolveCueParams } from "../../lib/postCues";
import { assignExperiment } from "./lib/assignment";
export default function Assignment() {
  const p = useSearchParams();
  useEffect(() => {
    const uid = p.get("uid");
    if (!uid) return;
    let assigned = { ...assignExperiment(uid, true), ...resolveCueParams(uid, p.get("n"), p.get("cue")) };
    for (const version of ["v6", "v5"]) {
      try {
        const saved = JSON.parse(
          localStorage.getItem(
            `labweb:session:${version}:${encodeURIComponent(uid)}`,
          ) || "null",
        );
        if (
          saved?.uid === uid &&
          ["fertility", "ai", "autodrive"].includes(saved.topicKey) &&
          [8, 24, 48].includes(saved.conditionN)
        ) {
          assigned = { topic: saved.topicKey, conditionN: saved.conditionN, cueCondition: saved.cueCondition ?? "none" };
          break;
        }
      } catch {}
    }
    const url = new URL(location.href);
    url.searchParams.set("topic", assigned.topic);
    url.searchParams.set("n", String(assigned.conditionN));
    url.searchParams.set("cue", assigned.cueCondition);
    location.replace(url);
  }, [p]);
  return <p>正在分配实验条件…</p>;
}
