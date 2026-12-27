"use strict";
/* 莫问小馆 4.0 正式版：典籍授权 UI、新手引导、普通/专业模式、法务文案、
   PWA 密钥与联网回退。授权判断只认 VAULT 解密成功，不做界面模拟。 */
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

  /* ---------- 密文字节读取：安卓原生桥白名单 / PWA fetch ---------- */
  async function fetchBytes(path) {
    const bridge = window.AndroidBridge;
    if (bridge && bridge.readVaultAssetBase64) {
      const b64 = bridge.readVaultAssetBase64(path);
      if (!b64) throw new Error("典籍授权数据读取失败");
      return VAULT._unb64(b64);
    }
    if (path === "vault/index.enc") {
      let text = "";
      for (let i = 1; i <= 4; i++) {
        const r = await fetch(path + ".b64.part" + i, { cache: "force-cache" });
        if (!r.ok) throw new Error("典籍授权数据读取失败（" + r.status + "）");
        text += await r.text();
      }
      return VAULT._unb64(text.replace(/\s+/g, ""));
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
    readyResolve(true);
  }

  /* ---------- PWA 密钥：不可导出 CryptoKey 加密存本机 ---------- */
  const webSecrets = {}; // 明文仅内存
  function idbKey() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open("mowen-xiaoguan", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("keys");
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction("keys", "readwrite");
        const store = tx.objectStore("keys");
        const get = store.get("device-key");
        get.onsuccess = async () => {
          if (get.result) return resolve(get.result);
          const key = await crypto.subtle.generateKey(
            { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
          store.put(key, "device-key");
          tx.oncomplete = () => resolve(key);
          tx.onerror = () => reject(tx.error);
        };
        get.onerror = () => reject(get.error);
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
  async function webNetPost(url, headers, bodyObj, secretSlot) {
    if (!/^https:\/\//.test(url))
      return { ok: false, status: 0, headers: {}, body: "", error: "服务地址必须为 https", errorKind: "other" };
    const h = { "Content-Type": "application/json", ...(headers || {}) };
    if (secretSlot && webSecrets[secretSlot]) h.Authorization = "Bearer " + webSecrets[secretSlot];
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 135000);
      const res = await fetch(url, { method: "POST", headers: h,
        body: JSON.stringify(bodyObj), signal: ctrl.signal });
      clearTimeout(timer);
      const outHeaders = {};
      res.headers.forEach((v, k) => { outHeaders[k.toLowerCase()] = v; });
      return { ok: res.ok, status: res.status, headers: outHeaders,
        body: await res.text(), error: "", errorKind: "" };
    } catch (e) {
      return { ok: false, status: 0, headers: {}, body: "",
        error: navigator.onLine ? "网络请求失败（可能是服务商跨域限制），问题已保存可重试"
                                 : "现在没有网络，问题已保存，连上网可重新作答",
        errorKind: navigator.onLine ? "other" : "offline" };
    }
  }

  /* ---------- 授权状态与锁定 ---------- */
  function isUnlocked() { return VAULT.isUnlocked(); }
  function guard(action) {
    if (isUnlocked()) return true;
    openUnlock("「" + action + "」需要先解锁典籍授权。未授权可浏览目录与简介、排盘和管理个人档案。");
    return false;
  }
  function lock(reason) {
    VAULT.lock();
    clearTimeout(lockTimer);
    // 清理明文驻留：阅读器、检索/查典结果、AI 对话引用区、搜索缓存
    if (typeof window.__formalClearPlaintext === "function") window.__formalClearPlaintext();
    ["#reader-body", "#search-results", "#ask-results", "#toc"].forEach(sel => {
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
    else if (isUnlocked() && hiddenAt && Date.now() - hiddenAt > 60000)
      lock("离开期间已自动锁定典籍");
  });

  /* ---------- 通用弹窗 ---------- */
  function dialog(html) {
    closeDialog();
    const wrap = document.createElement("div");
    wrap.id = "formal-dialog-wrap";
    wrap.innerHTML = `<div class="formal-dialog" role="dialog" aria-modal="true">${html}</div>`;
    wrap.addEventListener("click", e => { if (e.target === wrap) closeDialog(); });
    document.body.appendChild(wrap);
    const first = wrap.querySelector("input,button");
    if (first) first.focus();
    return wrap;
  }
  function closeDialog() {
    const w = $("#formal-dialog-wrap");
    if (w) w.remove();
  }
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeDialog(); });

  function openUnlock(note) {
    const wrap = dialog(`
      <h2>解锁典籍授权</h2>
      <p class="hint">${esc(note || "输入统一授权密码，一次解锁全部 65 部典籍。密码由发行方私下提供，本应用不保存密码。")}</p>
      <label class="setting">授权密码
        <span class="pw-row"><input id="formal-pw" type="password" autocomplete="current-password"
          placeholder="输入授权密码…" aria-label="授权密码">
        <button type="button" class="ghost" id="formal-pw-toggle" aria-label="显示或隐藏密码">显示</button></span>
      </label>
      <div class="error" id="formal-pw-error" aria-live="polite"></div>
      <div class="row">
        <button class="primary" id="formal-pw-submit">解锁全部典籍</button>
        <button class="ghost" id="formal-pw-cancel">先看目录</button>
      </div>
      <p class="hint">忘记密码无法在应用内找回，请联系发行方。离线统一密码提高访问门槛，但不能实现远程撤销，详见授权说明。</p>`);
    const input = wrap.querySelector("#formal-pw");
    wrap.querySelector("#formal-pw-toggle").addEventListener("click", e => {
      input.type = input.type === "password" ? "text" : "password";
      e.currentTarget.textContent = input.type === "password" ? "显示" : "隐藏";
    });
    wrap.querySelector("#formal-pw-cancel").addEventListener("click", closeDialog);
    const submit = async () => {
      const btn = wrap.querySelector("#formal-pw-submit");
      const err = wrap.querySelector("#formal-pw-error");
      if (!input.value) { err.textContent = "先输入授权密码。"; return; }
      btn.disabled = true; btn.textContent = "验证中…"; err.textContent = "";
      try {
        await ready;
        await VAULT.unlock(input.value);
        input.value = "";
        closeDialog();
        armAutoLock();
        renderAuthState();
        if (typeof renderLibrary === "function") renderLibrary();
        if (typeof toast === "function") toast("典籍已解锁，65 部全部开放");
      } catch (e) {
        err.textContent = e.message;
        btn.disabled = false; btn.textContent = "解锁全部典籍";
        input.select();
      }
    };
    wrap.querySelector("#formal-pw-submit").addEventListener("click", submit);
    input.addEventListener("keydown", e => { if (e.key === "Enter") submit(); });
  }

  function openChangePassword() {
    const wrap = dialog(`
      <h2>更换本机授权密码</h2>
      <p class="hint">验证原密码后重新封装典籍密钥，仅本机生效，不改变发行密码；失败自动回滚。清除应用数据后恢复为发行密码。</p>
      <label class="setting">原授权密码<input id="formal-old-pw" type="password" autocomplete="current-password"></label>
      <label class="setting">新密码（至少 8 位）<input id="formal-new-pw" type="password" autocomplete="new-password"></label>
      <label class="setting">确认新密码<input id="formal-new-pw2" type="password" autocomplete="new-password"></label>
      <div class="error" id="formal-change-error" aria-live="polite"></div>
      <div class="row"><button class="primary" id="formal-change-submit">确认更换</button>
      <button class="ghost" id="formal-change-cancel">取消</button></div>`);
    wrap.querySelector("#formal-change-cancel").addEventListener("click", closeDialog);
    wrap.querySelector("#formal-change-submit").addEventListener("click", async () => {
      const err = wrap.querySelector("#formal-change-error");
      const oldPw = wrap.querySelector("#formal-old-pw").value;
      const newPw = wrap.querySelector("#formal-new-pw").value;
      const newPw2 = wrap.querySelector("#formal-new-pw2").value;
      if (newPw !== newPw2) { err.textContent = "两次新密码不一致。"; return; }
      try {
        await VAULT.changePassword(oldPw, newPw);
        closeDialog(); armAutoLock(); renderAuthState();
        if (typeof toast === "function") toast("本机授权密码已更换，典籍保持解锁");
      } catch (e) { err.textContent = e.message; }
    });
  }

  const LEGAL = {
    privacy: ["隐私政策", [
      "莫问小馆无账号系统、无开发者服务器，不收集手机号、邮箱与设备标识，不做广告画像。",
      "命盘档案、笔记、收藏、研究项目、报告与设置保存在本机；备份文件由你自行保管与迁移。",
      "AI 研究联网时，你选择发送的内容（问题、所选命盘摘要、典籍证据片段等）会发送到你自填密钥的 AI 服务商与问灵枢；发送范围开关默认不发送姓名与出生地点，可逐项调整。服务商的数据处理以其政策为准。",
      "API 密钥只存本机（安卓经系统 Keystore 加密；网页版经本机不可导出密钥加密），不进安装包、不上传开发者。",
      "典籍正文与全文索引以 AES-256-GCM 加密随包发行，解锁后仅在本机内存按需解密。",
      "权限仅网络与网络状态（安卓版）。删除应用或清除数据即删除本机资料，请先导出备份。"
    ]],
    terms: ["用户协议", [
      "本应用为传统文化学习与命理研究工具，排盘与 AI 分析不构成医疗、法律、投资、婚姻等现实决策依据。",
      "历法计算含近似：节气与朔为分钟级近似，1986–1991 年夏令时未自动处理，交节前后出生请人工复核；格局、旺衰、用神不自动定论，须结合判据判断。",
      "AI 回答区分典籍原文、要义与推断；引用以可点开的原文位置为准，查不到会明说。",
      "典籍授权为统一密码授权，禁止整库导出与转售；少量引用与个人研究笔记在合理范围内使用。",
      "你对自己输入的命盘资料与导出的备份、报告负责保管；分享前请确认接收人。"
    ]],
    license: ["典籍授权说明", [
      "65 部典籍采用统一密码授权：一次输入正确密码解锁全部正文、全文检索、原文引用与 AI 典籍研究；未授权可浏览目录、分类与简介，并可使用排盘与个人档案。",
      "正文与索引真加密（AES-256-GCM，密码经 PBKDF2-HMAC-SHA256 600,000 次派生封装数据密钥），包内无明文正文与明文密码。",
      "诚实边界：离线统一密码能提高访问门槛，但无服务器时不能实现远程撤销、单用户授权管理与绝对防复制；客户端仍可能被专业人员逆向分析。本应用不宣传绝对无法破解。",
      "本机改密只改变这台设备的解锁密码；清除应用数据后恢复发行密码。忘记密码应用内无法找回。",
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
      <p class="legal-p">专业命理研究与传统典籍阅读：65 部典籍、专业排盘、AI 双库在线研究、个人研究档案。</p>
      <p class="legal-p"><b>第一步</b>：在「典籍」输入统一授权密码解锁全部典籍（密码由发行方私下提供）。未解锁也能先看目录、排盘。</p>
      <p class="legal-p"><b>第二步</b>：在「排盘」输入出生信息或手动四柱；多方案对照与档案都在那里。</p>
      <p class="legal-p"><b>第三步</b>：在「我的」填你自己的 AI 密钥（可选问灵枢），到「研究」联网问命，回答带典籍出处。</p>
      <p class="legal-p">无账号、无云同步，资料保存在本机，记得在「我的」导出备份。普通/专业模式可在「我的」切换。</p>
      <div class="row"><button class="primary" id="formal-onboard-done">开始使用</button>
      <button class="ghost" id="formal-onboard-unlock">先解锁典籍</button></div>`);
    const done = () => { settings.onboarded = true; saveSettings(); closeDialog(); };
    wrap.querySelector("#formal-onboard-done").addEventListener("click", done);
    wrap.querySelector("#formal-onboard-unlock").addEventListener("click", () => { done(); openUnlock(); });
  }

  /* ---------- 注入界面 ---------- */
  function renderAuthState() {
    const unlocked = isUnlocked();
    const btn = $("#formal-auth-btn");
    if (btn) {
      btn.textContent = unlocked ? "典籍已解锁" : "解锁典籍";
      btn.setAttribute("aria-pressed", unlocked ? "true" : "false");
    }
    const banner = $("#formal-auth-banner");
    if (banner) banner.innerHTML = unlocked
      ? `<span>典籍授权已解锁 · 65 部全部开放</span><button class="ghost" id="formal-lock-now">立即锁定</button>`
      : `<span>典籍未授权：可看目录与简介，解锁后阅读、检索与 AI 查典</span><button class="primary" id="formal-unlock-now">输入授权密码</button>`;
    const lockBtn = $("#formal-lock-now");
    if (lockBtn) lockBtn.addEventListener("click", () => lock("典籍已锁定"));
    const unlockBtn = $("#formal-unlock-now");
    if (unlockBtn) unlockBtn.addEventListener("click", () => openUnlock());
    const status = $("#formal-auth-status");
    if (status) status.textContent = unlocked
      ? "已解锁：阅读、全文检索、原文引用、AI 典籍研究全部开放。"
      : "未授权：仅目录、分类与简介可见；正文、索引与引用已加密。";
    document.documentElement.dataset.vault = unlocked ? "unlocked" : "locked";
    document.documentElement.dataset.mode = settings.mode;
  }
  function inject() {
    const topbar = $("#topbar");
    if (topbar && !$("#formal-auth-btn")) {
      const btn = document.createElement("button");
      btn.id = "formal-auth-btn"; btn.className = "ghost formal-auth-btn";
      btn.addEventListener("click", () => isUnlocked() ? lock("典籍已锁定") : openUnlock());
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
          <button class="primary" id="formal-unlock-btn">解锁典籍</button>
          <button class="ghost" id="formal-lock-btn">主动锁定</button>
          <button class="ghost" id="formal-change-btn">更换本机密码</button>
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
          <button class="ghost" data-legal="privacy">隐私政策</button>
          <button class="ghost" data-legal="terms">用户协议</button>
          <button class="ghost" data-legal="license">授权说明</button>
        </div>`;
      mine.insertBefore(card, mine.firstChild);
      card.querySelector("#formal-unlock-btn").addEventListener("click", () => openUnlock());
      card.querySelector("#formal-lock-btn").addEventListener("click", () => lock("典籍已锁定"));
      card.querySelector("#formal-change-btn").addEventListener("click", openChangePassword);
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
      card.querySelectorAll("[data-legal]").forEach(b =>
        b.addEventListener("click", () => openLegal(b.dataset.legal)));
    }
    renderAuthState();
  }

  document.addEventListener("DOMContentLoaded", () => {
    inject();
    initVault().catch(e => {
      const s = $("#formal-auth-status");
      if (s) s.textContent = "授权数据加载失败：" + e.message;
      readyResolve(false);
    });
    webLoadSecrets();
    if (!settings.onboarded) setTimeout(openOnboarding, 600);
    if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
  });

  return { ready, guard, lock, isUnlocked, openUnlock, settings: () => settings,
           webSaveSecret, webHasSecret, webClearSecret, webNetPost, renderAuthState };
})();
if (typeof window !== "undefined") window.FORMAL = FORMAL;
