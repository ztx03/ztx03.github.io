"use strict";
const MW4 = (() => {
  const VERSION = "4.5.0";
  const SCHEMA_VERSION = 1;
  const KEYS = {
    schema: "mw4.schema", projects: "mw4.projects", basket: "mw4.basket",
    termFavs: "mw4.termFavs", settings: "mw4.settings", diag: "mw4.diag",
    feedback: "mw4.feedback", announce: "mw4.announce", rollback: "mw4.rollback"
  };
  const LOCAL_MODE_TEXT = "无账号 · 无云同步 · 联网研究可用：用你自己的 AI 与问灵枢密钥双库在线研究；资料保存在本机，靠备份文件迁移。";
  const arr = v => Array.isArray(v) ? v : [];
  const clone = v => v == null ? v : JSON.parse(JSON.stringify(v));
  const str = v => v == null ? "" : String(v);
  function hash(s){
    let h = 2166136261; const t = str(s);
    for (let i = 0; i < t.length; i++){ h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  }
  let uidSeq = 0;
  function uid(prefix, at){
    return (prefix || "id") + "-" + (at || Date.now()).toString(36) + "-"
      + (++uidSeq).toString(36) + "-" + hash(Math.random() + ":" + uidSeq).slice(0, 4);
  }
  function stamp(entity, at){
    const t = at || Date.now(), e = {...(entity || {})};
    if (e.schema_version == null) e.schema_version = SCHEMA_VERSION;
    e.revision = (Number(e.revision) || 0) + 1;
    e.updated_at = t;
    if (e.deleted_at === undefined) e.deleted_at = null;
    return e;
  }
  function newEntity(entity, at){
    const t = at || Date.now();
    return stamp({created_at: t, revision: 0, deleted_at: null, ...(entity || {})}, t);
  }
  function tombstone(entity, at){
    const t = at || Date.now();
    return stamp({...clone(entity), deleted_at: t}, t);
  }
  const alive = list => arr(list).filter(x => x && !x.deleted_at);
  function migrate4(state, at){
    const t = at || Date.now(), s = clone(state || {});
    let changed = false;
    const ensure = (k, d) => { if (s[k] === undefined){ s[k] = clone(d); changed = true; } };
    ensure(KEYS.projects, []); ensure(KEYS.basket, []); ensure(KEYS.termFavs, []);
    ensure(KEYS.diag, []); ensure(KEYS.feedback, []);
    if (!s[KEYS.settings] || typeof s[KEYS.settings] !== "object"){
      s[KEYS.settings] = defaultSettings(); changed = true;
    } else {
      const d = defaultSettings();
      Object.keys(d).forEach(k => {
        if (s[KEYS.settings][k] === undefined){ s[KEYS.settings][k] = d[k]; changed = true; }
      });
    }
    if (!s[KEYS.schema]){
      s[KEYS.schema] = {version: SCHEMA_VERSION, appVersion: VERSION, migratedAt: t, from: "3.1.0"};
      changed = true;
    }
    return {state: s, changed};
  }
  function defaultSettings(){
    return {
      localName: "",               /* 本地称呼，非账号 */
      aiPreset: "quick",
      sendToggles: {name: false, birthTime: false, place: false, chart: true, notes: false, history: true},
      externalEnabled: true,       /* 外部资料（灵枢）开关，用户可关 */
      diagEnabled: false,          /* 诊断默认关 */
      announceDismissed: ""
    };
  }
  function workbenchData(input){
    const o = input || {};
    const byUpdated = (a, b) => (b.updatedAt || b.updated_at || 0) - (a.updatedAt || a.updated_at || 0);
    const profiles = alive(o.profiles).filter(p => !p.archived).slice().sort(byUpdated);
    const reports = alive(o.rreports).slice().sort(byUpdated);
    const projects = alive(o.projects).filter(p => p.status !== "archived").slice().sort(byUpdated);
    const basket = alive(o.basket);
    const pendingEvidence = basket.filter(b => !b.organized);
    const favs = arr(o.favs);
    return {
      recentProfile: profiles[0] || null,
      recentReport: reports[0] || null,
      recentProject: projects[0] || null,
      progress: o.progress || null,
      pendingEvidenceCount: pendingEvidence.length,
      basketCount: basket.length,
      favCount: favs.length,
      counts: {profiles: profiles.length, reports: reports.length, projects: projects.length},
      empty: !profiles.length && !reports.length && !projects.length && !o.progress
    };
  }
  function localServiceStatus(input){
    const o = input || {};
    return [
      {key: "books", label: "本地典籍", value: (o.bookCount || 0) + " 篇典籍已就绪，可与灵枢双库对照", ok: (o.bookCount || 0) > 0},
      {key: "net", label: "网络", value: o.online ? "在线 · 双库研究可用" : "网络异常 · 点重试，问题与已有资料不会丢", ok: !!o.online},
      {key: "ai", label: "AI 密钥", value: o.hasAiKey ? "已配置（值不显示）" : "未配置", ok: !!o.hasAiKey},
      {key: "lingshu", label: "灵枢密钥", value: o.hasLingshuKey ? "已配置（值不显示）" : "未配置（可选）", ok: !!o.hasLingshuKey},
      {key: "mode", label: "研究模式", value: LOCAL_MODE_TEXT, ok: true}
    ];
  }
  const ANNOUNCE = {id: "4.5.0-local", title: "4.5.0 藏书阁大更新",
    text: "典籍换新六十六篇（新增应期推断与综合实战两部），AI 认知体系升级，界面与按键布局全面优化。覆盖升级保留你的数据、激活与密钥；无账号、无云同步，记得导出备份。"};
  const TERMS = ["日主","月令","提纲","旺衰","格局","用神","喜忌","调候","十神","比肩","劫财",
    "食神","伤官","正财","偏财","正官","七杀","正印","偏印","藏干","空亡","旬空","神煞",
    "大运","流年","流月","起运","真太阳时","子初换日","子正换日","立春","节气","刑冲合害",
    "子午冲","三合","六合","六冲","相刑","相害","纳音","建禄","月劫","从格","专旺","病药","通关"];
  function termCard(term, index, catalog, opts){
    const o = opts || {}, t = str(term).trim();
    if (!t) return {term: "", definition: null, contexts: [], note: "先输入术语。"};
    const contexts = [];
    const limit = o.limit || 8;
    for (let i = 0; i < arr(index).length && contexts.length < limit * 3; i++){
      const e = index[i], book = arr(catalog)[e[0]];
      if (!book) continue;
      const text = str(e[2]), pos = text.indexOf(t);
      if (pos < 0) continue;
      contexts.push({
        evidence_id: "ev:" + book.id + ":" + e[1], book_id: book.id, block_id: e[1],
        title: book.title, cat: book.cat, sourceType: "本地典籍",
        text: text.slice(Math.max(0, pos - 60), pos + t.length + 120),
        fullText: text.slice(0, 400), score: text.split(t).length - 1
      });
    }
    contexts.sort((a, b) => b.score - a.score);
    const seen = new Set(), out = [];
    contexts.forEach(c => {
      const k = c.book_id + ":" + c.block_id;
      if (!seen.has(k) && out.length < limit){ seen.add(k); out.push(c); }
    });
    return {term: t, definition: null,
      definitionNote: "本应用不编造术语定义；以下为六十六篇典籍原文语境，出处可点开核对。",
      contexts: out,
      note: out.length ? "" : "本地资料未检索到支持依据：六十六篇里没有「" + t + "」的原文语境。"};
  }
  function toggleTermFav(favs, term, at){
    const list = alive(favs).map(clone), t = str(term).trim();
    const i = list.findIndex(x => x.term === t);
    if (i >= 0) return {favs: list.filter((_, j) => j !== i), added: false};
    list.unshift(newEntity({id: "term-" + hash(t), term: t}, at));
    return {favs: list, added: true};
  }
  function basketItemFromEvidence(ev, at){
    const e = ev || {};
    const bookId = e.book_id || e.bookId || "", block = e.block_id ?? e.block ?? 0;
    return newEntity({
      id: "basket-" + hash((e.evidence_id || (bookId + ":" + block)) + ":" + str(e.text).slice(0, 40)),
      evidence_id: e.evidence_id || ("ev:" + bookId + ":" + block),
      book_id: bookId, block_id: block, title: e.title || "", cat: e.cat || "",
      text: str(e.text).slice(0, 600), sourceType: e.sourceType || "本地典籍",
      note: str(e.note || ""), organized: false
    }, at);
  }
  function basketAdd(basket, ev, at){
    const list = alive(basket).map(clone);
    const item = basketItemFromEvidence(ev, at);
    if (list.some(x => x.evidence_id === item.evidence_id))
      return {basket: list, added: false, item: list.find(x => x.evidence_id === item.evidence_id)};
    list.unshift(item);
    return {basket: list, added: true, item};
  }
  function basketRemove(basket, ids, at){
    const set = new Set(arr(ids));
    return alive(basket).filter(x => !set.has(x.id)).map(x => clone(x));
  }
  function basketMarkOrganized(basket, ids, at){
    const set = new Set(arr(ids)), t = at || Date.now();
    return alive(basket).map(x => set.has(x.id) ? stamp({...clone(x), organized: true}, t) : clone(x));
  }
  function basketCopyText(items){
    return alive(items).map((x, i) =>
      "[" + (i + 1) + "] 《" + x.title + "》 " + x.evidence_id + "：" + x.text
      + (x.note ? "\n批注：" + x.note : "")).join("\n\n");
  }
  function basketToEvidence(items){
    return alive(items).map(x => ({
      evidence_id: x.evidence_id, book_id: x.book_id, block_id: x.block_id,
      title: x.title, cat: x.cat, text: x.text, sourceType: x.sourceType}));
  }
  function favToBasketItem(fav, at){
    const f = fav || {};
    return basketItemFromEvidence({
      book_id: f.bookId, block_id: f.block, title: f.title,
      text: f.text, note: f.note || "", sourceType: "本地典籍"}, at);
  }
  const PROFILE_GROUPS = ["个人研究", "客户案例", "家人朋友", "学习练习", "未分组"];
  function profileGroup(p){ return (p && p.group) || "未分组"; }
  function setProfileGroup(profile, group, at){
    const g = PROFILE_GROUPS.includes(group) ? group : "未分组";
    return stamp({...clone(profile), group: g, updatedAt: at || Date.now()}, at);
  }
  function restoreProfile(profile, at){
    return stamp({...clone(profile), archived: false, updatedAt: at || Date.now()}, at);
  }
  function filterProfilesByGroup(profiles, group){
    if (!group || group === "全部") return alive(profiles);
    return alive(profiles).filter(p => profileGroup(p) === group);
  }
  function compareSchemes(a, b){
    const A = a || {}, B = b || {}, rows = [];
    const labels = ["年柱", "月柱", "日柱", "时柱"];
    labels.forEach((lab, i) => rows.push({label: lab,
      a: arr(A.pillars)[i] || "—", b: arr(B.pillars)[i] || "—",
      diff: (arr(A.pillars)[i] || "") !== (arr(B.pillars)[i] || "")}));
    const ia = A.inputSnapshot || {}, ib = B.inputSnapshot || {};
    const inputRows = [
      ["历法", ia.calendar, ib.calendar], ["性别", ia.gender, ib.gender],
      ["出生", [ia.year, ia.month, ia.day].filter(x => x != null).join("-"),
               [ib.year, ib.month, ib.day].filter(x => x != null).join("-")],
      ["时刻", ia.hour != null ? ia.hour + ":" + String(ia.minute || 0).padStart(2, "0") : "",
               ib.hour != null ? ib.hour + ":" + String(ib.minute || 0).padStart(2, "0") : ""],
      ["子时口径", ia.ziSchool, ib.ziSchool],
      ["真太阳时", ia.useTrueSolar ? "开（经度 " + ia.longitude + "）" : "关",
                   ib.useTrueSolar ? "开（经度 " + ib.longitude + "）" : "关"]
    ];
    inputRows.forEach(([label, va, vb]) => rows.push({label: "输入·" + label,
      a: str(va) || "—", b: str(vb) || "—", diff: str(va) !== str(vb)}));
    rows.push({label: "规则档案", a: A.ruleProfileId || "—", b: B.ruleProfileId || "—",
      diff: (A.ruleProfileId || "") !== (B.ruleProfileId || "")});
    rows.push({label: "引擎版本", a: A.engineVersion || "—", b: B.engineVersion || "—",
      diff: (A.engineVersion || "") !== (B.engineVersion || "")});
    rows.push({label: "方案名", a: A.name || "—", b: B.name || "—", diff: (A.name || "") !== (B.name || "")});
    return {rows, diffCount: rows.filter(r => r.diff).length,
      note: "差异只并列展示，不静默覆盖任何一套方案；采用哪套由你标记「当前采用」。"};
  }
  const STEMS = "甲乙丙丁戊己庚辛壬癸", BRANCHES = "子丑寅卯辰巳午未申酉戌亥";
  function ganzhiOfYear(year){
    const y = Number(year);
    if (!isFinite(y)) return "";
    const idx = ((y - 1984) % 60 + 60) % 60;
    return STEMS[idx % 10] + BRANCHES[idx % 12];
  }
  function liunianList(fromYear, count){
    const out = [], start = Number(fromYear), n = Math.max(1, Math.min(60, count || 12));
    for (let i = 0; i < n; i++){
      const y = start + i;
      out.push({year: y, ganzhi: ganzhiOfYear(y),
        note: "以立春换年：该年立春前仍属 " + ganzhiOfYear(y - 1) + " 年"});
    }
    return out;
  }
  const WUHU = {甲: "丙", 己: "丙", 乙: "戊", 庚: "戊", 丙: "庚", 辛: "庚",
    丁: "壬", 壬: "壬", 戊: "甲", 癸: "甲"};
  const MONTH_JIE = ["立春", "惊蛰", "清明", "立夏", "芒种", "小暑",
    "立秋", "白露", "寒露", "立冬", "大雪", "小寒"];
  function liuyueList(yearStem){
    const first = WUHU[yearStem];
    if (!first) return [];
    const startStem = STEMS.indexOf(first), startBranch = BRANCHES.indexOf("寅");
    return MONTH_JIE.map((jie, i) => ({
      jie, branch: BRANCHES[(startBranch + i) % 12],
      ganzhi: STEMS[(startStem + i) % 10] + BRANCHES[(startBranch + i) % 12],
      note: "以「" + jie + "」节气为月界（节气时刻为分钟级近似，交节前后请复核）"
    }));
  }
  function paipanEngine(o){
    if (o && o.paipan) return o.paipan;
    if (typeof PAIPAN !== "undefined") return PAIPAN;
    if (typeof window !== "undefined" && window.PAIPAN) return window.PAIPAN;
    return null;
  }
  function currentBaziYear(o){
    const now = (o && o.now) || Date.now();
    const P = paipanEngine(o || {});
    if (P && P.pillarsAt) return P.pillarsAt(now, "ziZheng").baziYear;
    const d = new Date(now), y = d.getFullYear();
    return (d.getMonth() === 0 || (d.getMonth() === 1 && d.getDate() < 4)) ? y - 1 : y;
  }
  function timelineForChart(chart, opts){
    const o = opts || {}, c = chart || {};
    const dayPillar = arr(c.pillars)[2] || "";
    const birthYear = c.solar && c.solar.y ? c.solar.y : (o.birthYear || null);
    const from = o.fromYear || new Date().getFullYear() - 2;
    const liuyueYear = o.liuyueYear || o.fromYear || currentBaziYear(o);
    const liuyueYearGanzhi = ganzhiOfYear(liuyueYear);
    const liuyueYearStem = liuyueYearGanzhi ? liuyueYearGanzhi[0] : "";
    const P = paipanEngine(o);
    let liuri = [], liuriNote = "";
    if (P && P.liuriList && dayPillar){
      const nowD = new Date(o.now || Date.now());
      const start = o.liuriFrom || {y: nowD.getFullYear(),
        m: nowD.getMonth() + 1, d: nowD.getDate()};
      liuri = P.liuriList(start, o.liuriDays || 14, dayPillar[0]);
      liuriNote = P.LIURI_NOTE || "";
    }
    return {
      dayun: c.dayun && arr(c.dayun.list).length ? {
        forward: !!c.dayun.forward,
        qiyun: c.dayun.qiyun || null,
        list: c.dayun.list.map(x => ({pillar: x.pillar, ageFrom: x.ageFrom,
          ageTo: x.ageTo, yearFrom: x.yearFrom}))
      } : null,
      dayunNote: c.dayun ? "大运由排盘引擎按节气距离推算（3 天折 1 年），节气为分钟级近似。"
        : "手动四柱无出生时刻，不排大运；流年/流月仍可按干支规则推导。",
      liunian: liunianList(from, o.years || 12),
      liuyue: liuyueYearStem ? liuyueList(liuyueYearStem) : [],
      liuyueYear, liuyueYearGanzhi, liuyueYearStem,
      liuri, liuriNote,
      birthYear,
      unsupported: liuri.length
        ? "流时逐时推演未做；流日已按日干支逐日顺推（见上表）。"
        : "流日需要排盘引擎与日柱才能逐日顺推，本次未生成；流时逐时推演未做。"
    };
  }
  const MODULE_STATES = ["未分析", "有待核验", "存在争议", "暂定结论", "已复核"];
  const PROJECT_MODULES = ["日主/月令", "旺衰", "格局候选", "调候", "用神候选",
    "十神结构", "刑冲合害", "大运流年"];
  function createProject(opts, at){
    const o = opts || {}, t = at || Date.now();
    const modules = {};
    PROJECT_MODULES.forEach(m => {
      const given = (o.modules && typeof o.modules === "object") ? o.modules[m] : null;
      const state = typeof given === "string" ? given
        : (given && given.state) || "未分析";
      modules[m] = {state: MODULE_STATES.includes(state) ? state : "未分析",
        note: str(given && given.note || "")};
    });
    return newEntity({
      id: o.id || uid("project", t),
      title: str(o.title || "未命名研究").trim() || "未命名研究",
      question: str(o.question || ""),
      profileId: o.profileId || "", chartTitle: str(o.chartTitle || ""),
      evidence: arr(o.evidence), chatRefs: arr(o.chatRefs),
      conclusion: str(o.conclusion || ""), counter: str(o.counter || ""),
      reportId: o.reportId || "", status: o.status || "active",
      modules, versions: [{at: t, note: "创建研究项目"}]
    }, t);
  }
  function updateProject(project, patch, at){
    const t = at || Date.now();
    const next = stamp({...clone(project), ...(patch || {}), updatedAt: t}, t);
    next.versions = arr(project.versions).concat([{at: t, note: "更新"}]).slice(-30);
    return next;
  }
  function setModuleState(project, moduleName, state, note, at){
    if (!PROJECT_MODULES.includes(moduleName)) throw new Error("分析模块不存在：" + moduleName);
    if (!MODULE_STATES.includes(state)) throw new Error("模块状态不合法：" + state);
    const p = clone(project);
    p.modules = {...(p.modules || {}),
      [moduleName]: {state, note: str(note != null ? note : (p.modules[moduleName] || {}).note || "")}};
    return updateProject(p, {}, at);
  }
  function archiveProject(project, at){
    return updateProject(project, {status: "archived"}, at);
  }
  function copyProject(project, at){
    const t = at || Date.now(), c = clone(project);
    c.id = uid("project", t);
    c.title = str(project.title) + "（副本）";
    c.status = "active"; c.deleted_at = null; c.revision = 0; c.created_at = t;
    c.versions = [{at: t, note: "由「" + project.title + "」复制为新研究"}];
    return stamp(c, t);
  }
  function searchProjects(projects, query, opts){
    const o = opts || {}, q = str(query).trim();
    return alive(projects).filter(p => {
      if (!o.includeArchived && p.status === "archived") return false;
      if (!q) return true;
      return (p.title + " " + p.question + " " + p.conclusion + " " + p.chartTitle).includes(q);
    });
  }
  function projectToText(p){
    const lines = ["# " + p.title, "状态：" + (p.status === "archived" ? "已归档" : "进行中"),
      "研究问题：" + (p.question || "（未填写）"),
      "关联命盘：" + (p.chartTitle || "（未关联）"), "", "## 分析模块状态"];
    PROJECT_MODULES.forEach(m => {
      const mod = (p.modules || {})[m] || {state: "未分析", note: ""};
      lines.push("- " + m + "：" + mod.state + (mod.note ? "（" + mod.note + "）" : ""));
    });
    lines.push("", "## 证据");
    arr(p.evidence).forEach((e, i) => lines.push(
      "[" + (i + 1) + "] 《" + (e.title || "") + "》 " + (e.evidence_id || "") + "：" + (e.text || "")));
    lines.push("", "## 我的结论", p.conclusion || "（未填写）",
      "", "## 反证与争议", p.counter || "（未填写）");
    return lines.join("\n");
  }
  function reportSectionOrder(report, defaultOrder){
    const order = arr(report && report.sectionOrder).filter(s =>
      arr(defaultOrder).includes(s));
    arr(defaultOrder).forEach(s => { if (!order.includes(s)) order.push(s); });
    return order;
  }
  function reorderReport(report, order, defaultOrder, at){
    const valid = arr(order).filter(s => arr(defaultOrder).includes(s));
    arr(defaultOrder).forEach(s => { if (!valid.includes(s)) valid.push(s); });
    return stamp({...clone(report), sectionOrder: valid, updatedAt: at || Date.now()}, at);
  }
  function moveSection(report, section, dir, defaultOrder, at){
    const order = reportSectionOrder(report, defaultOrder);
    const i = order.indexOf(section), j = i + (dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= order.length) return clone(report);
    [order[i], order[j]] = [order[j], order[i]];
    return reorderReport(report, order, defaultOrder, at);
  }
  function rollbackReport(report, versionIndex, at){
    const versions = arr(report && report.versions);
    const v = versions[versionIndex];
    if (!v || !v.snapshot) throw new Error("该版本没有可回滚的章节快照");
    const t = at || Date.now();
    const next = clone(report);
    next.versions = versions.concat([{at: t, note: "回滚到版本 " + (versionIndex + 1),
      snapshot: clone(report.sections)}]).slice(-30);
    next.sections = clone(v.snapshot);
    next.updatedAt = t;
    return stamp(next, t);
  }
  function privacyCheckReport(report, opts){
    const o = opts || {}, r = report || {};
    const all = Object.values(r.sections || {}).join("\n") + "\n" + str(r.title);
    const findings = [];
    if (o.name && all.includes(o.name))
      findings.push({kind: "name", label: "含姓名/称呼「" + o.name + "」", severity: "warn"});
    if (/\d{4}[-年]\d{1,2}[-月]\d{1,2}/.test(all) || /"year"\s*:/.test(all))
      findings.push({kind: "birthTime", label: "含精确出生日期/时间", severity: "warn"});
    if (/经度\s*[-0-9.]/.test(all))
      findings.push({kind: "place", label: "含出生地经度", severity: "warn"});
    if (/【对话】|AI 回答|问命对话/.test(all))
      findings.push({kind: "chat", label: "含 AI 对话内容", severity: "info"});
    if (arr(r.evidence).length)
      findings.push({kind: "evidence", label: "含 " + r.evidence.length + " 条典籍引用脚注", severity: "info"});
    return {findings, ok: !findings.some(f => f.severity === "warn"),
      text: findings.length ? findings.map(f => f.label).join("；")
        : "未检出姓名、精确出生时间、经度或对话内容。"};
  }
  function researchReportDoc(report, defaultOrder, opts){
    const o = opts || {}, r = report || {};
    const order = reportSectionOrder(r, defaultOrder);
    const sections = order.map(name => ({
      heading: name, body: str(r.sections && r.sections[name]) || "（未填写）", evidence: []
    }));
    if (arr(r.evidence).length)
      sections.push({heading: "引用脚注", body: "", evidence: r.evidence.map(e => ({
        title: e.title || "", text: (e.evidence_id ? e.evidence_id + "：" : "") + str(e.text)}))});
    return {
      title: r.title || "研究报告",
      subtitle: "莫问小馆 · 研究报告（本地导出）",
      meta: ["状态：" + ({draft: "草稿", done: "已完成", archived: "已归档"}[r.status] || "草稿"),
        "更新：" + (isNaN(new Date(r.updatedAt).getTime()) ? new Date() : new Date(r.updatedAt)).toISOString().slice(0, 10),
        "章节顺序：" + order.join(" → ")],
      pillars: [], facts: [], dayun: null, sections,
      watermark: "莫问小馆",
      footer: "莫问小馆导出 · " + str(o.exportedAt || new Date().toISOString()).slice(0, 10) + " · 但行好事，莫问前程"
    };
  }
  function researchReportText(report, defaultOrder){
    const doc = researchReportDoc(report, defaultOrder);
    const lines = [doc.title, doc.subtitle, "=".repeat(28), ...doc.meta, ""];
    doc.sections.forEach(s => {
      lines.push("## " + s.heading);
      if (s.body) lines.push(s.body);
      arr(s.evidence).forEach(e => lines.push("  出自《" + e.title + "》：" + e.text));
      lines.push("");
    });
    lines.push("— " + doc.footer + " —");
    lines.push("【" + (doc.watermark || "莫问小馆") + "】");
    return lines.join("\n");
  }
  function batchExportText(input){
    const o = input || {}, parts = ["莫问小馆 · 研究库批量导出（本地）",
      "导出时间：" + (isNaN(new Date(o.at).getTime()) ? new Date() : new Date(o.at)).toLocaleString("zh-CN", {hour12: false}), ""];
    alive(o.projects).forEach(p => parts.push(projectToText(p), "\n---\n"));
    arr(o.topics).forEach(t => {
      parts.push("# 专题：" + t.name);
      arr(t.refs).forEach((r, i) => parts.push(
        "[" + (i + 1) + "] 《" + (r.title || "") + "》 " + (r.evidence_id || "") + "：" + (r.text || "")));
      parts.push("");
    });
    arr(o.notes).forEach(n => parts.push("# 笔记：" + n.title,
      "标签：" + arr(n.tags).join("、"), "", str(n.body), "\n---\n"));
    alive(o.basket).forEach((x, i) => {
      if (i === 0) parts.push("# 引用篮");
      parts.push("[" + (i + 1) + "] 《" + x.title + "》 " + x.evidence_id + "：" + x.text);
    });
    parts.push("", "— 莫问小馆 · 研究库批量导出 · 但行好事，莫问前程 —", "【莫问小馆】");
    return parts.join("\n");
  }
  const AI_PRESETS = [
    {id: "quick", name: "快速问答", researchMode: "local",
      hint: "先给一句话结论，再给依据；适合日常小问题。",
      instruction: "本轮为快速问答：结论先行、篇幅简洁，依据只引所给证据。"},
    {id: "deep", name: "专题深研", researchMode: "localExternal",
      hint: "多角度对照、列冲突与反证；适合专题研究。",
      instruction: "本轮为专题深研：按结构展开，列不同判据、观点冲突、反证与待核查项。"},
    {id: "compare", name: "命盘对照", researchMode: "local",
      hint: "围绕所带命盘逐项对照事实与证据。",
      instruction: "本轮为命盘对照：逐项对照命盘事实与典籍证据，差异处明说，不单指标定论。"},
    {id: "evidence", name: "证据查找", researchMode: "localExternal",
      hint: "只找原文出处，查不到明说。",
      instruction: "本轮为证据查找：只整理所给证据原文与出处，不扩展推断；无证据明说本地资料未检索到支持依据。"},
    {id: "report", name: "报告辅助", researchMode: "local",
      hint: "按报告章节组织，可直接改入研究报告。",
      instruction: "本轮为报告辅助：按问题界定/命盘事实/典籍证据/分析/反证/结论组织，便于改入研究报告。"}
  ];
  const SEND_TOGGLE_LABELS = {name: "称呼", birthTime: "出生时间", place: "地点/经度",
    chart: "命盘", notes: "笔记", history: "历史对话"};
  function buildSendContext(input){
    const o = input || {};
    const toggles = {...defaultSettings().sendToggles, ...(o.toggles || {})};
    const parts = [], included = [], excluded = [];
    const push = (key, label, text) => {
      if (toggles[key] && str(text).trim()){ parts.push("【" + label + "】\n" + str(text).trim()); included.push(key); }
      else excluded.push(key);
    };
    push("name", "称呼", o.name);
    push("birthTime", "出生时间", o.birthTime);
    push("place", "地点/经度", o.place);
    push("chart", "命盘", o.chartSummary);
    push("notes", "笔记", o.notes);
    const history = toggles.history ? arr(o.history) : [];
    if (toggles.history && history.length) included.push("history"); else excluded.push("history");
    const preset = AI_PRESETS.find(p => p.id === o.preset) || AI_PRESETS[0];
    return {
      preset: preset.id, presetName: preset.name, instruction: preset.instruction,
      contextText: parts.join("\n\n"), history, included, excluded,
      scopeText: "发送范围：" + Object.keys(SEND_TOGGLE_LABELS).map(k =>
        SEND_TOGGLE_LABELS[k] + (toggles[k] ? "（含）" : "（不含）")).join("、")
        + "。问题原文与本地典籍证据始终发送；密钥只由原生桥带给所选 AI 服务商。"
    };
  }
  function scrubChartSummary(summary, toggles){
    const t = {...defaultSettings().sendToggles, ...(toggles || {})};
    let lines = str(summary).split("\n");
    if (!t.birthTime)
      lines = lines.filter(l => !/^(公历|农历)：/.test(l)
        && !/\d{4}-\d{1,2}-\d{1,2}/.test(l));
    if (!t.place)
      lines = lines.filter(l => !/经度|出生地/.test(l));
    if (!t.name)
      lines = lines.map(l => l.replace(/^【命盘：[^】]*】/, "【命盘】"));
    if (!t.birthTime)
      lines = lines.map(l => l.replace(/\b(19|20)\d{2}\b/g, "某年"));
    return lines.join("\n");
  }
  const PRIVACY_TEXT = [
    "莫问小馆 4.0 本地隐私说明（与真实数据流一致）",
    "0. 本包为正式版：不含任何预置个人数据，首次打开为空档案、空对话、空收藏；AI 与灵枢密钥均需你自填，数据只存你这台手机。",
    "1. 无账号、无服务器、无云同步：你的命盘、笔记、报告、对话、收藏只存在这台手机的应用私有存储里，开发者看不到，也没有后台能看。",
    "2. 联网只发生在你主动使用时：问命/深断会把问题、所选典籍证据与你开关允许的上下文发给你自己填密钥的 AI 服务商；双库模式会把检索词发给问灵枢。关掉外部资料开关后不调用灵枢。",
    "3. 密钥（AI/灵枢）由你自填，加密存在本机安全存储，不进安装包、不进备份文件、界面不回显。",
    "4. 备份文件由你导出到自己选的位置，含命盘与问答原文（加密备份除外），请妥善保管；换机靠导入备份迁移。",
    "5. 诊断默认关闭；开启后错误日志只存本机且脱敏（不记命盘正文与密钥），由你决定是否导出分享。",
    "6. 删除：分级清除可清对话或全部本地数据；卸载应用会删除本机数据（备份文件不受影响）。"
  ].join("\n");
  const TERMS_TEXT = [
    "莫问小馆使用条款",
    "1. 本应用为八字命理文化研究与学习工具，排盘与分析为规则推导与典籍观点整理，不保证预测准确，不替代医疗、法律、财务等专业意见。",
    "2. 格局、旺衰、用神等存在流派分歧，应用只给指标、候选判据与证据，结论由你自行判断；敏感主题请勿据此做重大决定。",
    "3. 典籍原文为本地收录的结构化文本，可能存在异文或录入误差，重要引用请核对原典。",
    "4. AI 回答由你所选服务商生成，可能出错；引用以应用展示的证据出处卡为准，无证据时应用会明说。",
    "5. 你对自己导出、分享的报告与备份内容负责，分享前请确认接收人并使用脱敏选项。"
  ].join("\n");
  const FAQ = [
    {q: "没有账号，换手机数据怎么办？", a: "在「我的-备份与搬家」导出完整备份（建议加密备份），新手机装好后导入即可。没有云同步，备份文件就是迁移通道。"},
    {q: "为什么没有登录和云同步？", a: "4.0 是零服务器成本、联网研究优先的本地版：不收手机号邮箱、不建服务器，数据只在本机。以后若需要再谈。"},
    {q: "联网研究怎么用？", a: "默认本地典籍＋问灵枢双库在线研究，AI 问命与逐章深断为一等入口；网络异常时会明说并可重试，问题先保存不会丢。"},
    {q: "AI 回答可信吗？", a: "应用先查本地典籍证据再让 AI 带出处作答，并做引用校验；查不到会明说推断。仍请以证据出处卡核对原文。"},
    {q: "密钥存在哪里？", a: "加密存在这台手机里，不进安装包和备份。清除密钥在「我的-联网密钥设置」单独操作。"},
    {q: "排盘结果和别的软件不一样？", a: "看排盘设置与计算依据：子初/子正、真太阳时、立春换年、节气定月口径不同结果就不同；可存多套方案对照。节气为天文近似（与历书差约数分钟内），1986–1991 夏令时不自动换算、排盘时会提示核对。"},
    {q: "问题反馈发到哪里？", a: "没有服务器接收。反馈草稿只存本机，你可导出/分享给开发者（例如发到聊天里），应用不会假装已提交。"}
  ];
  function createFeedbackDraft(text, at){
    return newEntity({id: uid("feedback", at), text: str(text).trim(),
      status: "local-draft"}, at);
  }
  function sanitizeDiagText(text){
    return str(text)
      .replace(/sk-[A-Za-z0-9_-]{8,}/g, "（密钥已脱敏）")
      .replace(/(api[_-]?key|secret|token|password|密钥)\s*[:=：]\s*\S+/gi, "$1=（已脱敏）")
      .replace(/\d{4}[-年]\d{1,2}[-月]\d{1,2}日?\s*\d{0,2}:?\d{0,2}/g, "（时间已脱敏）")
      .slice(0, 300);
  }
  function diagEntry(kind, message, ms, at){
    return newEntity({id: uid("diag", at), kind: str(kind || "info"),
      message: sanitizeDiagText(message),
      ms: typeof ms === "number" && isFinite(ms) ? Math.round(ms) : null}, at);
  }
  function estimateStorageBytes(state){
    let bytes = 0; const perKey = {};
    Object.entries(state || {}).forEach(([k, v]) => {
      try {
        const n = JSON.stringify(v == null ? null : v).length * 2; /* UTF-16 粗估 */
        perKey[k] = n; bytes += n;
      } catch (e) { perKey[k] = 0; }
    });
    return {bytes, kb: Math.round(bytes / 102.4) / 10, perKey,
      note: "按本机保存的 JSON 文本粗估（UTF-16），不含典籍资源与密钥槽。"};
  }
  function diagSummary(entries, timings){
    const list = alive(entries), t = timings || {};
    return {
      count: list.length,
      errors: list.filter(e => e.kind === "error").length,
      timings: {
        startupMs: t.startupMs != null ? Math.round(t.startupMs) : null,
        lastSearchMs: t.lastSearchMs != null ? Math.round(t.lastSearchMs) : null,
        lastChartMs: t.lastChartMs != null ? Math.round(t.lastChartMs) : null
      },
      note: "耗时为本机真实测量；未测到的显示「未测」，不编造。"
    };
  }
  const EXPECTED = {books: 66, chars: 2190056, blocks: 58910, tables: 2252, rows: 13598, cells: 48523, searchEntries: 70241};
  function integrityCheck(catalog, indexLength){
    const books = arr(catalog);
    const sum = k => books.reduce((s, b) => s + (Number(b[k]) || 0), 0);
    const actual = {books: books.length, chars: sum("chars"), blocks: sum("blocks"),
      tables: sum("tables"),
      searchEntries: typeof indexLength === "number" ? indexLength : null};
    const rows = [
      {label: "典籍篇数", expected: EXPECTED.books, actual: actual.books},
      {label: "原文字数", expected: EXPECTED.chars, actual: actual.chars},
      {label: "内容块", expected: EXPECTED.blocks, actual: actual.blocks},
      {label: "表格", expected: EXPECTED.tables, actual: actual.tables},
      {label: "检索索引条目", expected: EXPECTED.searchEntries,
        actual: actual.searchEntries == null ? "未加载（检索时懒加载）" : actual.searchEntries}
    ].map(r => ({...r, ok: r.actual === r.expected || typeof r.actual === "string"}));
    const ids = books.map(b => b.id);
    const missing = [];
    for (let i = 1; i <= 66; i++){
      const id = "b" + String(i).padStart(3, "0");
      if (!ids.includes(id)) missing.push(id);
    }
    return {rows, missing, ok: !missing.length && rows.every(r => r.ok),
      note: "与 4.5 审计基线对照（66 篇，统计以构建时原文重算回填）；表行与单元格数在数据报告中，目录层校验篇数/字数/块/表。"};
  }
  const LOCAL4_ARRAY_FIELDS = ["projects", "basket", "termFavs", "feedback"];
  function mergeLocal4(current, incoming, strategy){
    const cur = clone(current || {}), inc = incoming || {}, s = strategy || "merge";
    const out = {...cur};
    LOCAL4_ARRAY_FIELDS.forEach(k => {
      if (!Array.isArray(inc[k])) return;
      if (s === "replace"){ out[k] = clone(inc[k]); return; }
      const byId = new Map(alive(out[k]).map(x => [x.id, x]));
      arr(inc[k]).forEach(x => {
        if (!x || x.id == null) return;
        if (!byId.has(x.id)) byId.set(x.id, clone(x));
        else if (s === "overwrite") byId.set(x.id, clone(x));
      });
      out[k] = [...byId.values()];
    });
    if (inc.settings && (s === "replace" || s === "overwrite" || !out.settings))
      out.settings = clone(inc.settings);
    else if (inc.settings && out.settings)
      out.settings = {...clone(inc.settings), ...out.settings}; /* merge 保留本机设置 */
    return out;
  }
  function previewLocal4(current, incoming){
    const rows = [];
    LOCAL4_ARRAY_FIELDS.forEach(k => {
      const inc = arr(incoming && incoming[k]);
      if (!inc.length && !(incoming && Array.isArray(incoming[k]))) return;
      const ids = new Set(alive(current && current[k]).map(x => x.id));
      const add = inc.filter(x => x && !ids.has(x.id)).length;
      rows.push({field: "local4." + k, add, conflict: inc.length - add, total: inc.length});
    });
    if (incoming && incoming.settings)
      rows.push({field: "local4.settings", add: 0, conflict: 1, total: 1});
    return rows;
  }
  function validateBirthForm(v){
    const o = v || {}, errors = [];
    const num = (k, label, min, max) => {
      const n = Number(o[k]);
      if (o[k] === "" || o[k] == null || !isFinite(n))
        errors.push({field: k, message: label + "要填数字"});
      else if (n < min || n > max)
        errors.push({field: k, message: label + "应在 " + min + "–" + max + " 之间"});
    };
    num("year", "年", 1900, 2100); num("month", "月", 1, 12);
    num("day", "日", 1, 31); num("hour", "时", 0, 23); num("minute", "分", 0, 59);
    if (o.useTrueSolar && (o.longitude === "" || !isFinite(Number(o.longitude))
        || Number(o.longitude) < -180 || Number(o.longitude) > 180))
      errors.push({field: "longitude", message: "经度应在 -180–180 之间"});
    return {ok: !errors.length, errors, firstField: errors.length ? errors[0].field : ""};
  }
  return {VERSION, SCHEMA_VERSION, KEYS, LOCAL_MODE_TEXT, hash, uid, stamp, newEntity,
    tombstone, alive, migrate4, defaultSettings, workbenchData, localServiceStatus,
    ANNOUNCE, TERMS, termCard, toggleTermFav, basketItemFromEvidence, basketAdd,
    basketRemove, basketMarkOrganized, basketCopyText, basketToEvidence, favToBasketItem,
    PROFILE_GROUPS, profileGroup, setProfileGroup, restoreProfile,
    filterProfilesByGroup, compareSchemes, ganzhiOfYear, liunianList, liuyueList,
    timelineForChart, currentBaziYear, MODULE_STATES, PROJECT_MODULES, createProject, updateProject,
    setModuleState, archiveProject, copyProject, searchProjects, projectToText,
    reportSectionOrder, reorderReport, moveSection, rollbackReport,
    privacyCheckReport, researchReportDoc, researchReportText, batchExportText,
    AI_PRESETS, SEND_TOGGLE_LABELS, buildSendContext, scrubChartSummary,
    PRIVACY_TEXT, TERMS_TEXT, FAQ, createFeedbackDraft, sanitizeDiagText,
    diagEntry, estimateStorageBytes, diagSummary, EXPECTED, integrityCheck,
    LOCAL4_ARRAY_FIELDS, mergeLocal4, previewLocal4, validateBirthForm};
})();
if (typeof module !== "undefined" && module.exports) module.exports = MW4;
if (typeof window !== "undefined") window.MW4 = MW4;
