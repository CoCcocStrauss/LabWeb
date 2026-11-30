const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  { createHash } = require("node:crypto");
const { createLoader, root } = require("./test-support.cjs"),
  { blindFixture } = require("./test-blinded-support.cjs");
const load = createLoader(),
  fallback = load("app/lib/videoFallback.ts"),
  video = load("app/protocol/v6/lib/video.ts"),
  text = load("app/protocol/v5/lib/experimentSession.ts"),
  v6 = load("app/protocol/v6/lib/experimentSession.ts"),
  transfer = load("app/protocol/v6/lib/textFallback.ts"),
  validation = load("app/protocol/v5/lib/submissionValidation.ts");
function failure(at = Date.now()) {
  return {
    code: 2,
    message: "Media network failure",
    failedAt: at,
    video: {
      ...video.newVideo(),
      enteredAt: at - 1000,
      initialPlayedMs: 300,
      playedMs: 300,
      loadErrors: 1,
      surfaces: { initial: 300, pretest: 0, reading: 0 },
    },
  };
}
function body(topic = "fertility") {
  const f = blindFixture(topic, 24, "test_fallback_" + crypto.randomUUID(), 3),
    posts = new Map(
      Object.values(
        load("app/lib/materialsRegistry.ts").getMaterialsForTopic(topic)
          .materials,
      )
        .flat()
        .map((p) => [p.id, p]),
    ),
    comp = load("app/protocol/v5/lib/bestWorstComparison.ts");
  f.readingMetrics.interactionVersion = load(
    "app/protocol/v5/lib/readingProtocol.ts",
  ).SINGLE_OPEN_COMPARISON_VERSION;
  let c = comp.newComparison(
    f,
    posts,
    f.blindedPostEvaluations.completedAt + 1,
    42,
  );
  c.presentedAt = c.generatedAt + 1;
  c = comp.chooseComparison(c, "mostAlignedPostId", c.candidateIds[0]);
  c = comp.chooseComparison(c, "leastAlignedPostId", c.candidateIds[1]);
  c = comp.finishComparison(c, c.presentedAt + 1000);
  f.posttest.bestWorstComparison = c;
  let t = Date.parse(c.answeredAt);
  f.explanation.startedAt = ++t;
  f.explanation.completedAt = ++t;
  f.posttest.answers[2].startedAt = ++t;
  f.posttest.answers[2].answeredAt = ++t;
  f.posttest.completedAt = ++t;
  f.assignmentFallback = fallback.makeVideoFallback(
    f,
    failure(f.pretest.startedAt - 1),
    topic === "fertility" ? 0 : 0xffffffff,
  );
  return f;
}
test("only first unqualified initial video network/decode/source errors can transfer; 50/50 boundary and no secret leakage", () => {
  assert.equal(
    fallback.localVideoFailureTest("127.0.0.1", "test_local", "1"),
    true,
  );
  assert.equal(
    fallback.localVideoFailureTest("myexperiment.cn", "test_local", "1"),
    false,
  );
  assert.equal(
    fallback.localVideoFailureTest("127.0.0.1", "real_participant", "1"),
    false,
  );
  const f = failure(),
    source = {
      uid: "test_gate",
      sessionId: crypto.randomUUID(),
      conditionN: 48,
      sessionSecret: "private-secret",
    };
  assert.ok(fallback.eligibleVideoFailure("video", f));
  for (const phase of ["pretest", "experiment", "complete"])
    assert.equal(fallback.eligibleVideoFailure(phase, f), false);
  for (const code of [0, 1])
    assert.equal(fallback.eligibleVideoFailure("video", { ...f, code }), false);
  assert.equal(fallback.eligibleVideoFailure("video", f, true), false);
  assert.equal(
    fallback.eligibleVideoFailure("video", {
      ...f,
      video: {
        ...f.video,
        initialPlayedMs: 15000,
        playedMs: 15000,
        surfaces: { initial: 15000, pretest: 0, reading: 0 },
      },
    }),
    false,
  );
  for (const [draw, topic] of [
    [0, "fertility"],
    [0x7fffffff, "fertility"],
    [0x80000000, "ai"],
    [0xffffffff, "ai"],
  ]) {
    const r = fallback.makeVideoFallback(source, f, draw);
    assert.equal(r.assignedTopic, topic);
    assert.ok(
      fallback.validVideoFallback(r, {
        ...source,
        topicKey: topic,
        pretestStartedAt: f.failedAt + 1,
      }),
    );
    assert.ok(!JSON.stringify(r).includes(source.sessionSecret));
    assert.equal(r.sessionSecret, undefined);
  }
});
test("one persisted assignment survives reload, target-write retry, original-link re-entry and preserves UID/N/return URL", () => {
  const previous = global.localStorage,
    map = new Map();
  global.localStorage = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
  };
  try {
    for (const n of [8, 24, 48]) {
      const source = v6.createSession({
        uid: "test_persist_" + n,
        conditionN: n,
        topic: "autodrive",
        returnUrl: "https://example.org/survey",
      });
      source.phase = "video";
      source.microphonePermission = {
        state: "denied",
        requestedAt: Date.now() - 2000,
        completedAt: Date.now() - 2000,
      };
      const r = fallback.makeVideoFallback(source, failure(), 0);
      source.assignmentFallback = r;
      v6.saveSession(source);
      const realSet = global.localStorage.setItem;
      global.localStorage.setItem = (k, v) => {
        if (k === text.storageKey(source.uid))
          throw Error("QA storage failure");
        realSet(k, v);
      };
      assert.throws(() => transfer.prepareTextFallback(source, r));
      global.localStorage.setItem = realSet;
      const restored = JSON.parse(map.get(v6.storageKey(source.uid)));
      assert.deepEqual(
        transfer.prepareTextFallback(restored, restored.assignmentFallback),
        r,
      );
      const target = text.loadSession(source.uid);
      assert.equal(target.phase, "pretest");
      assert.equal(target.pretest.answers.length, 0);
      assert.equal(target.uid, source.uid);
      assert.equal(target.conditionN, n);
      assert.equal(target.sessionId, source.sessionId);
      assert.equal(target.sessionSecret, source.sessionSecret);
      assert.equal(target.returnUrl, source.returnUrl);
      assert.deepEqual(
        target.rules.demoLabelSelections,
        source.rules.demoLabelSelections,
      );
      assert.deepEqual(transfer.readTextFallback(source.uid, n), r);
      assert.deepEqual(transfer.prepareTextFallback(source, r), r);
      assert.throws(() =>
        transfer.prepareTextFallback(
          source,
          fallback.makeVideoFallback(source, failure(), 0xffffffff),
        ),
      );
      const url = new URL(
        transfer.textFallbackUrl(
          "http://localhost/?uid=" +
            source.uid +
            "&topic=autodrive&n=" +
            n +
            "&returnUrl=https%3A%2F%2Fexample.org%2Fsurvey",
          r,
        ),
      );
      assert.equal(url.searchParams.get("uid"), source.uid);
      assert.equal(url.searchParams.get("topic"), "fertility");
      assert.equal(url.searchParams.get("n"), String(n));
      assert.equal(url.searchParams.get("returnUrl"), source.returnUrl);
    }
  } finally {
    global.localStorage = previous;
  }
});
test("text protocol accepts recorded transfers, rejects forged/late/qualified assignments, and remains compatible with ordinary text data", () => {
  for (const topic of ["fertility", "ai"]) {
    const f = body(topic);
    assert.ok(validation.validSubmission(f));
    for (const mutate of [
      (g) =>
        (g.assignmentFallback.assignedTopic =
          topic === "ai" ? "fertility" : "ai"),
      (g) => (g.assignmentFallback.conditionN = 8),
      (g) => (g.assignmentFallback.error.code = 1),
      (g) => (g.assignmentFallback.failedAt = g.pretest.startedAt + 1),
      (g) =>
        (g.assignmentFallback.video.qualifiedAt =
          g.assignmentFallback.failedAt),
    ]) {
      const g = structuredClone(f);
      mutate(g);
      assert.equal(validation.validSubmission(g), false);
    }
    delete f.assignmentFallback;
    assert.ok(validation.validSubmission(f));
  }
});
test("local SQL persists transfer at pretest and final completion, rejects replacement and retains old RPC behavior", async () => {
  const { PGlite } = require(
      process.env.PGLITE_MODULE || "@electric-sql/pglite",
    ),
    db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create role service_role bypassrls;",
    );
    await db.exec(fs.readFileSync(root + "/supabase/schema.sql", "utf8"));
    const migration = fs.readFileSync(
      root + "/supabase/release-video-fallback-20261128.sql",
      "utf8",
    );
    await db.exec(migration);
    await db.exec(migration);
    const f = body(),
      hash = createHash("sha256").update(f.sessionSecret).digest("hex");
    const args = [
      f.uid,
      f.sessionId,
      f.conditionN,
      f.topicKey,
      f.questionnaireVersion,
      JSON.stringify(f.pretest),
      hash,
      JSON.stringify(f.microphonePermission),
      JSON.stringify(f.assignmentFallback),
    ];
    for (let i = 0; i < 2; i++)
      await db.query(
        "select save_experiment_pretest_fallback_v1($1,$2,$3,$4,$5,$6::jsonb,$7,$8::jsonb,$9::jsonb)",
        args,
      );
    let row = (
      await db.query("select * from experiment_sessions where uid=$1", [f.uid])
    ).rows[0];
    assert.deepEqual(row.assignment_fallback, f.assignmentFallback);
    assert.equal(row.completed_at, null);
    await db.query(
      "select save_experiment_explanation_v7($1,$2,$3,$4::jsonb)",
      [f.uid, f.sessionId, hash, JSON.stringify(f.explanation)],
    );
    const { sessionSecret, ...payload } = f,
      digest = createHash("sha256")
        .update(load("app/lib/submissionValidation.ts").canonicalJson(payload))
        .digest("hex"),
      submit = [JSON.stringify(payload), digest, "ABCDEF", hash];
    for (let i = 0; i < 2; i++)
      assert.equal(
        (
          await db.query(
            "select submit_experiment_fallback_v1($1::jsonb,$2,$3,$4) as code",
            submit,
          )
        ).rows[0].code,
        "ABCDEF",
      );
    const changed = structuredClone(payload);
    changed.assignmentFallback.error.message = "replaced";
    await assert.rejects(
      db.query("select submit_experiment_fallback_v1($1::jsonb,$2,$3,$4)", [
        JSON.stringify(changed),
        digest,
        "OTHER1",
        hash,
      ]),
      (e) => e.code === "23514",
    );
    row = (
      await db.query("select * from experiment_sessions where uid=$1", [f.uid])
    ).rows[0];
    assert.ok(row.completed_at);
    assert.equal(row.topic_key, "fertility");
    assert.deepEqual(row.assignment_fallback, f.assignmentFallback);
    assert.equal(row.questionnaire_version, "2026-11-25-v5");
  } finally {
    await db.close();
  }
});
