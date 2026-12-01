// 粘贴到 Credamo HTML 题的 JS 编辑区；不要加 <script> 标签。
(function (questionContext) {
  "use strict";

  var CONFIG = {
    mode: "test", // 联调通过后改为 "production"，正式问卷须使用新答卷。
    studyKey: "labweb20261130", // 同一轮研究保持不变；新研究换新名称。
    origin: "https://myexperiment.cn",
    videoGroup: true, // 三议题 × 8/24/48 条；false 则为原两文字议题。
    nearFullscreen: true,
    pollMs: 10000,
    timeoutMs: 12000,
    uidVar: "lab_uid",
    completedVar: "lab_completed",
    completedAtVar: "lab_completed_at",
    versionVar: "lab_embed_version"
  };
  var VERSION = "credamo-embed-v3";
  var api = typeof Credamo !== "undefined" ? Credamo : null;
  var ref = questionContext && questionContext.$refs && questionContext.$refs.questionContent;
  var container = ref && (ref.$el || ref);
  var root = container && container.querySelector
    ? (container.matches(".credamo-labweb-1") ? container : container.querySelector(".credamo-labweb-1"))
    : document.querySelector(".credamo-labweb-1");

  if (api && typeof api.hideNextBtn === "function") api.hideNextBtn();
  if (!root) {
    console.error("LabWeb：未找到 HTML 题中的 credamo-labweb-1 容器。");
    return;
  }
  if (root.__labwebCleanup) root.__labwebCleanup();

  var status = root.querySelector(".credamo-labweb-1-status");
  var frame = root.querySelector(".credamo-labweb-1-frame");
  var panel = root.querySelector(".credamo-labweb-1-panel");
  var completedBox = root.querySelector(".credamo-labweb-1-complete");
  var alive = true, finished = false, initialized = false, busy = false;
  var uid = "", timer = null, controller = null, failures = 0;
  var observer = null;
  var fullscreen = CONFIG.nearFullscreen, scrollLock = null;

  // 必须同时替换 HTML 和 JS。
  if (!panel || root.querySelector(".credamo-labweb-1-toolbar")) {
    status.textContent = "接入代码版本不一致，请同时替换最新的 HTML 和 JS。";
    return;
  }

  function unlockScroll() {
    if (!scrollLock) return;
    scrollLock.forEach(function (saved) {
      saved.element.style.setProperty("overflow", saved.value, saved.priority);
    });
    scrollLock = null;
  }
  function closePanel() {
    if (panel.open && panel.close) panel.close();
    else panel.removeAttribute("open");
    panel.style.display = "none";
    unlockScroll();
  }

  function show(element, visible) {
    element.hidden = !visible;
    element.style.display = visible ? "block" : "none";
  }
  function current() {
    return alive && root.isConnected && root.getClientRects().length > 0;
  }
  function cleanup() {
    alive = false;
    clearTimeout(timer);
    if (controller) controller.abort();
    if (observer) observer.disconnect();
    window.removeEventListener("resize", resize);
    if (window.visualViewport) window.visualViewport.removeEventListener("resize", resize);
    document.removeEventListener("visibilitychange", returned);
    panel.removeEventListener("cancel", cancelPanel);
    closePanel();
    if (status.parentNode === panel) root.insertBefore(status, panel);
  }
  root.__labwebCleanup = cleanup;

  function resize() {
    var height = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    var width = window.visualViewport ? window.visualViewport.width : window.innerWidth;
    var gutter = width < 768 ? 0 : 8;
    panel.style.width = fullscreen ? Math.floor(width - gutter * 2) + "px" : "100%";
    panel.style.height = Math.max(160, Math.floor(height - (fullscreen ? gutter * 2 : 72))) + "px";
    panel.style.position = fullscreen ? "fixed" : "relative";
    panel.style.inset = fullscreen ? gutter + "px" : "auto";
    panel.style.margin = "0";
    panel.style.borderRadius = fullscreen && width >= 768 ? "10px" : "0";
    status.style.flex = "none";
    status.style.margin = "0";
    status.style.padding = "8px 12px";
  }
  function openPanel() {
    if (!panel.open) {
      panel.style.display = "flex";
      panel.style.flexDirection = "column";
      panel.appendChild(status);
      if (fullscreen && typeof panel.showModal === "function") {
        panel.showModal();
        scrollLock = [document.documentElement, document.body].map(function (element) {
          var saved = {element:element,value:element.style.getPropertyValue("overflow"),priority:element.style.getPropertyPriority("overflow")};
          element.style.setProperty("overflow", "hidden");
          return saved;
        });
      } else {
        fullscreen = false;
        if (panel.show) panel.show(); else panel.setAttribute("open", "");
      }
    }
    resize();
  }
  function cancelPanel(event) {
    event.preventDefault();
  }
  async function value(name) {
    var raw = await Promise.resolve(api.getVar(name));
    return raw === undefined || raw === null ? "" : String(raw).trim();
  }
  async function setValue(name, val) {
    await Promise.resolve(api.setFixedVar(name, val));
  }
  function newUid() {
    if (!window.crypto || !window.crypto.getRandomValues) throw new Error("当前浏览器无法生成实验编号，请更换浏览器或联系实验员。");
    var bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    var random = Array.from(bytes).map(function (n) { return n.toString(16).padStart(2, "0"); }).join("");
    return (CONFIG.mode === "test" ? "test_" : "") + "credamo_" + CONFIG.studyKey + "_" + random;
  }
  async function prepareUid() {
    if (CONFIG.mode !== "test" && CONFIG.mode !== "production") throw new Error("实验配置有误，请联系实验员。");
    var saved = await value(CONFIG.uidVar);
    var prefix = (CONFIG.mode === "test" ? "test_" : "") + "credamo_" + CONFIG.studyKey + "_";
    uid = saved || uid || newUid();
    if (!uid.startsWith(prefix) || !/^[a-zA-Z0-9_]+$/.test(uid) || uid.length > 200) {
      throw new Error("本答卷的实验编号与当前配置不一致，请使用新的测试答卷或联系实验员。");
    }
    if (!saved) await setValue(CONFIG.uidVar, uid);
    // 不依赖浏览器缓存，先确认平台变量能读回，再加载实验。
    for (var i = 0; i < 15; i++) {
      if (!alive) return;
      if (await value(CONFIG.uidVar) === uid) return;
      await new Promise(function (resolve) { setTimeout(resolve, 100); });
    }
    throw new Error("无法确认实验编号已保存，请检查自定义变量 lab_uid 的设置后重试。");
  }
  function mountFrame() {
    if (!frame.getAttribute("src")) {
      var url = new URL("/", CONFIG.origin);
      url.searchParams.set("uid", uid);
      url.searchParams.set("embed", "credamo");
      if (CONFIG.videoGroup) url.searchParams.set("videoGroup", "1");
      // 不传 returnUrl；由外层 Credamo 的下一页继续同一份问卷。
      frame.src = url.href;
    }
    openPanel();
    show(frame, true);
  }
  function schedule() {
    clearTimeout(timer);
    if (!alive || finished) return;
    timer = setTimeout(poll, failures >= 3 ? 30000 : CONFIG.pollMs);
  }
  async function finish() {
    await setValue(CONFIG.completedVar, "1");
    if (await value(CONFIG.completedVar) !== "1") throw new Error("平台完成标记尚未保存");
    if (!(await value(CONFIG.completedAtVar))) await setValue(CONFIG.completedAtVar, new Date().toISOString());
    if (!current()) return;
    // 先确认平台按钮调用成功，再移除 iframe；失败由自动检测重试。
    api.showNextBtn();
    finished = true;
    clearTimeout(timer);
    closePanel();
    show(frame, false);
    frame.removeAttribute("src");
    show(status, false);
    show(completedBox, true);
  }
  async function poll() {
    clearTimeout(timer);
    if (!alive || finished || busy || !initialized) return;
    if (!current()) { cleanup(); return; }
    if (document.visibilityState === "hidden") { schedule(); return; }
    busy = true;
    controller = new AbortController();
    var abortTimer = setTimeout(function () { if (controller) controller.abort(); }, CONFIG.timeoutMs);
    try {
      var url = new URL("/api/status", CONFIG.origin);
      url.searchParams.set("uid", uid);
      var response = await fetch(url.href, {
        mode: "cors", credentials: "omit", cache: "no-store", signal: controller.signal
      });
      if (!response.ok) throw new Error("无法确认完成状态");
      var result = await response.json();
      if (!result || typeof result.completed !== "boolean") throw new Error("完成状态格式有误");
      if (!current()) return;
      if (result.completed === true) {
        await finish();
      } else {
        failures = 0;
        show(status, false);
        mountFrame();
      }
    } catch (error) {
      if (!current()) return;
      failures++;
      // 网络失败、500、非布尔值及变量写入失败均不放行。
      api.hideNextBtn();
      status.textContent = "暂时无法确认保存状态。请保持此页打开并检查网络，恢复后会自动继续。";
      show(status, failures >= 3);
      mountFrame();
    } finally {
      clearTimeout(abortTimer);
      controller = null;
      busy = false;
      if (!finished) schedule();
    }
  }
  function returned() {
    if (document.visibilityState === "visible" && initialized) void poll();
  }
  async function start() {
    if (!alive || busy || initialized) return;
    busy = true;
    show(status, true);
    show(completedBox, false);
    try {
      if (!api || ["hideNextBtn", "showNextBtn", "getVar", "setFixedVar"].some(function (name) { return typeof api[name] !== "function"; })) {
        throw new Error("未检测到 Credamo HTML 题接口。请在问卷实际作答页面测试，并检查会员权限。");
      }
      await prepareUid();
      if (!alive) return;
      await setValue(CONFIG.versionVar, VERSION);
      await setValue(CONFIG.completedVar, "0");
      initialized = true;
    } catch (error) {
      status.textContent = error.message || "实验暂时无法启动，请联系实验员。";
    } finally {
      busy = false;
    }
    if (initialized) {
      await poll();
    }
  }
  panel.addEventListener("cancel", cancelPanel);
  window.addEventListener("resize", resize);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", returned);
  observer = new MutationObserver(function () { if (!root.isConnected) cleanup(); });
  observer.observe(document.documentElement, {childList: true, subtree: true});
  void start();
})(this);
