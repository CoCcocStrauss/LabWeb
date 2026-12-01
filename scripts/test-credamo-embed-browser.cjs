// Simulated Credamo APIs only; no real questionnaire/account or research data is written.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const html = fs.readFileSync(path.join(__dirname, "../integration/credamo/question.html"), "utf8");
const js = fs.readFileSync(path.join(__dirname, "../integration/credamo/question.js"), "utf8")
  .replace("pollMs: 10000", "pollMs: 100")
  .replace("failures >= 3 ? 30000", "failures >= 3 ? 100")
  .replace("timeoutMs: 12000", "timeoutMs: 500");
const out = path.join(require("node:os").tmpdir(), "labweb-credamo-embed-20261130");
fs.mkdirSync(out, {recursive:true});

(async () => {
  const browser = await chromium.launch({channel:"chrome",headless:true});
  let passed = 0;
  async function fixture(options = {}) {
    const context = await browser.newContext({viewport:options.mobile ? {width:390,height:844} : {width:1280,height:720},isMobile:!!options.mobile,hasTouch:!!options.mobile});
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors = [], requests = [];
    let completed = false, networkError = false;
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(({loseUid, noApi}) => {
      window.__vars = JSON.parse(sessionStorage.getItem("mock-credamo-vars") || "{}");
      window.__shows = 0;
      if (noApi) return;
      window.Credamo = {
        getVar(name) { return loseUid && name === "lab_uid" ? "" : window.__vars[name]; },
        setFixedVar(name,val) { window.__vars[name] = val; sessionStorage.setItem("mock-credamo-vars",JSON.stringify(window.__vars)); },
        hideNextBtn() { document.getElementById("credamo-submit-btn").hidden = true; },
        showNextBtn() { window.__shows++; document.getElementById("credamo-submit-btn").hidden = false; }
      };
    }, {loseUid:!!options.loseUid,noApi:!!options.noApi});
    await page.route("https://credamo-embed.test/**", route => route.fulfill({contentType:"text/html",body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:16px"><section style="max-width:720px;margin:120px auto 0;transform:translateZ(0)"><h1>模拟问卷欢迎页与窄容器</h1>'+html+'<button id="credamo-submit-btn" hidden>下一页</button></section></body>'}));
    await page.route("https://myexperiment.cn/**", async route => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/status") {
        requests.push(url.searchParams.get("uid"));
        if (networkError) return route.abort();
        return route.fulfill({contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*","Cache-Control":"no-store"},body:JSON.stringify({completed})});
      }
      return route.fulfill({contentType:"text/html",body:"<h1>模拟实验网页</h1>"});
    });
    const inject = () => page.evaluate(code => {
      Function(code).call({$refs:{questionContent:document.querySelector(".credamo-labweb-1")}});
    }, options.production ? js.replace('mode: "test"', 'mode: "production"') : js);
    await page.goto("https://credamo-embed.test/survey");
    await inject();
    return {page,context,errors,requests,inject,setCompleted:value => completed=value,setError:value=>networkError=value};
  }
  try {
    for (const mobile of [false,true]) {
      const f = await fixture({mobile}), {page} = f;
      const frame = page.locator("iframe");
      await frame.waitFor({state:"visible"});
      const uid = await page.evaluate(() => Credamo.getVar("lab_uid"));
      assert.match(uid,/^test_credamo_labweb20261130_[a-f0-9]{32}$/);
      const src = new URL(await frame.getAttribute("src"));
      assert.equal(src.searchParams.get("uid"),uid);
      assert.equal(src.searchParams.get("videoGroup"),"1");
      assert.equal(src.searchParams.get("embed"),"credamo");
      assert.equal(src.searchParams.has("returnUrl"),false);
      assert.ok((await frame.getAttribute("allow")).includes("microphone"));
      const box = await frame.boundingBox();
      assert.ok(box.width <= (mobile?390:1280));
      assert.ok(box.width >= (mobile?388:1260), "dialog escapes the narrow transformed questionnaire wrapper");
      assert.ok(box.height >= (mobile?844:720)*0.8, "experiment fills most of the viewport height");
      const appFrame = await (await frame.elementHandle()).contentFrame();
      await appFrame.evaluate(()=>window.__retainedProgress=42);
      assert.equal(await page.locator(".credamo-labweb-1 button").count(),0,"no host controls are shown to participants");
      assert.equal(await page.locator(".credamo-labweb-1-status").isVisible(),false);
      if (mobile) {
        await page.setViewportSize({width:844,height:390});
        await page.waitForTimeout(100);
        assert.ok((await frame.boundingBox()).width>=824);
        assert.equal(await appFrame.evaluate(()=>window.__retainedProgress),42);
        await page.setViewportSize({width:390,height:844});
      }
      assert.equal(await page.locator("#credamo-submit-btn").isVisible(),false);
      await page.screenshot({path:path.join(out,(mobile?"phone":"desktop")+"-active.png")});
      await f.inject(); // repeated execution cleans up its old instance
      await frame.waitFor({state:"visible"});
      assert.equal(await page.evaluate(() => Credamo.getVar("lab_uid")),uid);
      await page.reload();
      await f.inject();
      await frame.waitFor({state:"visible"});
      assert.equal(await page.evaluate(() => Credamo.getVar("lab_uid")),uid);
      f.setError(true);
      await page.waitForTimeout(250);
      assert.equal(await page.locator("#credamo-submit-btn").isVisible(),false);
      assert.equal(await frame.isVisible(),true);
      f.setError(false);
      f.setCompleted("true"); // malformed JSON cannot unlock
      await page.waitForTimeout(250);
      assert.equal(await page.locator("#credamo-submit-btn").isVisible(),false);
      f.setCompleted(true);
      await page.locator(".credamo-labweb-1-complete").waitFor({state:"visible"});
      assert.equal(await frame.isVisible(),false);
      assert.equal(await frame.getAttribute("src"),null);
      assert.equal(await page.evaluate(() => Credamo.getVar("lab_completed")),"1");
      assert.ok(Date.parse(await page.evaluate(() => Credamo.getVar("lab_completed_at"))));
      assert.equal(await page.locator("#credamo-submit-btn").isVisible(),true);
      assert.equal(await page.evaluate(()=>document.body.style.overflow),"");
      assert.ok(f.requests.every(value => value===uid));
      await page.screenshot({path:path.join(out,(mobile?"phone":"desktop")+"-completed.png")});
      assert.deepEqual(f.errors,[]);
      await f.context.close();
      passed++;
    }
    const a = await fixture(), b = await fixture();
    await a.page.locator("iframe").waitFor({state:"visible"});
    await b.page.locator("iframe").waitFor({state:"visible"});
    assert.notEqual(await a.page.evaluate(()=>Credamo.getVar("lab_uid")), await b.page.evaluate(()=>Credamo.getVar("lab_uid")));
    await a.context.close();await b.context.close();passed++;

    const production = await fixture({production:true});
    await production.page.locator("iframe").waitFor({state:"visible"});
    assert.match(await production.page.evaluate(()=>Credamo.getVar("lab_uid")),/^credamo_labweb20261130_[a-f0-9]{32}$/);
    await production.context.close();passed++;

    const missing = await fixture({loseUid:true});
    await missing.page.getByText(/无法确认实验编号已保存/).waitFor();
    assert.equal(await missing.page.locator("iframe").getAttribute("src"),null);
    assert.equal(await missing.page.locator("#credamo-submit-btn").isVisible(),false);
    await missing.context.close();passed++;

    const noApi = await fixture({noApi:true});
    await noApi.page.getByText(/未检测到 Credamo HTML 题接口/).waitFor();
    assert.equal(await noApi.page.locator("iframe").getAttribute("src"),null);
    await noApi.context.close();passed++;

    const leaving = await fixture();
    await leaving.page.locator("iframe").waitFor({state:"visible"});
    await leaving.page.evaluate(()=>document.querySelector(".credamo-labweb-1").remove());
    leaving.setCompleted(true);
    await leaving.page.waitForTimeout(250);
    assert.equal(await leaving.page.evaluate(()=>window.__shows),0);
    await leaving.context.close();passed++;
    console.log("PASS "+passed+" Credamo mock browser scenarios: desktop/phone, UID restore/isolation, test/production, network/malformed/missing variables fail closed, completion gate and cleanup.");
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
