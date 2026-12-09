// Isolated localhost only. Real media playback; accelerated reading clock only after video qualification.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const out = path.join(require("node:os").tmpdir(), "labweb-autodrive-20261128");
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  let page;
  try {
    for (const [width, height, mode] of [
      [1280, 720, "manual"],
      [390, 844, "timeout"],
    ].filter(
      ([width]) =>
        !process.env.QA_AUTODRIVE_WIDTH ||
        width === Number(process.env.QA_AUTODRIVE_WIDTH),
    )) {
      const context = await browser.newContext({
        viewport: { width, height },
        isMobile: width < 500,
        hasTouch: width < 500,
      });
      page = await context.newPage();
      page.setDefaultTimeout(30000);
      const errors = [];
      let submitted = null;
      page.on("request", (request) => {
        if (request.url().endsWith("/api/submit")) {
          const payload = request.postDataJSON();
          submitted = { ...payload, sessionSecret: "b".repeat(64) };
          fs.writeFileSync(
            path.join(out, width + "-payload.json"),
            JSON.stringify(submitted, null, 2),
          );
        }
      });
      page.on("pageerror", (e) => errors.push(e.message));
      const uid = "test_autodrive_" + width + "_" + Date.now(),
        key = "labweb:session:v6:" + uid,
        read = () =>
          page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
      await page.addInitScript(() => {
        const real = Date.now;
        Date.now = () =>
          real() + Number(sessionStorage.getItem("qa_clock_offset") || 0);
        Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
          value: () =>
            Promise.reject(new DOMException("QA", "NotAllowedError")),
        });
      });
      await page.goto(
        "http://127.0.0.1:3210/?uid=" + uid + "&n=48&topic=autodrive&cue=" + (process.env.QA_CUE || "none"),
      );
      await page
        .getByRole("heading", { name: "接下来的实验流程", exact: true })
        .waitFor();
      assert.equal((await read()).pretest.answers.length, 0);
      await page
        .getByRole("button", { name: "开始操作教程", exact: true })
        .click();
      for (let i = 0; i < 3; i++) {
        await page
          .getByRole("heading", { name: ["点击卡片，展开查看完整帖子", "点击「转发」按钮，至少转发 2 条", "留意剩余时间，浏览期间请勿切屏"][i], exact: true })
          .waitFor();
        await page.waitForFunction(
          () =>
            document.querySelector(".tutorial-demo")?.dataset.manual === "true",
        );
        if (i === 2) {
          const bar = page.getByRole("progressbar");
          assert.equal(await bar.getAttribute("aria-valuemax"), "100");
          assert.ok(Number(await bar.getAttribute("aria-valuenow")) <= 100);
          assert.ok(
            !(await page.locator("body").innerText()).includes("65 秒"),
          );
        }
        await page.getByRole("button", { name: "下一步", exact: true }).click();
      }
      await page.getByRole("button", { name: /^A\./ }).click();
      await page
        .getByRole("heading", { name: "请观看这则新闻视频", exact: true })
        .waitFor();
      const next = page.getByRole("button", { name: "下一步", exact: true }),
        video = page.locator(".video-player-initial video"),
        mediaPath = width < 500
          ? "/videos/autodrive_news.mp4"
          : "/videos/autodrive_news_desktop.mp4";
      assert.ok(await next.isDisabled());
      await page.waitForFunction(
        () =>
          document.querySelector(".video-player-initial video")?.readyState >=
          2,
      );
      const range = await page.request.get(
        "http://127.0.0.1:3210" + mediaPath,
        { headers: { Range: "bytes=0-1023" } },
      );
      assert.equal(range.status(), 206);
      assert.equal((await range.body()).length, 1024);
      const media = await video.evaluate((el) => ({
        duration: el.duration,
        width: el.videoWidth,
        height: el.videoHeight,
        type: el.canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"'),
      }));
      assert.ok(media.duration > 0 && media.height > 0);
      assert.ok(!(await page.locator("body").innerText()).includes("视频配有完整字幕，静音也可观看"));
      assert.equal(new URL(await video.getAttribute("src"), "http://127.0.0.1:3210").pathname, mediaPath);
      assert.equal(media.width > media.height, width >= 500);
      console.log("MEDIA", width, JSON.stringify(media));
      await video.evaluate((el) => {
        el.muted = true;
        return el.play();
      });
      await page.waitForTimeout(2200);
      await video.evaluate((el) => el.pause());
      await page.waitForTimeout(350);
      const paused = (await read()).video.initialPlayedMs;
      assert.ok(paused > 1000 && paused < 4000);
      await page.waitForTimeout(900);
      assert.equal((await read()).video.initialPlayedMs, paused);
      await video.evaluate((el) => {
        el.currentTime = Math.min(el.duration - 0.2, 10);
      });
      await page.waitForTimeout(300);
      assert.ok(await next.isDisabled(), "seeking does not satisfy exposure");
      await page.getByRole("button", { name: "重播视频", exact: true }).click();
      await page.waitForFunction(
        (k) => JSON.parse(localStorage.getItem(k)).video.qualifiedAt !== null,
        key,
        { timeout: 25000 },
      );
      const qualified = await read();
      assert.ok(
        qualified.video.initialPlayedMs >= 15000 || qualified.video.completed,
      );
      assert.equal(qualified.pretest.answers.length, 0);
      assert.equal(qualified.reading, null);
      assert.ok(qualified.video.replayCount >= 1);
      await video.evaluate((el) => el.pause());
      const lateFailure = async (surface) => {
        const host = page.locator(".video-player-" + surface);
        await host.locator("video").evaluate((el) => {
          el.src = "/videos/qa-late-error.mp4";
          el.load();
        });
        await host
          .getByRole("button", { name: "重新加载视频", exact: true })
          .waitFor();
        assert.equal(
          new URL(page.url()).searchParams.get("topic"),
          "autodrive",
        );
        assert.equal(
          (await read()).assignmentFallback,
          undefined,
          "qualified/review/reading failures cannot reassign",
        );
        await host.locator("video").evaluate((el, mediaPath) => {
          el.src = mediaPath;
          el.load();
        }, mediaPath);
        await page.waitForFunction(
          (surface) =>
            document.querySelector(".video-player-" + surface + " video")
              ?.readyState >= 2,
          surface,
        );
      };
      await lateFailure("initial");
      await page.screenshot({ path: path.join(out, width + "-video.png") });
      const videoDraft = (await read()).video;
      await page.reload();
      await page
        .getByRole("heading", { name: "请观看这则新闻视频", exact: true })
        .waitFor();
      assert.ok(
        (await read()).video.initialPlayedMs >= videoDraft.initialPlayedMs,
        "reload preserves exposure; resumed autoplay may add real playback",
      );
      assert.equal((await read()).video.qualifiedAt, videoDraft.qualifiedAt);
      await next.click();
      const core =
        "根据目前信息，你认为这起事故主要是汽车厂家（智驾系统）的责任吗？";
      await page.getByText(core, { exact: true }).waitFor();
      await page.getByRole("button", { name: "重看视频", exact: true }).click();
      await page.locator(".video-player-pretest video").waitFor();
      await page.waitForFunction(
        () => document.querySelector(".video-player-pretest video")?.readyState >= 2,
      );
      assert.equal(
        await page.locator(".video-player-pretest video").getAttribute("src"),
        mediaPath,
      );
      await page
        .locator(".video-player-pretest")
        .getByRole("button", { name: "重播视频", exact: true })
        .click();
      await page.waitForTimeout(800);
      await lateFailure("pretest");
      await page.getByRole("button", { name: "重看视频", exact: true }).click();
      for (const id of ["core_responsibility", "attention", "confidence", "museum_photo_three"]) {
        assert.equal(await page.getByRole("radio").first().getAttribute("name"), id);
        await page.getByRole("radio").nth(2).check();
        await page.getByRole("button", { name: "下一步", exact: true }).click();
      }
      await page
        .getByText("点击下方按钮后开始 100 秒阅读。", { exact: true })
        .waitFor();
      assert.equal(await page.getByText("教程已结束", { exact: true }).count(), 0);
      assert.equal((await read()).reading, null);
      await page.getByRole("button", { name: "开始实验", exact: true }).click();
      await page.locator("main.reading-feed .feed-card").nth(47).waitFor();
      assert.ok(!(await page.locator(".reading-status").innerText()).includes("雨夜智驾碰撞"));
      assert.equal((await read()).pretest.answers.length, 4);
      const readingVideo = page.locator(".video-player-reading video");
      await page.waitForFunction(
        () =>
          document.querySelector(".video-player-reading video")?.readyState >=
          2,
      );
      assert.equal(await readingVideo.getAttribute("src"), mediaPath);
      assert.deepEqual(
        await readingVideo.evaluate((el) => ({
          muted: el.muted,
          loop: el.loop,
          inline: el.playsInline,
          autoplay: el.autoplay,
        })),
        { muted: true, loop: true, inline: true, autoplay: true },
      );
      await lateFailure("reading");
      assert.equal(
        (await read()).reading.deadline - (await read()).reading.startTime,
        100000,
      );
      assert.equal(
        await page
          .locator("main.reading-feed .dual-zone-feed")
          .getAttribute("data-columns"),
        width < 500 ? "2" : "4",
      );
      await page
        .locator("main.reading-feed")
        .evaluate((el) => (el.scrollTop = el.scrollHeight));
      await page.waitForTimeout(400);
      const viewport = await page.locator("main.reading-feed").boundingBox(),
        videoBox = await readingVideo.boundingBox();
      assert.ok(
        videoBox.y + videoBox.height < viewport.y,
        "video scrolls away with the feed",
      );
      await page.getByRole("button", { name: "回看视频", exact: true }).click();
      await page.waitForFunction(
        () => document.querySelector("main.reading-feed").scrollTop < 5,
      );
      const first = page.locator("main.reading-feed .feed-card").first(),
        id = await first.getAttribute("data-post-id");
      await first.locator(".feed-content-button").click();
      await page.waitForTimeout(750);
      await first.getByRole("button", { name: "收起", exact: true }).click();
      for (let i = 0; i < 3; i++) {
        await page
          .locator("main.reading-feed .feed-card")
          .nth(i)
          .getByRole("button", { name: "转发", exact: true })
          .click();
        await page.getByRole("button", { name: "确认", exact: true }).click();
      }
      const jump = (elapsed) =>
        page.evaluate(
          ({ key, elapsed }) => {
            const s = JSON.parse(localStorage.getItem(key)),
              real =
                Date.now() -
                Number(sessionStorage.getItem("qa_clock_offset") || 0);
            sessionStorage.setItem(
              "qa_clock_offset",
              String(s.reading.startTime + elapsed - real),
            );
          },
          { key, elapsed },
        );
      if (mode === "manual") {
        await jump(64000);
        await page.waitForTimeout(250);
        assert.equal(
          await page
            .getByRole("button", { name: "完成浏览", exact: true })
            .count(),
          0,
        );
        await jump(65100);
        await page
          .getByRole("button", { name: "完成浏览", exact: true })
          .click();
      } else await jump(100100);
      await page.waitForFunction(
        (key) => JSON.parse(localStorage.getItem(key)).phase === "posttest",
        key,
      );
      await page.getByText(core, { exact: true }).waitFor();
      assert.equal((await read()).phase, "posttest");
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
          "本次为雨夜智驾视频议题的隔离验收，用于检查专属流程、视频记录、阅读曝光和问答的完整保存。",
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
      assert.equal(saved.session.topic_key, "autodrive");
      assert.equal(saved.session.experiment_version, "2026-11-28-v6");
      assert.equal(saved.session.reading_metrics.experimentVersion, "2026-12-08-v7");
      assert.equal(saved.session.reading_metrics.cueCondition, process.env.QA_CUE || "none");
      assert.equal(Object.keys(saved.session.reading_metrics.postCues).length,48);
      assert.ok(saved.session.video_metrics.videoLoaded);
      assert.ok(
        saved.session.video_metrics.initialPlayedMs >= 15000 ||
          saved.session.video_metrics.completed,
      );
      assert.ok(
        saved.session.reading_metrics.detailIntervals.some(
          (x) => x.postId === id && x.durationMs > 0,
        ),
      );
      assert.equal(saved.counts.actions, 3);
      assert.equal(
        saved.session.posttest.bestWorstComparison.activeQuestion,
        "least",
      );
      assert.deepEqual(errors, []);
      fs.writeFileSync(
        path.join(out, width + "-result.json"),
        JSON.stringify(
          {
            uid,
            media,
            version: saved.session.questionnaire_version,
            video: saved.session.video_metrics,
            counts: saved.counts,
            endReason: mode,
          },
          null,
          2,
        ),
      );
      console.log(
        "PASS autodrive " +
          width +
          ": real video, tutorial-first, replay, 65/100s boundaries, ordered posttest and complete local SQL save",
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
