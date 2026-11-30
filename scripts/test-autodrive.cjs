const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  { createHash } = require("node:crypto");
const { createLoader, root } = require("./test-support.cjs"),
  { blindFixture } = require("./test-blinded-support.cjs"),
  load = createLoader();
const session = load("app/protocol/v6/lib/experimentSession.ts"),
  rp = load("app/protocol/v6/lib/readingProtocol.ts"),
  q = load("app/protocol/v6/data/questionnaire.ts"),
  pt = load("app/protocol/v6/lib/posttest.ts"),
  blind = load("app/protocol/v6/lib/blinded.ts"),
  comp = load("app/protocol/v6/lib/bestWorstComparison.ts"),
  validation = load("app/protocol/v6/lib/submissionValidation.ts"),
  video = load("app/protocol/v6/lib/video.ts");
function fixture(k = 2) {
  const f = blindFixture(
      "ai",
      8,
      "test_autodrive_unit_" + crypto.randomUUID(),
      k,
    ),
    data = load(
      "app/protocol/v6/lib/materialsRegistry.ts",
    ).getMaterialsForTopic("autodrive"),
    posts = new Map(
      Object.values(data.materials)
        .flat()
        .map((p) => [p.id, p]),
    );
  f.topicKey = "autodrive";
  f.topic = data.topic;
  f.questionnaireVersion = f.experimentVersion = q.QUESTIONNAIRE_VERSION;
  f.endTime = f.startTime + 100000;
  for (const stage of ["pretest", "posttest"])
    f[stage].answers = q.getQuestions("autodrive", stage).map((question, i) => ({
      ...(f[stage].answers.find((a) => a.questionId === question.id) ?? f[stage].answers[i]),
      questionId: question.id,
    }));
  const start = f.pretest.startedAt - 30000;
  f.rules = rp.newRules(start);
  f.rules.overviewEnteredAt = start;
  f.rules.overviewCompletedAt = start + 1;
  for (const [i, step] of rp.TUTORIAL_STEPS.entries()) {
    f.rules = rp.enterTutorialStep(f.rules, step.id, start + 2 + i * 2);
    f.rules = rp.completeTutorialStep(f.rules, step.id, start + 3 + i * 2);
  }
  f.rules.completedAt = start + 10;
  f.comprehension = [
    {
      value: 1,
      correct: true,
      timestamp: start + 11,
      feedbackPresentedAt: start + 11,
      feedbackVisibleMs: 3000,
      autoAdvancedAt: start + 3011,
    },
  ];
  f.video = {
    ...video.newVideo(),
    enteredAt: start + 3012,
    videoLoaded: true,
    playedMs: 15500,
    initialPlayedMs: 15500,
    durationMs: 28875,
    qualifiedAt: start + 18512,
    surfaces: { initial: 15500, pretest: 0, reading: 0 },
  };
  f.microphonePermission = {
    state: "denied",
    requestedAt: start,
    completedAt: start,
  };
  const shown = load(
    "app/protocol/v6/lib/enrichPosts.ts",
  ).enrichPostsForDisplay(
    f.postOrder.map((id) => posts.get(id)),
    "autodrive",
  );
  f.presentedPosts = shown.map((p) => ({
    ...p,
    postId: p.id,
    avatarFile: p.avatarFile ?? null,
    identityLabel: p.identityLabel ?? null,
    platformLabel: p.platformLabel ?? null,
  }));
  for (const card of f.readingMetrics.cards)
    card.preview = rp.previewText(posts.get(card.postId).content);
  f.recognition = pt.createRecognition(
    shown,
    f.actions,
    f.posttest.answers[1].answeredAt + 1,
  );
  if (f.recognition.status === "pending") {
    f.recognition.presentedAt = f.recognition.generatedAt;
    f.recognition = pt.answerRecognition(
      f.recognition,
      "not_sure",
      f.recognition.generatedAt + 1,
    );
  }
  f.blindedPostEvaluations = blind.newBlind(
    f,
    posts,
    (f.recognition.answeredAt ?? f.recognition.generatedAt) + 1,
    123,
  );
  let time = f.blindedPostEvaluations.generatedAt;
  for (const a of f.blindedPostEvaluations.answers) {
    a.presentedAt = ++time;
    a.endorsementScore = 3;
    a.argumentQualityScore = 3;
    a.answeredAt = ++time;
  }
  f.blindedPostEvaluations.completedAt = ++time;
  let c = comp.newComparison(f, posts, ++time, 42);
  c.presentedAt = ++time;
  c = comp.chooseComparison(c, "mostAlignedPostId", c.candidateIds[0]);
  c = comp.chooseComparison(c, "leastAlignedPostId", c.candidateIds[1]);
  c.activeQuestion = "least";
  c = comp.finishComparison(c, time + 1000);
  f.posttest.bestWorstComparison = c;
  time = Date.parse(c.answeredAt);
  f.explanation.startedAt = ++time;
  f.explanation.completedAt = ++time;
  f.posttest.answers[2].startedAt = ++time;
  f.posttest.answers[2].answeredAt = ++time;
  f.posttest.completedAt = ++time;
  return f;
}
module.exports = { fixture };
test("v6 isolated: tutorial/video precede pretest; text versions and assignments unchanged", () => {
  const v5 = load("app/protocol/v5/lib/experimentSession.ts");
  assert.equal(v5.READING_DURATION_MS, 150000);
  assert.equal(session.READING_DURATION_MS, 100000);
  assert.equal(q.QUESTIONNAIRE_VERSION, "2026-11-28-v6");
  assert.deepEqual(q.getQuestions("autodrive", "pretest").map((q) => q.id), [
    "core_responsibility", "attention", "confidence", "museum_photo_three",
  ]);
  const s = session.createSession({
    uid: "test_v6_start",
    conditionN: 48,
    topic: "autodrive",
    returnUrl: null,
  });
  assert.equal(s.phase, "overview");
  assert.equal(s.pretest.completedAt, null);
  const assign = load("app/protocol/v6/lib/assignment.ts").assignExperiment,
    old = load("app/protocol/v5/lib/conditionAssignment.ts").assignCondition,
    cells = new Set();
  for (let i = 0; i < 1000; i++) {
    assert.deepEqual(assign("u" + i), old("u" + i));
    const a = assign("u" + i, true);
    cells.add(a.topic + "/" + a.conditionN);
    assert.deepEqual(a, assign("u" + i, true));
  }
  assert.equal(cells.size, 9);
  assert.ok(!JSON.stringify(rp.TUTORIAL_STEPS).includes("65"));
  assert.equal(
    q.getQuestions("autodrive", "pretest")[0].text,
    q.getQuestions("autodrive", "posttest")[0].text,
  );
});
test("video gate and telemetry reject absent, negative, impossible and incomplete exposure", () => {
  const f = fixture();
  assert.ok(validation.validSubmission(f));
  for (const change of [
    (g) => (g.video.videoLoaded = false),
    (g) => (g.video.initialPlayedMs = 1000),
    (g) => (g.video.playedMs = -1),
    (g) => (g.video.qualifiedAt = null),
    (g) => (g.video.qualifiedAt = g.video.enteredAt),
    (g) => (g.video.qualifiedAt = g.pretest.startedAt + 1),
    (g) => (g.video.surfaces.initial = 1),
    (g) => (g.video.durationMs = null),
    (g) => delete g.video,
  ]) {
    const g = structuredClone(f);
    change(g);
    assert.equal(validation.validSubmission(g), false);
  }
  const short = {
    ...f.video,
    initialPlayedMs: 11000,
    playedMs: 11000,
    durationMs: 11000,
    completed: true,
    surfaces: { initial: 11000, pretest: 0, reading: 0 },
  };
  assert.ok(video.validVideo(short));
});
test("65s manual / 100s timeout; premature completion and reordered comprehension rejected", () => {
  for (const k of [0, 1, 2]) assert.ok(validation.validSubmission(fixture(k)));
  const f = fixture();
  f.endReason = "manual";
  f.endTime = f.startTime + 65100;
  f.unlockShownAtMs = f.startTime + 65000;
  assert.ok(validation.validSubmission(f));
  f.endTime = f.startTime + 64999;
  assert.equal(validation.validSubmission(f), false);
  const g = fixture();
  g.interruptions = [{ phase: "video", type: "reload", timestamp: g.video.enteredAt + 100 }];
  assert.ok(validation.validSubmission(g), "video reload before pretest is legitimate");
  g.interruptions[0].timestamp = g.rules.startedAt - 1;
  assert.equal(validation.validSubmission(g), false, "interruptions cannot predate this session");
  g.interruptions = [];
  g.comprehension[0].timestamp = g.pretest.completedAt + 1;
  assert.equal(validation.validSubmission(g), false);
});
test("isolated SQL migration preserves old data; v8 saves video, actions, details and comparison atomically and idempotently", async () => {
  const { PGlite } = require(
      process.env.PGLITE_MODULE || "@electric-sql/pglite",
    ),
    db = new PGlite();
  try {
    await db.exec(
      "create role anon;create role authenticated;create role service_role bypassrls;",
    );
    const schema = fs.readFileSync(root + "/supabase/schema.sql", "utf8");
    await db.exec(
      schema.split("-- Autodrive video topic (local schema snapshot)")[0],
    );
    const old = blindFixture("ai", 8, "test_old_kept"),
      hash = (f) => createHash("sha256").update(f.sessionSecret).digest("hex");
    await db.query(
      "select save_experiment_pretest_v7($1,$2,$3,$4,$5,$6::jsonb,$7,$8::jsonb)",
      [
        old.uid,
        old.sessionId,
        8,
        "ai",
        old.questionnaireVersion,
        JSON.stringify(old.pretest),
        hash(old),
        JSON.stringify(old.microphonePermission),
      ],
    );
    const migration = fs.readFileSync(
      root + "/supabase/release-autodrive-20261128.sql",
      "utf8",
    );
    await db.exec(migration);
    await db.exec(migration);
    assert.deepEqual(
      (
        await db.query("select pretest from experiment_sessions where uid=$1", [
          old.uid,
        ])
      ).rows[0].pretest,
      old.pretest,
    );
    const f = fixture();
    assert.ok(validation.validSubmission(f));
    await db.query(
      "select save_experiment_pretest_v8($1,$2,$3,$4,$5,$6::jsonb,$7,$8::jsonb)",
      [
        f.uid,
        f.sessionId,
        8,
        "autodrive",
        f.questionnaireVersion,
        JSON.stringify(f.pretest),
        hash(f),
        JSON.stringify(f.microphonePermission),
      ],
    );
    await db.query(
      "select save_experiment_explanation_v8($1,$2,$3,$4::jsonb)",
      [f.uid, f.sessionId, hash(f), JSON.stringify(f.explanation)],
    );
    const { sessionSecret, ...payload } = f,
      digest = createHash("sha256")
        .update(load("app/lib/submissionValidation.ts").canonicalJson(payload))
        .digest("hex"),
      args = [JSON.stringify(payload), digest, "ABCDEF", hash(f)];
    for (let i = 0; i < 2; i++)
      assert.equal(
        (
          await db.query(
            "select submit_experiment_v8($1::jsonb,$2,$3,$4) as code",
            args,
          )
        ).rows[0].code,
        "ABCDEF",
      );
    const row = (
      await db.query("select * from experiment_sessions where uid=$1", [f.uid])
    ).rows[0];
    assert.deepEqual(row.video_metrics, f.video);
    assert.equal(row.experiment_version, "2026-11-28-v6");
    assert.deepEqual(
      row.posttest.bestWorstComparison,
      f.posttest.bestWorstComparison,
    );
    assert.ok(row.completed_at);
    assert.equal(
      (
        await db.query(
          "select count(*)::int as n from experiments where uid=$1",
          [f.uid],
        )
      ).rows[0].n,
      1,
    );
  } finally {
    await db.close();
  }
});
