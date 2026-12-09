// Local memory database only. Simulates an actual failed media request, not a fake playback timer.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const out = path.join(
  require("node:os").tmpdir(),
  "labweb-video-fallback-20261128",
);
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  let page;
  try {
    for (const [width, height, draw, topic, n] of [
      [1280, 720, 0, "fertility", 48],
      [390, 844, 0xffffffff, "ai", 24],
    ].filter(([width])=>!process.env.QA_FALLBACK_WIDTH || width===Number(process.env.QA_FALLBACK_WIDTH))) {
      const context = await browser.newContext({
        viewport: { width, height },
        isMobile: width < 500,
        hasTouch: width < 500,
      });
      page = await context.newPage();
      page.setDefaultTimeout(30000);
      const uid = "test_video_fallback_" + width + "_" + Date.now(),
        key = "labweb:session:v5:" + uid,
        sourceKey = "labweb:session:v6:" + uid;
      await page.addInitScript((draw) => {
        const get = crypto.getRandomValues.bind(crypto);
        Object.defineProperty(crypto, "getRandomValues", {
          value: (array) =>
            array instanceof Uint32Array && array.length === 1
              ? ((array[0] = draw), array)
              : get(array),
        });
        const real = Date.now;
        Date.now = () =>
          real() + Number(sessionStorage.getItem("qa_clock_offset") || 0);
        Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
          value: () =>
            Promise.reject(new DOMException("QA", "NotAllowedError")),
        });
      }, draw);
      let mediaRequests = 0;
      await page.route(/\/videos\/autodrive_news(?:_desktop)?\.mp4(?:\?.*)?$/, (route) => {
        mediaRequests++;
        return width === 1280 ? route.abort() : route.continue();
      });
      const original =
        "http://127.0.0.1:3210/?uid=" + uid + "&n=" + n + "&topic=autodrive" +
        (process.env.QA_FALLBACK_SIM === "1" ? "&qaVideoFail=1" : "");
      await page.goto(original);
      await page
        .getByRole("button", { name: "开始操作教程", exact: true })
        .click();
      for (let i = 0; i < 3; i++) {
        await page.waitForFunction(
          () =>
            document.querySelector(".tutorial-demo")?.dataset.manual === "true",
        );
        await page.getByRole("button", { name: "下一步", exact: true }).click();
      }
      await page.getByRole("button", { name: /^A\./ }).click();
      if (width < 500) {
        await page
          .getByRole("heading", { name: "请观看这则新闻视频", exact: true })
          .waitFor();
        const clip = page.locator(".video-player-initial video");
        await clip.evaluate((el) => {
          el.muted = true;
          return el.play();
        });
        await page.waitForTimeout(1400);
        await clip.evaluate((el) => {
          el.src = "/videos/qa-first-load-error.mp4";
          el.load();
        });
      }
      await page.waitForURL((url) => url.searchParams.get("topic") === topic);
      await page.getByRole("radio").first().waitFor();
      const read = () =>
        page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
      let s = await read();
      assert.equal(s.phase, "pretest");
      assert.equal(s.uid, uid);
      assert.equal(s.conditionN, n);
      assert.equal(s.topicKey, topic);
      assert.equal(s.pretest.answers.length, 0);
      await page
        .getByText(
          "视频暂时无法播放，本次将改为纯文字任务。请根据下方情景作答。",
          { exact: true },
        )
        .waitFor();
      const record = s.assignmentFallback;
      assert.equal(record.originalTopic, "autodrive");
      assert.equal(record.assignedTopic, topic);
      assert.equal(record.conditionN, n);
      assert.ok([2, 3, 4].includes(record.error.code));
      if (width === 1280) assert.equal(record.video.initialPlayedMs, 0);
      else
        assert.ok(
          record.video.initialPlayedMs > 500 &&
            record.video.initialPlayedMs < 15000,
        );
      assert.equal(record.failureCount, 1);
      assert.equal(record.sessionSecret, undefined);
      assert.deepEqual(
        await page.evaluate(
          (k) => JSON.parse(localStorage.getItem(k)).assignmentFallback,
          sourceKey,
        ),
        record,
      );
      const requestsAtFallback = mediaRequests;
      await page.reload();
      await page.getByRole("radio").first().waitFor();
      assert.deepEqual((await read()).assignmentFallback, record);
      await page.goto(original);
      await page.waitForURL((url) => url.searchParams.get("topic") === topic);
      await page.getByRole("radio").first().waitFor();
      assert.equal(
        mediaRequests,
        requestsAtFallback,
        "reopening original URL does not retry or reshuffle",
      );
      assert.deepEqual((await read()).assignmentFallback, record);
      await page.screenshot({
        path: path.join(out, width + "-text-pretest.png"),
      });
      for (let i = 0; i < 5; i++) {
        await page.getByRole("radio").nth(2).check();
        await page.getByRole("button", { name: "下一步", exact: true }).click();
      }
      await page
        .getByRole("button", { name: "开始操作教程", exact: true })
        .click();
      for (let i = 0; i < 3; i++) {
        await page.waitForFunction(
          () =>
            document.querySelector(".tutorial-demo")?.dataset.manual === "true",
        );
        await page.getByRole("button", { name: "下一步", exact: true }).click();
      }
      await page.getByRole("button", { name: /^A\./ }).click();
      await page
        .getByText("点击下方按钮后开始 150 秒阅读。", { exact: true })
        .waitFor();
      const pre = await (
        await fetch("http://127.0.0.1:3211/_qa/state?uid=" + uid)
      ).json();
      assert.deepEqual(pre.session.assignment_fallback, record);
      assert.equal(pre.session.completed_at, null);
      assert.equal(pre.session.topic_key, topic);
      await page.getByRole("button", { name: "开始实验", exact: true }).click();
      await page
        .locator("main.reading-feed .feed-card")
        .nth(n - 1)
        .waitFor();
      s = await read();
      assert.equal(s.reading.deadline - s.reading.startTime, 150000);
      assert.equal(await page.locator(".video-player").count(), 0);
      const first = page.locator("main.reading-feed .feed-card").first(),
        id = await first.getAttribute("data-post-id");
      await first.locator(".feed-content-button").click();
      await page.waitForTimeout(700);
      await first.getByRole("button", { name: "收起", exact: true }).click();
      for (let i = 0; i < 3; i++) {
        await page
          .locator("main.reading-feed .feed-card")
          .nth(i)
          .getByRole("button", { name: "转发", exact: true })
          .click();
        await page.getByRole("button", { name: "确认", exact: true }).click();
      }
      await page.evaluate((key) => {
        const s = JSON.parse(localStorage.getItem(key)),
          real =
            Date.now() - Number(sessionStorage.getItem("qa_clock_offset") || 0);
        sessionStorage.setItem(
          "qa_clock_offset",
          String(s.reading.startTime + 100100 - real),
        );
      }, key);
      await page.getByRole("button", { name: "完成浏览", exact: true }).click();
      for (let i = 0; i < 2; i++) {
        await page.getByRole("radio").nth(2).check();
        await page.getByRole("button", { name: "下一步", exact: true }).click();
      }
      await page.getByText("记不清了", { exact: true }).click();
      await page.getByRole("button", { name: "下一步", exact: true }).click();
      for (let i = 0; i < 4; i++) {
        await page
          .getByRole("heading", {
            name: "内容评价（" + (i + 1) + " / 4）",
            exact: true,
          })
          .waitFor();
        await page.locator('input[name="endorsementScore"]').nth(2).check();
        await page.locator('input[name="argumentQualityScore"]').nth(2).check();
        await page
          .getByRole("button", {
            name: i === 3 ? "继续" : "下一条",
            exact: true,
          })
          .click();
      }
      await require("./browser-comparison.cjs").checkComparisonPages(
        page,
        key,
        out,
        String(width),
      );
      await page
        .locator("#explanation-text")
        .fill(
          "这是视频加载失败后自动转入纯文字议题的本机验收，用于确认固定分组、原始失败记录和全流程完整保存。",
        );
      await page.getByRole("button", { name: "提交", exact: true }).click();
      await page.getByRole("radio").nth(1).check();
      await page.getByRole("button", { name: "提交", exact: true }).click();
      await page
        .getByRole("heading", { name: "本部分已完成", exact: true })
        .waitFor();
      const saved = await (
        await fetch("http://127.0.0.1:3211/_qa/state?uid=" + uid)
      ).json();
      assert.ok(saved.session.completed_at);
      assert.deepEqual(saved.session.assignment_fallback, record);
      assert.equal(saved.session.topic_key, topic);
      assert.equal(saved.session.questionnaire_version, "2026-11-25-v5");
      assert.equal(saved.counts.actions, 3);
      assert.ok(
        saved.session.reading_metrics.detailIntervals.some(
          (i) => i.postId === id && i.durationMs > 0,
        ),
      );
      assert.ok(saved.session.posttest.bestWorstComparison.answeredAt);
      fs.writeFileSync(
        path.join(out, width + "-result.json"),
        JSON.stringify(
          {
            uid,
            assignedTopic: topic,
            n,
            record,
            counts: saved.counts,
            passed: true,
          },
          null,
          2,
        ),
      );
      console.log(
        "PASS " +
          width +
          ": first real media error -> " +
          topic +
          ", same UID/N, no reshuffle, 150s text protocol and complete saved fallback metadata",
      );
      await context.close();
    }
  } catch (e) {
    if (page) {
      await page
        .screenshot({ path: path.join(out, "failure.png") })
        .catch(() => {});
      fs.writeFileSync(
        path.join(out, "failure.txt"),
        await page
          .locator("body")
          .innerText()
          .catch(() => ""),
      );
    }
    throw e;
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
