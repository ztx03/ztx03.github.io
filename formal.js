"use strict";
const FORMAL = (() => {
  const SETTINGS_KEY = "mw.xiaoguan.formal";
  const defaults = { mode: "normal", autoLockMin: 15, onboarded: false };
  let settings = { ...defaults };
  try { settings = { ...defaults, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") }; } catch (e) {}
  const saveSettings = () => { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {} };
  const safeStorage = (() => {
    try {
      const t = "__mw_test__";
      localStorage.setItem(t, "1"); localStorage.removeItem(t);
      return localStorage;
    } catch (e) {
      const mem = new Map();
      return { getItem: k => (mem.has(k) ? mem.get(k) : null),
               setItem: (k, v) => mem.set(k, String(v)),
               removeItem: k => mem.delete(k) };
    }
  })();
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let lockTimer = null, hiddenAt = 0, readyResolve;
  const ready = new Promise(r => { readyResolve = r; });
  async function fetchBytes(path) {
    const bridge = window.AndroidBridge;
    if (bridge && bridge.readVaultAssetBase64) {
      const b64 = bridge.readVaultAssetBase64(path);
      if (!b64) throw new Error("典籍授权数据读取失败");
      return VAULT._unb64(b64);
    }
    
    if (path === "vault/index.enc") {
      const parts = await Promise.all([1, 2, 3, 4].map(async i => {
        const r = await fetch(path + ".b64.part" + i, { cache: "force-cache" });
        if (!r.ok) throw new Error("典籍授权数据读取失败（" + r.status + "）");
        return r.text();
      }));
      return VAULT._unb64(parts.join("").replace(/\s+/g, ""));
    }
    const hosted = path.endsWith(".enc") ? path + ".b64" : path;
    const res = await fetch(hosted, { cache: "force-cache" });
    if (!res.ok) throw new Error("典籍授权数据读取失败（" + res.status + "）");
    if (hosted.endsWith(".b64")) return VAULT._unb64((await res.text()).replace(/\s+/g, ""));
    return new Uint8Array(await res.arrayBuffer());
  }
  async function initVault() {
    const bytes = await fetchBytes("vault/manifest.json");
    const manifest = JSON.parse(new TextDecoder().decode(bytes));
    VAULT.init({ manifest, fetchBytes, storage: safeStorage });
    renderAuthState();
  }
  const webSecrets = {}; // 明文仅内存
  function idbKey() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open("mowen-xiaoguan", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("keys");
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const get = db.transaction("keys", "readonly").objectStore("keys").get("device-key");
        get.onerror = () => reject(get.error);
        get.onsuccess = async () => {
          if (get.result) return resolve(get.result);
          try {
            const key = await crypto.subtle.generateKey(
              { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
            const tx = db.transaction("keys", "readwrite");
            tx.objectStore("keys").put(key, "device-key");
            tx.oncomplete = () => resolve(key);
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error || new Error("密钥存储失败"));
          } catch (e) { reject(e); }
        };
      };
    });
  }
  async function webSaveSecret(slot, secret) {
    webSecrets[slot] = secret;
    try {
      const key = await idbKey();
      const nonce = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key,
        new TextEncoder().encode(secret));
      safeStorage.setItem("mw.xiaoguan.secret." + slot,
        JSON.stringify({ nonce: VAULT._b64(nonce), data: VAULT._b64(ct) }));
      return true;
    } catch (e) { return false; }
  }
  async function webLoadSecrets() {
    if (window.AndroidBridge) return;
    for (const slot of ["ai", "lingshu"]) {
      try {
        const raw = safeStorage.getItem("mw.xiaoguan.secret." + slot);
        if (!raw) continue;
        const rec = JSON.parse(raw), key = await idbKey();
        const plain = await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: VAULT._unb64(rec.nonce) }, key, VAULT._unb64(rec.data));
        webSecrets[slot] = new TextDecoder().decode(plain);
      } catch (e) { /* 解不开视为未配置，不报错打扰 */ }
    }
    if (typeof keyStatus === "function") { try { keyStatus(); } catch (e) {} }
    renderAuthState();
  }
  function webHasSecret(slot) { return !!webSecrets[slot]; }
  function webClearSecret(slot) {
    delete webSecrets[slot];
    try { safeStorage.removeItem("mw.xiaoguan.secret." + slot); } catch (e) {}
  }
  async function webNetPost(url, headers, bodyObj, secretSlot, timeoutMs) {
    if (!/^https:\/\//.test(url))
      return { ok: false, status: 0, headers: {}, body: "", error: "服务地址必须为 https", errorKind: "other" };
    const h = { "Content-Type": "application/json", ...(headers || {}) };
    if (secretSlot && webSecrets[secretSlot]) h.Authorization = "Bearer " + webSecrets[secretSlot];
    try {
      const ctrl = new AbortController();
      let limit = timeoutMs || 195000;
      try { const v = parseInt(localStorage.getItem("mw.netTimeoutMs") || "", 10);
        if (v > 0 && v < limit) limit = v; } catch (e) {}
      const timer = setTimeout(() => ctrl.abort(), limit);
      const res = await fetch(url, { method: "POST", headers: h,
        body: JSON.stringify(bodyObj), signal: ctrl.signal });
      clearTimeout(timer);
      const outHeaders = {};
      res.headers.forEach((v, k) => { outHeaders[k.toLowerCase()] = v; });
      return { ok: res.ok, status: res.status, headers: outHeaders,
        body: await res.text(), error: "", errorKind: "" };
    } catch (e) {
      const timedOut = e && e.name === "AbortError";
      return { ok: false, status: 0, headers: {}, body: "",
        error: timedOut ? "timeout" : "network",
        errorKind: timedOut ? "timeout" : (navigator.onLine ? "other" : "offline") };
    }
  }
  const LIC_KEY = "mw.xiaoguan.license";
  let licState = null; // {code, record, lastOnline, maxSeen, config}
  let licEval = { state: "none" };
  let licReady = false; // 启动恢复完成前顶栏显示「授权恢复中」，不误报未解锁
  const nowSec = () => Math.floor(Date.now() / 1000);
  async function sealedSave(text) {
    const bridge = window.AndroidBridge;
    if (bridge && bridge.saveSealedSlot) return !!bridge.saveSealedSlot("license", text);
    try {
      const key = await idbKey();
      const nonce = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key,
        new TextEncoder().encode(text));
      safeStorage.setItem(LIC_KEY, JSON.stringify(
        { nonce: VAULT._b64(nonce), data: VAULT._b64(ct) }));
      return true;
    } catch (e) { return false; }
  }
  async function sealedLoad() {
    const bridge = window.AndroidBridge;
    if (bridge && bridge.loadSealedSlot) return bridge.loadSealedSlot("license") || null;
    try {
      const raw = safeStorage.getItem(LIC_KEY);
      if (!raw) return null;
      const rec = JSON.parse(raw), key = await idbKey();
      const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: VAULT._unb64(rec.nonce) }, key, VAULT._unb64(rec.data));
      return new TextDecoder().decode(plain);
    } catch (e) { return null; }
  }
  async function persistLic() {
    if (!licState) return true;
    return await sealedSave(JSON.stringify(licState));
  }
  function planName(plan) {
    return { trial: "24小时试用", week: "周卡", month: "月卡", year: "年卡", permanent: "永久卡" }[plan] || plan;
  }
  function fmtDate(ts) {
    return ts ? new Date(ts * 1000).toLocaleString("zh-CN",
      { year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hour12: false }) : "永久";
  }
  function evalLic() {
    if (!licState || !licState.record) { licEval = { state: "none" }; return licEval; }
    licState.maxSeen = Math.max(licState.maxSeen || 0, nowSec());
    licEval = LICENSE.evaluate(licState.record, licState.config || null,
      nowSec(), licState.lastOnline || licState.record.iat, licState.maxSeen);
    return licEval;
  }
  const LIC_OK = ["active", "grace", "expiring"];
  async function applyLicUnlock() {
    const ev = evalLic();
    if (!LIC_OK.includes(ev.state)) return false;
    const conf = licState.config;
    if (conf && conf.minVersion
        && LICENSE.cmpVersion(conf.minVersion, LICENSE.APP_VERSION) > 0)
      return false;
    const r = await LICENSE.verifyCode(licState.code);
    const rec = licState.record;
    const hist = (licState.history || {})[r.id];
    const exp = r.durationSec != null
      ? (r.durationSec && hist ? hist.activatedAt + r.durationSec : 0) : r.exp;
    if (rec.id !== r.id || rec.plan !== r.plan || rec.exp !== exp) return false;
    await VAULT.unlockWithDek(r.dekRaw);
    return true;
  }
  let restorePromise = null;
  async function restoreUnlock() {
    if (isUnlocked()) return true;
    if (restorePromise) return restorePromise;
    restorePromise = restoreUnlockInner();
    try { return await restorePromise; } finally { restorePromise = null; }
  }
  async function restoreUnlockInner() {
    if (isUnlocked()) return true;
    await ready;
    if (isUnlocked()) return true;
    try {
      if (await applyLicUnlock()) {
        armAutoLock(); renderAuthState();
        if (typeof refreshAllViews === "function") refreshAllViews();
        else if (typeof renderLibrary === "function") renderLibrary();
        return true;
      }
    } catch (e) { /* 记录损坏保持锁定，不删数据 */ }
    renderAuthState();
    return false;
  }
  function hasRestorableLic() {
    if (!licState || !licState.record || !licState.code) return false;
    return LIC_OK.includes(evalLic().state);
  }
  async function activateWithCode(code) {
    const r = await LICENSE.verifyCode(code);
    const prev = licState;
    const history = JSON.parse(JSON.stringify((prev && prev.history) || {}));
    const sameCodeBefore = !!(prev && prev.record && prev.record.id === r.id && history[r.id]);
    const activatedAt = history[r.id] ? history[r.id].activatedAt : nowSec();
    const exp = r.durationSec != null
      ? (r.durationSec ? activatedAt + r.durationSec : 0) : r.exp;
    history[r.id] = { activatedAt, exp, plan: r.plan };
    licState = { code: String(code).trim(),
      record: { id: r.id, plan: r.plan, iat: r.iat, exp, policy: r.policy,
        activatedAt, durationSec: r.durationSec },
      history,
      lastOnline: sameCodeBefore ? (prev.lastOnline || 0) : nowSec(),
      maxSeen: Math.max(nowSec(), (prev && prev.maxSeen) || 0),
      config: prev ? prev.config : null };
    const ev = evalLic();
    if (ev.state === "expired") { licState = prev; throw new Error("激活码已到期，请联系发行方续期"); }
    if (ev.state === "revoked") { licState = prev; throw new Error("该激活码已被撤销，请联系发行方"); }
    if (!await persistLic()) {
      licState = prev;
      throw new Error("授权记录保存失败，请检查本机存储后重试");
    }
    await VAULT.unlockWithDek(r.dekRaw);
    fetchRemoteConfig();
    return { ...r, exp, activatedAt };
  }
  async function fetchRemoteConfig() {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 10000);
      const res = await fetch(LICENSE.CONFIG_URL,
        { cache: "no-store", signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) return false;
      const signed = await res.json();
      const lastSeq = licState && licState.config ? licState.config.seq : 0;
      let conf;
      try { conf = await LICENSE.verifyConfig(signed, null, lastSeq); }
      catch (e) {
        if (/旧版本/.test(e.message) && licState
            && signed && signed.seq === lastSeq) {
          licState.lastOnline = nowSec(); await persistLic(); renderAuthState();
          return true;
        }
        return false;
      }
      if (!licState) licState = { code: null, record: null, config: conf,
        lastOnline: nowSec(), maxSeen: nowSec() };
      else { licState.config = conf; licState.lastOnline = nowSec(); }
      await persistLic();
      const ev = evalLic();
      if (isUnlocked() && !LIC_OK.includes(ev.state))
        lock(ev.state === "revoked" ? "激活码已被撤销，典籍已锁定，个人数据保留"
          : ev.state === "expired" ? "授权已到期，典籍已锁定，个人数据保留"
          : "需要联网重新验证授权，典籍已锁定");
      renderAuthState(); renderRemoteBanner();
      return true;
    } catch (e) { return false; }
  }
  function renderRemoteBanner() {
    const conf = licState && licState.config;
    let el = $("#formal-remote-banner");
    const home = $("#view-library");
    if (!conf || !home) { if (el) el.remove(); return; }
    const msgs = [];
    if (conf.announcement) msgs.push(conf.announcement);
    if (conf.latest && LICENSE.cmpVersion(conf.latest, LICENSE.APP_VERSION) > 0)
      msgs.push("有新版本 " + conf.latest + " 可更新" +
        (conf.changelog ? "：" + conf.changelog : ""));
    if (conf.minVersion && LICENSE.cmpVersion(conf.minVersion, LICENSE.APP_VERSION) > 0)
      msgs.push("当前版本过低，请更新到 " + conf.minVersion + " 后继续使用典籍授权");
    if (!msgs.length) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement("div");
      el.id = "formal-remote-banner"; el.className = "card formal-banner";
      el.setAttribute("aria-live", "polite");
      home.insertBefore(el, home.children[1] || null);
    }
    el.innerHTML = "<span>" + msgs.map(esc).join("<br>") + "</span>" +
      (conf.downloadUrl ? '<a class="primary formal-dl" href="' + esc(conf.downloadUrl) +
        '" target="_blank" rel="noopener">获取更新</a>' : "");
  }
  function licStatusText() {
    if (!licState || !licState.record)
      return "未激活：可看目录、分类与简介，激活后阅读、检索与 AI 查典。";
    const r = licState.record, ev = licEval;
    const base = planName(r.plan) + " · 编号 " + r.id.slice(0, 8) + "… · 到期 " + fmtDate(r.exp);
    if (ev.state === "active") return "授权有效：" + base;
    if (ev.state === "expiring") return "授权即将到期：" + base + "，请提前续期";
    if (ev.state === "grace") {
      const h = Math.max(0, Math.floor((ev.offlineRemainSec || 0) / 3600));
      return "离线宽限中：" + base + "；约 " + h + " 小时内联网即可自动验证恢复";
    }
    if (ev.state === "reverify") return "需要联网重新验证：" + base + "；连上网打开应用即自动恢复，数据不丢";
    if (ev.state === "expired") return "授权已到期：" + base + "；个人档案与笔记保留，续期后恢复";
    if (ev.state === "revoked") return "授权已撤销：" + base + "；个人数据保留，请联系发行方";
    return base;
  }
  function isUnlocked() { return VAULT.isUnlocked(); }
  function guard(action) {
    if (isUnlocked()) return true;
    if (!licReady || hasRestorableLic()) {
      restoreUnlock().then(ok => {
        if (ok) { if (typeof toast === "function") toast("典籍授权已恢复，请再点一次「" + action + "」"); }
        else openUnlock("「" + action + "」需要先解锁典籍授权。未授权可浏览目录与简介、排盘和管理个人档案。");
      });
      return false;
    }
    openUnlock("「" + action + "」需要先解锁典籍授权。未授权可浏览目录与简介、排盘和管理个人档案。");
    return false;
  }
  function lock(reason) {
    VAULT.lock();
    clearTimeout(lockTimer);
    if (typeof window.__formalClearPlaintext === "function") window.__formalClearPlaintext();
    ["#reader-body", "#search-results", "#ask-results", "#toc", "#chat-list",
     "#deep-area", "#mw4-basket", "#topic-list", "#fav-list", "#rnote-list",
     "#mw4-term-result", "#ask-chart"].forEach(sel => {
      const el = $(sel); if (el) el.innerHTML = "";
    });
    if (typeof showView === "function") showView("library");
    renderAuthState();
    if (typeof renderLibrary === "function") renderLibrary();
    if (reason && typeof toast === "function") toast(reason);
  }
  function armAutoLock() {
    clearTimeout(lockTimer);
    const min = Number(settings.autoLockMin);
    if (!isUnlocked() || !min) return;
    lockTimer = setTimeout(() => lock("长时间无操作，典籍已自动锁定"), min * 60000);
  }
  ["pointerdown", "keydown", "touchstart"].forEach(ev =>
    document.addEventListener(ev, () => { if (isUnlocked()) armAutoLock(); }, { passive: true }));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (isUnlocked() && hiddenAt && settings.autoLockMin
        && Date.now() - hiddenAt > Math.max(1, Number(settings.autoLockMin)) * 60000)
      lock("离开期间已自动锁定典籍，点顶栏即可恢复，不用重输激活码");
  });
  function dialog(html) {
    closeDialog();
    const wrap = document.createElement("div");
    wrap.id = "formal-dialog-wrap";
    wrap.innerHTML = `<div class="formal-dialog" role="dialog" aria-modal="true">${html}</div>`;
    wrap.addEventListener("click", e => { if (e.target === wrap) closeDialog(); });
    document.body.appendChild(wrap);
    const first = wrap.querySelector("input,textarea");
    if (first) first.focus();
    return wrap;
  }
  function closeDialog() {
    const w = $("#formal-dialog-wrap");
    if (w) w.remove();
  }
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeDialog(); });
  function openUnlock(note) {
    const conf = licState && licState.config;
    const wrap = dialog(`
      <h2>激活典籍授权</h2>
      <p class="hint">${esc(note || "粘贴激活码，一次解锁全部 66 部典籍。激活码由发行方私下提供，与安装包分开发送。")}</p>
      <label class="setting">激活码
        <textarea id="formal-code" rows="4" spellcheck="false" autocomplete="off"
          placeholder="MW41 …（完整粘贴）" aria-label="激活码"></textarea>
      </label>
      <div class="error" id="formal-code-error" aria-live="polite"></div>
      <div class="row">
        <button class="primary" id="formal-code-submit">激活并解锁</button>
        <button class="ghost" id="formal-code-cancel">先看目录</button>
      </div>
      ${conf && conf.plansText ? `<p class="hint">${esc(conf.plansText)}</p>` : ""}
      <p class="hint">套餐：24 小时免费试用 / 周卡 / 月卡 / 年卡 / 永久卡，时长从激活时刻起算。旧发行密码已停用。</p>`);
    const err = wrap.querySelector("#formal-code-error");
    wrap.querySelector("#formal-code-cancel").addEventListener("click", closeDialog);
    wrap.querySelector("#formal-code-submit").addEventListener("click", async e => {
      const btn = e.currentTarget, code = wrap.querySelector("#formal-code").value;
      if (!code.trim()) { err.textContent = "先粘贴激活码。"; return; }
      btn.disabled = true; btn.textContent = "验证中…"; err.textContent = "";
      try {
        await ready;
        const r = await activateWithCode(code);
        closeDialog(); armAutoLock(); renderAuthState();
        if (typeof renderLibrary === "function") renderLibrary();
        if (typeof toast === "function")
          toast("激活成功：" + planName(r.plan) + "，66 部典籍全部开放");
      } catch (ex) {
        err.textContent = /[\u4e00-\u9fff]/.test(ex.message || "") ? ex.message : "激活失败，请检查激活码是否完整粘贴。";
        btn.disabled = false; btn.textContent = "激活并解锁";
      }
    });
  }
  const LEGAL = {
    privacy: ["隐私政策", [
      "莫问小馆无账号系统、无开发者服务器，不收集手机号、邮箱与设备标识，不做广告画像。",
      "命盘档案、笔记、收藏、研究项目、报告与设置保存在本机；备份文件由你自行保管与迁移。",
      "AI 研究联网时，你选择发送的内容（问题、所选命盘摘要、典籍证据片段等）会发送到你自填密钥的 AI 服务商与问灵枢；发送范围开关默认不发送姓名与出生地点，可逐项调整。服务商的数据处理以其政策为准。",
      "API 密钥只存本机（安卓经系统 Keystore 加密；网页版经本机不可导出密钥加密），不进安装包、不上传开发者。",
      "典籍正文与全文索引以 AES-256-GCM 加密随包发行，激活解锁后仅在本机内存按需解密。应用会联网读取发行方签名的公开配置（公告、版本、撤销名单），不上传个人数据。",
      "权限仅网络与网络状态（安卓版）。删除应用或清除数据即删除本机资料，请先导出备份。"
    ]],
    terms: ["用户协议", [
      "本应用为传统文化学习与命理研究工具，排盘与 AI 分析不构成医疗、法律、投资、婚姻等现实决策依据。",
      "历法计算含近似：节气与朔为分钟级近似，1986–1991 年夏令时未自动处理，交节前后出生请人工复核；格局、旺衰、用神不自动定论，须结合判据判断。",
      "AI 回答区分典籍原文、要义与推断；引用以可点开的原文位置为准，查不到会明说。",
      "典籍授权为一人一码激活授权，禁止整库导出、转售与公开分享激活码；少量引用与个人研究笔记在合理范围内使用。",
      "你对自己输入的命盘资料与导出的备份、报告负责保管；分享前请确认接收人。"
    ]],
    license: ["典籍授权说明", [
      "66 部典籍采用签名激活码授权（24 小时免费试用/周卡/月卡/年卡/永久卡，一人一码，时长从激活时刻起算）：激活后解锁全部正文、全文检索、原文引用与 AI 典籍研究；未授权可浏览目录、分类与简介，并可使用排盘与个人档案。4.0 旧统一发行密码已于 4.1.1 全部停用。",
      "正文与索引真加密（AES-256-GCM），数据密钥只经签名激活码封装交付，包内无明文正文与任何密码。",
      "诚实边界：签名防伪造与篡改，远程配置可撤销泄露的码；试用/周卡/月卡/年卡离线宽限默认 72 小时（可由远程配置调整），超期需联网验证，永久卡不因配置不可用被锁。同一码在另一台设备首次激活会重新起算时长，无服务器时不能绝对防转借与逆向，本应用不宣传绝对无法破解。撤销与到期只锁典籍，不删个人数据。",
      "换手机或重装后重新输入激活码即可恢复授权；清除应用数据会删除本机授权记录与个人资料，请先备份。激活码丢失请联系发行方凭记账编号处理。",
      "加密不代替版权授权；典籍合法使用权由发行方确认。"
    ]]
  };
  function openLegal(key) {
    const [title, lines] = LEGAL[key];
    const wrap = dialog(`<h2>${esc(title)}</h2>` +
      lines.map(t => `<p class="legal-p">${esc(t)}</p>`).join("") +
      `<div class="row"><button class="primary" id="formal-legal-close">知道了</button></div>`);
    wrap.querySelector("#formal-legal-close").addEventListener("click", closeDialog);
  }
  function openOnboarding() {
    const wrap = dialog(`
      <h2>欢迎来到莫问小馆</h2>
      <p class="legal-p">专业命理研究与传统典籍阅读：66 部典籍、专业排盘、AI 双库在线研究、个人研究档案。</p>
      <p class="legal-p"><b>第一步</b>：点首页横幅或顶栏「解锁典籍」粘贴激活码解锁全部典籍（24 小时免费试用/周卡/月卡/年卡/永久卡，由发行方私下提供，时长从激活起算）。未激活也能先看目录、排盘；旧发行密码已停用。</p>
      <p class="legal-p"><b>第二步</b>：在「排盘」输入出生信息或手动四柱；多方案对照与档案都在那里。</p>
      <p class="legal-p"><b>第三步</b>：在「我的」填你自己的 AI 密钥（可选问灵枢），到「研究」联网问命，回答带典籍出处。</p>
      <p class="legal-p">无账号、无云同步，资料保存在本机，记得在「我的」导出备份。普通/专业模式可在「我的」切换。</p>
      <div class="row"><button class="primary" id="formal-onboard-done">开始使用</button>
      <button class="ghost" id="formal-onboard-unlock">先解锁典籍</button></div>`);
    const done = () => { settings.onboarded = true; saveSettings(); closeDialog(); };
    wrap.querySelector("#formal-onboard-done").addEventListener("click", done);
    wrap.querySelector("#formal-onboard-unlock").addEventListener("click", () => { done(); openUnlock(); });
  }
  function openAbout() {
    const conf = licState && licState.config;
    const wrap = dialog(`
      <h2>关于莫问小馆</h2>
      <p class="legal-p">莫问小馆 ${esc(LICENSE.APP_VERSION)} · 传统文化学习与命理研究工具</p>
      <p class="legal-p">66 部典籍阅读与检索、专业四柱排盘、AI 辅助研究（自填密钥）、个人研究档案。无账号、无云同步，资料保存在本机。</p>
      <p class="legal-p"><b>4.5.0 更新</b>：典籍换新六十六篇（新增《八字应期推断总典》《八字综合实战断命总典》）、AI 认知体系升级（五层区分/直断/多流派对照/反证/把握等级）、「藏书阁」界面与按键布局全面优化、悬浮胶囊底栏、键盘避让。覆盖升级保留数据、激活与密钥。</p>
      ${conf && conf.changelog ? `<p class="legal-p"><b>最新公告日志</b>：${esc(conf.changelog)}</p>` : ""}
      <p class="legal-p">免责：排盘与 AI 分析供传统文化学习研究，不构成医疗、法律、投资、婚姻等现实决策依据；历法含分钟级近似，交节前后请人工复核。</p>
      <div class="row"><button class="primary" id="formal-about-close">知道了</button></div>`);
    wrap.querySelector("#formal-about-close").addEventListener("click", closeDialog);
  }
  function openFeedback() {
    const text = "莫问小馆反馈\n版本：" + LICENSE.APP_VERSION +
      "\n设备：（请填写手机型号/系统）\n问题：（请描述卡在哪一步，最好附截图）\n";
    const wrap = dialog(`
      <h2>反馈与售后</h2>
      <p class="hint">复制下面的反馈模板，连同截图发给发行方（卖你激活码的人）。激活、续期、换机迁移也走同一渠道，报上授权编号后四位更快。</p>
      <textarea id="formal-feedback-text" rows="6" readonly aria-label="反馈模板">${esc(text)}</textarea>
      <div class="row"><button class="primary" id="formal-feedback-copy">复制反馈模板</button>
      <button class="ghost" id="formal-feedback-close">关闭</button></div>`);
    wrap.querySelector("#formal-feedback-copy").addEventListener("click", async () => {
      const ta = wrap.querySelector("#formal-feedback-text");
      ta.select();
      let copied = false;
      try { await navigator.clipboard.writeText(ta.value); copied = true; }
      catch (e) { copied = document.execCommand("copy"); }
      if (typeof toast === "function")
        toast(copied ? "反馈模板已复制" : "复制失败，请长按选中文本复制");
    });
    wrap.querySelector("#formal-feedback-close").addEventListener("click", closeDialog);
  }
  let checkingUpdate = false;
  async function checkUpdate() {
    if (checkingUpdate) return;
    checkingUpdate = true;
    try {
    if (typeof toast === "function") toast("正在检查更新…");
    const ok = await fetchRemoteConfig();
    const conf = licState && licState.config;
    if (!ok) {
      if (typeof toast === "function") toast("暂时连不上更新服务，稍后再试（不代表已是最新）");
      return;
    }
    if (conf && conf.minVersion
        && LICENSE.cmpVersion(conf.minVersion, LICENSE.APP_VERSION) > 0) {
      if (typeof toast === "function")
        toast("当前版本过低，请更新到 " + conf.minVersion + " 后继续使用典籍授权");
      renderRemoteBanner(); return;
    }
    renderRemoteBanner();
    if (conf && conf.latest && LICENSE.cmpVersion(conf.latest, LICENSE.APP_VERSION) > 0) {
      if (typeof toast === "function") toast("有新版本 " + conf.latest + "，见首页提示");
    } else if (typeof toast === "function") toast("已是最新版本 " + LICENSE.APP_VERSION);
    } finally { checkingUpdate = false; }
  }
  function renderAuthState() {
    const unlocked = isUnlocked();
    const restorable = !unlocked && licReady && hasRestorableLic();
    const btn = $("#formal-auth-btn");
    if (btn) {
      btn.textContent = unlocked ? "已解锁"
        : !licReady ? "恢复中…"
        : restorable ? "已锁定·恢复" : "解锁典籍";
      btn.title = unlocked ? "典籍已解锁（再点两次锁定）"
        : restorable ? "典籍已锁定 · 点此恢复" : "解锁典籍";
      btn.setAttribute("aria-pressed", unlocked ? "true" : "false");
    }
    const banner = $("#formal-auth-banner");
    if (banner) banner.innerHTML = unlocked
      ? `<span>${esc(licStatusText())}</span><button class="ghost" id="formal-lock-now">立即锁定</button>`
      : !licReady
        ? `<span>正在恢复本机授权…</span>`
        : restorable
          ? `<span>${esc(licStatusText())}（已自动锁定，恢复不用重输激活码）</span><button class="primary" id="formal-unlock-now">恢复解锁</button>`
          : `<span>${esc(licStatusText())}</span><button class="primary" id="formal-unlock-now">输入激活码</button>`;
    const lockBtn = $("#formal-lock-now");
    if (lockBtn) lockBtn.addEventListener("click", () => lock("典籍已锁定"));
    const unlockBtn = $("#formal-unlock-now");
    if (unlockBtn) unlockBtn.addEventListener("click", async () => {
      if (!await restoreUnlock()) openUnlock();
    });
    const status = $("#formal-auth-status");
    if (status) status.textContent = licStatusText() +
      (unlocked ? " 阅读、全文检索、原文引用、AI 典籍研究全部开放。" : "");
    document.documentElement.dataset.vault = unlocked ? "unlocked" : "locked";
    document.documentElement.dataset.mode = settings.mode;
  }
  function inject() {
    const topbar = $("#topbar");
    if (topbar && !$("#formal-auth-btn")) {
      const btn = document.createElement("button");
      btn.id = "formal-auth-btn"; btn.className = "ghost formal-auth-btn";
      btn.addEventListener("click", async () => {
        if (isUnlocked()) {
          if (btn.dataset.armLock !== "1") {
            btn.dataset.armLock = "1";
            if (typeof toast === "function") toast("典籍已解锁，再点一次顶栏按钮才锁定");
            setTimeout(() => { btn.dataset.armLock = ""; }, 3000);
            return;
          }
          btn.dataset.armLock = "";
          lock("典籍已锁定，点顶栏即可恢复，不用重输激活码");
        }
        else if (!await restoreUnlock()) openUnlock();
      });
      topbar.appendChild(btn);
    }
    const library = $("#view-library");
    if (library && !$("#formal-auth-banner")) {
      const banner = document.createElement("div");
      banner.id = "formal-auth-banner"; banner.className = "card formal-banner";
      banner.setAttribute("aria-live", "polite");
      library.insertBefore(banner, library.children[1] || null);
    }
    const mine = $("#view-mine");
    if (mine && !$("#formal-settings-card")) {
      const card = document.createElement("div");
      card.className = "card"; card.id = "formal-settings-card";
      card.innerHTML = `
        <h2>典籍授权与模式</h2>
        <p class="hint" id="formal-auth-status" aria-live="polite"></p>
        <div class="row">
          <button class="primary" id="formal-unlock-btn">激活 / 解锁典籍</button>
          <button class="ghost" id="formal-lock-btn">主动锁定</button>
        </div>
        <label class="setting">无操作自动锁定
          <select id="formal-autolock">
            <option value="5">5 分钟</option><option value="15">15 分钟</option>
            <option value="30">30 分钟</option><option value="0">不自动锁定</option>
          </select></label>
        <label class="setting">使用模式
          <select id="formal-mode">
            <option value="normal">普通模式（简洁解释与新手引导）</option>
            <option value="pro">专业模式（完整结构与研究工具）</option>
          </select></label>
        <p class="hint">普通模式收起深层研究工具入口；专业模式全开。排盘结果与典籍内容两种模式一致。</p>
        <div class="row">
          <button class="ghost" id="formal-onboard-btn">新手引导</button>
          <button class="ghost" id="formal-about-btn">关于与更新日志</button>
          <button class="ghost" id="formal-update-btn">检查更新</button>
          <button class="ghost" id="formal-feedback-btn">反馈与售后</button>
          <button class="ghost" data-legal="privacy">隐私政策</button>
          <button class="ghost" data-legal="terms">用户协议</button>
          <button class="ghost" data-legal="license">授权说明</button>
        </div>`;
      mine.insertBefore(card, mine.firstChild);
      card.querySelector("#formal-unlock-btn").addEventListener("click", async () => {
        if (!await restoreUnlock()) openUnlock();
      });
      card.querySelector("#formal-lock-btn").addEventListener("click", () => lock("典籍已锁定"));
      const auto = card.querySelector("#formal-autolock");
      auto.value = String(settings.autoLockMin);
      auto.addEventListener("change", () => {
        settings.autoLockMin = Number(auto.value); saveSettings(); armAutoLock();
      });
      const mode = card.querySelector("#formal-mode");
      mode.value = settings.mode;
      mode.addEventListener("change", () => {
        settings.mode = mode.value; saveSettings(); renderAuthState();
        if (typeof toast === "function")
          toast(settings.mode === "pro" ? "已切专业模式" : "已切普通模式");
      });
      card.querySelector("#formal-onboard-btn").addEventListener("click", openOnboarding);
      card.querySelector("#formal-about-btn").addEventListener("click", openAbout);
      card.querySelector("#formal-update-btn").addEventListener("click", checkUpdate);
      card.querySelector("#formal-feedback-btn").addEventListener("click", openFeedback);
      card.querySelectorAll("[data-legal]").forEach(b =>
        b.addEventListener("click", () => openLegal(b.dataset.legal)));
    }
    renderAuthState();
  }
  document.addEventListener("DOMContentLoaded", () => {
    inject();
    initVault().then(async () => {
      try {
        const raw = await sealedLoad();
        if (raw) licState = JSON.parse(raw);
      } catch (e) { licState = null; }
      if (licState && licState.record) {
        try {
          if (await applyLicUnlock()) {
            armAutoLock();
            if (typeof renderLibrary === "function") renderLibrary();
          }
        } catch (e) { /* 记录损坏则保持锁定，不删数据 */ }
        persistLic();
      }
      licReady = true;
      renderAuthState(); renderRemoteBanner();
      readyResolve(true);
      fetchRemoteConfig();
    }).catch(e => {
      licReady = true;
      renderAuthState();
      const s = $("#formal-auth-status");
      if (s) s.textContent = "授权数据加载失败，请重启应用再试；个人数据未受影响。";
      readyResolve(false);
    });
    webLoadSecrets();
    if (!settings.onboarded) {
      const tryOnboard = () => {
        if (!licReady || document.querySelector("#formal-dialog-wrap"))
          return setTimeout(tryOnboard, 800);
        openOnboarding();
      };
      setTimeout(tryOnboard, 600);
    }
    setInterval(() => {
      if (licState && licState.record) {
        const before = licState.maxSeen || 0;
        licState.maxSeen = Math.max(before, nowSec());
        if (licState.maxSeen - before >= 60) persistLic();
      }
    }, 60000);
    if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
  });
  return { ready, guard, lock, isUnlocked, openUnlock, restoreUnlock, fetchRemoteConfig,
           licStatusText, settings: () => settings,
           webSaveSecret, webHasSecret, webClearSecret, webNetPost, renderAuthState };
})();
if (typeof window !== "undefined") window.FORMAL = FORMAL;
