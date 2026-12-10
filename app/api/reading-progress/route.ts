import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getMaterialsForTopic } from "../../lib/materialsRegistry";
import { getMaterialsForTopic as getVideoMaterials } from "../../protocol/v6/lib/materialsRegistry";
import { EXPERIMENT_VERSION, validCuePayload } from "../../lib/postCues";
import { secretIsValid } from "../../lib/posttestValidation";
import { hashSessionSecret } from "../../lib/serverSession";
import { getSupabaseAdmin } from "../../lib/supabaseAdmin";

export const runtime = "nodejs";

const catalogs = {
  ai: getMaterialsForTopic("ai"),
  fertility: getMaterialsForTopic("fertility"),
  autodrive: getVideoMaterials("autodrive"),
};
const materialsVersions = {
  ai: version(catalogs.ai),
  fertility: version(catalogs.fertility),
  autodrive: version(catalogs.autodrive),
};

function version(materials: typeof catalogs.ai) {
  return createHash("sha256").update(JSON.stringify(materials)).digest("hex");
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function within(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
}

function postIds(value: unknown, allowed?: Set<string>): value is string[] {
  return Array.isArray(value) && value.length <= 48 && new Set(value).size === value.length &&
    value.every((id) => typeof id === "string" && (allowed ? allowed.has(id) : /^[a-z0-9_]{1,24}$/i.test(id)));
}

function validate(body: unknown) {
  if (!record(body)) return null;
  const {
    uid, sessionId, sessionSecret, topicKey, conditionN, experimentVersion,
    revision, startedAt, observedAt, finishedAt, postOrder,
    exposure, visibilityEvents, hiddenCount, totalHiddenMs, sharedPostIds,
  } = body;
  if (typeof uid !== "string" || !uid.trim() || uid !== uid.trim() || uid.length > 200 ||
      typeof sessionId !== "string" || !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(sessionId) ||
      !secretIsValid(sessionSecret) || !within(revision, 1, Number.MAX_SAFE_INTEGER) ||
      (topicKey !== "ai" && topicKey !== "fertility" && topicKey !== "autodrive") ||
      (conditionN !== 8 && conditionN !== 24 && conditionN !== 48) ||
      experimentVersion !== EXPERIMENT_VERSION ||
      !postIds(postOrder) || postOrder.length !== conditionN ||
      !record(exposure) || Object.keys(exposure).length !== conditionN ||
      !Array.isArray(visibilityEvents) || visibilityEvents.length > 32) return null;

  const duration = topicKey === "autodrive" ? 100_000 : 150_000;
  if (!within(startedAt, 1, Number.MAX_SAFE_INTEGER - duration) ||
      !within(observedAt, startedAt, startedAt + duration) ||
      (finishedAt !== null && !within(finishedAt, observedAt, startedAt + duration)) ||
      !within(hiddenCount, 0, 100_000) || !within(totalHiddenMs, 0, duration)) return null;
  const ids = new Set(postOrder);
  const materials = Object.values(catalogs[topicKey].materials).flat();
  if (!postIds(sharedPostIds, ids) ||
      !validCuePayload({ ...body, readingMetrics: body }, materials) || !record(body.postCues)) return null;
  for (const id of postOrder) {
    const entry = exposure[id];
    const cue = body.postCues[id];
    if (!record(entry) || Object.keys(entry).length !== 3 ||
        !within(entry.previewMs, 0, duration) || !within(entry.detailMs, 0, duration) ||
        typeof entry.qualifiedPreview !== "boolean" || !record(cue) || Object.keys(cue).length !== 4) return null;
  }
  for (const event of visibilityEvents) {
    if (!record(event) || Object.keys(event).length !== 4 ||
        !["hidden", "visible", "pagehide"].some((kind) => kind === event.kind) ||
        !within(event.at, startedAt, observedAt) ||
        !postIds(event.previewPostIds, ids) || !postIds(event.detailPostIds, ids)) return null;
  }

  return {
    uid, sessionId, sessionSecret, topicKey, conditionN,
    progress: {
      version: 1, experimentVersion, materialsVersion: materialsVersions[topicKey],
      cueCondition: body.cueCondition, postCues: body.postCues, postOrder,
      revision, startedAt, observedAt, finishedAt, exposure, visibilityEvents,
      hiddenCount, totalHiddenMs, sharedPostIds,
    },
  };
}

export async function POST(request: Request) {
  let input: ReturnType<typeof validate>;
  try {
    if (Number(request.headers.get("content-length")) > 32_000) throw new Error("Payload too large");
    const raw = await request.text();
    if (raw.length > 32_000) throw new Error("Payload too large");
    input = validate(JSON.parse(raw));
  } catch {
    input = null;
  }
  if (!input) return NextResponse.json({ error: "Invalid reading progress" }, { status: 400 });

  try {
    const { error } = await getSupabaseAdmin().rpc("save_experiment_reading_progress", {
      p_uid: input.uid,
      p_session_id: input.sessionId,
      p_secret_hash: hashSessionSecret(input.sessionSecret),
      p_topic_key: input.topicKey,
      p_condition_n: input.conditionN,
      p_progress: input.progress,
    });
    if (error) {
      if (error.code === "42501") return NextResponse.json({ error: "Invalid session" }, { status: 403 });
      throw error;
    }
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not save reading progress" }, { status: 503 });
  }
}
