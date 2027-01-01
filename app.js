"use strict";
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const STEMS = "甲乙丙丁戊己庚辛壬癸";
const BRANCHES = "子丑寅卯辰巳午未申酉戌亥";
const STEM_ELEM = {甲:"木",乙:"木",丙:"火",丁:"火",戊:"土",己:"土",庚:"金",辛:"金",壬:"水",癸:"水"};
const BRANCH_ELEM = {子:"水",丑:"土",寅:"木",卯:"木",辰:"土",巳:"火",午:"火",未:"土",申:"金",酉:"金",戌:"土",亥:"水"};
const GEN = {木:"火",火:"土",土:"金",金:"水",水:"木"};      // 我生
const CTRL = {木:"土",土:"水",水:"火",火:"金",金:"木"};      // 我克
function tenGod(dayStem, otherStem){
  const de = STEM_ELEM[dayStem], oe = STEM_ELEM[otherStem];
  const same = (STEMS.indexOf(dayStem) % 2) === (STEMS.indexOf(otherStem) % 2);
  if (de === oe) return same ? "比肩" : "劫财";
  if (GEN[de] === oe) return same ? "食神" : "伤官";
  if (CTRL[de] === oe) return same ? "偏财" : "正财";
  if (CTRL[oe] === de) return same ? "七杀" : "正官";
  if (GEN[oe] === de) return same ? "偏印" : "正印";
  return "";
}
function validPillar(s){ return typeof s === "string" && s.length === 2 && STEMS.includes(s[0]) && BRANCHES.includes(s[1]) && STEMS.indexOf(s[0]) % 2 === BRANCHES.indexOf(s[1]) % 2; }
function parsePillarsFromText(text){
  const found = [];
  const re = new RegExp("[" + STEMS + "][" + BRANCHES + "]", "g");
  let m;
  while ((m = re.exec(text || "")) && found.length < 4) found.push(m[0]);
  return found;
}
function searchIndex(index, query, limit){
  const q = (query || "").trim();
  if (!q) return [];
  const out = [];
  for (let i = 0; i < index.length; i++){
    const e = index[i];
    const pos = e[2].indexOf(q);
    if (pos >= 0){
      out.push({book: e[0], block: e[1], text: e[2], pos});
      if (out.length >= (limit || 300)) break;
    }
  }
  return out;
}
function askEvidence(index, question, limit){
  const raw = (question || "").trim();
  if (!raw) return [];
  const terms = new Set();
  raw.split(/[\s，。？！、；：,.?!;:「」『』（）()]+/).filter(Boolean).forEach(w => {
    if (w.length >= 2) terms.add(w);
    const cjk = w.replace(/[^\u4e00-\u9fff]/g, "");
    for (let i = 0; i + 2 <= cjk.length; i++) terms.add(cjk.slice(i, i + 2));
    for (let i = 0; i + 3 <= cjk.length; i++) terms.add(cjk.slice(i, i + 3));
  });
  const stop = new Set(["什么","怎么","如何","为什么","是不是","有没有","可以","一个","这个","那个","请问","帮我","看看"]);
  stop.forEach(s => terms.delete(s));
  if (!terms.size) return [];
  const termList = [...terms].sort((a, b) => b.length - a.length).slice(0, 40);
  const scored = [];
  for (let i = 0; i < index.length; i++){
    const e = index[i], text = e[2];
    let score = 0, hits = 0;
    termList.forEach(t => {
      let from = 0, c = 0;
      while (true){ const p = text.indexOf(t, from); if (p < 0) break; c++; from = p + t.length; if (c >= 5) break; }
      if (c){ hits++; score += c * (t.length >= 4 ? 6 : t.length === 3 ? 3 : 1); }
    });
    if (hits >= Math.min(2, terms.size) && score > 0)
      scored.push({book: e[0], block: e[1], text, score: score / Math.log(Math.max(text.length, 40))});
  }
  scored.sort((a, b) => b.score - a.score);
  const seen = new Set(), out = [];
  for (const s of scored){
    const key = s.book + ":" + s.block;
    const textKey = s.text.replace(/\s+/g, "").slice(0, 80);
    if (seen.has(key) || seen.has(textKey)) continue;
    seen.add(key); seen.add(textKey); out.push(s);
    if (out.length >= (limit || 12)) break;
  }
  return out;
}
if (typeof module !== "undefined" && module.exports){
  module.exports = {tenGod, validPillar, parsePillarsFromText, searchIndex, askEvidence, STEM_ELEM, BRANCH_ELEM};
}
if (typeof document !== "undefined"){
const bridge = (typeof window !== "undefined" && window.AndroidBridge) ? window.AndroidBridge : null;
const storeCache = new Map();
const store = {
  get(k, d){
    if (storeCache.has(k)) return storeCache.get(k);
    try {
      let v;
      if (bridge && bridge.getPref){ const raw = bridge.getPref(k); v = raw ? JSON.parse(raw) : d; }
      else { const raw = localStorage.getItem("mw." + k); v = raw === null ? d : JSON.parse(raw); }
      storeCache.set(k, v);
      return v;
    } catch(e){ return d; }
  },
  set(k, v){
    try {
      storeCache.set(k, v);
      if (bridge && bridge.setPref){ bridge.setPref(k, JSON.stringify(v)); return true; }
      localStorage.setItem("mw." + k, JSON.stringify(v));
      return true;
    } catch(e){
      setTimeout(() => toast("保存失败：本机存储空间可能不足，数据未写入"), 0);
      return false;
    }
  },
  remove(k){
    storeCache.delete(k);
    try {
      if (bridge && bridge.setPref) bridge.setPref(k, "");
      else localStorage.removeItem("mw." + k);
    } catch(e){}
  }
};
let toastTimer = null;
function toast(msg){
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
}
const CATALOG = window.CATALOG || [];
let currentView = "library";
let reader = null; // {book, rendered, observer}
function applySettings(){
  const theme = store.get("theme", "light");
  document.documentElement.dataset.theme = theme;
  $("#set-theme").value = theme;
  $("#set-font").value = String(store.get("font", 18));
  $("#set-paper").value = store.get("paper", "xuan");
  document.documentElement.style.setProperty("--reader-size", store.get("font", 18) + "px");
  const rb = $("#reader-body"); if (rb) rb.dataset.paper = store.get("paper", "xuan");
  const meta = $("#meta-theme-color");
  if (meta) meta.setAttribute("content", theme === "dark" ? "#151D19" : "#F7F5EC");
  const tb = $("#btn-theme");
  if (tb) tb.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
  $$("#reader-tools [data-paper]").forEach(b =>
    b.classList.toggle("on", b.dataset.paper === store.get("paper", "xuan")));
}
function showView(name){
  currentView = name;
  $$(".view").forEach(v => v.classList.toggle("active", v.id === "view-" + name));
  $$(".tab").forEach(t => {
    const on = t.dataset.view === name || (name === "reader" && t.dataset.view === "library");
    t.classList.toggle("on", on);
    if (on) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current");
  });
  store.set("lastView", name === "reader" ? "reader" : name);
  if (bridge && bridge.saveLastView) bridge.saveLastView(name);
  window.scrollTo(0, 0);
}
$$(".tab").forEach(t => t.addEventListener("click", () => {
  if (mw4Dirty && window.confirm && !window.confirm("有未保存修改，确定离开吗？")) return;
  mw4Dirty = false;
  showView(t.dataset.view);
  if (typeof renderMw4Home === "function"){ renderMw4Home(); }
}));
$$("[data-goto]").forEach(b => b.addEventListener("click", () => {
  showView(b.dataset.goto);
  if (b.dataset.goto === "search") setTimeout(() => $("#search-input").focus(), 60);
  if (b.dataset.goto === "wenming") setTimeout(() => $("#ask-input").focus(), 60);
}));
$("#btn-theme").addEventListener("click", () => {
  store.set("theme", store.get("theme", "light") === "light" ? "dark" : "light");
  applySettings(); toast(store.get("theme") === "dark" ? "已切夜间墨绿" : "已切象牙浅色");
});
let curCat = store.get("cat", "全部");
const FEATURED_IDS = ["b001", "b002", "b014", "b020", "b028", "b036", "b058", "b061"];
function renderHome(){
  const totalChars = CATALOG.reduce((sum, b) => sum + b.chars, 0);
  const totalTables = CATALOG.reduce((sum, b) => sum + b.tables, 0);
  $("#hero-stats").innerHTML =
    `<span><b>${CATALOG.length}</b>篇典籍</span><span><b>${(totalChars / 10000).toFixed(0)}万</b>字原文</span>` +
    `<span><b>${totalTables.toLocaleString("zh-CN")}</b>张真表格</span>`;
  const now = new Date();
  const dayIdx = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 86400000);
  const daily = CATALOG.length ? CATALOG[dayIdx % CATALOG.length] : null;
  $("#daily-card").innerHTML = daily
    ? `<button class="daily" data-daily="${daily.id}"><span class="daily-tag">今日一典</span>` +
      `<h3>${esc(daily.title)}</h3><span class="meta hint">${esc(daily.cat)} · ${(daily.chars / 10000).toFixed(1)} 万字 · ${daily.tables} 张表 · 点开阅读</span></button>`
    : "";
  const featured = FEATURED_IDS.map(id => CATALOG.find(b => b.id === id)).filter(Boolean);
  $("#featured-row").innerHTML = featured.map(b =>
    `<button class="featured" data-featured="${b.id}"><h3>${esc(b.title)}</h3>` +
    `<span class="meta hint">${esc(b.cat)} · ${(b.chars / 10000).toFixed(1)} 万字 · ${b.tables} 张表</span></button>`).join("");
  $$("#daily-card [data-daily], #featured-row [data-featured]").forEach(el =>
    el.addEventListener("click", () => openBook(el.dataset.daily || el.dataset.featured, 0)));
}
function renderLibrary(){
  renderHome();
  const cats = ["全部", ...new Set(CATALOG.map(b => b.cat))];
  $("#cat-chips").innerHTML = cats.map(c =>
    `<button class="chip${c === curCat ? " on" : ""}" data-cat="${esc(c)}" role="tab" aria-selected="${c === curCat}">${esc(c)}</button>`).join("");
  $$("#cat-chips .chip").forEach(ch => ch.addEventListener("click", () => {
    curCat = ch.dataset.cat; store.set("cat", curCat); renderLibrary();
  }));
  const prog = store.get("progress", null);
  const cc = $("#continue-card");
  if (prog && CATALOG.find(b => b.id === prog.bookId)){
    const b = CATALOG.find(x => x.id === prog.bookId);
    cc.innerHTML = `<button class="continue" id="btn-continue"><b>接着读</b> · ${esc(b.title)}<br><span class="hint">上次读到约 ${Math.round((prog.ratio || 0) * 100)}%，点开续上</span></button>`;
    $("#btn-continue").addEventListener("click", () => openBook(b.id, prog.block || 0));
  } else cc.innerHTML = `<div class="empty-state">还没有阅读记录，从下方精选或全部典籍里挑一篇开始读，进度会自动记住。</div>`;
  const list = CATALOG.filter(b => curCat === "全部" || b.cat === curCat);
  $("#book-count").textContent = curCat === "全部" ? `共 ${list.length} 篇` : `${curCat} · ${list.length} 篇`;
  const userBooks = store.get("userBooks", []);
  const spaceIdOf = window.BACKUP ? window.BACKUP.bookMaps(CATALOG).apkToSpace : new Map();
  const markOf = b => {
    const sb = spaceIdOf.get(b.id);
    const u = sb && userBooks.find(x => x.bookId === sb.id);
    if (!u) return "";
    return (u.favorite ? " · ★收藏" : "") + (u.note ? " · 有笔记" : "");
  };
  $("#book-list").innerHTML = list.map(b =>
    `<button class="book" data-id="${b.id}" aria-label="阅读《${esc(b.title)}》"><span class="spine" aria-hidden="true"></span><span>
      <h3>${esc(b.title)}</h3>
      <span class="meta">${esc(b.cat)} · ${(b.chars / 10000).toFixed(1)} 万字 · ${b.tables} 张表${markOf(b)}</span><span class="intro">${esc(b.intro || "")}</span>
    </span></button>`).join("") || `<p class="hint">这一类暂时没有典籍。</p>`;
  $$("#book-list .book").forEach(el => el.addEventListener("click", () => openBook(el.dataset.id, 0)));
}
const bookCache = new Map();
async function loadBook(id){
  if (bookCache.has(id)) return bookCache.get(id);
  await FORMAL.ready;
  const text = await VAULT.decryptResource("book:" + id, "vault/books/" + id + ".enc");
  const book = JSON.parse(text);
  if (bookCache.size >= 3) bookCache.delete(bookCache.keys().next().value);
  bookCache.set(id, book);
  return book;
}
function blockHtml(blk, idx, bookId){
  const isFav = reader && reader.favSet ? reader.favSet.has(idx)
    : store.get("favs", []).some(f => f.bookId === bookId && f.block === idx);
  const favBtn = `<button class="fav${isFav ? " on" : ""}" data-fav="${idx}" aria-label="${isFav ? "取消收藏" : "收藏"}这一段">${isFav ? "★" : "☆"}</button>`
    + `<button class="fav excerpt-btn" data-excerpt-block="${idx}" aria-label="把这一段加入研究专题" title="加入专题">＋</button>`
    + `<button class="fav basket-btn" data-basket-block="${idx}" aria-label="把这一段加入引用篮" title="加入引用篮">篮</button>`;
  if (blk.t === "h"){
    const tag = blk.l <= 1 ? "h2" : blk.l === 2 ? "h3" : "h4";
    return `<div class="blk" id="blk-${idx}">${favBtn}<${tag}>${esc(blk.x)}</${tag}></div>`;
  }
  if (blk.t === "li") return `<div class="blk" id="blk-${idx}">${favBtn}<li>${esc(blk.x)}</li></div>`;
  if (blk.t === "tbl"){
    const rows = blk.rows.map(r => "<tr>" + r.filter(c => !c.hide).map(c =>
      `<td${c.cs > 1 ? ` colspan="${c.cs}"` : ""}${c.rs > 1 ? ` rowspan="${c.rs}"` : ""}>${esc(c.x).replace(/\n/g, "<br>")}</td>`).join("") + "</tr>").join("");
    return `<div class="blk" id="blk-${idx}">${favBtn}<div class="tbl-wrap"><table>${rows}</table></div></div>`;
  }
  return `<div class="blk" id="blk-${idx}">${favBtn}<p>${esc(blk.x)}</p></div>`;
}
let openBookSeq = 0;
async function openBook(id, targetBlock){
  if (!FORMAL.guard("阅读典籍正文")) return;
  const seq = ++openBookSeq;
  targetBlock = Math.max(0, Math.floor(Number(targetBlock) || 0));
  try {
    const book = await loadBook(id);
    if (seq !== openBookSeq) return;
    targetBlock = Math.min(targetBlock, Math.max(0, book.blocks.length - 1));
    reader = {book, rendered: 0,
      favSet: new Set(store.get("favs", []).filter(f => f.bookId === id).map(f => f.block))};
    $("#reader-title").textContent = book.title;
    $("#toc").hidden = true;
    $("#toc").innerHTML = ""; reader.tocRendered = false;
    const body = $("#reader-body");
    body.dataset.paper = store.get("paper", "xuan");
    body.innerHTML = "";
    showView("reader");
    renderMore(Math.max(targetBlock + 40, 140));
    if (targetBlock > 0) setTimeout(() => gotoBlock(targetBlock, true), 60);
    $("#reader-foot").textContent = `${book.cat} · 共 ${book.blocks.length} 段 · 点 ☆ 收藏段落`;
  } catch(e){ toast(AI.friendlyError(e)); }
}
function renderMore(upto){
  if (!reader) return;
  const body = $("#reader-body");
  const end = Math.min(upto, reader.book.blocks.length);
  let html = "";
  for (let i = reader.rendered; i < end; i++) html += blockHtml(reader.book.blocks[i], i, reader.book.id);
  if (html){
    const tmp = document.createElement("div"); tmp.innerHTML = html;
    while (tmp.firstChild) body.appendChild(tmp.firstChild);
  }
  reader.rendered = end;
  let sentinel = $("#reader-sentinel");
  if (sentinel) sentinel.remove();
  if (end < reader.book.blocks.length){
    sentinel = document.createElement("div"); sentinel.id = "reader-sentinel";
    sentinel.innerHTML = `<p class="hint" style="text-align:center">继续往下读…</p>`;
    body.appendChild(sentinel);
    if (reader.observer) reader.observer.disconnect();
    reader.observer = new IntersectionObserver(es => {
      if (es.some(e => e.isIntersecting)) renderMore(reader.rendered + 140);
    }, {rootMargin: "600px"});
    reader.observer.observe(sentinel);
  }
}
function gotoBlock(idx, flash){
  if (!reader) return;
  if (idx >= reader.rendered) renderMore(idx + 60);
  const el = document.getElementById("blk-" + idx);
  if (el){
    el.scrollIntoView({block: "start"});
    if (flash !== false){ el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1600); }
  }
}
function bindExcerptBlocks(root){
  root.querySelectorAll("[data-excerpt-block]").forEach(btn => {
    if (btn.dataset.bound) return; btn.dataset.bound = "1";
    btn.addEventListener("click", ev => {
      ev.stopPropagation();
      const idx = +btn.dataset.excerptBlock, book = reader.book, blk = book.blocks[idx];
      const text = blk.t === "tbl"
        ? blk.rows.map(r => r.map(c => c.x).join(" ")).join(" ").slice(0, 400)
        : String(blk.x || "").slice(0, 400);
      addExcerptToFirstTopic({evidence_id: RESEARCH.evidenceId(book.id, idx),
        book_id: book.id, block_id: idx, title: book.title, cat: book.cat,
        text, sourceType: "本地典籍"});
    });
  });
}
function bindBasketBlocks(root){
  root.querySelectorAll("[data-basket-block]").forEach(btn => {
    if (btn.dataset.bound) return; btn.dataset.bound = "1";
    btn.addEventListener("click", ev => {
      ev.stopPropagation();
      const idx = +btn.dataset.basketBlock, book = reader.book, blk = book.blocks[idx];
      const text = blk.t === "tbl"
        ? blk.rows.map(r => r.map(c => c.x).join(" ")).join(" ").slice(0, 600)
        : String(blk.x || "").slice(0, 600);
      addToBasket({evidence_id: RESEARCH.evidenceId(book.id, idx),
        book_id: book.id, block_id: idx, title: book.title, cat: book.cat,
        text, sourceType: "本地典籍"});
    });
  });
}
function bindFavs(root){
  root.querySelectorAll("[data-fav]").forEach(btn => {
    if (btn.dataset.bound) return; btn.dataset.bound = "1";
    btn.addEventListener("click", ev => {
      ev.stopPropagation();
      const idx = +btn.dataset.fav, book = reader.book, blk = book.blocks[idx];
      let favs = store.get("favs", []);
      const at = favs.findIndex(f => f.bookId === book.id && f.block === idx);
      if (at >= 0){ favs.splice(at, 1); if (reader.favSet) reader.favSet.delete(idx); btn.textContent = "☆"; btn.classList.remove("on"); toast("已取消收藏"); }
      else {
        const text = blk.t === "tbl" ? blk.rows.map(r => r.map(c => c.x).join(" ")).join(" ").slice(0, 120) : blk.x.slice(0, 120);
        favs.unshift({bookId: book.id, title: book.title, block: idx, text, at: Date.now()}); if (reader.favSet) reader.favSet.add(idx);
        btn.textContent = "★"; btn.classList.add("on"); toast("已收藏这一段");
      }
      store.set("favs", favs); renderFavs();
    });
  });
}
$("#reader-body").addEventListener("click", ev => {
  const fav = ev.target.closest("[data-fav]");
  const ex = ev.target.closest("[data-excerpt-block]");
  const bk = ev.target.closest("[data-basket-block]");
  const root = document.createElement("div");
  if (fav){ root.appendChild(fav.cloneNode(true)); }
  const btn = fav || ex || bk;
  if (!btn || !reader) return;
  ev.stopPropagation();
  const idx = +(btn.dataset.fav ?? btn.dataset.excerptBlock ?? btn.dataset.basketBlock);
  const book = reader.book, blk = book.blocks[idx];
  if (!blk) return;
  if (fav){
    let favs = store.get("favs", []);
    const at = favs.findIndex(f => f.bookId === book.id && f.block === idx);
    if (at >= 0){ favs.splice(at, 1); reader.favSet.delete(idx); btn.textContent = "☆"; btn.classList.remove("on"); toast("已取消收藏"); }
    else {
      const text = blk.t === "tbl" ? blk.rows.map(r => r.map(c => c.x).join(" ")).join(" ").slice(0, 120) : String(blk.x || "").slice(0, 120);
      favs.unshift({bookId: book.id, title: book.title, block: idx, text, at: Date.now()});
      reader.favSet.add(idx); btn.textContent = "★"; btn.classList.add("on"); toast("已收藏这一段");
    }
    store.set("favs", favs); renderFavs();
  } else if (ex){
    const text = blk.t === "tbl" ? blk.rows.map(r => r.map(c => c.x).join(" ")).join(" ").slice(0, 400) : String(blk.x || "").slice(0, 400);
    addExcerptToFirstTopic({evidence_id: RESEARCH.evidenceId(book.id, idx),
      book_id: book.id, block_id: idx, title: book.title, cat: book.cat, text, sourceType: "本地典籍"});
  } else if (bk){
    const text = blk.t === "tbl" ? blk.rows.map(r => r.map(c => c.x).join(" ")).join(" ").slice(0, 600) : String(blk.x || "").slice(0, 600);
    addToBasket({evidence_id: RESEARCH.evidenceId(book.id, idx),
      book_id: book.id, block_id: idx, title: book.title, cat: book.cat, text, sourceType: "本地典籍"});
  }
});
$("#btn-reader-back").addEventListener("click", () => { renderLibrary(); showView("library"); });
$("#btn-toc").addEventListener("click", () => {
  const toc = $("#toc");
  if (reader && !reader.tocRendered){
    reader.tocRendered = true;
    toc.innerHTML = reader.book.headings.length
      ? reader.book.headings.map(h => `<button class="l${h.l}" data-go="${h.i}">${esc(h.x)}</button>`).join("")
      : `<p class="hint">这篇没有分章标题。</p>`;
    $$("#toc button").forEach(b => b.addEventListener("click", () => { toc.hidden = true; gotoBlock(+b.dataset.go); }));
  }
  toc.hidden = !toc.hidden;
});
$$("#reader-tools [data-paper]").forEach(b => b.addEventListener("click", () => {
  store.set("paper", b.dataset.paper); applySettings();
  toast("纸色已切换，阅读位置不变");
}));
const FONT_STEPS = [16, 18, 20, 22];
function stepFont(dir){
  const cur = store.get("font", 18);
  const at = Math.max(0, Math.min(FONT_STEPS.length - 1, FONT_STEPS.indexOf(cur) + dir));
  store.set("font", FONT_STEPS[at]); applySettings();
  toast("阅读字号：" + FONT_STEPS[at]);
}
$("#btn-font-dec").addEventListener("click", () => stepFont(-1));
$("#btn-font-inc").addEventListener("click", () => stepFont(1));
let scrollTick = false;
window.addEventListener("scroll", () => {
  if (currentView !== "reader" || !reader || scrollTick) return;
  scrollTick = true;
  setTimeout(() => {
    scrollTick = false;
    const max = document.documentElement.scrollHeight - innerHeight;
    const ratio = max > 0 ? Math.min(1, scrollY / max) : 0;
    let block = 0;
    const els = $$("#reader-body .blk");
    for (const el of els){ if (el.getBoundingClientRect().top <= 160) block = +el.id.slice(4); else break; }
    store.set("progress", {bookId: reader.book.id, block, ratio});
  }, 300);
}, {passive: true});
let indexPromise = null;
function loadIndex(){
  if (!indexPromise){
    indexPromise = (async () => {
      await FORMAL.ready;
      const text = await VAULT.decryptResource("search-index", "vault/index.enc");
      window.SEARCH_INDEX = JSON.parse(text);
      return window.SEARCH_INDEX;
    })().catch(e => { indexPromise = null; throw e; });
  }
  return indexPromise;
}
window.__formalClearPlaintext = function(){
  bookCache.clear();
  indexPromise = null;
  window.SEARCH_INDEX = null;
  searchCache.clear();
  reader = null;
};
function snippet(text, q){
  const pos = text.indexOf(q);
  if (pos < 0) return esc(text.slice(0, 140));
  const start = Math.max(0, pos - 50);
  const seg = text.slice(start, pos + q.length + 90);
  const at = seg.indexOf(q);
  let html = esc(seg); for (const term of String(q).split(/\s+/).filter(Boolean)) html = html.split(esc(term)).join("<mark>" + esc(term) + "</mark>"); return (start > 0 ? "…" : "") + html + "…";
}
let searchTimer = null;
let searchSeq = 0;
const searchCache = new Map();
function renderSearchHist(){
  const hist = store.get("searchHist", []);
  $("#search-hist").innerHTML = hist.map(q =>
    `<button class="hist-chip" data-hist="${esc(q)}">${esc(q)}</button>`).join("");
  $$("#search-hist [data-hist]").forEach(b => b.addEventListener("click", () => {
    const si = $("#search-input"); si.value = b.dataset.hist;
    si.dispatchEvent(new Event("input", {bubbles: true}));
  }));
}
$("#btn-search-clear").addEventListener("click", () => {
  const si = $("#search-input"); si.value = "";
  si.dispatchEvent(new Event("input", {bubbles: true})); si.focus();
});
function populateSearchFilters(){
  const cats=[...new Set(CATALOG.map(b=>b.cat))];
  $("#search-cat").innerHTML='<option value="">全部分类</option>'+cats.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join("");
  $("#search-book").innerHTML='<option value="">全部典籍</option>'+CATALOG.map(b=>`<option value="${b.id}">${esc(b.title)}</option>`).join("");
}
async function runSearch(){
  if (!FORMAL.isUnlocked()){ $("#search-status").textContent = "典籍未授权：解锁后可全文检索，未授权可浏览目录与简介。"; $("#search-results").innerHTML = ""; return; }
  const seq = ++searchSeq;
  const q=$("#search-input").value.trim();
  $("#btn-search-clear").classList.toggle("show", !!$("#search-input").value);
  if(!q){ $("#search-results").innerHTML=""; $("#search-expanded").textContent="";
    $("#search-status").textContent="输入关键词，在本库六十六篇中检索，点结果跳到原文段落。"; renderSearchHist(); return; }
  $("#search-status").textContent="检索中…";
  try{
    const idx=await loadIndex(); if (seq !== searchSeq) return; const t0=performance.now();
    const opts={cat:$("#search-cat").value||"",bookId:$("#search-book").value||"",
      sort:$("#search-sort").value,mode:$("#search-mode").value,
      synonyms:$("#search-synonyms").checked,limit:300};
    const cacheKey=q+"|"+JSON.stringify(opts);
    let found=searchCache.get(cacheKey);
    if(!found){ found=RESEARCH.searchEvidence(idx,CATALOG,q,opts);
      if(searchCache.size>=30) searchCache.delete(searchCache.keys().next().value);
      searchCache.set(cacheKey,found); }
    const hits=found.results;
    const hist=[q,...store.get("searchHist",[]).filter(x=>x!==q)].slice(0,10);
    store.set("searchHist",hist);
    $("#search-expanded").textContent=found.parsed.expanded.length
      ? "同义词扩展："+found.parsed.expanded.join("、")+"（关掉上方开关即不用）" : "";
    const ms=Math.max(1,Math.round(performance.now()-t0));
    mw4Timings.lastSearchMs = ms; diagLog("search", "检索完成", ms);
    $("#search-status").textContent=hits.length
      ? `找到 ${found.total} 处（显示 ${hits.length}）· 用时 ${ms} 毫秒 · 本地典籍证据，点结果看原文`
      : `本地资料未检索到支持依据：六十六篇里没有「${q}」，换个词或关掉筛选试试。`;
    const byBook=new Map();
    hits.slice(0,120).forEach(h=>{ if(!byBook.has(h.book)) byBook.set(h.book,[]); byBook.get(h.book).push(h); });
    const recommend=[...byBook.entries()].sort((a,b)=>b[1].length-a[1].length).slice(0,4);
    const recHtml=hits.length?`<div class="card rec-card"><h2>命中篇目推荐</h2><div class="hist-chips">`+
      recommend.map(([bi,hs])=>`<button class="hist-chip" data-rec-book="${CATALOG[bi].id}">《${esc(CATALOG[bi].title)}》· ${hs.length} 处</button>`).join("")+
      `</div><p class="hint">按命中处数排序，点开整篇阅读；应期问题可先看《八字应期推断总典》，综合问题先看《八字综合实战断命总典》。</p></div>`:"";
    $("#search-results").innerHTML=recHtml+[...byBook.entries()].map(([bi,hs])=>
      `<div class="group-title">${esc(CATALOG[bi].title)}（${hs.length} 处）</div>`+
      hs.slice(0,20).map(h=>
        `<div class="result"><button class="result-main" data-book="${CATALOG[bi].id}" data-block="${h.block}" style="all:unset;cursor:pointer;display:block;width:100%">
          <span class="src">${esc(CATALOG[bi].cat)} · 本地典籍</span>
          <p>${snippet(h.text,h.hitTerms[0]||q)}</p>
          <span class="ev-meta">${esc(h.evidence_id)} · 命中 ${esc(h.hitTerms.join("、"))}${h.hitExpanded.length?" · 扩展 "+esc(h.hitExpanded.join("、")):""}</span>
        </button><div class="row"><button class="ghost" data-excerpt="${esc(h.evidence_id)}">加入专题</button><button class="ghost" data-basket-ev="${esc(h.evidence_id)}">加入引用篮</button></div></div>`).join("")
    ).join("");
    bindResultJumps("#search-results");
    $$("#search-results [data-rec-book]").forEach(b=>b.addEventListener("click",()=>openBook(b.dataset.recBook,0)));
    bindExcerptButtons("#search-results",hits);
    bindBasketButtons("#search-results",hits);
  }catch(err){ $("#search-status").textContent=AI.friendlyError(err); }
}
$("#search-input").addEventListener("input",()=>{
  clearTimeout(searchTimer);
  searchTimer=setTimeout(runSearch,220);
});
["search-cat","search-book","search-sort","search-mode","search-synonyms"].forEach(id=>
  $("#"+id).addEventListener("change",runSearch));
function bindResultJumps(sel){
  $$(sel + " [data-book][data-block]").forEach(el => {
    if (el.dataset.jumpBound) return; el.dataset.jumpBound="1";
    el.addEventListener("click", () => openBook(el.dataset.book, +el.dataset.block));
  });
}
function bindExcerptButtons(sel,hits){
  $$(sel+" [data-excerpt]").forEach(btn=>btn.addEventListener("click",()=>{
    const h=(hits||[]).find(x=>x.evidence_id===btn.dataset.excerpt);
    if(h) addExcerptToFirstTopic(h);
  }));
}
$("#btn-ask").addEventListener("click", async () => {
  if (!FORMAL.guard("AI 查典")) return;
  const q = $("#ask-input").value.trim();
  if (!q){ toast("先写下你的问题"); return; }
  const btn = $("#btn-ask");
  if (btn.disabled) return;
  btn.disabled = true; btn.textContent = "查典中…";
  $("#ask-status").textContent = "查典中…";
  try {
    const idx = await loadIndex();
    const ev = askEvidence(idx, q, 12).map(h => ({...h,
      evidence_id: RESEARCH.evidenceId(CATALOG[h.book].id, h.block),
      book_id: CATALOG[h.book].id, block_id: h.block,
      title: CATALOG[h.book].title, cat: CATALOG[h.book].cat,
      sourceType: "本地典籍"}));
    $("#ask-status").textContent = ev.length
      ? `在典籍中找到 ${ev.length} 段相关原文，点开看上下文。以下为原文证据，不是 AI 生成。`
      : "本地资料未检索到支持依据，换个说法或拆成关键词再试。";
    $("#ask-results").innerHTML = ev.map(h =>
      `<div class="result"><button class="result-main" data-book="${CATALOG[h.book].id}" data-block="${h.block}" style="all:unset;cursor:pointer;display:block;width:100%">
        <span class="src">出自《${esc(CATALOG[h.book].title)}》 · 本地典籍</span>
        <p>${esc(h.text.slice(0, 220))}${h.text.length > 220 ? "…" : ""}</p>
        <span class="ev-meta">${esc(h.evidence_id)}</span></button>
        <div class="row"><button class="ghost" data-excerpt="${esc(h.evidence_id)}">加入专题</button><button class="ghost" data-basket-ev="${esc(h.evidence_id)}">加入引用篮</button></div></div>`).join("");
    bindResultJumps("#ask-results");
    bindExcerptButtons("#ask-results", ev);
    bindBasketButtons("#ask-results", ev);
    const hist = store.get("askHist", []);
    hist.unshift({q, at: Date.now(), n: ev.length});
    store.set("askHist", hist.slice(0, 50));
  } catch(err){ $("#ask-status").textContent = AI.friendlyError(err) + " 检查后点「查典」重试。"; }
  btn.disabled = false; btn.textContent = "查典";
});
const AI = window.AI;
let netSeq = 0;
const netWaiters = {};
window.__netCallback = function(id, resultJson){
  const w = netWaiters[id];
  if (!w) return;
  delete netWaiters[id];
  try { w(JSON.parse(resultJson)); }
  catch(e){ w({ok: false, status: 0, headers: {}, body: "", error: "响应解析失败", errorKind: "other"}); }
};
function netPost(url, headers, bodyObj, secretSlot, timeoutMs){
  return new Promise(resolve => {
    if (!bridge || !bridge.httpsPostJson){
      FORMAL.webNetPost(url, headers, bodyObj, secretSlot, timeoutMs).then(resolve);
      return;
    }
    if (bridge.isOnline && !bridge.isOnline()){
      resolve({ok: false, status: 0, headers: {}, body: "",
        error: "offline", errorKind: "offline"});
      return;
    }
    const id = "net" + (++netSeq) + "_" + Date.now();
    const timer = setTimeout(() => {
      if (netWaiters[id]){ delete netWaiters[id];
        resolve({ok: false, status: 0, headers: {}, body: "",
          error: "timeout", errorKind: "timeout"}); }
    }, timeoutMs || 195000);
    netWaiters[id] = r => { clearTimeout(timer); resolve(r); };
    bridge.httpsPostJson(id, url, JSON.stringify(headers || {}),
      JSON.stringify(bodyObj), secretSlot || "");
  });
}
function hasSlot(slot){
  if (!bridge || !bridge.hasSecretSlot) return FORMAL.webHasSecret(slot);
  try { return !!bridge.hasSecretSlot(slot); }
  catch(e){ return false; }
}
const AI_MIN_GAP_MS = 8000;
let aiQueue = Promise.resolve();
let lastAiDoneAt = 0;
function aiRetryScale(){
  try {
    const v = parseFloat(localStorage.getItem("mw.retryScale") || "1");
    return isFinite(v) && v > 0 && v <= 1 ? v : 1;
  } catch(e){ return 1; }
}
async function aiWaitCountdown(ms, makeText, shouldStop){
  const end = Date.now() + ms;
  let shown = -1;
  while (Date.now() < end){
    if (shouldStop && shouldStop())
      throw new Error("已停止生成（问题与草稿保留，可重新作答）");
    const remain = Math.ceil((end - Date.now()) / 1000);
    if (remain !== shown){ shown = remain; makeText(remain); }
    await new Promise(r => setTimeout(r, Math.min(250, Math.max(10, end - Date.now()))));
  }
}
function aiChatWithRetry(url, bodyObj, opts){
  const o = opts || {};
  const onStatus = o.onStatus || (() => {});
  const shouldStop = o.shouldStop || (() => false);
  const run = async () => {
    const scale = aiRetryScale();
    let attempt = 0;
    for (;;){
      const gap = lastAiDoneAt + AI_MIN_GAP_MS * scale - Date.now();
      if (gap > 300)
        await aiWaitCountdown(gap,
          s => onStatus("为避免服务商限流排队中，" + s + " 秒后继续…"), shouldStop);
      onStatus(attempt ? "正在自动重试作答…" : "查典作答中…");
      const res = await netPost(url, {}, bodyObj, "ai");
      lastAiDoneAt = Date.now();
      if (shouldStop())
        throw new Error("已停止生成（问题与草稿保留，可重新作答）");
      if (res.ok){
        const parsed = AI.parseChatResponse(res.status, res.body);
        if (parsed.ok) return parsed.text;
        throw new Error(AI.friendlyError(parsed.message));
      }
      const delays = AI.retryDelaysMs(res);
      if (attempt < delays.length){
        const wait = delays[attempt] * scale;
        attempt++;
        const reason = res.status === 429
          ? "服务商限流（免费模型问太勤了），已自动排队，"
          : res.errorKind === "timeout"
            ? "服务商回话超时，正在自动重试，"
            : "服务商暂时忙，正在自动重试，";
        await aiWaitCountdown(wait,
          s => onStatus(reason + s + " 秒后自动重试（第 " + attempt
            + " 次），不用连点，问题已保存。"), shouldStop);
        continue;
      }
      const parsed = AI.parseChatResponse(res.status, res.body);
      throw new Error(AI.friendlyError(
        res.status ? parsed.message : AI.classifyNetError(res).message));
    }
  };
  const task = aiQueue.then(run, run);
  aiQueue = task.catch(() => {});
  return task;
}
async function lingshuEvidence(question){
  const baseHeaders = {"MCP-Protocol-Version": "2025-03-26"};
  const init = await netPost(AI.LINGSHU_URL, baseHeaders, AI.buildMcpInitialize(1), "lingshu", 45000);
  if (!init.ok) throw new Error(AI.classifyNetError(init).message);
  const session = (init.headers || {})["mcp-session-id"];
  const headers = {...baseHeaders};
  if (session) headers["Mcp-Session-Id"] = session;
  await netPost(AI.LINGSHU_URL, headers, AI.buildMcpInitialized(), "lingshu", 45000);
  const call = await netPost(AI.LINGSHU_URL, headers,
    AI.buildMcpToolCall(2, "search_classics", {q: question, method: "bazi", page_size: 5}), "lingshu", 60000);
  if (!call.ok) throw new Error(AI.classifyNetError(call).message);
  const parsed = AI.parseMcpResponse(call.body);
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed.text;
}
function researchMode(){
  const el = $("#research-mode");
  return (el && el.value) || store.get("mw31.settings", {}).researchMode || "local";
}
async function gatherEvidence(question){
  if (!FORMAL.isUnlocked()) throw new Error("典籍未授权：解锁后 AI 才能引用典籍证据");
  const rm = researchMode();
  const askModeEl = $("#ask-mode");
  const mode = rm === "localExternal"
    ? (askModeEl && askModeEl.value === "lingshu" ? "lingshu" : "dual") : "local";
  let evidence = [], lingshuText = "", note = "";
  const idx = await loadIndex();
  const rawEv = askEvidence(idx, question, 16);
  const boost = h => {
    const t = (CATALOG[h.book] && CATALOG[h.book].title) || "";
    let w = 1;
    if (/应期|流年|流月|大运|年份|什么时候/.test(question) && t.includes("应期推断")) w = 1.8;
    if (/综合|总论|断命|整体|一生/.test(question) && t.includes("综合实战")) w = 1.8;
    return (h.score || 0) * w;
  };
  rawEv.sort((a, b) => boost(b) - boost(a));
  evidence = rawEv.slice(0, 8).map(h => ({...h,
    evidence_id: RESEARCH.evidenceId(CATALOG[h.book].id, h.block),
    book_id: CATALOG[h.book].id, block_id: h.block,
    title: CATALOG[h.book].title, cat: CATALOG[h.book].cat,
    sourceType: "本地典籍", retrievedAt: Date.now()}));
  let lingshuState = "未调用（当前为只用本库模式）";
  if ((mode === "dual" || mode === "lingshu") && !mw4Settings().externalEnabled){
    lingshuState = "未调用（外部资料开关已关闭）";
  } else if (mode === "dual" || mode === "lingshu"){
    if (!hasSlot("lingshu")){
      lingshuState = "未调用（未填问灵枢密钥）";
    } else {
      try {
        lingshuText = await lingshuEvidence(question);
        lingshuState = lingshuText && lingshuText.trim()
          ? "已调用并返回原文" : "已调用但无返回内容";
      } catch(e){
        lingshuState = "调用失败已降级本库（" + AI.friendlyError(e) + "）";
      }
    }
  }
  note = "本次证据来源：本库典籍 " + evidence.length + " 段（编号可点开原文核对）；问灵枢"
    + lingshuState + "。";
  return {evidence, lingshuText, note};
}
const CONTENT_VERSION = "kb66-2027-01-01";
function oldRefNote(e){
  if (e && e.cv && e.cv !== CONTENT_VERSION) return " · 旧版引用（典籍已更新为六十六篇，以下为生成时原文快照）";
  if (e && e.title && !CATALOG.some(b => b.title === e.title))
    return " · 旧版篇目已移除（以下为生成时原文快照）";
  return "";
}
function evidenceRefs(evidence){
  return evidence.map(h => ({bookId: CATALOG[h.book].id, block: h.block, cv: CONTENT_VERSION,
    evidence_id: h.evidence_id || RESEARCH.evidenceId(CATALOG[h.book].id, h.block),
    book_id: CATALOG[h.book].id, block_id: h.block,
    title: CATALOG[h.book].title, cat: CATALOG[h.book].cat,
    sourceType: h.sourceType || "本地典籍",
    text: h.text.slice(0, 400)}));
}
function getChats(){ return store.get("chats", []); }
function saveChats(chats){ store.set("chats", chats.slice(0, 50)); }
function activeChat(){
  const chats = getChats();
  return chats.find(c => c.id === store.get("activeChatId", "")) || chats[0] || null;
}
function upsertChat(conv){
  const chats = getChats();
  const i = chats.findIndex(c => c.id === conv.id);
  if (i >= 0) chats[i] = conv; else chats.unshift(conv);
  saveChats(chats);
  store.set("activeChatId", conv.id);
}
function chartContextFromSelect(){
  const sel = $("#ask-chart");
  const pending = store.get("pendingChartContext", null);
  if (pending && sel.value === "__pending") return pending;
  if (!sel.value) return null;
  const r = store.get("reports", []).find(x => String(x.id) === sel.value);
  if (!r) return null;
  try {
    const chart = r.kind === "birth" && r.input
      ? window.PAIPAN.computeChart(r.input) : window.PAIPAN.chartFromPillars(r.pillars);
    const inp = r.input || {};
    return {title: r.title, summary: AI.chartSummaryText(chart, r.title),
      name: inp.name || r.title || "",
      birthTime: inp.year ? inp.year + "-" + inp.month + "-" + inp.day + " "
        + String(inp.hour || 0).padStart(2, "0") + ":" + String(inp.minute || 0).padStart(2, "0") : "",
      place: inp.longitude != null ? "经度 " + inp.longitude : ""};
  } catch(e){ return null; }
}
function renderChat(){
  const conv = activeChat();
  const list = $("#chat-list");
  if (!conv || !conv.messages.length){
    list.innerHTML = `<p class="hint">还没有对话。填好密钥后，在下面写下第一个问题。</p>`;
  } else {
    list.innerHTML = conv.messages.map(m => {
      if (m.role === "user")
        return `<div class="msg user"><div class="who">我</div><div class="body">${esc(m.content)}</div></div>`;
      let inner = `<div class="who">莫问小馆</div>`;
      if (m.status === "pending")
        inner += `<div class="body"><span class="pending-dot">查典作答中</span></div>`;
      else if (m.status === "failed" || m.status === "interrupted")
        inner += `<div class="msg-error">${m.status === "interrupted"
            ? "上次作答被中断，问题还在，点下面接着答。" : esc(m.error || "作答失败")}</div>
          <button class="ghost retry" data-retry="${esc(m.id)}">重新作答</button>`;
      else inner += `<div class="body">${window.MD42 ? MD42.render(m.content) : esc(m.content)}</div>
        <div class="row"><button class="ghost" data-copy-msg="${esc(m.id)}">复制回答</button>
        <button class="ghost" data-feedback-msg="${esc(m.id)}">${m.feedback === "useful" ? "已标记有用" : "标记有用"}</button></div>`;
      if (m.evidence && m.evidence.length)
        inner += `<details><summary>本库证据出处（${m.evidence.length} 段，点开看原文）</summary>` +
          m.evidence.map(e =>
            `<button class="ev-item" data-book="${esc(e.bookId)}" data-block="${e.block}">
              <span class="src">出自《${esc(e.title)}》${e.evidence_id ? " · " + esc(e.evidence_id) : ""}${oldRefNote(e)}</span><p>${esc(e.text)}…</p></button>`).join("") +
          `</details>`;
      if (m.note) inner += `<p class="hint">${esc(m.note)}</p>`;
      return `<div class="msg assistant">${inner}</div>`;
    }).join("");
    $$("#chat-list [data-retry]").forEach(b =>
      b.addEventListener("click", () => runAsk(b.dataset.retry)));
    $$("#chat-list [data-copy-msg]").forEach(b => b.addEventListener("click", () => {
      const m = conv.messages.find(x => x.id === b.dataset.copyMsg);
      if (m) copyText(m.content, "回答已复制");
    }));
    $$("#chat-list [data-feedback-msg]").forEach(b => b.addEventListener("click", () => {
      const c2 = activeChat(); if (!c2) return;
      c2.messages = c2.messages.map(x => x.id === b.dataset.feedbackMsg
        ? {...x, feedback: x.feedback === "useful" ? "" : "useful"} : x);
      upsertChat(c2); renderChat(); toast("反馈标记已保存在本机");
    }));
    $$("#chat-list .ev-item").forEach(el =>
      el.addEventListener("click", () => openBook(el.dataset.book, +el.dataset.block)));
  }
  const chats = getChats();
  $("#chat-history").innerHTML = chats.length
    ? chats.map(c => {
        const first = c.messages.find(m => m.role === "user");
        return `<div class="chat-hist-item">
          <button class="result" data-chat="${esc(c.id)}">
            <span class="src">${esc(first ? first.content.slice(0, 30) : "新对话")}</span>
            <p class="hint">${c.messages.filter(m => m.role === "user").length} 问 · ${esc(AI.convDateText(c))}${conv && c.id === conv.id ? " · 当前" : ""}</p>
          </button>
          <button class="ghost" data-chatdel="${esc(c.id)}" aria-label="删除这段对话">删除</button>
        </div>`;
      }).join("")
    : `<p class="hint">暂无历史对话。</p>`;
  $$("#chat-history [data-chat]").forEach(el => el.addEventListener("click", () => {
    store.set("activeChatId", el.dataset.chat); renderChat();
  }));
  $$("#chat-history [data-chatdel]").forEach(el => el.addEventListener("click", () => {
    if (el.dataset.confirm !== "1"){
      el.dataset.confirm = "1"; el.textContent = "确认删除？";
      setTimeout(() => { el.dataset.confirm = ""; el.textContent = "删除"; }, 3000);
      return;
    }
    saveChats(getChats().filter(c => c.id !== el.dataset.chatdel));
    renderChat(); toast("对话已删除");
  }));
  const ctx = chartContextFromSelect();
  $("#chat-context").textContent = ctx && researchMode() !== "noChart"
    ? `已带命盘上下文：${ctx.title}（提问时会一并给 AI）`
    : (researchMode() === "noChart" ? "不带命盘上下文模式：命盘不会发送。" : "");
  renderSendScope();
}
function renderAskChartOptions(){
  const reports = store.get("reports", []);
  const pending = store.get("pendingChartContext", null);
  const cur = $("#ask-chart").value;
  $("#ask-chart").innerHTML = `<option value="">不带命盘</option>` +
    (pending ? `<option value="__pending">当前命盘：${esc(pending.title)}</option>` : "") +
    reports.map(r => `<option value="${r.id}">${esc(r.title)} · ${esc((r.pillars || []).join(" "))}</option>`).join("");
  if ([...$("#ask-chart").options].some(o => o.value === cur)) $("#ask-chart").value = cur;
}
let askRunning = false;
let askStopRequested = false;
function renderSendScope(){
  const ctx = chartContextFromSelect();
  const conv = activeChat();
  const scope = RESEARCH.sendScope({mode: researchMode(), hasChart: !!ctx,
    chartTitle: ctx ? ctx.title : "",
    historyCount: conv ? conv.messages.filter(m=>m.status==="done").length : 0});
  const el = $("#send-scope");
  const sendCtx = MW4.buildSendContext({toggles: mw4Settings().sendToggles,
    preset: mw4Settings().aiPreset});
  if (el) el.textContent = sendCtx.scopeText
    + (mw4Settings().externalEnabled ? " 外部资料：问灵枢双库开启。" : " 外部资料：已关闭。");
  return scope;
}
async function runAsk(retryAid){
  if (askRunning){ toast("上一问还在作答中"); return; }
  let conv = activeChat();
  let aid = retryAid, question = "";
  if (retryAid){
    if (!conv) return;
    const ai = conv.messages.findIndex(m => m.id === retryAid);
    if (ai < 0) return;
    const userMsg = [...conv.messages.slice(0, ai)].reverse().find(m => m.role === "user");
    question = userMsg ? userMsg.content : "";
    conv = AI.applyPending(conv, retryAid);
  } else {
    question = $("#chat-input").value.trim();
    if (!question){ toast("先写下你的问题"); return; }
    if (!conv) conv = AI.newConversation("c" + Date.now(), Date.now());
    if (conv.messages.some(m => m.status === "pending")){ toast("上一问还在作答中"); return; }
    aid = "a" + Date.now();
    conv = AI.appendPending(conv, "u" + Date.now(), aid, question, Date.now());
  }
  const ctx = researchMode() === "noChart" ? null : chartContextFromSelect();
  if (ctx) conv = {...conv, chartContext: ctx.summary, chartTitle: ctx.title};
  else if (researchMode() === "noChart") conv = {...conv, chartContext: "", chartTitle: ""};
  upsertChat(conv); renderChat();   // 提问先落库+占位，再发请求
  const meta = store.get("keyMeta", null);
  if (!meta || !meta.url || !meta.model || !hasSlot("ai")){
    conv = AI.applyFailure(conv, aid, "还没填好联网密钥。去「我的」按步骤填服务商、模型和密钥，问题已保存，填好点「重新作答」。");
    upsertChat(conv); renderChat(); return;
  }
  askRunning = true; askStopRequested = false;
  $("#btn-chat-send").disabled = true;
  $("#btn-chat-stop").disabled = false;
  $("#chat-status").textContent = "查典作答中…";
  try {
    if (typeof FORMAL !== "undefined" && FORMAL.renderAuthState) FORMAL.renderAuthState();
    if (typeof FORMAL !== "undefined" && !FORMAL.isUnlocked()){
      $("#chat-status").textContent = "正在恢复典籍授权…";
      if (!await FORMAL.restoreUnlock())
        throw new Error("典籍未授权：点顶栏「解锁典籍」输入激活码后，再点「重新作答」。问题已保存。");
    }
    let {evidence, lingshuText, note} = await gatherEvidence(question);
    const toggles = mw4Settings().sendToggles;
    const scrubHist = txt => {
      let t = String(txt || "");
      if (!toggles.name && conv.chartTitle) t = t.split(conv.chartTitle).join("命主");
      if (!toggles.birthTime) t = t.replace(/\d{4}-\d{1,2}-\d{1,2}(\s+\d{1,2}:\d{2})?/g, "（出生时间已隐藏）");
      return t;
    };
    const allHistory = conv.messages
      .filter(m => m.status === "done" && m.id !== aid)
      .map(m => ({role: m.role, content: scrubHist(m.content)}));
    const ctxNow = researchMode() === "noChart" ? null : chartContextFromSelect();
    const notesText = getRNotes().slice(0, 5)
      .map(n => n.title + "：" + String(n.body || "").slice(0, 200)).join("\n");
    const sendCtx = MW4.buildSendContext({
      toggles, preset: mw4Settings().aiPreset,
      name: ctxNow ? (ctxNow.name || ctxNow.title || "") : mw4Settings().localName,
      birthTime: ctxNow ? (ctxNow.birthTime || "") : "",
      place: ctxNow ? (ctxNow.place || "") : "",
      chartSummary: researchMode() === "noChart" ? ""
        : MW4.scrubChartSummary(conv.chartContext || "", toggles),
      notes: notesText, history: allHistory});
    const messages = AI.buildAskMessages({
      question, history: sendCtx.history, evidence, catalog: CATALOG,
      chartContext: sendCtx.contextText, lingshuText});
    messages[0] = {...messages[0], content: messages[0].content + "\n"
      + RESEARCH.researchPromptRules() + "\n" + sendCtx.instruction};
    const adapter = RESEARCH.providerAdapter(meta);
    const answerText = await aiChatWithRetry(adapter.url,
      AI.buildChatBody({model: adapter.model, messages}), {
        onStatus: s => { $("#chat-status").textContent = s; },
        shouldStop: () => askStopRequested});
    const citeCheck = RESEARCH.validateCitations(answerText, evidenceRefs(evidence),
      {extraText: lingshuText});
    const factCheck = AI.validateAnswerFacts(answerText,
      ctxNow && conv.chartContext ? (conv.chartContext.match(/四柱：([甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥](?:\s+[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]){3})/) || [])[1]?.split(/\s+/) : null);
    if (!factCheck.ok)
      note = (note ? note + " " : "") + "命盘事实校验提醒：" + factCheck.problems.join("；")
        + "。以上结论请勿直接采信，以月令本气与映射表复核。";
    conv = AI.applyAnswer(conv, aid, answerText, evidenceRefs(evidence));
    if (!citeCheck.ok)
      note = (note ? note + " " : "") + "引用校验提醒：" + citeCheck.note
        + "。请以证据出处卡为准，【推断】部分不是典籍原文。";
    if (!evidence.length && !lingshuText)
      note = (note ? note + " " : "") + "本地资料未检索到支持依据，以上为 AI 推断。";
    $("#chat-input").value = "";
    saveChatDraft("");
    if (note){
      const m = conv.messages.find(x => x.id === aid);
      if (m) m.note = note;
    }
    $("#chat-status").textContent = "";
  } catch(e){
    conv = AI.applyFailure(conv, aid,
      AI.friendlyError(e) + (/问题已保存/.test(e.message || "") ? "" : "（问题已保存，可重新作答）"));
    $("#chat-status").textContent = "";
  } finally {
    askRunning = false;
    $("#btn-chat-send").disabled = false;
    $("#btn-chat-stop").disabled = true;
    if (getChats().some(c => c.id === conv.id)) {
      const prevActive = store.get("activeChatId", "");
      upsertChat(conv);
      if (prevActive && prevActive !== conv.id
          && getChats().some(c => c.id === prevActive))
        store.set("activeChatId", prevActive);
    }
    renderChat();
  }
}
function saveChatDraft(v){
  const st = store.get("mw31.settings", {});
  store.set("mw31.settings", {...st, chatDraft: v});
}
let draftTimer = null;
$("#chat-input").addEventListener("input", e => {
  clearTimeout(draftTimer);
  const v = e.target.value;
  draftTimer = setTimeout(() => saveChatDraft(v), 400);
});
$("#btn-chat-stop").addEventListener("click", () => {
  if (!askRunning) return;
  askStopRequested = true;
  $("#chat-status").textContent = "正在停止…（已发出的请求返回后会丢弃，问题保留）";
});
$("#research-mode").addEventListener("change", e => {
  const st = store.get("mw31.settings", {});
  store.set("mw31.settings", {...st, researchMode: e.target.value});
  store.set("askMode", e.target.value === "localExternal" ? "dual" : "local");
  $("#ask-mode").value = store.get("askMode", "local");
  renderChat();
});
$("#btn-chat-send").addEventListener("click", () => runAsk(null));
$("#btn-chat-new").addEventListener("click", () => {
  if (askRunning){ toast("上一问还在作答中，先停止或等它完成"); return; }
  const conv = AI.newConversation("c" + Date.now(), Date.now());
  upsertChat(conv); renderChat(); $("#chat-input").focus();
});
$("#ask-mode").addEventListener("change", e => {
  store.set("askMode", e.target.value);
  const rm = e.target.value === "local" ? "local" : "localExternal";
  $("#research-mode").value = rm;
  const st = store.get("mw31.settings", {});
  store.set("mw31.settings", {...st, researchMode: rm});
  renderSendScope();
  if (e.target.value !== "local" && !hasSlot("lingshu"))
    toast("还没填问灵枢密钥，将只用本库证据（可在「我的」填写）");
});
$("#ask-chart").addEventListener("change", renderChat);
let currentChart = null; // {kind, title, chart, input}
function renderChart(kind, title, chart, input){
  currentChart = {kind, title, chart, input};
  const meta = [];
  if (kind === "birth"){
    const L = chart.lunar;
    meta.push(`公历 ${chart.solar.y}-${chart.solar.m}-${chart.solar.d} ${String(input.hour).padStart(2,"0")}:${String(input.minute).padStart(2,"0")}（北京时间）`);
    meta.push(`农历 ${L.lunarYear}年${L.leap ? "闰" : ""}${L.month}月${L.day}日`);
    if (input.useTrueSolar)
      meta.push(`真太阳时校正 ${chart.correction.total > 0 ? "+" : ""}${chart.correction.total} 分（经度 ${chart.correction.longitude > 0 ? "+" : ""}${chart.correction.longitude}、均时差 ${chart.correction.eot > 0 ? "+" : ""}${chart.correction.eot}），排盘时刻 ${chart.correctedText}`);
    meta.push(input.ziSchool === "ziZheng" ? "子时口径：子正换日（0点）" : "子时口径：子初换日（23点，典籍主口径）");
    meta.push(input.gender === "male" ? "男命" : "女命");
  } else meta.push("手动四柱（无出生时刻，不排大运）");
  const dy = chart.dayun;
  const basis = RESEARCH.describeRules(input || {}, chart);
  const wb = RESEARCH.analyzeChart(chart);
  const conclusionKey = chart.pillars.join("-");
  const savedConclusion = store.get("mw31.conclusions", {})[conclusionKey] || {};
  $("#analysis-result").innerHTML =
    `<div class="card chart-card">
     <h2>${esc(title)} · ${chart.pillars.join(" · ")}</h2>
     <p class="hint">${meta.map(esc).join(" · ")}</p>
     <div class="pillars">${chart.detail.map(d =>
       `<div class="pillar"><div class="lab">${d.label}</div>
        <div class="god">${esc(d.tenGod)}</div>
        <div class="gz">${esc(d.pillar)}</div>
        <div class="lab">${d.stemElem}${d.branchElem} · ${esc(d.nayin)}</div>
        <div class="hidden-stems">${d.hidden.map(h =>
          `${h.stem}<span>${h.role}·${esc(h.tenGod)}</span>`).join("")}</div>
       </div>`).join("")}</div>
     <div class="wuxing"><span class="wx-lab">五行表面</span>${Object.entries(chart.wuxingSurface).map(([k, v]) => `<span>${k} ${v}</span>`).join("")}</div>
     <div class="wuxing"><span class="wx-lab">藏干计数</span>${Object.entries(chart.wuxingHidden).map(([k, v]) => `<span>${k} ${v}</span>`).join("")}</div>
     <p class="hint">日柱空亡：${chart.kongwang.join("、")}。十神以日干「${chart.pillars[2][0]}」为准。</p>
     ${chart.relations.length ? `<h3 class="sub-h">刑冲合害</h3><ul class="plain-list">${chart.relations.map(r => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}
     ${chart.shensha.length ? `<h3 class="sub-h">神煞</h3><ul class="plain-list">${chart.shensha.map(s =>
        `<li>${esc(s.name)} · ${esc(s.at)}<span class="hint">（${esc(s.basis)}）</span></li>`).join("")}</ul>` : ""}
     ${dy ? `<h3 class="sub-h">大运（${dy.forward ? "顺排" : "逆排"}）</h3>
       <p class="hint">出生至${dy.forward ? "下一节" : "上一节"}「${esc(dy.jieName)}」（${esc(dy.jieText)}）相距 ${dy.diffDays} 天，
       起运约 ${dy.qiyun.years} 岁 ${dy.qiyun.months} 个月 ${dy.qiyun.days} 天（3 天折 1 年）。</p>
       <div class="tbl-wrap"><table class="dayun-table"><tr><td>大运</td>${dy.list.map(x => `<td>${esc(x.pillar)}</td>`).join("")}</tr>
       <tr><td>年龄</td>${dy.list.map(x => `<td>${x.ageFrom}–${x.ageTo}岁</td>`).join("")}</tr>
       <tr><td>约起于</td>${dy.list.map(x => `<td>${x.yearFrom}年</td>`).join("")}</tr></table></div>` : ""}
     ${basis.warnings.map(w => `<p class="warn">⚠ ${esc(w)}</p>`).join("")}
     <details class="basis-box"><summary>排盘设置与计算依据</summary>
       <div class="tbl-wrap"><table>${basis.lines.map(l =>
         `<tr><td>${esc(l.label)}</td><td>${esc(l.value)}</td></tr>`).join("")}</table></div>
       <p class="hint">多派差异可配置：子初/子正、真太阳时开关都在上方表单，结果按所选规则标注，不宣称唯一正确。</p>
     </details>
     <h3 class="sub-h">研究工作台</h3>
     <p class="hint">${esc(wb.disclaimer)}</p>
     ${wb.modules.map(m => `<div class="module"><h4>${esc(m.title)}<span class="kind-tag">${esc(m.kind)}</span></h4>
       <ul class="plain-list">${m.items.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>`).join("")}
     <div class="module"><h4>我的结论<span class="kind-tag">用户手动结论</span></h4>
       <label class="setting">结论<textarea id="conclusion-text" rows="2" placeholder="写下你的判断…">${esc(savedConclusion.text || "")}</textarea></label>
       <label class="setting">理由<textarea id="conclusion-reason" rows="2" placeholder="依据哪些事实/证据…">${esc(savedConclusion.reason || "")}</textarea></label>
       <label class="setting">反证<textarea id="conclusion-counter" rows="2" placeholder="相反证据与不确定性…">${esc(savedConclusion.counter || "")}</textarea></label>
       <div class="row"><button id="btn-save-conclusion" class="ghost">保存我的结论</button></div>
       <p class="hint">AI 不会覆盖这里的内容。</p>
     </div>
     <div class="row">
       <button id="btn-save-profile" class="ghost">存入命盘档案</button>
       <button id="btn-make-rreport" class="ghost">生成研究报告</button>
     </div>
     <div class="row">
       <button id="btn-save-report" class="primary">保存报告</button>
       <button id="btn-deep" class="ghost">AI 逐章深断</button>
       <button id="btn-ask-chart" class="ghost">带此盘去问命</button>
     </div>
     <div class="row">
       <button id="btn-export-png" class="ghost">导出图片</button>
       <button id="btn-export-pdf" class="ghost">导出 PDF</button>
       <button id="btn-export-txt" class="ghost">导出文本</button>
       <button id="btn-share-report" class="ghost">分享报告</button>
     </div>
     <p class="hint">导出含明文命盘与深断，长报告自动分页；图片带莫问小馆印章落款，分享前请确认接收人。</p>
     <div id="export-status" aria-live="polite"></div>
     <p class="hint">深断共八节（总论/性格/学业/事业财运/感情婚姻/健康/六亲/应期），逐节查典带出处，中断可续。需先填好联网密钥。</p>
     <div id="deep-area"></div>
    </div>`;
  $("#btn-save-report").addEventListener("click", () => { saveCurrentReport(); toast("报告已保存到本机"); });
  $("#btn-save-conclusion").addEventListener("click", () => {
    const all = store.get("mw31.conclusions", {});
    all[conclusionKey] = {text: $("#conclusion-text").value,
      reason: $("#conclusion-reason").value, counter: $("#conclusion-counter").value,
      updatedAt: Date.now()};
    store.set("mw31.conclusions", all); toast("我的结论已保存");
  });
  $("#btn-save-profile").addEventListener("click", saveCurrentToProfile);
  $("#btn-make-rreport").addEventListener("click", makeResearchReportFromCurrent);
  $("#btn-export-png").addEventListener("click", () => exportCurrentReport("png", "save"));
  $("#btn-export-pdf").addEventListener("click", () => exportCurrentReport("pdf", "save"));
  $("#btn-export-txt").addEventListener("click", () => exportCurrentReport("txt", "save"));
  $("#btn-share-report").addEventListener("click", () => exportCurrentReport("png", "share"));
  $("#btn-deep").addEventListener("click", runDeep);
  $("#btn-ask-chart").addEventListener("click", () => {
    store.set("pendingChartContext", {
      title: currentChart.title + " · " + currentChart.chart.pillars.join(" "),
      summary: AI.chartSummaryText(currentChart.chart, currentChart.title)});
    renderAskChartOptions();
    $("#ask-chart").value = "__pending";
    showView("wenming"); renderChat();
    toast("已带上这张命盘，写下问题即可");
  });
  const saved = currentChart.reportId
    ? store.get("reports", []).find(r => r.id === currentChart.reportId) : null;
  if (saved && saved.deep) renderDeep(saved);
}
window.__exportCallback = function(ok, message){
  const text = ok ? "已打开系统保存/分享窗口。"
    : AI.friendlyError(message || "导出失败，请重试");
  ["#export-status", "#rr-status-text"].forEach(sel => {
    const el = $(sel); if (el && el.textContent) el.textContent = text;
  });
  if (!ok) toast(text);
};
function chartMetaLines(kind, input, chart){
  const meta = [];
  if (kind === "birth" && input && chart.solar){
    const L = chart.lunar;
    meta.push(`公历 ${chart.solar.y}-${chart.solar.m}-${chart.solar.d} ${String(input.hour).padStart(2,"0")}:${String(input.minute).padStart(2,"0")}（北京时间）`);
    if (L) meta.push(`农历 ${L.lunarYear}年${L.leap ? "闰" : ""}${L.month}月${L.day}日`);
    if (input.useTrueSolar && chart.correction)
      meta.push(`真太阳时校正 ${chart.correction.total > 0 ? "+" : ""}${chart.correction.total} 分，排盘时刻 ${chart.correctedText}`);
    meta.push(input.ziSchool === "ziZheng" ? "子时口径：子正换日（0点）" : "子时口径：子初换日（23点，典籍主口径）");
    meta.push(input.gender === "male" ? "男命" : "女命");
  } else meta.push("手动四柱（无出生时刻，不排大运）");
  return meta;
}
function exportCurrentReport(format, mode){
  if (!FORMAL.guard("导出报告")) return;
  if (!currentChart){ toast("先排一张命盘再导出"); return; }
  const saved = saveCurrentReport();
  const report = saved || {title: currentChart.title,
    pillars: currentChart.chart.pillars, createdAt: new Date().toISOString()};
  const doc = window.REPORT_EXPORT.buildDoc({
    report, chart: currentChart.chart, deepOrder: AI.DEEP_SECTIONS,
    metaLines: chartMetaLines(currentChart.kind, currentChart.input, currentChart.chart),
    exportedAt: new Date().toISOString()});
  const base = window.REPORT_EXPORT.safeFilename(doc.title, "x").replace(/\.x$/, "");
  const status = $("#export-status");
  if (!bridge || !bridge.exportReport){
    if (format === "txt"){
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob(
        [window.REPORT_EXPORT.docToText(doc)], {type: "text/plain"}));
      a.download = base + ".txt"; a.click();
      if (status) status.textContent = "文本报告已导出。";
    } else if (status) status.textContent = "图片/PDF 导出要在莫问小馆应用内使用。";
    return;
  }
  if (status) status.textContent = "正在生成" +
    (format === "png" ? "图片" : format === "pdf" ? " PDF" : "文本") + "…";
  bridge.exportReport(format, mode, base, JSON.stringify(doc),
    window.REPORT_EXPORT.docToText(doc));
}
function saveCurrentReport(){
  if (!currentChart) return null;
  const reports = store.get("reports", []);
  if (currentChart.reportId){
    const exist = reports.find(r => r.id === currentChart.reportId);
    if (exist) return exist;
  }
  const report = {
    id: Date.now(), createdAt: new Date().toISOString(),
    title: currentChart.title, kind: currentChart.kind,
    pillars: currentChart.chart.pillars, input: currentChart.input || null
  };
  reports.unshift(report);
  store.set("reports", reports.slice(0, 100));
  currentChart.reportId = report.id;
  renderReports(); renderAskChartOptions();
  return report;
}
let deepRunning = false;
let deepStopRequested = false;
let deepStatusText = "";
function renderDeep(report){
  const area = $("#deep-area");
  if (!area) return;
  const deep = report.deep || {sections: {}};
  const done = AI.DEEP_SECTIONS.filter(s =>
    deep.sections[s.key] && deep.sections[s.key].status === "done").length;
  area.innerHTML = `<h3 class="sub-h">AI 逐章深断（${done}/${AI.DEEP_SECTIONS.length} 节）</h3>`
    + (deepStatusText ? `<p class="hint" id="deep-status" aria-live="polite">${esc(deepStatusText)}</p>` : "") +
    AI.DEEP_SECTIONS.map(s => {
      const sec = deep.sections[s.key];
      let inner = `<h4>${esc(s.title)}</h4>`;
      if (!sec) inner += `<p class="sec-status">待生成</p>`;
      else if (sec.status === "pending") inner += `<p class="sec-status"><span class="pending-dot">查典深断中</span></p>`;
      else if (sec.status === "failed" || sec.status === "interrupted")
        inner += `<p class="msg-error">${sec.status === "interrupted" ? "上次生成被中断。" : esc(sec.error || "生成失败")}</p>`;
      else {
        inner += `<div class="body">${window.MD42 ? MD42.render(sec.text) : esc(sec.text)}</div>`;
        if (sec.evidence && sec.evidence.length)
          inner += `<details><summary>本节证据出处（${sec.evidence.length} 段）</summary>` +
            sec.evidence.map(e =>
              `<button class="ev-item" data-book="${esc(e.bookId)}" data-block="${e.block}">
                <span class="src">出自《${esc(e.title)}》${e.evidence_id ? " · " + esc(e.evidence_id) : ""}${oldRefNote(e)}</span><p>${esc(e.text)}…</p></button>`).join("") +
            `</details>`;
        if (sec.note) inner += `<p class="hint">${esc(sec.note)}</p>`;
      }
      return `<div class="deep-sec">${inner}</div>`;
    }).join("") +
    (deepRunning
      ? `<div class="row"><button id="btn-deep-stop" class="ghost">停止深断（进度保留）</button></div>`
      : done < AI.DEEP_SECTIONS.length
      ? `<div class="row"><button id="btn-deep-resume" class="primary">${done ? "继续深断" : "开始深断"}</button></div>` : "");
  $$("#deep-area .ev-item").forEach(el =>
    el.addEventListener("click", () => openBook(el.dataset.book, +el.dataset.block)));
  const resume = $("#btn-deep-resume");
  if (resume) resume.addEventListener("click", runDeep);
  const stopBtn = $("#btn-deep-stop");
  if (stopBtn) stopBtn.addEventListener("click", () => {
    deepStopRequested = true; toast("正在停止深断，当前节返回后停下，进度保留");
  });
}
async function runDeep(){
  if (deepRunning){ toast("深断正在生成中"); return; }
  if (!currentChart) return;
  const meta = store.get("keyMeta", null);
  if (!meta || !meta.url || !meta.model || !hasSlot("ai")){
    toast("先去「我的」填好联网密钥，再来深断");
    showView("mine");
    setTimeout(() => $("#key-card").scrollIntoView({block: "start"}), 60);
    return;
  }
  const report = saveCurrentReport();
  if (!report) return;
  if (!report.deep) report.deep = {sections: {}, updatedAt: Date.now()};
  deepRunning = true; deepStopRequested = false;
  const deepPillars = currentChart.chart.pillars.slice();
  const deepReportId = report.id;
  const summary = MW4.scrubChartSummary(
    AI.chartSummaryText(currentChart.chart, currentChart.title),
    mw4Settings().sendToggles);
  const persist = () => {
    const reports = store.get("reports", []);
    const i = reports.findIndex(r => r.id === report.id);
    if (i >= 0){ reports[i] = report; store.set("reports", reports); }
    report.deep.updatedAt = Date.now();
    if (currentChart && currentChart.reportId === deepReportId) renderDeep(report);
    renderReports();
  };
  try {
    if (typeof FORMAL !== "undefined" && FORMAL.renderAuthState) FORMAL.renderAuthState();
    if (typeof FORMAL !== "undefined" && !FORMAL.isUnlocked()
        && !await FORMAL.restoreUnlock()){
      toast("典籍未授权：先点顶栏解锁，再继续深断");
      return;
    }
    for (const section of AI.DEEP_SECTIONS){
      if (deepStopRequested){ toast("深断已停止，进度已保存，可继续"); break; }
      const cur = report.deep.sections[section.key];
      if (cur && cur.status === "done") continue;
      report.deep.sections[section.key] = {status: "pending"};
      persist();
      try {
        const q = section.terms + " " + deepPillars.join(" ");
        const {evidence, lingshuText, note} = await gatherEvidence(q);
        const messages = AI.buildDeepMessages({
          section, chartSummary: summary, evidence, catalog: CATALOG, lingshuText});
        const answerText = await aiChatWithRetry(meta.url,
          AI.buildChatBody({model: meta.model, messages}), {
            shouldStop: () => deepStopRequested,
            onStatus: s => {
              deepStatusText = "「" + section.title + "」" + s;
              const el = $("#deep-status");
              if (el) el.textContent = deepStatusText; else persist();
            }});
        const citeCheck = RESEARCH.validateCitations(answerText,
          evidenceRefs(evidence), {extraText: lingshuText});
        const factCheck = AI.validateAnswerFacts(answerText, deepPillars);
        report.deep.sections[section.key] = {
          status: "done", text: answerText, evidence: evidenceRefs(evidence),
          note: (note ? note + " " : "") + (citeCheck.ok ? ""
            : "引用校验提醒：" + citeCheck.note + "。请以证据出处为准。")
            + (factCheck.ok ? "" : " 命盘事实校验提醒：" + factCheck.problems.join("；")
              + "。以上结论请勿直接采信，以月令本气与映射表复核。")};
      } catch(e){
        report.deep.sections[section.key] = {
          status: "failed", error: AI.friendlyError(e)
            + (/已保存进度/.test(e.message || "") ? "" : "（已保存进度，可继续深断重试本节）")};
        persist();
        toast("「" + section.title + "」生成失败，已停下，进度已保存");
        break;
      }
      persist();
    }
  } finally {
    deepRunning = false;
    deepStatusText = "";
    persist();
  }
}
function renderReports(){
  const reports = store.get("reports", []);
  $("#report-list").innerHTML = reports.length
    ? reports.map((r, i) =>
      `<div class="report-item">
         <button class="result report-main" data-report="${i}">
           <span class="src">${esc(r.title)} · ${esc((r.pillars || []).join(" "))}</span>
           <p class="hint">${r.kind === "birth" ? "出生排盘" : "手动四柱"} · ${esc(String(r.createdAt).slice(0, 10))}${r.deep ? ` · 深断 ${Object.values(r.deep.sections || {}).filter(s => s.status === "done").length}/8 节` : ""}</p>
         </button>
         <button class="ghost report-del" data-del="${i}" aria-label="删除这份报告">删除</button>
       </div>`).join("")
    : `<p class="hint">还没有保存的报告。</p>`;
  $$("#report-list [data-report]").forEach(el => el.addEventListener("click", () => {
    const r = reports[+el.dataset.report];
    try {
      const chart = r.kind === "birth" && r.input
        ? window.PAIPAN.computeChart(r.input)
        : window.PAIPAN.chartFromPillars(r.pillars);
      renderChart(r.kind, r.title, chart, r.input);
      currentChart.reportId = r.id;
      if (r.deep) renderDeep(r);
      $("#analysis-result").scrollIntoView({block: "start"});
    } catch(e){ toast("报告重看失败：" + AI.friendlyError(e)); }
  }));
  $$("#report-list [data-del]").forEach(el => el.addEventListener("click", () => {
    if (el.dataset.confirm !== "1"){
      el.dataset.confirm = "1"; el.textContent = "确认删除？";
      setTimeout(() => { el.dataset.confirm = ""; el.textContent = "删除"; }, 3000);
      return;
    }
    const list = store.get("reports", []);
    list.splice(+el.dataset.del, 1);
    store.set("reports", list); renderReports(); toast("报告已删除");
  }));
}
$("#birth-cal").addEventListener("change", e => {
  $("#birth-leap-wrap").hidden = e.target.value !== "lunar";
});
$("#birth-truesolar").addEventListener("change", e => {
  $("#birth-lon-wrap").hidden = !e.target.checked;
});
$("#btn-birth-chart").addEventListener("click", () => {
  const input = {
    calendar: $("#birth-cal").value,
    year: parseInt($("#birth-year").value, 10),
    month: parseInt($("#birth-month").value, 10),
    day: parseInt($("#birth-day").value, 10),
    hour: parseInt($("#birth-hour").value, 10),
    minute: parseInt($("#birth-minute").value || "0", 10),
    leap: $("#birth-leap").value === "leap",
    gender: $("#birth-gender").value,
    useTrueSolar: $("#birth-truesolar").checked,
    longitude: parseFloat($("#birth-lon").value),
    ziSchool: $("#birth-zi").value
  };
  const valid = MW4.validateBirthForm({
    year: $("#birth-year").value, month: $("#birth-month").value,
    day: $("#birth-day").value, hour: $("#birth-hour").value,
    minute: $("#birth-minute").value || "0",
    useTrueSolar: input.useTrueSolar, longitude: $("#birth-lon").value});
  if (!valid.ok){
    $("#birth-error").textContent = valid.errors.map(e => e.message).join("；");
    const fieldMap = {year: "birth-year", month: "birth-month", day: "birth-day",
      hour: "birth-hour", minute: "birth-minute", longitude: "birth-lon"};
    const target = $("#" + (fieldMap[valid.firstField] || "birth-year"));
    if (target) target.focus();
    return;
  }
  try {
    const t0 = performance.now();
    const chart = window.PAIPAN.computeChart(input);
    mw4Timings.lastChartMs = Math.max(1, Math.round(performance.now() - t0));
    diagLog("chart", "出生排盘完成", mw4Timings.lastChartMs);
    $("#birth-error").textContent = "";
    const name = $("#birth-name").value.trim();
    store.set("lastBirth", {...input, name});
    renderChart("birth", name || "命盘", chart, input);
    $("#analysis-result").scrollIntoView({block: "start"});
  } catch(e){
    $("#birth-error").textContent = AI.friendlyError(e);
  }
});
$("#btn-parse-paste").addEventListener("click", () => {
  const found = parsePillarsFromText($("#paste-input").value);
  if (found.length < 4){ $("#analysis-error").textContent = `只识别到 ${found.length} 柱（${found.join(" ") || "无"}），请检查粘贴内容或手动填写。`; return; }
  ["year","month","day","hour"].forEach((k, i) => $("#p-" + k).value = found[i]);
  $("#analysis-error").textContent = "";
  toast("已识别四柱：" + found.join(" "));
});
$("#btn-analyze").addEventListener("click", () => {
  const pillars = ["year","month","day","hour"].map(k => $("#p-" + k).value.trim());
  const labels = ["年柱","月柱","日柱","时柱"];
  for (let i = 0; i < 4; i++){
    if (!validPillar(pillars[i])){
      $("#analysis-error").textContent = `${labels[i]}「${pillars[i] || "空"}」不对，应为一干一支，如「戊子」。`;
      $("#analysis-result").innerHTML = ""; return;
    }
  }
  $("#analysis-error").textContent = "";
  store.set("lastPillars", pillars);
  renderChart("manual", "命盘", window.PAIPAN.chartFromPillars(pillars), null);
  $("#analysis-result").scrollIntoView({block: "start"});
});
$("#set-theme").addEventListener("change", e => { store.set("theme", e.target.value); applySettings(); });
$("#set-font").addEventListener("change", e => { store.set("font", +e.target.value); applySettings(); toast("阅读字号已更新"); });
$("#set-paper").addEventListener("change", e => { store.set("paper", e.target.value); applySettings(); toast("纸色已更新"); });
function renderFavs(){
  const favs = store.get("favs", []);
  $("#fav-list").innerHTML = favs.length
    ? favs.map((f, i) => `<div class="result"><button class="result-main" data-favi="${i}" style="all:unset;cursor:pointer;display:block;width:100%"><span class="src">《${esc(f.title)}》</span><p>${esc(f.text)}</p>${f.note ? `<p class="hint">批注：${esc(f.note)}</p>` : ""}</button>
      <div class="row"><button class="ghost" data-fav-basket="${i}">加入引用篮</button>
      <button class="ghost" data-fav-note="${i}">批注</button></div></div>`).join("")
    : `<p class="hint">还没有收藏。读典籍时点段落右上角的 ☆ 就能收藏，收藏可加批注并一键进引用篮。</p>`;
  $$("#fav-list [data-favi]").forEach(el => el.addEventListener("click", () => {
    const f = favs[+el.dataset.favi];
    if (f.removed) toast("这条收藏出自旧版已移除篇目，摘录原文保留在卡片上");
    else openBook(f.bookId, f.block);
  }));
  $$("#fav-list [data-fav-basket]").forEach(el => el.addEventListener("click", () => {
    const f = favs[+el.dataset.favBasket];
    const item = MW4.favToBasketItem(f);
    addToBasket({...item, book_id: item.book_id, block_id: item.block_id});
  }));
  $$("#fav-list [data-fav-note]").forEach(el => el.addEventListener("click", () => {
    const list = store.get("favs", []), f = list[+el.dataset.favNote];
    const note = window.prompt ? window.prompt("给这段收藏写批注：", f.note || "") : null;
    if (note == null) return;
    f.note = note; store.set("favs", list); renderFavs(); toast("批注已保存");
  }));
}
function saveSlot(slot, secret){
  if (!bridge || !bridge.saveSecretSlot){ FORMAL.webSaveSecret(slot, secret); return true; }
  try { return !!bridge.saveSecretSlot(slot, secret); }
  catch(e){ return false; }
}
function clearSlot(slot){
  if (!bridge || !bridge.clearSecretSlot){ FORMAL.webClearSecret(slot); return; }
  try { bridge.clearSecretSlot(slot); } catch(e){}
}
function renderProviders(){
  $("#key-provider").innerHTML = AI.PROVIDERS.map(p =>
    `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("");
  const meta = store.get("keyMeta", null);
  if (meta && meta.provider) $("#key-provider").value = meta.provider;
  providerHint();
}
function providerHint(){
  const p = AI.PROVIDERS.find(x => x.id === $("#key-provider").value);
  $("#key-provider-hint").textContent = p ? p.hint : "";
}
$("#key-provider").addEventListener("change", e => {
  const p = AI.PROVIDERS.find(x => x.id === e.target.value);
  providerHint();
  if (p && p.url){ $("#key-url").value = p.url; $("#key-model").value = p.model; }
});
function keyStatus(){
  const has = hasSlot("ai");
  const meta = store.get("keyMeta", null);
  $("#key-status").textContent = has
    ? `已保存密钥（${meta && meta.model ? "模型 " + meta.model + "，" : ""}加密存本机，不再显示）。`
    : "尚未保存密钥。";
  if (meta && document.activeElement !== $("#key-url")
      && document.activeElement !== $("#key-model")
      && !$("#key-url").dataset.dirty && !$("#key-model").dataset.dirty){
    $("#key-url").value = meta.url || ""; $("#key-model").value = meta.model || "";
  }
  $("#lingshu-status").textContent = hasSlot("lingshu")
    ? "已保存问灵枢密钥（加密存本机）。双库/灵枢模式可用。"
    : "尚未保存问灵枢密钥（可选，不填只用本库）。";
}
$("#btn-key-save").addEventListener("click", () => {
  const url = $("#key-url").value.trim(), model = $("#key-model").value.trim(), secret = $("#key-secret").value.trim();
  if (!url || !model || !secret){ $("#key-status").textContent = "三项都要填：服务地址、模型名、密钥。选服务商可自动填前两项。"; return; }
  if (!/^https:\/\//.test(url)){ $("#key-status").textContent = "服务地址要以 https:// 开头，保护密钥传输。"; return; }
  if (!saveSlot("ai", secret)){
    $("#key-status").textContent = "加密保存失败，请重试。"; return;
  }
  store.set("keyMeta", {provider: $("#key-provider").value, url, model});
  $("#key-secret").value = "";
  keyStatus(); toast("密钥已加密保存");
});
["key-url", "key-model"].forEach(id =>
  $("#" + id).addEventListener("input", e => { e.target.dataset.dirty = "1"; }));
$("#btn-key-test").addEventListener("click", async () => {
  const meta = store.get("keyMeta", null);
  if (meta && ($("#key-url").value.trim() !== (meta.url || "")
      || $("#key-model").value.trim() !== (meta.model || "")
      || $("#key-secret").value.trim())){
    $("#key-status").textContent = "表单有未保存的修改：测试测的是已保存的密钥，先点「加密保存」再测试。";
    return;
  }
  if (!meta || !hasSlot("ai")){
    $("#key-status").textContent = "先填好并点「加密保存」，再测试连接。"; return;
  }
  const btn = $("#btn-key-test");
  btn.disabled = true;
  $("#key-status").textContent = "测试连接中…（会发一条极短请求，可能消耗少量额度）";
  try {
    await aiChatWithRetry(meta.url, AI.buildChatBody({
      model: meta.model,
      messages: [{role: "user", content: "只回复两个字：连通"}]}), {
      onStatus: s => { $("#key-status").textContent = "测试连接：" + s; }});
    $("#key-status").textContent = "连接成功，密钥与模型可用。可以去研究页问命了。";
  } catch(e){
    $("#key-status").textContent = "连接失败：" + AI.friendlyError(e);
  } finally { btn.disabled = false; }
});
function twoStepClear(btn, label, fn){
  if (btn.dataset.confirm !== "1"){
    btn.dataset.confirm = "1"; btn.textContent = "再点一次确认清除";
    setTimeout(() => { btn.dataset.confirm = ""; btn.textContent = label; }, 3000);
    return;
  }
  btn.dataset.confirm = ""; btn.textContent = label; fn();
}
$("#btn-key-clear").addEventListener("click", e => twoStepClear(e.currentTarget, "清除密钥", () => {
  clearSlot("ai");
  store.set("keyMeta", null); keyStatus(); toast("密钥已清除");
}));
$("#btn-lingshu-save").addEventListener("click", () => {
  const secret = $("#lingshu-secret").value.trim();
  if (!secret){ $("#lingshu-status").textContent = "先粘贴问灵枢密钥再保存。"; return; }
  if (!saveSlot("lingshu", secret)){
    $("#lingshu-status").textContent = "加密保存失败，请重试。"; return;
  }
  $("#lingshu-secret").value = "";
  keyStatus(); toast("灵枢密钥已加密保存");
});
$("#btn-lingshu-clear").addEventListener("click", e => twoStepClear(e.currentTarget, "清除灵枢密钥", () => {
  clearSlot("lingshu"); keyStatus(); toast("灵枢密钥已清除");
}));
function gatherState(){
  return {
    favs: store.get("favs", []), progress: store.get("progress", null),
    askHist: store.get("askHist", []), lastPillars: store.get("lastPillars", null),
    reports: store.get("reports", []), lastBirth: store.get("lastBirth", null),
    chats: store.get("chats", []), askMode: store.get("askMode", "local"),
    settings: {theme: store.get("theme", "light"),
      font: store.get("font", 18), paper: store.get("paper", "xuan")},
    userBooks: store.get("userBooks", []),
    userNotes: store.get("userNotes", []),
    qaHistory: store.get("qaHistory", []),
    research: {
      profiles: getProfiles(), reports: getRReports(),
      notes: getRNotes(), topics: getTopics(),
      conclusions: store.get("mw31.conclusions", {}),
      settings: store.get("mw31.settings", {})
    },
    local4: {
      projects: getProjects(), basket: getBasket(),
      termFavs: store.get(MW4.KEYS.termFavs, []),
      feedback: store.get(MW4.KEYS.feedback, []),
      settings: mw4Settings()
    }
  };
}
function saveBackupFile(name, data, doneText){
  const text = data && data.__rawText != null ? data.__rawText
    : JSON.stringify(data, null, 1);
  if (bridge && bridge.saveTextFile){
    bridge.saveTextFile(name, text);
    $("#backup-status").textContent = "已打开系统保存窗口，选个位置存好备份文件。";
  } else {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], {type: "application/json"}));
    a.download = name; a.click();
    $("#backup-status").textContent = doneText;
  }
}
function stateForExport(){
  const st = gatherState();
  if (!$("#backup-include-chats").checked) st.chats = [];
  return st;
}
$("#btn-backup-export").addEventListener("click", () => {
  if (!FORMAL.guard("导出备份")) return;
  saveBackupFile("莫问小馆备份.json",
    window.BACKUP.toApkFormat(stateForExport()),
    "完整备份 v3 已导出（不含密钥，含 SHA-256 校验字段）。");
});
$("#btn-backup-encrypted").addEventListener("click", async () => {
  if (!FORMAL.guard("导出加密备份")) return;
  const pw = $("#backup-password").value;
  try {
    const enc = await RESEARCH.encryptBackup(
      window.BACKUP.toApkFormat(stateForExport()), pw);
    saveBackupFile("莫问小馆加密备份.json", enc,
      "加密备份已导出（AES-256-GCM，口令丢失无法恢复）。");
    $("#backup-password").value = "";
  } catch (e){ $("#backup-status").textContent = "加密导出失败：" + AI.friendlyError(e); }
});
$("#btn-backup-export-space").addEventListener("click", () => {
  if (!FORMAL.guard("导出备份")) return;
  const {data, skipped} = window.BACKUP.toSpaceFormat(stateForExport(), CATALOG, {
    deepOrder: AI.DEEP_SECTIONS,
    chartFor: r => {
      const chart = r.kind === "birth" && r.input
        ? window.PAIPAN.computeChart(r.input)
        : window.PAIPAN.chartFromPillars(r.pillars);
      const gender = r.input && r.input.gender === "female" ? "女" : "男";
      return {gender, dayMaster: r.pillars[2][0],
        pillars: chart.detail.map(d => ({label: d.label, ganzhi: d.pillar,
          stem: d.pillar[0], branch: d.pillar[1],
          stemWx: d.stemElem, branchWx: d.branchElem, tenGod: d.tenGod,
          hidden: d.hidden.map(h => ({stem: h.stem, tenGod: h.tenGod})),
          nayin: d.nayin})),
        wxCounts: Object.entries(chart.wuxingSurface)
          .map(([wx, count]) => ({wx, count})),
        kongWang: chart.kongwang.join(""), relations: chart.relations};
    }});
  saveBackupFile("八字命理书库备份-空间版.json", data,
    "空间版备份已导出，可导入空间版书库。");
  const skippedTotal = Object.values(skipped).reduce((a, b) => a + b, 0);
  if (skippedTotal)
    $("#backup-status").textContent += ` 有 ${skippedTotal} 条无法映射已跳过。`;
});
let pendingImport = null;
const COUNT_LABELS = {favs: "段落收藏", bookmarks: "段落收藏", reports: "报告",
  chats: "对话", messages: "消息", userBooks: "收藏/进度", userNotes: "笔记",
  qaHistory: "问答历史", askHist: "查典历史", progress: "阅读进度",
  settings: "设置", lastBirth: "出生表单", lastPillars: "手动四柱", askMode: "证据模式",
  research: "研究数据", "research.profiles": "命盘档案", "research.reports": "研究报告",
  "research.notes": "研究笔记", "research.topics": "专题", local4: "4.0 研究数据",
  "local4.projects": "研究项目", "local4.basket": "引用篮",
  "local4.termFavs": "术语收藏", "local4.feedback": "反馈草稿",
  "research.settings": "研究设置", "research.conclusions": "结论记录",
  "local4.settings": "4.0 设置"};
$("#backup-import").addEventListener("click", e => { if (!FORMAL.guard("导入备份")) e.preventDefault(); });
$("#backup-import").addEventListener("change", e => {
  const file = e.target.files[0]; if (!file) return;
  file.text().then(async t => {
    let text = t;
    let head = null;
    try { head = JSON.parse(t); } catch (err) { /* parseBackup 会报 */ }
    if (head && head.encrypted){
      const pw = $("#backup-password").value;
      if (!pw) throw new Error("这是加密备份，先在上方填口令再选文件导入");
      const plain = await RESEARCH.decryptBackup(head, pw);
      text = JSON.stringify(plain);
      $("#backup-password").value = "";
    }
    const parsed = window.BACKUP.parseBackup(text, CATALOG,
      {deepOrder: AI.DEEP_SECTIONS});
    if (parsed.kind !== "space" && parsed.kbVersion !== "kb66-2027-01-01"){
      parsed.patch = remapKb65Deep(parsed.patch);
      parsed.warnings = (parsed.warnings || []).concat(
        "这是旧版（65篇）备份，典籍编号已自动对齐新66篇。");
    }
    pendingImport = parsed;
    const preview = RESEARCH.previewImport(gatherState(), parsed.patch);
    const parts = preview.rows.map(r =>
      `${COUNT_LABELS[r.field] || r.field} ${r.total}（新增 ${r.add} / 冲突 ${r.conflict}）`);
    const skippedTotal = Object.values(parsed.skipped || {})
      .reduce((a, b) => a + b, 0);
    $("#backup-preview").innerHTML =
      `<p class="hint">这是${parsed.kind === "space" ? "空间版" : "莫问小馆"}备份 v${parsed.version}` +
      `${parsed.exportedAt ? "（导出于 " + esc(String(parsed.exportedAt).slice(0, 10)) + "）" : ""}` +
      `${parsed.checksum === "ok" ? "，SHA-256 校验通过" : "，无校验字段（旧版备份）"}，含：${esc(parts.join("、") || "无数据")}。` +
      `合计新增 ${preview.add}、冲突 ${preview.conflict}、跳过 ${skippedTotal}。` +
      esc((parsed.warnings || []).join("")) +
      `按所选合并策略导入（默认合并且同 id 保留本机），导入前自动存回滚点。</p>` +
      `<div class="row"><button id="btn-import-confirm" class="primary">确认导入</button>` +
      `<button id="btn-import-cancel" class="ghost">取消</button></div>`;
    $("#btn-import-confirm").addEventListener("click", applyPendingImport);
    $("#btn-import-cancel").addEventListener("click", () => {
      pendingImport = null; $("#backup-preview").innerHTML = "";
      $("#backup-status").textContent = "已取消导入，本机数据未动。";
    });
    $("#backup-status").textContent = "已读到备份文件，请核对上面条数。";
  }).catch(err => {
    pendingImport = null; $("#backup-preview").innerHTML = "";
    $("#backup-status").textContent = "导入失败：" + AI.friendlyError(err);
  });
  e.target.value = "";
});
function applyStatePatch(patch){
  Object.entries(patch).forEach(([k, v]) => {
    if (k === "settings"){
      store.set("theme", v.theme || "light");
      store.set("font", v.font || 18);
      store.set("paper", v.paper || "xuan");
    } else if (k === "local4" && v){
      if (Array.isArray(v.projects)) store.set(MW4.KEYS.projects, v.projects);
      if (Array.isArray(v.basket)) store.set(MW4.KEYS.basket, v.basket);
      if (Array.isArray(v.termFavs)) store.set(MW4.KEYS.termFavs, v.termFavs);
      if (Array.isArray(v.feedback)) store.set(MW4.KEYS.feedback, v.feedback);
      if (v.settings) store.set(MW4.KEYS.settings, v.settings);
    } else if (k === "research" && v){
      if (Array.isArray(v.profiles)) store.set(RESEARCH.KEYS.profiles, v.profiles);
      if (Array.isArray(v.reports)) store.set(RESEARCH.KEYS.reports, v.reports);
      if (Array.isArray(v.notes)) store.set(RESEARCH.KEYS.notes, v.notes);
      if (Array.isArray(v.topics)) store.set(RESEARCH.KEYS.topics, v.topics);
      if (v.conclusions) store.set("mw31.conclusions", v.conclusions);
      if (v.settings) store.set("mw31.settings", v.settings);
    } else store.set(k, v);
  });
}
function refreshAllViews(){
  applySettings(); renderFavs(); renderNotes(); renderLibrary();
  renderWorkbenchHome(); renderProfiles(); renderRReports();
  renderTopics(); renderRNotes();
  renderReports(); restoreBirthForm(); renderAskChartOptions(); renderChat();
  renderLocal4All();
  $("#ask-mode").value = store.get("askMode", "local");
}
let importApplying = false;
function applyPendingImport(){
  if (!FORMAL.guard("导入备份")) return;
  if (!pendingImport || importApplying) return;
  importApplying = true;
  const confirmBtn = $("#btn-import-confirm");
  if (confirmBtn) confirmBtn.disabled = true;
  const snapshot = gatherState();
  try {
    if (!store.set(RESEARCH.KEYS.rollback, RESEARCH.makeRollback(snapshot)))
      throw new Error("回滚点保存失败（存储空间可能不足），已取消导入，本机数据未动。");
    const strategy = $("#backup-merge") ? $("#backup-merge").value : "merge";
    const merged = RESEARCH.mergeState(gatherState(), pendingImport.patch, strategy);
    const patch = {};
    Object.keys(pendingImport.patch).forEach(k => { patch[k] = merged[k]; });
    applyStatePatch(patch);
    if (patch.chats && patch.chats.length)
      store.set("activeChatId", patch.chats[0].id);
    pendingImport = null;
    $("#backup-preview").innerHTML = "";
    refreshAllViews();
    importApplying = false;
    $("#backup-status").textContent =
      `导入成功（${strategy === "replace" ? "整字段替换" : strategy === "overwrite" ? "覆盖同 id" : "合并保留本机同 id"}）：收藏 ${store.get("favs", []).length} 条、报告 ${store.get("reports", []).length} 份、档案 ${getProfiles().length} 份。可点「恢复到上次导入前」回滚。`;
    toast("备份导入成功");
  } catch (err){
    try { applyStatePatch(snapshot); refreshAllViews(); } catch (e2) {}
    importApplying = false;
    if (confirmBtn) confirmBtn.disabled = false;
    $("#backup-status").textContent = "导入失败，已尝试恢复导入前状态：" + AI.friendlyError(err);
  }
}
$("#btn-rollback").addEventListener("click", e => {
  if (!FORMAL.guard("恢复备份")) return;
  const rb = store.get(RESEARCH.KEYS.rollback, null);
  if (!rb || !rb.state){ $("#backup-status").textContent = "还没有回滚点（导入备份时会自动生成）。"; return; }
  twoStepClear(e.currentTarget, "恢复到上次导入前", () => {
    applyStatePatch(rb.state);
    refreshAllViews();
    $("#backup-status").textContent = "已恢复到上次导入前（" + fmtTime(rb.at) + "）。";
    toast("已回滚");
  });
});
$("#btn-clear-chats").addEventListener("click", e =>
  twoStepClear(e.currentTarget, "清除 AI 对话", () => {
    RESEARCH.CLEAR_SCOPES.chats.keys.forEach(k => store.set(k, k === "chats" ? [] : ""));
    renderChat(); toast("AI 对话已清除");
  }));
$("#btn-clear-all").addEventListener("click", e =>
  twoStepClear(e.currentTarget, "清除全部本地数据", () => {
    RESEARCH.CLEAR_SCOPES.all.keys.forEach(k => store.remove(k));
    currentChart = null; reader = null;
    ["#chat-input", "#ask-input", "#search-input", "#birth-name"].forEach(sel => {
      const el = $(sel); if (el) el.value = "";
    });
    ["#analysis-result", "#deep-area", "#reader-body", "#search-results",
     "#ask-results", "#chat-list"].forEach(sel => {
      const el = $(sel); if (el) el.innerHTML = "";
    });
    refreshAllViews(); applySettings(); keyStatus();
    toast("本地用户数据已清除（含回滚快照与草稿；典籍加密包未动）");
  }));
function renderNotes(){
  const notes = store.get("userNotes", []);
  const el = $("#note-list");
  if (!el) return;
  el.innerHTML = notes.length
    ? notes.map((nt, i) =>
      `<div class="chat-hist-item"><div class="result">
         <span class="src">${esc(nt.title || "笔记")}</span>
         <p>${esc(nt.content || nt.body || "")}</p></div>
       <button class="ghost" data-notedel="${i}" aria-label="删除这条笔记">删除</button></div>`).join("")
    : `<p class="hint">还没有自由笔记。空间版备份导入的笔记会出现在这里。</p>`;
  $$("#note-list [data-notedel]").forEach(b => b.addEventListener("click", () => {
    if (b.dataset.confirm !== "1"){
      b.dataset.confirm = "1"; b.textContent = "确认删除？";
      setTimeout(() => { b.dataset.confirm = ""; b.textContent = "删除"; }, 3000);
      return;
    }
    const list = store.get("userNotes", []);
    list.splice(+b.dataset.notedel, 1);
    store.set("userNotes", list); renderNotes(); toast("笔记已删除");
  }));
}
const arr = v => Array.isArray(v) ? v : [];
function getProfiles(){ return store.get(RESEARCH.KEYS.profiles, []); }
function setProfiles(v){ store.set(RESEARCH.KEYS.profiles, v); renderProfiles(); renderWorkbenchHome(); }
function getRReports(){ return store.get(RESEARCH.KEYS.reports, []); }
function getRNotes(){ return store.get(RESEARCH.KEYS.notes, []); }
function getTopics(){ return store.get(RESEARCH.KEYS.topics, []); }
function fmtTime(ts){ const d = new Date(ts); return ts && !isNaN(d.getTime()) ? d.toLocaleString("zh-CN", {hour12: false}) : "日期未知"; }
function renderWorkbenchHome(){
  const el = $("#workbench-home"); if (!el) return;
  const profiles = getProfiles().filter(p => !p.archived);
  const reports = getRReports();
  const notes = getRNotes();
  const recent = profiles.slice().sort((a, b) => b.updatedAt - a.updatedAt)[0];
  const wb4 = MW4.workbenchData({profiles: getProfiles(), rreports: reports,
    projects: getProjects(), basket: getBasket(), favs: store.get("favs", []),
    progress: store.get("progress", null)});
  el.innerHTML = `<div class="workbench"><h2>研究工作台</h2>
    <p class="hint">命盘档案 ${profiles.length} 份 · 研究报告 ${reports.length} 份 · 研究笔记 ${notes.length} 条 · 研究项目 ${wb4.counts.projects} 个 · 待整理证据 ${wb4.pendingEvidenceCount} 条${recent ? " · 最近档案：" + esc(recent.displayName) : ""}${wb4.recentReport ? " · 最近报告：" + esc(wb4.recentReport.title) : ""}</p>
    <div class="wb-grid">
      <button data-wb="profiles"><b>命盘档案</b>多方案并列、当前采用</button>
      <button data-wb="chart"><b>新建排盘</b>出生/手动/粘贴识别</button>
      <button data-wb="evidence"><b>证据检索</b>稳定引用 ID、筛选</button>
      <button data-wb="library"><b>个人研究库</b>专题、摘录、批注</button>
    </div></div>`;
  $$("#workbench-home [data-wb]").forEach(b => b.addEventListener("click", () => {
    const k = b.dataset.wb;
    if (k === "profiles"){ showView("analysis"); setTimeout(() => $("#profile-card").scrollIntoView({block: "start"}), 60); }
    else if (k === "chart"){ showView("analysis"); }
    else if (k === "evidence"){ showView("search"); setTimeout(() => $("#search-input").focus(), 60); }
    else { showView("mine"); setTimeout(() => $("#research-library-card").scrollIntoView({block: "start"}), 60); }
  }));
}
function saveCurrentToProfile(){
  if (!currentChart){ toast("先排一张命盘"); return; }
  const scheme = RESEARCH.schemeFromChart({name: "方案 " + new Date().toLocaleDateString("zh-CN"),
    kind: currentChart.kind, input: currentChart.input, chart: currentChart.chart});
  const profiles = getProfiles();
  const same = profiles.find(p => !p.locked && p.displayName === currentChart.title
    && arr(p.schemes).length);
  if (same){
    const updated = RESEARCH.addScheme(same, scheme, {makeCurrent: true});
    setProfiles(profiles.map(p => p.id === same.id ? updated : p));
    toast("已作为新方案并列存入档案「" + same.displayName + "」，并设为当前采用");
  } else {
    const profile = RESEARCH.createProfile({displayName: currentChart.title,
      birth: currentChart.input, scheme});
    setProfiles([profile].concat(profiles));
    toast("已存入命盘档案");
  }
  $("#profile-card").scrollIntoView({block: "start"});
}
function makeResearchReportFromCurrent(){
  if (!currentChart){ toast("先排一张命盘"); return; }
  const scheme = RESEARCH.schemeFromChart({kind: currentChart.kind,
    input: currentChart.input, chart: currentChart.chart});
  const profile = getProfiles().find(p => arr(p.schemes)
    .some(s => arr(s.pillars).join() === currentChart.chart.pillars.join()));
  const report = RESEARCH.createResearchReport({
    title: currentChart.title + " 研究报告", profile, scheme, chart: currentChart.chart});
  store.set(RESEARCH.KEYS.reports, [report].concat(getRReports()));
  renderRReports(); renderWorkbenchHome();
  showView("mine");
  setTimeout(() => { openRReport(report.id);
    $("#research-report-card").scrollIntoView({block: "start"}); }, 60);
  toast("研究报告草稿已生成，可编辑各章节");
}
let editingProfileId = "";
function renderProfiles(){
  const list = $("#profile-list"); if (!list) return;
  const q = $("#profile-search") ? $("#profile-search").value : "";
  const showArchived = $("#profile-show-archived") && $("#profile-show-archived").checked;
  const profiles = RESEARCH.searchProfiles(getProfiles(), q, {includeArchived: showArchived});
  list.innerHTML = profiles.length ? profiles.map(p => {
    const pub = RESEARCH.publicProfile(p);
    const cur = arr(p.schemes).find(s => s.id === p.currentSchemeId);
    return `<div class="profile-item">
      <h3>${esc(p.displayName)}${p.locked ? " · 已锁定" : ""}${p.archived ? " · 已归档" : ""} · ${esc(MW4.profileGroup(p))}</h3>
      <p class="hint">${p.locked ? "敏感档案：出生资料与方案细节已隐藏"
        : (cur ? "当前方案：" + esc(cur.name) + " · " + esc(arr(cur.pillars).join(" "))
          + " · " + esc(cur.ruleProfileId) : "暂无排盘方案")}
        · 共 ${arr(p.schemes).length} 套方案 · 更新 ${esc(fmtTime(p.updatedAt))}</p>
      ${arr(p.tags).map(t => `<span class="tag-chip">${esc(t)}</span>`).join("")}
      ${!p.locked && p.note ? `<p>${esc(p.note)}</p>` : ""}
      ${!p.locked ? arr(p.schemes).map(s => `<div class="scheme-row">
        <span class="grow">${esc(s.name)} · ${esc(arr(s.pillars).join(" "))}<br>
        <span class="ev-meta">${esc(s.ruleProfileId)} · ${esc(s.engineVersion)}</span></span>
        ${s.id === p.currentSchemeId ? `<span class="kind-tag">当前采用</span>`
          : `<button class="ghost" data-scheme-current="${esc(p.id)}|${esc(s.id)}">设为当前</button>`}
        <button class="ghost" data-scheme-open="${esc(p.id)}|${esc(s.id)}">打开</button>
      </div>`).join("") : ""}
      <div class="row">
        <button class="ghost" data-profile-edit="${esc(p.id)}">编辑</button>
        <button class="ghost" data-profile-copy="${esc(p.id)}">复制</button>
        <button class="ghost" data-profile-lock="${esc(p.id)}">${p.locked ? "解锁显示" : "锁定隐藏"}</button>
        <button class="ghost" data-profile-archive="${esc(p.id)}">${p.archived ? "取消归档" : "归档"}</button>
        <button class="ghost danger" data-profile-del="${esc(p.id)}">删除档案</button>
      </div></div>`;
  }).join("") : `<p class="hint">还没有命盘档案。排盘后点「存入命盘档案」，或点上方「新建档案」。</p>`;
  const bind = (sel, fn) => $$(sel).forEach(b => b.addEventListener("click", () => fn(b)));
  bind("#profile-list [data-profile-edit]", b => openProfileEditor(b.dataset.profileEdit));
  bind("#profile-list [data-profile-copy]", b => {
    const p = getProfiles().find(x => x.id === b.dataset.profileCopy);
    if (p){ setProfiles([RESEARCH.copyProfile(p)].concat(getProfiles())); toast("档案已复制"); }
  });
  bind("#profile-list [data-profile-lock]", b => {
    setProfiles(getProfiles().map(p => p.id === b.dataset.profileLock
      ? {...p, locked: !p.locked, updatedAt: Date.now()} : p));
  });
  bind("#profile-list [data-profile-archive]", b => {
    const target = getProfiles().find(p => p.id === b.dataset.profileArchive);
    setProfiles(getProfiles().map(p => p.id === b.dataset.profileArchive
      ? (p.archived ? MW4.restoreProfile(p)
         : {...p, archived: true, updatedAt: Date.now()}) : p));
    toast(target && target.archived ? "档案已恢复" : "档案已归档，可在显示已归档中恢复");
    renderMw4Analysis();
  });
  bind("#profile-list [data-profile-del]", b => {
    if (b.dataset.confirm !== "1"){
      b.dataset.confirm = "1"; b.textContent = "再点一次确认删除";
      setTimeout(() => { b.dataset.confirm = ""; b.textContent = "删除档案"; }, 3000);
      return;
    }
    setProfiles(getProfiles().filter(p => p.id !== b.dataset.profileDel));
    toast("档案已删除（原命盘报告不受影响）");
  });
  bind("#profile-list [data-scheme-current]", b => {
    const [pid, sid] = b.dataset.schemeCurrent.split("|");
    setProfiles(getProfiles().map(p => p.id === pid
      ? RESEARCH.setCurrentScheme(p, sid) : p));
    toast("已标记当前采用方案");
  });
  bind("#profile-list [data-scheme-open]", b => {
    const [pid, sid] = b.dataset.schemeOpen.split("|");
    const p = getProfiles().find(x => x.id === pid);
    const s = p && arr(p.schemes).find(x => x.id === sid);
    if (!s) return;
    try {
      const chart = s.inputSnapshot
        ? window.PAIPAN.computeChart(s.inputSnapshot)
        : window.PAIPAN.chartFromPillars(s.pillars);
      renderChart(s.kind, p.displayName, chart, s.inputSnapshot);
      $("#analysis-result").scrollIntoView({block: "start"});
    } catch (e){ toast("打开方案失败：" + AI.friendlyError(e)); }
  });
}
function openProfileEditor(id){
  const existing = getProfiles().find(x => x.id === id);
  if (existing && existing.locked && !window.confirm("这是敏感锁定档案，确定要打开编辑吗？备注将显示。")) return;
  editingProfileId = id || "";
  const p = existing || RESEARCH.createProfile({});
  $("#profile-editor").innerHTML = `<div class="editor-box">
    <h3>${id ? "编辑档案" : "新建档案"}</h3>
    <label class="setting">称呼<input id="pf-name" value="${esc(p.displayName)}" autocomplete="off"></label>
    <label class="setting">标签（逗号分隔）<input id="pf-tags" value="${esc(arr(p.tags).join("，"))}" autocomplete="off"></label>
    <label class="setting">分组<select id="pf-group">${MW4.PROFILE_GROUPS.map(g =>
      `<option value="${esc(g)}" ${MW4.profileGroup(p) === g ? "selected" : ""}>${esc(g)}</option>`).join("")}</select></label>
    <label class="setting">备注<textarea id="pf-note" rows="2">${esc(p.note || "")}</textarea></label>
    <label class="check-row"><input type="checkbox" id="pf-locked" ${p.locked ? "checked" : ""}> 敏感档案锁定/隐藏</label>
    <div class="row"><button id="pf-save" class="primary">保存档案</button>
    <button id="pf-cancel" class="ghost">取消</button></div></div>`;
  $("#profile-editor").scrollIntoView({block: "start"});
  $("#pf-cancel").addEventListener("click", () => { $("#profile-editor").innerHTML = ""; });
  $("#pf-save").addEventListener("click", () => {
    const data = {displayName: $("#pf-name").value.trim() || "未命名档案",
      tags: RESEARCH.tagsOf($("#pf-tags").value.split(/[,，]/)),
      note: $("#pf-note").value, group: $("#pf-group").value,
      locked: $("#pf-locked").checked,
      updatedAt: Date.now()};
    if (editingProfileId)
      setProfiles(getProfiles().map(x => x.id === editingProfileId ? {...x, ...data} : x));
    else setProfiles([RESEARCH.createProfile(data)].concat(getProfiles()));
    $("#profile-editor").innerHTML = "";
    toast("档案已保存");
  });
}
let editingRReportId = "";
function renderRReports(){
  const list = $("#rreport-list"); if (!list) return;
  const reports = getRReports();
  list.innerHTML = reports.length ? reports.map(r => `<div class="rreport-item">
    <h3>${esc(r.title)}</h3>
    <p class="hint">${{draft: "草稿", done: "已完成", archived: "已归档"}[r.status] || r.status}
      · 更新 ${esc(fmtTime(r.updatedAt))} · 版本 ${arr(r.versions).length} · 引用 ${arr(r.evidence).length} 条</p>
    <div class="row"><button class="ghost" data-rreport-open="${esc(r.id)}">编辑</button>
    <button class="ghost danger" data-rreport-del="${esc(r.id)}">删除</button></div></div>`).join("")
    : `<p class="hint">还没有研究报告。排盘后点「生成研究报告」。</p>`;
  $$("#rreport-list [data-rreport-open]").forEach(b =>
    b.addEventListener("click", () => openRReport(b.dataset.rreportOpen)));
  $$("#rreport-list [data-rreport-del]").forEach(b => b.addEventListener("click", () => {
    if (b.dataset.confirm !== "1"){
      b.dataset.confirm = "1"; b.textContent = "再点一次确认删除";
      setTimeout(() => { b.dataset.confirm = ""; b.textContent = "删除"; }, 3000); return;
    }
    store.set(RESEARCH.KEYS.reports, getRReports().filter(r => r.id !== b.dataset.rreportDel));
    renderRReports(); renderWorkbenchHome(); toast("研究报告已删除");
  }));
}
function openRReport(id){
  const r = getRReports().find(x => x.id === id); if (!r) return;
  editingRReportId = id;
  $("#rreport-editor").innerHTML = `<div class="editor-box">
    <h3>${esc(r.title)}</h3>
    <label class="setting">状态<select id="rr-status">
      <option value="draft" ${r.status === "draft" ? "selected" : ""}>草稿</option>
      <option value="done" ${r.status === "done" ? "selected" : ""}>已完成</option>
      <option value="archived" ${r.status === "archived" ? "selected" : ""}>已归档</option>
    </select></label>
    ${RESEARCH.REPORT_SECTIONS.map(name => `
      <label class="setting">${esc(name)}
      <textarea data-rr-section="${esc(name)}" rows="3">${esc(r.sections[name] || "")}</textarea></label>`).join("")}
    <p class="hint">版本历史：${arr(r.versions).map(v =>
      esc(fmtTime(v.at)) + " " + esc(v.note)).join("；")}</p>
    <h3 class="sub-h">章节排序</h3>
    <div id="rr-order">${MW4.reportSectionOrder(r, RESEARCH.REPORT_SECTIONS).map(name =>
      `<div class="scheme-row"><span class="grow">${esc(name)}</span>
       <button class="ghost" data-rr-up="${esc(name)}" aria-label="上移${esc(name)}">上移</button>
       <button class="ghost" data-rr-down="${esc(name)}" aria-label="下移${esc(name)}">下移</button></div>`).join("")}</div>
    <div class="row"><button class="ghost" id="rr-preview-btn">导出前预览</button>
    <button class="ghost" id="rr-privacy-btn">隐私检查</button>
    <button class="ghost" id="rr-rollback-btn">回滚到上一版本</button></div>
    <div id="rr-preview" aria-live="polite"></div>
    <label class="check-row"><input type="checkbox" id="rr-redact-name" checked> 导出时移除姓名/称呼</label>
    <label class="check-row"><input type="checkbox" id="rr-redact-time" checked> 导出时移除精确出生时间</label>
    <label class="check-row"><input type="checkbox" id="rr-redact-place" checked> 导出时移除地点/经度</label>
    <div class="row"><button id="rr-save" class="primary">保存报告</button>
    <button id="rr-export" class="ghost">导出文本（含脚注）</button>
    <button id="rr-export-png" class="ghost">导出图片</button>
    <button id="rr-export-pdf" class="ghost">导出 PDF</button>
    <button id="rr-close" class="ghost">关闭</button></div>
    <div id="rr-status-text" aria-live="polite"></div></div>`;
  const collect = () => {
    let cur = getRReports().find(x => x.id === editingRReportId) || r;
    $$("#rreport-editor [data-rr-section]").forEach(t => {
      if (cur.sections[t.dataset.rrSection] !== t.value)
        cur = RESEARCH.updateReportSection(cur, t.dataset.rrSection, t.value);
    });
    cur = {...cur, status: $("#rr-status").value, updatedAt: Date.now()};
    return cur;
  };
  $("#rr-save").addEventListener("click", () => {
    const cur = collect();
    store.set(RESEARCH.KEYS.reports,
      getRReports().map(x => x.id === cur.id ? cur : x));
    renderRReports(); openRReport(cur.id); toast("研究报告已保存，版本已记录");
  });
  $("#rr-export").addEventListener("click", () => {
    if (!FORMAL.guard("导出研究报告")) return;
    let cur = collect();
    const profile = getProfiles().find(p => p.id === cur.profileId);
    cur = RESEARCH.redactReport(cur, {
      removeName: $("#rr-redact-name").checked, name: profile ? profile.displayName : "",
      removeBirthTime: $("#rr-redact-time").checked,
      removePlace: $("#rr-redact-place").checked, removeChat: true});
    saveBackupFile((cur.title || "研究报告") + ".txt",
      {__rawText: RESEARCH.reportToText(cur)}, "研究报告文本已导出（含引用脚注）。");
  });
  const redactedCollect = () => {
    let cur = collect();
    const profile = getProfiles().find(p => p.id === cur.profileId);
    return RESEARCH.redactReport(cur, {
      removeName: $("#rr-redact-name").checked, name: profile ? profile.displayName : "",
      removeBirthTime: $("#rr-redact-time").checked,
      removePlace: $("#rr-redact-place").checked, removeChat: true});
  };
  $$("#rreport-editor [data-rr-up], #rreport-editor [data-rr-down]").forEach(b =>
    b.addEventListener("click", () => {
      const cur = collect();
      const moved = MW4.moveSection(cur, b.dataset.rrUp || b.dataset.rrDown,
        b.dataset.rrUp ? -1 : 1, RESEARCH.REPORT_SECTIONS);
      store.set(RESEARCH.KEYS.reports,
        getRReports().map(x => x.id === moved.id ? moved : x));
      renderRReports(); openRReport(moved.id); toast("章节顺序已更新");
    }));
  $("#rr-preview-btn").addEventListener("click", () => {
    const cur = redactedCollect();
    $("#rr-preview").innerHTML = `<div class="editor-box"><h3>导出前预览（已按脱敏选项）</h3>
      <pre class="preview-pre">${esc(MW4.researchReportText(cur, RESEARCH.REPORT_SECTIONS))}</pre></div>`;
  });
  $("#rr-privacy-btn").addEventListener("click", () => {
    const cur = collect();
    const profile = getProfiles().find(p => p.id === cur.profileId);
    const check = MW4.privacyCheckReport(cur, {name: profile ? profile.displayName : ""});
    $("#rr-preview").innerHTML = `<p class="hint">隐私检查：${esc(check.text)}${check.ok ? "" : " 建议勾选下方脱敏后再导出。"}</p>`;
  });
  $("#rr-rollback-btn").addEventListener("click", () => {
    const cur = getRReports().find(x => x.id === editingRReportId) || r;
    const idx = arr(cur.versions).map((v, i) => v.snapshot ? i : -1).filter(i => i >= 0).pop();
    if (idx == null){ toast("还没有可回滚的版本快照，先保存一次修改"); return; }
    try {
      const rolled = MW4.rollbackReport(cur, idx);
      store.set(RESEARCH.KEYS.reports,
        getRReports().map(x => x.id === rolled.id ? rolled : x));
      renderRReports(); openRReport(rolled.id); toast("已回滚到上一版本（回滚本身也留了版本）");
    } catch(e){ toast(AI.friendlyError(e)); }
  });
  const exportResearch = format => {
    if (!FORMAL.guard("导出研究报告")) return;
    const cur = redactedCollect();
    const doc = MW4.researchReportDoc(cur, RESEARCH.REPORT_SECTIONS,
      {exportedAt: new Date().toISOString()});
    const text = MW4.researchReportText(cur, RESEARCH.REPORT_SECTIONS);
    const base = window.REPORT_EXPORT.safeFilename(doc.title, "x").replace(/\.x$/, "");
    if (!bridge || !bridge.exportReport){
      toast("图片/PDF 导出要在莫问小馆应用内使用；文本导出可用");
      return;
    }
    $("#rr-status-text").textContent = "正在生成" + (format === "png" ? "图片" : " PDF") + "…";
    bridge.exportReport(format, "save", base, JSON.stringify(doc), text);
  };
  $("#rr-export-png").addEventListener("click", () => exportResearch("png"));
  $("#rr-export-pdf").addEventListener("click", () => exportResearch("pdf"));
  $("#rr-close").addEventListener("click", () => { $("#rreport-editor").innerHTML = ""; });
}
function renderTopics(){
  const el = $("#topic-list"); if (!el) return;
  const topics = getTopics();
  el.innerHTML = topics.length ? topics.map(t => `<div class="topic-item">
    <h3>${esc(t.name)}</h3>
    <p class="hint">摘录 ${arr(t.refs).length} 条</p>
    ${arr(t.refs).map(r => `<button class="ev-item" data-book="${esc(r.book_id)}" data-block="${r.block_id}">
      <span class="src">《${esc(r.title)}》 ${esc(r.evidence_id)}</span><p>${esc(r.text)}</p></button>`).join("")}
    <div class="row"><button class="ghost danger" data-topic-del="${esc(t.id)}">删除专题</button></div>
  </div>`).join("") : `<p class="hint">还没有专题。</p>`;
  bindResultJumps("#topic-list");
  $$("#topic-list [data-topic-del]").forEach(b => b.addEventListener("click", () => {
    if (b.dataset.confirm !== "1"){
      b.dataset.confirm = "1"; b.textContent = "再点一次确认删除";
      setTimeout(() => { b.dataset.confirm = ""; b.textContent = "删除专题"; }, 3000); return;
    }
    store.set(RESEARCH.KEYS.topics, getTopics().filter(t => t.id !== b.dataset.topicDel));
    renderTopics(); toast("专题已删除（摘录原文仍在典籍中）");
  }));
}
function addExcerptToFirstTopic(hit){
  let topics = getTopics();
  if (!topics.length){
    topics = RESEARCH.PRESET_TOPICS.map(n => RESEARCH.createTopic(n));
  }
  const ref = RESEARCH.excerptRef(hit);
  const names = topics.map((t, i) => (i + 1) + "." + t.name).join(" ");
  const pick = window.prompt ? window.prompt("加入哪个专题？输入编号：" + names, "1") : "1";
  if (pick == null) return;
  const pickN = parseInt(pick, 10);
  if (!pickN || pickN < 1 || pickN > topics.length){ toast("编号不对，未加入专题"); return; }
  const idx = pickN - 1;
  topics[idx] = RESEARCH.addRefToTopic(topics[idx], ref);
  store.set(RESEARCH.KEYS.topics, topics);
  renderTopics();
  toast("已加入专题「" + topics[idx].name + "」，引用 " + ref.evidence_id);
}
let editingNoteId = "";
function renderRNotes(){
  const el = $("#rnote-list"); if (!el) return;
  const q = $("#note-search") ? $("#note-search").value : "";
  const notes = RESEARCH.searchNotes(getRNotes(), q);
  el.innerHTML = notes.length ? notes.map(n => `<div class="rnote-item">
    <h3>${esc(n.title)}</h3>
    ${arr(n.tags).map(t => `<span class="tag-chip">${esc(t)}</span>`).join("")}
    ${n.source ? `<p class="ev-meta">来源：《${esc(n.source.title || "")}》 ${esc(n.source.evidence_id || "")}</p>` : ""}
    <div class="md-body">${RESEARCH.markdownToHtml(n.body)}</div>
    <p class="hint">更新 ${esc(fmtTime(n.updatedAt))}</p>
    <div class="row"><button class="ghost" data-rnote-edit="${esc(n.id)}">编辑</button>
    <button class="ghost danger" data-rnote-del="${esc(n.id)}">删除</button></div></div>`).join("")
    : `<p class="hint">还没有研究笔记。点「新建笔记」，或在检索结果把摘录加入专题。</p>`;
  $$("#rnote-list [data-rnote-edit]").forEach(b =>
    b.addEventListener("click", () => openNoteEditor(b.dataset.rnoteEdit)));
  $$("#rnote-list [data-rnote-del]").forEach(b => b.addEventListener("click", () => {
    if (b.dataset.confirm !== "1"){
      b.dataset.confirm = "1"; b.textContent = "再点一次确认删除";
      setTimeout(() => { b.dataset.confirm = ""; b.textContent = "删除"; }, 3000); return;
    }
    store.set(RESEARCH.KEYS.notes, getRNotes().filter(n => n.id !== b.dataset.rnoteDel));
    renderRNotes(); renderWorkbenchHome(); toast("笔记已删除");
  }));
}
let noteSaveTimer = null;
function openNoteEditor(id){
  clearTimeout(noteSaveTimer); noteSaveTimer = null;
  editingNoteId = id || "";
  const n = getRNotes().find(x => x.id === id) || RESEARCH.createNote({});
  $("#rnote-editor").innerHTML = `<div class="editor-box">
    <label class="setting">标题<input id="rn-title" value="${esc(n.title)}" autocomplete="off"></label>
    <label class="setting">标签（逗号分隔）<input id="rn-tags" value="${esc(arr(n.tags).join("，"))}" autocomplete="off"></label>
    <label class="setting">正文（Markdown 基础格式）
      <textarea id="rn-body" rows="6" placeholder="# 标题&#10;- 要点&#10;**重点**">${esc(n.body)}</textarea></label>
    <p class="save-state" id="rn-save-state">自动保存：输入后约 1 秒保存</p>
    <div class="row"><button id="rn-close" class="ghost">完成</button></div></div>`;
  const boundId = editingNoteId;
  const save = () => {
    const titleEl = $("#rn-title"); if (!titleEl) return;
    const data = {title: titleEl.value.trim() || "笔记",
      tags: RESEARCH.tagsOf($("#rn-tags").value.split(/[,，]/)),
      body: $("#rn-body").value, updatedAt: Date.now()};
    if (!boundId && !editingNoteId && !data.body.trim()
        && (data.title === "笔记" || !titleEl.value.trim())) return;
    let notes = getRNotes();
    if (editingNoteId) notes = notes.map(x => x.id === editingNoteId ? {...x, ...data} : x);
    else {
      const created = RESEARCH.createNote(data);
      editingNoteId = created.id;
      notes = [created].concat(notes);
    }
    store.set(RESEARCH.KEYS.notes, notes);
    $("#rn-save-state").textContent = "已自动保存 " + fmtTime(Date.now());
    renderWorkbenchHome();
  };
  ["rn-title", "rn-tags", "rn-body"].forEach(id2 =>
    $("#" + id2).addEventListener("input", () => {
      $("#rn-save-state").textContent = "保存中…";
      clearTimeout(noteSaveTimer); noteSaveTimer = setTimeout(save, 900);
    }));
  $("#rn-close").addEventListener("click", () => {
    clearTimeout(noteSaveTimer); noteSaveTimer = null;
    save(); $("#rnote-editor").innerHTML = ""; renderRNotes();
  });
  $("#rnote-editor").scrollIntoView({block: "start"});
}
function bindResearchLibrary(){
  $("#btn-topic-new").addEventListener("click", () => {
    const name = $("#topic-new-name").value.trim();
    if (!name){ toast("先写专题名"); return; }
    store.set(RESEARCH.KEYS.topics, [RESEARCH.createTopic(name)].concat(getTopics()));
    $("#topic-new-name").value = ""; renderTopics(); toast("专题已新建");
  });
  $("#btn-note-new").addEventListener("click", () => openNoteEditor(""));
  $("#note-search").addEventListener("input", renderRNotes);
  $("#btn-notes-export").addEventListener("click", () => {
  if (!FORMAL.guard("导出研究笔记")) return;
    saveBackupFile("莫问小馆研究笔记.txt",
      {__rawText: RESEARCH.notesToText(getRNotes())}, "研究笔记已导出。");
  });
  $("#btn-profile-new").addEventListener("click", () => openProfileEditor(""));
  $("#profile-search").addEventListener("input", renderProfiles);
  $("#profile-show-archived").addEventListener("change", renderProfiles);
}
const MW4 = window.MW4;
const mw4Timings = {startupMs: null, lastSearchMs: null, lastChartMs: null};
let mw4Dirty = false, mw4BasketLimit = 50, mw4ProjectLimit = 50;
function mw4Settings(){ return {...MW4.defaultSettings(), ...store.get(MW4.KEYS.settings, {})}; }
function setMw4Settings(patch){ const s = {...mw4Settings(), ...patch}; store.set(MW4.KEYS.settings, s); return s; }
function getProjects(){ return store.get(MW4.KEYS.projects, []); }
function setProjects(v){ store.set(MW4.KEYS.projects, v); renderProjects(); renderWorkbenchHome(); renderMw4Home(); }
function getBasket(){ return store.get(MW4.KEYS.basket, []); }
function setBasket(v){ store.set(MW4.KEYS.basket, v); renderBasket(); renderWorkbenchHome(); renderMw4Home(); }
function copyText(text, doneMsg){
  const done = () => toast(doneMsg || "已复制");
  if (navigator.clipboard && navigator.clipboard.writeText)
    navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
  else fallbackCopy(text, done);
}
function fallbackCopy(text, done){
  const ta = document.createElement("textarea");
  ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
  document.body.appendChild(ta); ta.select();
  let okCopy = false;
  try { okCopy = document.execCommand("copy"); } catch(e){}
  if (okCopy) done(); else toast("复制失败，请长按选中文本复制");
  ta.remove();
}
function shareOrSaveText(title, text, filename){
  if (bridge && bridge.shareText){ bridge.shareText(title, text); toast("已打开系统分享"); return; }
  saveBackupFile(filename || (title + ".txt"), {__rawText: text}, title + "已导出。");
}
function diagLog(kind, message, ms){
  if (!mw4Settings().diagEnabled) return;
  const list = store.get(MW4.KEYS.diag, []);
  list.unshift(MW4.diagEntry(kind, message, ms));
  store.set(MW4.KEYS.diag, list.slice(0, 200));
}
window.addEventListener("error", e => diagLog("error", e.message || "未知错误"));
function renderMw4Home(){
  const el = $("#mw4-home-extra"); if (!el) return;
  const s = mw4Settings();
  const online = bridge && bridge.isOnline ? !!bridge.isOnline() : navigator.onLine;
  const status = MW4.localServiceStatus({bookCount: CATALOG.length, online,
    hasAiKey: hasSlot("ai"), hasLingshuKey: hasSlot("lingshu")});
  const wb = MW4.workbenchData({profiles: getProfiles(), rreports: getRReports(),
    projects: getProjects(), basket: getBasket(), favs: store.get("favs", []),
    progress: store.get("progress", null)});
  const progBook = wb.progress && CATALOG.find(b => b.id === wb.progress.bookId);
  el.innerHTML =
    (s.announceDismissed === MW4.ANNOUNCE.id ? "" :
      `<div class="card mw4-announce"><h2>${esc(MW4.ANNOUNCE.title)}</h2>
       <p class="hint">${esc(MW4.ANNOUNCE.text)}</p>
       <div class="row"><button class="ghost" id="mw4-announce-close">知道了，关闭公告</button></div></div>`) +
    `<div class="card mw4-status"><h2>联网研究状态</h2>
     <p class="hint">${esc(MW4.LOCAL_MODE_TEXT)}</p>
     <ul class="plain-list">${status.map(x =>
       `<li><b>${esc(x.label)}</b>：${esc(x.value)}</li>`).join("")}</ul>
     <div class="row">
       <button class="primary" data-mw4-go="wenming">联网问命 · 双库研究</button>
       <button class="ghost" data-mw4-go="analysis">快捷排盘</button>
       <button class="ghost" id="mw4-new-project-home">发起研究</button>
     </div>
     <p class="hint">最近命盘：${wb.recentProfile ? esc(wb.recentProfile.displayName) : "还没有，排一张盘存入档案"}
       · 最近报告：${wb.recentReport ? esc(wb.recentReport.title) : "还没有研究报告"}
       · 继续阅读：${progBook ? esc(progBook.title) : "还没有阅读记录"}
       · 待整理证据：${wb.pendingEvidenceCount} 条（引用篮共 ${wb.basketCount} 条）</p>
     ${wb.empty ? `<div class="empty-state">从「快捷排盘」开始，或点「联网问命」用双库证据提第一个问题；研究成果会自动汇到这里。</div>` : ""}
    </div>`;
  const close = $("#mw4-announce-close");
  if (close) close.addEventListener("click", () => {
    setMw4Settings({announceDismissed: MW4.ANNOUNCE.id}); renderMw4Home(); toast("公告已关闭");
  });
  $$("#mw4-home-extra [data-mw4-go]").forEach(b =>
    b.addEventListener("click", () => showView(b.dataset.mw4Go)));
  const np = $("#mw4-new-project-home");
  if (np) np.addEventListener("click", () => {
    if (document.documentElement.dataset.mode === "normal"){
      showView("mine");
      toast("研究项目在专业模式：「我的」→ 典籍授权与模式 → 切专业模式");
      return;
    }
    showView("mine");
    setTimeout(() => { const t = $("#mw4-project-title"); if (t){ t.scrollIntoView({block: "center"}); t.focus(); } }, 80);
  });
}
function renderMw4Search(){
  const el = $("#mw4-search-extra"); if (!el) return;
  const favs = MW4.alive(store.get(MW4.KEYS.termFavs, []));
  el.innerHTML = `<div class="card" id="mw4-term-card">
    <h2>术语卡片</h2>
    <p class="hint">不编造定义，只给六十六篇典籍原文语境与出处，点开可核对。</p>
    <div class="row"><input id="mw4-term-input" placeholder="输入术语，如：调候…" autocomplete="off" aria-label="术语">
    <button class="primary" id="mw4-term-go">查术语</button></div>
    <div class="hist-chips">${MW4.TERMS.slice(0, 18).map(t =>
      `<button class="hist-chip" data-mw4-term="${esc(t)}">${esc(t)}</button>`).join("")}</div>
    ${favs.length ? `<p class="hint">术语收藏：${favs.map(f =>
      `<button class="hist-chip" data-mw4-term="${esc(f.term)}">${esc(f.term)}</button>`).join(" ")}</p>` : ""}
    <div id="mw4-term-result" aria-live="polite"></div></div>
    <div class="card" id="mw4-basket-card"><h2>引用篮</h2><div id="mw4-basket"></div></div>`;
  const run = async term => {
    const t = (term || $("#mw4-term-input").value).trim();
    if (!t){ toast("先输入术语"); return; }
    $("#mw4-term-input").value = t;
    $("#mw4-term-result").innerHTML = `<p class="hint">查原文语境中…</p>`;
    try {
      const idx = await loadIndex();
      const card = MW4.termCard(t, idx, CATALOG);
      const isFav = favs.some(f => f.term === t);
      $("#mw4-term-result").innerHTML =
        `<h3 class="sub-h">${esc(card.term)}</h3><p class="hint">${esc(card.definitionNote)}</p>` +
        (card.note ? `<p class="hint">${esc(card.note)}</p>` : "") +
        card.contexts.map(c => `<div class="result">
          <button class="result-main" data-book="${esc(c.book_id)}" data-block="${c.block_id}" style="all:unset;cursor:pointer;display:block;width:100%">
          <span class="src">《${esc(c.title)}》 · ${esc(c.evidence_id)}</span><p>${esc(c.text)}</p></button>
          <div class="row"><button class="ghost" data-basket-ev="${esc(c.evidence_id)}">加入引用篮</button></div></div>`).join("") +
        `<div class="row"><button class="ghost" id="mw4-term-fav">${isFav ? "取消术语收藏" : "收藏术语"}</button></div>`;
      bindResultJumps("#mw4-term-result");
      bindBasketButtons("#mw4-term-result", card.contexts.map(c => ({...c, text: c.fullText})));
      $("#mw4-term-fav").addEventListener("click", () => {
        const r = MW4.toggleTermFav(store.get(MW4.KEYS.termFavs, []), t);
        store.set(MW4.KEYS.termFavs, r.favs); renderMw4Search();
        toast(r.added ? "术语已收藏" : "已取消术语收藏");
      });
    } catch(e){ $("#mw4-term-result").innerHTML = `<p class="error">${esc(AI.friendlyError(e))} 点「查术语」重试。</p>`; }
  };
  $("#mw4-term-go").addEventListener("click", () => run());
  $$("#mw4-search-extra [data-mw4-term]").forEach(b =>
    b.addEventListener("click", () => run(b.dataset.mw4Term)));
  renderBasket();
}
function renderBasket(){
  const el = $("#mw4-basket"); if (!el) return;
  const items = MW4.alive(getBasket());
  if (!items.length){
    el.innerHTML = `<p class="hint">引用篮还是空的。在检索、典籍检索、术语卡或阅读器里点「加入引用篮」，段落会汇到这里，可批量复制、加入专题或研究报告。</p>`;
    return;
  }
  const shown = items.slice(0, mw4BasketLimit);
  el.innerHTML = `<p class="hint">共 ${items.length} 条，待整理 ${items.filter(x => !x.organized).length} 条。勾选后可批量操作。</p>` +
    shown.map(x => `<div class="result">
      <label class="check-row"><input type="checkbox" data-basket-check="${esc(x.id)}"> 选中</label>
      <button class="result-main" data-book="${esc(x.book_id)}" data-block="${x.block_id}" style="all:unset;cursor:pointer;display:block;width:100%">
      <span class="src">《${esc(x.title)}》 · ${esc(x.evidence_id)}${x.organized ? " · 已整理" : ""}</span>
      <p>${esc(x.text)}</p>${x.note ? `<p class="hint">批注：${esc(x.note)}</p>` : ""}</button>
      <div class="row"><button class="ghost" data-basket-copy="${esc(x.id)}">复制</button>
      <button class="ghost" data-basket-topic="${esc(x.id)}">加入专题</button>
      <button class="ghost" data-basket-report="${esc(x.id)}">加入报告</button>
      <button class="ghost danger" data-basket-del="${esc(x.id)}">移除</button></div></div>`).join("") +
    (items.length > shown.length ? `<div class="row"><button class="ghost" id="mw4-basket-more">显示更多（已显示 ${shown.length}/${items.length}）</button></div>` : "") +
    `<div class="row">
      <button class="ghost" id="mw4-basket-copy-sel">批量复制选中</button>
      <button class="ghost" id="mw4-basket-topic-sel">选中加入专题</button>
      <button class="ghost" id="mw4-basket-report-sel">选中加入报告</button>
      <button class="ghost" id="mw4-basket-organized">标记已整理</button>
      <button class="ghost danger" id="mw4-basket-del-sel">批量移除</button>
    </div><div id="mw4-basket-status" aria-live="polite"></div>`;
  bindResultJumps("#mw4-basket");
  const selected = () => $$("#mw4-basket [data-basket-check]:checked").map(c => c.dataset.basketCheck);
  const pickItems = ids => items.filter(x => ids.includes(x.id));
  const needSel = () => { const ids = selected(); if (!ids.length) toast("先勾选引用"); return ids; };
  $$("#mw4-basket [data-basket-copy]").forEach(b => b.addEventListener("click", () => {
    if (!FORMAL.guard("复制引用")) return;
    copyText(MW4.basketCopyText(pickItems([b.dataset.basketCopy])), "引用已复制"); }));
  $$("#mw4-basket [data-basket-del]").forEach(b => b.addEventListener("click", () => {
    setBasket(MW4.basketRemove(getBasket(), [b.dataset.basketDel])); toast("已从引用篮移除");
  }));
  $$("#mw4-basket [data-basket-topic]").forEach(b => b.addEventListener("click", () =>
    basketToTopic(pickItems([b.dataset.basketTopic]))));
  $$("#mw4-basket [data-basket-report]").forEach(b => b.addEventListener("click", () =>
    basketToReport(pickItems([b.dataset.basketReport]))));
  const more = $("#mw4-basket-more");
  if (more) more.addEventListener("click", () => { mw4BasketLimit += 50; renderBasket(); });
  $("#mw4-basket-copy-sel").addEventListener("click", () => {
    if (!FORMAL.guard("批量复制引用")) return;
    const ids = needSel(); if (ids.length) copyText(MW4.basketCopyText(pickItems(ids)), "选中引用已复制");
  });
  $("#mw4-basket-topic-sel").addEventListener("click", () => {
    const ids = needSel(); if (ids.length) basketToTopic(pickItems(ids));
  });
  $("#mw4-basket-report-sel").addEventListener("click", () => {
    const ids = needSel(); if (ids.length) basketToReport(pickItems(ids));
  });
  $("#mw4-basket-organized").addEventListener("click", () => {
    const ids = needSel(); if (ids.length){ setBasket(MW4.basketMarkOrganized(getBasket(), ids)); toast("已标记整理"); }
  });
  $("#mw4-basket-del-sel").addEventListener("click", e => {
    const ids = needSel(); if (!ids.length) return;
    twoStepClear(e.currentTarget, "批量移除", () => {
      setBasket(MW4.basketRemove(getBasket(), ids)); toast("选中引用已移除");
    });
  });
}
function basketToTopic(items){
  if (!items.length) return;
  let topics = getTopics();
  if (!topics.length) topics = RESEARCH.PRESET_TOPICS.map(n => RESEARCH.createTopic(n));
  const names = topics.map((t, i) => (i + 1) + "." + t.name).join(" ");
  const pick = window.prompt ? window.prompt("加入哪个专题？输入编号：" + names, "1") : "1";
  if (pick == null) return;
  const pickN = parseInt(pick, 10);
  if (!pickN || pickN < 1 || pickN > topics.length){ toast("编号不对，未加入专题"); return; }
  const idx = pickN - 1;
  items.forEach(x => { topics[idx] = RESEARCH.addRefToTopic(topics[idx],
    RESEARCH.excerptRef(MW4.basketToEvidence([x])[0])); });
  store.set(RESEARCH.KEYS.topics, topics); renderTopics();
  setBasket(MW4.basketMarkOrganized(getBasket(), items.map(x => x.id)));
  toast("已加入专题「" + topics[idx].name + "」");
}
function basketToReport(items){
  if (!items.length) return;
  const reports = getRReports();
  let report = reports[0];
  if (!report){
    report = RESEARCH.createResearchReport({title: "引用篮研究报告",
      evidence: MW4.basketToEvidence(items)});
    store.set(RESEARCH.KEYS.reports, [report].concat(reports));
  } else {
    const have = new Set(arr(report.evidence).map(e => e.evidence_id));
    const add = MW4.basketToEvidence(items).filter(e => !have.has(e.evidence_id));
    report = {...report, evidence: arr(report.evidence).concat(add), updatedAt: Date.now()};
    store.set(RESEARCH.KEYS.reports, reports.map(r => r.id === report.id ? report : r));
  }
  renderRReports();
  setBasket(MW4.basketMarkOrganized(getBasket(), items.map(x => x.id)));
  toast("已加入研究报告「" + report.title + "」");
}
function addToBasket(ev){
  const r = MW4.basketAdd(getBasket(), ev);
  setBasket(r.basket);
  toast(r.added ? "已加入引用篮 " + r.item.evidence_id : "引用篮里已有这一段");
}
function bindBasketButtons(sel, hits){
  $$(sel + " [data-basket-ev]").forEach(btn => {
    if (btn.dataset.basketBound) return; btn.dataset.basketBound = "1";
    btn.addEventListener("click", () => {
      const h = (hits || []).find(x => x.evidence_id === btn.dataset.basketEv);
      if (h) addToBasket(h);
    });
  });
}
function renderMw4Analysis(){
  const el = $("#mw4-analysis-extra"); if (!el) return;
  const profiles = getProfiles().filter(p => !p.locked && arr(p.schemes).length >= 2);
  el.innerHTML = `<div class="card" id="mw4-timeline-card">
    <h2>大运 · 流年 · 流月时间轴</h2>
    <p class="hint">流年干支以立春换年、流月按流年年干五虎遁以节气为月界、流日按日干支逐日顺推；节气为天文近似，交节前后请复核。</p>
    <div class="row"><button class="primary" id="mw4-timeline-go">查看当前命盘时间轴</button></div>
    <div id="mw4-timeline" aria-live="polite"></div></div>
    <div class="card" id="mw4-compare-card"><h2>方案差异对照</h2>
    ${profiles.length ? `<label class="setting">选择档案<select id="mw4-compare-profile">
      ${profiles.map(p => `<option value="${esc(p.id)}">${esc(p.displayName)}（${arr(p.schemes).length} 套方案）</option>`).join("")}
      </select></label><div class="row"><button class="primary" id="mw4-compare-go">对照前两套方案</button></div>
      <div id="mw4-compare-result" aria-live="polite"></div>`
      : `<p class="hint">同一档案存两套以上方案后，这里可并列对照四柱、输入与规则差异。排盘后点「存入命盘档案」即可积累方案。</p>`}
    </div>`;
  $("#mw4-timeline-go").addEventListener("click", () => {
    const chart = currentChart ? currentChart.chart : null;
    const tl = MW4.timelineForChart(chart || {pillars: store.get("lastPillars", [])});
    $("#mw4-timeline").innerHTML =
      `<p class="hint">${esc(tl.dayunNote)}</p>` +
      (tl.dayun ? `<h3 class="sub-h">大运（${tl.dayun.forward ? "顺排" : "逆排"}）</h3>
        <div class="tbl-wrap"><table><tr><td>大运</td>${tl.dayun.list.map(x => `<td>${esc(x.pillar)}</td>`).join("")}</tr>
        <tr><td>年龄</td>${tl.dayun.list.map(x => `<td>${x.ageFrom}–${x.ageTo}岁</td>`).join("")}</tr>
        <tr><td>约起于</td>${tl.dayun.list.map(x => `<td>${x.yearFrom}年</td>`).join("")}</tr></table></div>`
        : `<p class="hint">先排一张出生命盘，这里会显示大运十步。</p>`) +
      `<h3 class="sub-h">流年干支</h3><div class="tbl-wrap"><table>
        <tr><td>年份</td>${tl.liunian.map(x => `<td>${x.year}</td>`).join("")}</tr>
        <tr><td>干支</td>${tl.liunian.map(x => `<td>${esc(x.ganzhi)}</td>`).join("")}</tr></table></div>
       <p class="hint">${esc(tl.liunian[0] ? tl.liunian[0].note : "")}</p>` +
      (tl.liuyue.length ? `<h3 class="sub-h">流月（${esc(tl.liuyueYear)} ${esc(tl.liuyueYearGanzhi)}年 · 年干${esc(tl.liuyueYearStem)}五虎遁）</h3>
        <div class="tbl-wrap"><table><tr><td>节气</td>${tl.liuyue.map(x => `<td>${esc(x.jie)}</td>`).join("")}</tr>
        <tr><td>流月</td>${tl.liuyue.map(x => `<td>${esc(x.ganzhi)}</td>`).join("")}</tr></table></div>
        <p class="hint">${esc(tl.liuyue[0].note)}</p>`
        : ``) +
      (tl.liuri && tl.liuri.length ? `<h3 class="sub-h">流日（近 ${tl.liuri.length} 日 · 十神对日主）</h3>
        <div class="tbl-wrap"><table><tr><td>日期</td>${tl.liuri.map(x => `<td>${esc(x.date.slice(5))}</td>`).join("")}</tr>
        <tr><td>流日</td>${tl.liuri.map(x => `<td>${esc(x.ganzhi)}</td>`).join("")}</tr>
        <tr><td>十神</td>${tl.liuri.map(x => `<td>${esc(x.tenGod)}</td>`).join("")}</tr></table></div>
        <p class="hint">${esc(tl.liuriNote)}</p>`
        : ``) +
      `<p class="hint">${esc(tl.unsupported)}</p>`;
  });
  const cg = $("#mw4-compare-go");
  if (cg) cg.addEventListener("click", () => {
    const p = getProfiles().find(x => x.id === $("#mw4-compare-profile").value);
    if (!p || arr(p.schemes).length < 2) return;
    const [a, b] = p.schemes;
    const cmp = MW4.compareSchemes(a, b);
    $("#mw4-compare-result").innerHTML =
      `<p class="hint">共 ${cmp.diffCount} 处差异。${esc(cmp.note)}</p>
       <div class="tbl-wrap"><table><tr><td>项目</td><td>${esc(a.name)}</td><td>${esc(b.name)}</td></tr>
       ${cmp.rows.map(r => `<tr${r.diff ? ' class="diff-row"' : ""}><td>${esc(r.label)}${r.diff ? "（不同）" : ""}</td>
         <td>${esc(r.a)}</td><td>${esc(r.b)}</td></tr>`).join("")}</table></div>`;
  });
}
function renderMw4Ai(){
  const el = $("#mw4-ai-extra"); if (!el) return;
  const s = mw4Settings();
  const preset = MW4.AI_PRESETS.find(p => p.id === s.aiPreset) || MW4.AI_PRESETS[0];
  el.innerHTML = `<div class="scope-box">
    <label class="setting">AI 模式预设<select id="mw4-ai-preset" aria-label="AI 模式预设">
      ${MW4.AI_PRESETS.map(p => `<option value="${p.id}" ${p.id === preset.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
    </select></label>
    <p class="hint" id="mw4-preset-hint">${esc(preset.hint)} 默认本地典籍＋问灵枢双库在线研究。</p>
    <p class="hint"><b>发送前逐项开关</b>（关掉的字段不会进入发送内容）：</p>
    ${Object.entries(MW4.SEND_TOGGLE_LABELS).map(([k, label]) =>
      `<label class="check-row"><input type="checkbox" data-send-toggle="${k}"
        ${s.sendToggles[k] ? "checked" : ""}> 发送${esc(label)}</label>`).join("")}
    <label class="check-row"><input type="checkbox" id="mw4-external-toggle"
      ${s.externalEnabled ? "checked" : ""}> 外部资料（问灵枢双库）</label>
    <div class="row">
      <button class="ghost" id="mw4-chat-copy">复制当前对话</button>
      <button class="ghost" id="mw4-chat-clear">清理本地历史</button>
    </div>
    <p class="hint">外部资料只用问灵枢实际返回并标注来源与时间，不抓取冒充；网络异常会明说并可重试。</p>
  </div>`;
  $("#mw4-ai-preset").addEventListener("change", e => {
    const p = MW4.AI_PRESETS.find(x => x.id === e.target.value) || MW4.AI_PRESETS[0];
    setMw4Settings({aiPreset: p.id});
    const rm = $("#research-mode");
    if (rm && p.researchMode && researchMode() !== "noChart"){
      rm.value = p.researchMode;
      rm.dispatchEvent(new Event("change", {bubbles: true}));
    }
    renderMw4Ai(); renderSendScope();
    toast("已切到「" + p.name + "」");
  });
  $$("#mw4-ai-extra [data-send-toggle]").forEach(c => c.addEventListener("change", () => {
    const toggles = {...mw4Settings().sendToggles, [c.dataset.sendToggle]: c.checked};
    setMw4Settings({sendToggles: toggles}); renderSendScope();
  }));
  $("#mw4-external-toggle").addEventListener("change", e => {
    setMw4Settings({externalEnabled: e.target.checked});
    toast(e.target.checked ? "外部资料（灵枢双库）已开启" : "外部资料已关闭，只用本地典籍证据");
    renderSendScope();
  });
  $("#mw4-chat-copy").addEventListener("click", () => {
    if (!FORMAL.guard("复制对话")) return;
    const conv = activeChat();
    if (!conv || !conv.messages.length){ toast("还没有对话可复制"); return; }
    copyText(conv.messages.map(m =>
      (m.role === "user" ? "问：" : "答：") + m.content).join("\n\n"), "对话已复制");
  });
  $("#mw4-chat-clear").addEventListener("click", e =>
    twoStepClear(e.currentTarget, "清理本地历史", () => {
      saveChats([]); store.set("activeChatId", ""); renderChat(); toast("本地对话历史已清理");
    }));
}
let editingProjectId = "";
function renderProjects(){
  const el = $("#mw4-project-list"); if (!el) return;
  const q = $("#mw4-project-search") ? $("#mw4-project-search").value : "";
  const showArchived = $("#mw4-project-archived") && $("#mw4-project-archived").checked;
  const list = MW4.searchProjects(getProjects(), q, {includeArchived: showArchived})
    .slice().sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0));
  const shown = list.slice(0, mw4ProjectLimit);
  el.innerHTML = list.length ? shown.map(p => `<div class="profile-item">
    <h3>${esc(p.title)}${p.status === "archived" ? " · 已归档" : ""}</h3>
    <p class="hint">问题：${esc(p.question || "（未填写）")} · 关联命盘：${esc(p.chartTitle || "未关联")}
      · 证据 ${arr(p.evidence).length} 条 · 版本 ${arr(p.versions).length}</p>
    <p class="hint">${MW4.PROJECT_MODULES.map(m =>
      esc(m) + "：" + esc((p.modules[m] || {}).state || "未分析")).join(" · ")}</p>
    <div class="row">
      <button class="ghost" data-project-edit="${esc(p.id)}">编辑</button>
      <button class="ghost" data-project-copy="${esc(p.id)}">复制为新研究</button>
      <button class="ghost" data-project-archive="${esc(p.id)}">${p.status === "archived" ? "取消归档" : "归档"}</button>
      <button class="ghost" data-project-export="${esc(p.id)}">导出</button>
      <button class="ghost danger" data-project-del="${esc(p.id)}">删除</button>
    </div></div>`).join("") +
    (list.length > shown.length ? `<div class="row"><button class="ghost" id="mw4-project-more">显示更多（${shown.length}/${list.length}）</button></div>` : "")
    : `<p class="hint">还没有研究项目。在上方写标题和研究问题，点「新建研究项目」开始；可关联命盘、证据、结论与反证。</p>`;
  const bind = (sel, fn) => $$(sel).forEach(b => b.addEventListener("click", () => fn(b)));
  bind("#mw4-project-list [data-project-edit]", b => openProjectEditor(b.dataset.projectEdit));
  bind("#mw4-project-list [data-project-copy]", b => {
    const p = getProjects().find(x => x.id === b.dataset.projectCopy);
    if (p){ setProjects([MW4.copyProject(p)].concat(getProjects())); toast("已复制为新研究"); }
  });
  bind("#mw4-project-list [data-project-archive]", b => {
    setProjects(getProjects().map(p => p.id === b.dataset.projectArchive
      ? MW4.updateProject(p, {status: p.status === "archived" ? "active" : "archived"}) : p));
    toast("项目状态已更新");
  });
  bind("#mw4-project-list [data-project-export]", b => {
    if (!FORMAL.guard("导出研究项目")) return;
    const p = getProjects().find(x => x.id === b.dataset.projectExport);
    if (p) shareOrSaveText(p.title, MW4.projectToText(p), p.title + ".txt");
  });
  bind("#mw4-project-list [data-project-del]", b => {
    if (b.dataset.confirm !== "1"){
      b.dataset.confirm = "1"; b.textContent = "再点一次确认删除";
      setTimeout(() => { b.dataset.confirm = ""; b.textContent = "删除"; }, 3000); return;
    }
    setProjects(getProjects().filter(p => p.id !== b.dataset.projectDel));
    toast("研究项目已删除");
  });
  const more = $("#mw4-project-more");
  if (more) more.addEventListener("click", () => { mw4ProjectLimit += 50; renderProjects(); });
}
function openProjectEditor(id){
  editingProjectId = id || "";
  const p = getProjects().find(x => x.id === id) || MW4.createProject({});
  const profiles = getProfiles();
  $("#mw4-project-editor").innerHTML = `<div class="editor-box">
    <h3>${id ? "编辑研究项目" : "新建研究项目"}</h3>
    <label class="setting">标题<input id="pj-title" value="${esc(p.title)}" autocomplete="off"></label>
    <label class="setting">研究问题<textarea id="pj-question" rows="2">${esc(p.question)}</textarea></label>
    <label class="setting">关联命盘档案<select id="pj-profile">
      <option value="">不关联</option>
      ${profiles.map(x => `<option value="${esc(x.id)}" ${x.id === p.profileId ? "selected" : ""}>${esc(x.displayName)}</option>`).join("")}
    </select></label>
    <label class="setting">状态<select id="pj-status">
      <option value="active" ${p.status !== "archived" ? "selected" : ""}>进行中</option>
      <option value="archived" ${p.status === "archived" ? "selected" : ""}>已归档</option></select></label>
    ${MW4.PROJECT_MODULES.map(m => `<label class="setting">${esc(m)} 状态
      <select data-pj-module="${esc(m)}">${MW4.MODULE_STATES.map(st =>
        `<option value="${esc(st)}" ${(p.modules[m] || {}).state === st ? "selected" : ""}>${esc(st)}</option>`).join("")}
      </select></label>`).join("")}
    <label class="setting">我的结论<textarea id="pj-conclusion" rows="3">${esc(p.conclusion)}</textarea></label>
    <label class="setting">反证与争议<textarea id="pj-counter" rows="3">${esc(p.counter)}</textarea></label>
    <p class="hint">证据 ${arr(p.evidence).length} 条（从引用篮加入报告/专题后可在报告中查看；此处保存结论与模块状态）。AI 不会覆盖你的结论。</p>
    <div class="row"><button class="primary" id="pj-save">保存项目</button>
    <button class="ghost" id="pj-add-basket">把引用篮证据加入本项目</button>
    <button class="ghost" id="pj-cancel">取消</button></div></div>`;
  mw4Dirty = false;
  $$("#mw4-project-editor input, #mw4-project-editor textarea, #mw4-project-editor select")
    .forEach(x => x.addEventListener("input", () => { mw4Dirty = true; }));
  $("#pj-cancel").addEventListener("click", () => {
    if (mw4Dirty && window.confirm && !window.confirm("有未保存修改，确定离开吗？")) return;
    mw4Dirty = false; $("#mw4-project-editor").innerHTML = "";
  });
  const collect = () => {
    const profile = getProfiles().find(x => x.id === $("#pj-profile").value);
    let modules = {...p.modules};
    $$("#mw4-project-editor [data-pj-module]").forEach(sel => {
      modules[sel.dataset.pjModule] = {...(modules[sel.dataset.pjModule] || {}), state: sel.value};
    });
    return {title: $("#pj-title").value.trim() || "未命名研究",
      question: $("#pj-question").value, profileId: $("#pj-profile").value,
      chartTitle: profile ? profile.displayName : p.chartTitle,
      status: $("#pj-status").value, modules,
      conclusion: $("#pj-conclusion").value, counter: $("#pj-counter").value};
  };
  $("#pj-save").addEventListener("click", () => {
    const data = collect();
    if (editingProjectId)
      setProjects(getProjects().map(x => x.id === editingProjectId
        ? MW4.updateProject(x, data) : x));
    else setProjects([MW4.createProject(data)].concat(getProjects()));
    mw4Dirty = false; $("#mw4-project-editor").innerHTML = "";
    toast("研究项目已保存");
  });
  $("#pj-add-basket").addEventListener("click", () => {
    const ev = MW4.basketToEvidence(MW4.alive(getBasket()));
    if (!ev.length){ toast("引用篮还是空的"); return; }
    const data = collect();
    if (editingProjectId){
      setProjects(getProjects().map(x => x.id === editingProjectId
        ? MW4.updateProject(x, {...data, evidence: arr(x.evidence).concat(
            ev.filter(e => !arr(x.evidence).some(y => y.evidence_id === e.evidence_id)))}) : x));
    } else {
      const created = MW4.createProject({...data, evidence: ev});
      editingProjectId = created.id;
      setProjects([created].concat(getProjects()));
    }
    toast("引用篮证据已加入本项目");
  });
}
function renderMw4Mine(){
  const el = $("#mw4-mine-extra"); if (!el) return;
  const s = mw4Settings();
  const online = bridge && bridge.isOnline ? !!bridge.isOnline() : navigator.onLine;
  const status = MW4.localServiceStatus({bookCount: CATALOG.length, online,
    hasAiKey: hasSlot("ai"), hasLingshuKey: hasSlot("lingshu")});
  const integrity = MW4.integrityCheck(CATALOG,
    window.SEARCH_INDEX ? window.SEARCH_INDEX.length : null);
  const storage = MW4.estimateStorageBytes(gatherState());
  const diag = MW4.diagSummary(store.get(MW4.KEYS.diag, []), mw4Timings);
  const feedback = MW4.alive(store.get(MW4.KEYS.feedback, []));
  el.innerHTML = `
  <div class="card" id="mw4-project-card"><h2>研究项目</h2>
    <p class="hint">问题、关联命盘、证据、结论、反证与模块状态汇成一个可复核的研究项目。</p>
    <div class="row"><input id="mw4-project-title" placeholder="新研究标题…" autocomplete="off" aria-label="新研究标题">
    <button class="ghost" id="mw4-project-new">新建研究项目</button></div>
    <div class="row"><input id="mw4-project-search" type="search" placeholder="搜索研究项目…" autocomplete="off" aria-label="搜索研究项目">
    <button class="ghost" id="mw4-batch-export">研究库批量导出</button></div>
    <label class="check-row"><input type="checkbox" id="mw4-project-archived"> 显示已归档</label>
    <div id="mw4-project-list"></div><div id="mw4-project-editor"></div></div>
  <div class="card" id="mw4-privacy-card"><h2>本地称呼与隐私控制</h2>
    <p class="hint">${esc(MW4.LOCAL_MODE_TEXT)}</p>
    <label class="setting">本地称呼（不是账号，只存在本机）
      <input id="mw4-local-name" value="${esc(s.localName)}" placeholder="请输入称呼（可空）" autocomplete="off"></label>
    <div class="row"><button class="primary" id="mw4-local-name-save">保存称呼</button>
    <button class="ghost" id="mw4-export-all">导出全部数据</button></div>
    <p class="hint">AI 发送默认范围在问命页逐项开关；外部资料（灵枢）开关也在问命页。诊断默认关闭。</p>
    <label class="check-row"><input type="checkbox" id="mw4-diag-toggle" ${s.diagEnabled ? "checked" : ""}>
      本地诊断（默认关；开启后错误日志只存本机且脱敏）</label>
    <details class="basis-box"><summary>隐私说明</summary><p class="hint" style="white-space:pre-wrap">${esc(MW4.PRIVACY_TEXT)}</p></details>
    <details class="basis-box"><summary>使用条款</summary><p class="hint" style="white-space:pre-wrap">${esc(MW4.TERMS_TEXT)}</p></details>
    <details class="basis-box"><summary>帮助 FAQ</summary>
      ${MW4.FAQ.map(f => `<p><b>${esc(f.q)}</b><br><span class="hint">${esc(f.a)}</span></p>`).join("")}</details>
  </div>
  <div class="card" id="mw4-diag-card"><h2>本地服务状态 · 诊断 · 完整性</h2>
    <ul class="plain-list">${status.map(x => `<li><b>${esc(x.label)}</b>：${esc(x.value)}</li>`).join("")}</ul>
    <p class="hint">版本 4.5.0 正式版（无账号 · 无云同步 · 签名激活码授权）。启动耗时 ${diag.timings.startupMs == null ? "未测" : diag.timings.startupMs + " 毫秒"}
      · 最近检索 ${diag.timings.lastSearchMs == null ? "未测" : diag.timings.lastSearchMs + " 毫秒"}
      · 最近排盘 ${diag.timings.lastChartMs == null ? "未测" : diag.timings.lastChartMs + " 毫秒"}
      · 本机数据估算约 ${storage.kb} KB。${esc(storage.note)}</p>
    <h3 class="sub-h">典籍完整性自检</h3>
    <div class="tbl-wrap"><table><tr><td>项目</td><td>基线</td><td>本机</td><td>结果</td></tr>
    ${integrity.rows.map(r => `<tr><td>${esc(r.label)}</td><td>${esc(r.expected)}</td>
      <td>${esc(r.actual)}</td><td>${r.ok ? "一致" : "不一致"}</td></tr>`).join("")}</table></div>
    <p class="hint">${esc(integrity.note)}${integrity.missing.length ? " 缺失：" + integrity.missing.join("、") : ""}</p>
    <h3 class="sub-h">错误日志（本地 · 脱敏）</h3>
    <p class="hint">共 ${diag.count} 条，错误 ${diag.errors} 条。不记命盘正文与密钥。</p>
    <div id="mw4-diag-list">${MW4.alive(store.get(MW4.KEYS.diag, [])).slice(0, 20).map(d =>
      `<p class="hint">${esc(fmtTime(d.updated_at))} · ${esc(d.kind)} · ${esc(d.message)}${d.ms != null ? " · " + d.ms + " 毫秒" : ""}</p>`).join("")
      || `<p class="hint">暂无日志。开启上方本地诊断后，错误会记在这里。</p>`}</div>
    <div class="row"><button class="ghost" id="mw4-diag-export">导出日志</button>
    <button class="ghost danger" id="mw4-diag-clear">清除日志</button>
    <button class="ghost" id="mw4-integrity-recheck">重新自检（含索引）</button></div>
  </div>
  <div class="card" id="mw4-feedback-card"><h2>问题反馈草稿</h2>
    <p class="hint">没有服务器接收反馈：草稿只存本机，你可导出或分享给开发者，应用不会假装已提交。</p>
    <label class="setting">反馈内容<textarea id="mw4-feedback-text" rows="3" placeholder="写下遇到的问题…"></textarea></label>
    <div class="row"><button class="primary" id="mw4-feedback-save">保存草稿</button></div>
    <div id="mw4-feedback-list">${feedback.map(f => `<div class="result">
      <p>${esc(f.text)}</p><p class="hint">${esc(fmtTime(f.updated_at))} · 本地草稿，未提交</p>
      <div class="row"><button class="ghost" data-feedback-share="${esc(f.id)}">导出/分享</button>
      <button class="ghost danger" data-feedback-del="${esc(f.id)}">删除</button></div></div>`).join("")}</div>
  </div>`;
  renderProjects();
  $("#mw4-project-new").addEventListener("click", () => {
    const title = $("#mw4-project-title").value.trim();
    const created = MW4.createProject({title: title || "未命名研究"});
    setProjects([created].concat(getProjects()));
    $("#mw4-project-title").value = "";
    openProjectEditor(created.id);
    toast("研究项目已新建");
  });
  $("#mw4-project-search").addEventListener("input", renderProjects);
  $("#mw4-project-archived").addEventListener("change", renderProjects);
  $("#mw4-batch-export").addEventListener("click", () => {
    if (!FORMAL.guard("批量导出研究库")) return;
    shareOrSaveText("莫问小馆研究库批量导出", MW4.batchExportText({
      projects: getProjects(), topics: getTopics(), notes: getRNotes(), basket: getBasket()}),
      "莫问小馆研究库批量导出.txt");
  });
  $("#mw4-local-name-save").addEventListener("click", () => {
    setMw4Settings({localName: $("#mw4-local-name").value.trim()});
    toast("本地称呼已保存（只存在本机）");
  });
  $("#mw4-export-all").addEventListener("click", () => {
    if (!FORMAL.guard("导出全部数据")) return;
    const btn = $("#btn-backup-export");
    if (btn) btn.click(); else toast("去下方备份区导出完整备份");
  });
  $("#mw4-diag-toggle").addEventListener("change", e => {
    setMw4Settings({diagEnabled: e.target.checked});
    toast(e.target.checked ? "本地诊断已开启（日志只存本机）" : "本地诊断已关闭");
    if (e.target.checked) diagLog("info", "诊断开启");
    renderMw4Mine();
  });
  $("#mw4-diag-export").addEventListener("click", () => {
    const list = MW4.alive(store.get(MW4.KEYS.diag, []));
    shareOrSaveText("莫问小馆诊断日志",
      list.map(d => fmtTime(d.updated_at) + " " + d.kind + " " + d.message).join("\n") || "暂无日志",
      "莫问小馆诊断日志.txt");
  });
  $("#mw4-diag-clear").addEventListener("click", e =>
    twoStepClear(e.currentTarget, "清除日志", () => {
      store.set(MW4.KEYS.diag, []); renderMw4Mine(); toast("日志已清除");
    }));
  $("#mw4-integrity-recheck").addEventListener("click", async () => {
    try { await loadIndex(); renderMw4Mine(); toast("完整性自检已更新（含索引条目）"); }
    catch(e){ toast("索引加载失败：" + AI.friendlyError(e)); }
  });
  $("#mw4-feedback-save").addEventListener("click", () => {
    const text = $("#mw4-feedback-text").value.trim();
    if (!text){ toast("先写反馈内容"); return; }
    const list = store.get(MW4.KEYS.feedback, []);
    list.unshift(MW4.createFeedbackDraft(text));
    store.set(MW4.KEYS.feedback, list);
    renderMw4Mine(); toast("反馈草稿已保存在本机（未提交服务器）");
  });
  $$("#mw4-feedback-list [data-feedback-share]").forEach(b =>
    b.addEventListener("click", () => {
      const f = MW4.alive(store.get(MW4.KEYS.feedback, [])).find(x => x.id === b.dataset.feedbackShare);
      if (f) shareOrSaveText("莫问小馆问题反馈", f.text, "莫问小馆问题反馈.txt");
    }));
  $$("#mw4-feedback-list [data-feedback-del]").forEach(b =>
    b.addEventListener("click", () => {
      store.set(MW4.KEYS.feedback,
        store.get(MW4.KEYS.feedback, []).filter(x => x.id !== b.dataset.feedbackDel));
      renderMw4Mine(); toast("反馈草稿已删除");
    }));
}
function renderLocal4All(){
  renderMw4Home(); renderMw4Search(); renderMw4Analysis(); renderMw4Ai(); renderMw4Mine();
}
function migrate4(){
  try {
    const before = {
      [MW4.KEYS.projects]: store.get(MW4.KEYS.projects, undefined),
      [MW4.KEYS.basket]: store.get(MW4.KEYS.basket, undefined),
      [MW4.KEYS.termFavs]: store.get(MW4.KEYS.termFavs, undefined),
      [MW4.KEYS.diag]: store.get(MW4.KEYS.diag, undefined),
      [MW4.KEYS.feedback]: store.get(MW4.KEYS.feedback, undefined),
      [MW4.KEYS.settings]: store.get(MW4.KEYS.settings, undefined),
      [MW4.KEYS.schema]: store.get(MW4.KEYS.schema, undefined)
    };
    const firstTime = !before[MW4.KEYS.schema];
    if (firstTime)
      store.set(MW4.KEYS.rollback, {version: 1, at: Date.now(),
        note: "4.0 迁移前回滚点（旧键未动）", mw31Settings: store.get("mw31.settings", {})});
    const {state, changed} = MW4.migrate4(before);
    if (changed) Object.entries(state).forEach(([k, v]) => store.set(k, v));
    if (firstTime){
      const st = store.get("mw31.settings", {});
      st.researchMode = "localExternal";
      store.set("mw31.settings", st);
      store.set("askMode", "dual");
      const rm = $("#research-mode"); if (rm) rm.value = "localExternal";
      const am = $("#ask-mode"); if (am) am.value = "dual";
    }
  } catch(e){
    toast("数据准备未完成，原有功能不受影响：" + AI.friendlyError(e));
    diagLog("error", "migrate4 " + e.message);
  }
}
function migrate31(){
  try {
    const schema = store.get(RESEARCH.KEYS.schema, null);
    if (!getTopics().length)
      store.set(RESEARCH.KEYS.topics,
        RESEARCH.PRESET_TOPICS.map(n => RESEARCH.createTopic(n)));
    const {profiles, created} = RESEARCH.migrateFromLegacy(
      {reports: store.get("reports", []), lastBirth: store.get("lastBirth", null)},
      getProfiles());
    if (created) store.set(RESEARCH.KEYS.profiles, profiles);
    if (!schema)
      store.set(RESEARCH.KEYS.schema,
        {version: RESEARCH.SCHEMA_VERSION, migratedAt: Date.now(), from: "3.0.0"});
    const st = store.get("mw31.settings", {});
    if (!st.researchMode){
      const legacy = store.get("askMode", "local");
      st.researchMode = (legacy === "dual" || legacy === "lingshu")
        ? "localExternal" : "local";
      store.set("mw31.settings", st);
    }
    const rm = $("#research-mode");
    if (rm) rm.value = store.get("mw31.settings", {}).researchMode || "local";
    const draft = store.get("mw31.settings", {}).chatDraft;
    if (draft && !$("#chat-input").value) $("#chat-input").value = draft;
  } catch (e){
    toast("研究数据迁移未完成，旧功能不受影响：" + AI.friendlyError(e));
  }
}
function restoreBirthForm(){
  const b = store.get("lastBirth", null);
  if (!b) return;
  $("#birth-name").value = b.name || "";
  $("#birth-cal").value = b.calendar || "solar";
  $("#birth-gender").value = b.gender || "male";
  $("#birth-year").value = b.year ?? ""; $("#birth-month").value = b.month ?? "";
  $("#birth-day").value = b.day ?? ""; $("#birth-hour").value = b.hour ?? "";
  $("#birth-minute").value = b.minute ?? "";
  $("#birth-leap").value = b.leap ? "leap" : "";
  $("#birth-leap-wrap").hidden = b.calendar !== "lunar";
  $("#birth-truesolar").checked = !!b.useTrueSolar;
  $("#birth-lon-wrap").hidden = !b.useTrueSolar;
  $("#birth-lon").value = b.longitude ?? "";
  $("#birth-zi").value = b.ziSchool || "ziChu";
}
const KB65_TO_66 = {b002:"b001",b003:"b002",b004:"b003",b005:"b004",b006:"b007",
  b007:"b008",b008:"b009",b009:"b010",b010:"b011",b011:"b012",b012:"b013",
  b013:"b014",b014:"b015",b015:"b016",b016:"b017",b017:"b018",b018:"b019",
  b019:"b020",b020:"b021",b021:"b022",b022:"b023",b023:"b024",b024:"b025",
  b025:"b026",b026:"b027",b027:"b028",b028:"b029",b029:"b030",b030:"b031",
  b031:"b032",b032:"b033",b033:"b034",b034:"b035",b035:"b036",b036:"b037",
  b037:"b038",b038:"b039",b039:"b040",b040:"b041",b041:"b042",b042:"b043",
  b043:"b044",b044:"b045",b045:"b046",b046:"b047",b047:"b048",b048:"b049",
  b049:"b050",b050:"b051",b051:"b052",b052:"b053",b053:"b054",b054:"b055",
  b055:"b056",b056:"b057",b057:"b058",b058:"b005",b059:"b006",b060:"b059",
  b061:"b060",b062:"b061",b063:"b062",b064:"b063",b065:"b064"};
function remapKb65Deep(v){
  if (Array.isArray(v)) return v.map(remapKb65Deep);
  if (v && typeof v === "object"){
    const out = {};
    for (const [k, val] of Object.entries(v)){
      if ((k === "bookId" || k === "book_id") && typeof val === "string"
          && KB65_TO_66[val]) out[k] = KB65_TO_66[val];
      else if (k === "evidence_id" && typeof val === "string")
        out[k] = val.replace(/^ev:(b\d{3}):/, (m, id) =>
          "ev:" + (KB65_TO_66[id] || id) + ":");
      else out[k] = remapKb65Deep(val);
    }
    if (out.bookId && !out.cv && (out.evidence_id || out.text))
      out.cv = "kb65-旧版引用已对齐新编号";
    return out;
  }
  return v;
}
function migrate45(){
  if (store.get("kbVersion", "") === "kb66-2027-01-01") return;
  const byTitle = {}; CATALOG.forEach(b => byTitle[b.title] = b.id);
  const remap = (id, title) =>
    (title && byTitle[title]) || KB65_TO_66[id] || null;
  store.set("kb65Snapshot", {at: Date.now(),
    favs: store.get("favs", []), progress: store.get("progress", null),
    userBooks: store.get("userBooks", [])});
  const favs = store.get("favs", []).map(f => {
    const nid = remap(f.bookId, f.title);
    return nid ? {...f, bookId: nid}
      : {...f, bookId: f.bookId, removed: true,
         title: (f.title || "旧版篇目") + "（旧版已移除）"};
  });
  store.set("favs", favs);
  const prog = store.get("progress", null);
  if (prog && prog.bookId){
    const nid = remap(prog.bookId, prog.title);
    if (nid) store.set("progress", {...prog, bookId: nid});
    else store.set("progress", null);
  }
  const ub = store.get("userBooks", []).map(u => {
    const nid = remap(u.bookId, u.title);
    return nid ? {...u, bookId: nid} : u;
  });
  store.set("userBooks", ub);
  ["chats", "reports", "qaHistory"].forEach(k =>
    store.set(k, remapKb65Deep(store.get(k, []))));
  [RESEARCH.KEYS.topics, RESEARCH.KEYS.reports, RESEARCH.KEYS.notes,
   MW4.KEYS.basket, MW4.KEYS.projects].forEach(k =>
    store.set(k, remapKb65Deep(store.get(k, []))));
  store.set("kbVersion", "kb66-2027-01-01");
}
function init(){
  migrate45();
  applySettings();
  const chats = getChats().map(c => AI.markInterrupted(c));
  if (chats.length) saveChats(chats);
  const reports = store.get("reports", []);
  let deepTouched = false;
  reports.forEach(r => {
    if (r.deep) Object.values(r.deep.sections || {}).forEach(s => {
      if (s.status === "pending"){ s.status = "interrupted"; deepTouched = true; }
    });
  });
  if (deepTouched) store.set("reports", reports);
  migrate31();
  migrate4();
  populateSearchFilters();
  bindResearchLibrary();
  renderLibrary(); renderWorkbenchHome(); renderProfiles(); renderRReports();
  renderTopics(); renderRNotes();
  renderFavs(); renderNotes(); renderReports(); restoreBirthForm(); renderSearchHist();
  renderProviders(); keyStatus(); renderAskChartOptions(); renderChat();
  renderLocal4All();
  mw4Timings.startupMs = Math.round(performance.now());
  diagLog("startup", "应用启动完成", mw4Timings.startupMs);
  $("#ask-mode").value = store.get("askMode", "local");
  const totalChars = CATALOG.reduce((s, b) => s + b.chars, 0);
  $("#about-text").textContent =
    `莫问小馆 · 4.5.0 正式版 · ${CATALOG.length} 部典籍约 ${(totalChars / 10000).toFixed(0)} 万字，签名激活码授权加密。无账号、无云同步；AI 双库在线研究用你自己的密钥，资料保存在本机，靠备份迁移。`;
  const lastPillars = store.get("lastPillars", null);
  if (lastPillars) ["year","month","day","hour"].forEach((k, i) => $("#p-" + k).value = lastPillars[i] || "");
  let last = store.get("lastView", "library");
  if (bridge && bridge.getLastView){ const v = bridge.getLastView(); if (v) last = v; }
  if (last === "reader"){
    const prog = store.get("progress", null);
    showView("library");
    if (prog && CATALOG.find(b => b.id === prog.bookId)) openBook(prog.bookId, prog.block || 0);
    return;
  }
  showView(["library","wenming","analysis","search","mine"].includes(last) ? last : "library");
}
window.__onBack = function(){
  if (currentView === "reader"){ renderLibrary(); showView("library"); return true; }
  if (currentView !== "library"){ showView("library"); return true; }
  return false;
};
init();
}
(function(){
  function renderGlossary(q){
    const box=document.getElementById("glossary-list"); if(!box||!window.GLOSSARY42) return;
    const list=GLOSSARY42.search(q||"");
    box.innerHTML=list.length?list.map(t=>
      `<div class="gloss-item"><strong>${esc(t.name)}</strong>${t.alias?`<span class="hint">（${esc(t.alias)}）</span>`:""}
       <p>${esc(t.def)}</p><p class="hint">${esc(t.source)}</p></div>`).join("")
      :'<p class="hint">没查到这个术语，换个词试试。</p>';
  }
  const inp=document.getElementById("glossary-search");
  if(inp){ inp.addEventListener("input",()=>renderGlossary(inp.value)); renderGlossary(""); }
  document.addEventListener("click",e=>{
    const b=e.target.closest&&e.target.closest(".ev-ref"); if(!b) return;
    const book=b.dataset.evBook, block=+b.dataset.evBlock||0;
    if(typeof openBook==="function") openBook(book,block);
  });
})();
(function(){
  var vv = window.visualViewport;
  function onKb(){
    if (!vv) return;
    var kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    document.body.style.setProperty("--kb", kb + "px");
    document.body.classList.toggle("kb-open", kb > 120);
  }
  if (vv){ vv.addEventListener("resize", onKb, {passive:true}); vv.addEventListener("scroll", onKb, {passive:true}); }
  document.addEventListener("focusin", function(e){
    var el = e.target;
    if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
      setTimeout(function(){ try{ el.scrollIntoView({block:"center", behavior:"smooth"}); }catch(_){} }, 280);
  });
  var meta = document.getElementById("meta-theme-color");
  function syncTheme(){
    if (!meta) return;
    meta.setAttribute("content",
      document.documentElement.getAttribute("data-theme") === "dark" ? "#151D19" : "#F7F5EC");
  }
  syncTheme();
  new MutationObserver(syncTheme).observe(document.documentElement,
    {attributes:true, attributeFilter:["data-theme"]});
})();

/* build:mowen-xiaoguan-4.5.0-32e056514245 */
