/* 莫问小馆备份对齐（阶段四）：APK 备份 <-> 空间版「八字命理书库」备份 JSON 双向转换。
 * 空间版格式据 2026-12-26 实查 exportdata（version 2）：
 * {version, exportedAt, app:"八字命理书库", note, userBooks[], qaHistory[],
 *  analyses[], aiSessions[], aiMessages[], bookmarks[], userNotes[]}
 * 书目 id 两边不同（空间 b01..b66 缺 b58，APK b001..b065），按书名映射；
 * 段落序号两边计数口径不同（空间段落数 vs APK 块数），按比例换算，摘录原文保留。
 * 纯逻辑无 DOM，Node 单测见 tools/backup-test.js。密钥永不进备份。 */
const BACKUP = (() => {
  "use strict";
  /* 空间版书目（id/书名/段落数，2026-12-26 getlibrary 实查） */
  const SPACE_BOOKS = [
    ["b01","八字命理学大典_终极笔记版",677],["b02","八字命理·五行精要总典",1392],
    ["b03","八字命理·地支关系总论总典",1310],["b04","八字命理·天干关系总论总典",1196],
    ["b05","八字命理·干支基础知识总典",1453],["b06","大运流年详解总典",1299],
    ["b07","寄生十二宫·星运自坐",318],["b08","形意子平命理学：八字命理的本源与框架",74],
    ["b09","排盘与时间校准总典",1552],["b10","用神精义·子平枢要全编总典",1381],
    ["b11","体用论在八字中的核心与实践",84],["b12","八字合婚总典",1233],
    ["b13","命硬总典",1396],["b14","旺衰强弱总典",1884],["b15","气象总典",1673],
    ["b16","病药总典",1521],["b17","空亡总典",1196],["b18","调候总典",1789],
    ["b19","阴阳学说在八字命理预测中的理解与运用",76],["b20","十神坐支总典",2300],
    ["b21","十神定位总典",1543],["b22","十神本义总典",1317],
    ["b23","三奇三合与四贵四忌总典",1419],["b24","专旺格总论·详解全录",205],
    ["b25","从格总论·详解全录",263],["b26","八字格局基础知识总典",1499],
    ["b27","命理吉凶格局详解全集",593],["b28","七杀格总典",1744],
    ["b29","伤官格总典",1190],["b30","印格总典",1361],["b31","建禄月劫格总典",1123],
    ["b32","正官格总典",1351],["b33","财格总典",1263],["b34","阳刃格总典",1235],
    ["b35","食神格总典",995],["b36","八字事业断法直断篇",862],
    ["b37","八字学业断法直断篇",716],["b38","八字官非断法直断篇",640],
    ["b39","八字寿元断法直断篇",624],["b40","八字性格断法直断篇",974],
    ["b41","八字感情断法直断篇",954],["b42","八字玄学断法直断篇",791],
    ["b43","八字生育断法直断篇",768],["b44","八字疾病断法直断篇",1089],
    ["b45","八字相貌断法直断篇",1009],["b46","八字财运断法直断篇",753],
    ["b47","八字事业工作断法总典",1189],["b48","八字学业知识断法总典",901],
    ["b49","八字官非牢狱断法总典",894],["b50","八字寿元断法总典",864],
    ["b51","八字性格心理断法总典",1007],["b52","八字感情断法总典",1451],
    ["b53","八字玄学宗教倾向断法总典",1020],["b54","八字生育胎孕断法总典",1100],
    ["b55","八字疾病断法总典",1255],["b56","八字相貌体态声音断法总典",1137],
    ["b57","八字钱财财运断法总典",803],["b65","六亲断法大成·上篇",1638],
    ["b66","六亲断法大成·下篇",1813],
    ["b59","伏吟与反吟_停滞循环与剧烈变动的命理双相",150],
    ["b60","八字神煞总典",1645],["b61","宅舍宫与田园宫_不动产暗宫精断法",315],
    ["b62","宫位冲击与铁口直断_六冲落宫的人生震荡图",234],
    ["b63","杂气墓库与土行三辨真解",235],["b64","盖头与截脚_单柱干支制衡的两种格局",214]
  ].map(([id, title, paraCount]) => ({id, title, paraCount}));

  const normTitle = t => String(t || "").replace(/[_\s·・:：]/g, "");
  const iso = ts => {
    const n = typeof ts === "number" ? ts : Date.parse(ts);
    return isFinite(n) ? new Date(n).toISOString() : new Date(0).toISOString();
  };
  const tsOf = v => {
    if (typeof v === "number") return v;
    const n = Date.parse(v); return isFinite(n) ? n : 0;
  };
  const parseMaybeJson = v => {
    if (typeof v !== "string") return v;
    try { return JSON.parse(v); } catch (e) { return null; }
  };
  const arr = v => Array.isArray(v) ? v : [];

  /* catalog: APK 目录 [{id,title,blocks}]。返回双向映射与换算工具。 */
  function bookMaps(catalog){
    const byNorm = new Map();
    arr(catalog).forEach(b => byNorm.set(normTitle(b.title), b));
    const spaceToApk = new Map(), apkToSpace = new Map();
    SPACE_BOOKS.forEach(sb => {
      const ab = byNorm.get(normTitle(sb.title));
      if (ab){ spaceToApk.set(sb.id, ab); apkToSpace.set(ab.id, sb); }
    });
    return {spaceToApk, apkToSpace};
  }

  /* ---------- APK 状态 -> 空间版备份 ---------- */
  function toSpaceFormat(state, catalog, opts){
    opts = opts || {};
    const {apkToSpace} = bookMaps(catalog);
    const deepOrder = opts.deepOrder || [];
    const chartFor = opts.chartFor || null;
    const skipped = {books: 0, bookmarks: 0, reports: 0, chats: 0};

    /* userBooks：保留导入过的空间版条目，再用本机当前进度更新对应书 */
    const userBooksMap = new Map();
    arr(state.userBooks).forEach(u => {
      if (u && u.bookId) userBooksMap.set(u.bookId, {...u});
    });
    if (state.progress && state.progress.bookId){
      const sb = apkToSpace.get(state.progress.bookId);
      const ab = arr(catalog).find(b => b.id === state.progress.bookId);
      if (sb && ab){
        const ratio = Math.min(1, Math.max(0, state.progress.ratio || 0));
        const prev = userBooksMap.get(sb.id) || {bookId: sb.id, favorite: 0, note: ""};
        userBooksMap.set(sb.id, {...prev,
          progressPara: Math.round(ratio * sb.paraCount),
          progressPct: ratio * 100,
          updatedAt: iso(opts.now || Date.now())});
      } else skipped.books++;
    }
    const userBooks = [...userBooksMap.values()];

    const bookmarks = [];
    arr(state.favs).forEach((f, i) => {
      const sb = f && apkToSpace.get(f.bookId);
      const ab = f && arr(catalog).find(b => b.id === f.bookId);
      if (!sb || !ab){ skipped.bookmarks++; return; }
      const ratio = ab.blocks > 1 ? (f.block || 0) / (ab.blocks - 1) : 0;
      bookmarks.push({
        id: f.at || (i + 1), bookId: sb.id,
        paraIndex: Math.round(ratio * Math.max(0, sb.paraCount - 1)),
        chapter: f.chapter || "", excerpt: f.text || "",
        createdAt: iso(f.at || Date.now())
      });
    });

    const analyses = [];
    arr(state.reports).forEach(r => {
      if (!r || !Array.isArray(r.pillars) || r.pillars.length !== 4){
        skipped.reports++; return;
      }
      const gender = r.input && r.input.gender === "female" ? "女" : "男";
      const input = {name: r.title || "", gender,
        year: r.pillars[0], month: r.pillars[1], day: r.pillars[2], hour: r.pillars[3]};
      if (r.spaceInput && typeof r.spaceInput === "object")
        Object.assign(input, r.spaceInput, {year: r.pillars[0], month: r.pillars[1],
          day: r.pillars[2], hour: r.pillars[3]});
      let chart = r.spaceChart || null;
      if (!chart && chartFor){
        try { chart = chartFor(r); } catch (e) { chart = null; }
      }
      if (!chart) chart = {gender, dayMaster: r.pillars[2][0],
        pillars: r.pillars.map((g, i) => ({label: ["年柱","月柱","日柱","时柱"][i],
          ganzhi: g, stem: g[0], branch: g[1]}))};
      const sections = [];
      const citations = [];
      if (r.deep && r.deep.sections){
        const keys = deepOrder.length ? deepOrder.map(s => s.key)
          : Object.keys(r.deep.sections);
        keys.forEach(k => {
          const sec = r.deep.sections[k];
          if (!sec || sec.status !== "done" || !sec.text) return;
          const meta = deepOrder.find(s => s.key === k);
          sections.push({heading: meta ? meta.title : k, body: sec.text});
          arr(sec.evidence).forEach(e => citations.push(
            {bookTitle: e.title || "", excerpt: e.text || ""}));
        });
      }
      arr(r.spaceSections).forEach(s => sections.push(
        {heading: s.heading || "", body: s.body || ""}));
      const report = {structure: (r.spaceReport && r.spaceReport.structure) || {},
        sections,
        conclusion: (r.spaceReport && r.spaceReport.conclusion) || "",
        citations: citations.length ? citations
          : arr(r.spaceReport && r.spaceReport.citations)};
      analyses.push({id: typeof r.id === "number" ? r.id : tsOf(r.createdAt) || analyses.length + 1,
        title: r.title || "命盘报告",
        input: JSON.stringify(input), chart: JSON.stringify(chart),
        report: JSON.stringify(report), createdAt: iso(r.createdAt)});
    });

    const aiSessions = [], aiMessages = [];
    arr(state.chats).forEach(c => {
      if (!c || !Array.isArray(c.messages)){ skipped.chats++; return; }
      const sid = numericId(c.id) || tsOf(c.createdAt) || aiSessions.length + 1;
      const firstUser = c.messages.find(m => m.role === "user");
      aiSessions.push({id: sid,
        title: c.title || (firstUser ? firstUser.content.slice(0, 30) : "新对话"),
        reportId: c.reportId || null,
        createdAt: iso(c.createdAt || c.at), updatedAt: iso(c.updatedAt || c.at)});
      c.messages.forEach((m, i) => {
        aiMessages.push({id: numericId(m.id) || sid * 1000 + i,
          sessionId: sid, role: m.role, content: m.content || "",
          citations: JSON.stringify(arr(m.evidence).map(e =>
            ({bookTitle: e.title || "", excerpt: e.text || ""}))),
          lingshuCitations: "[]", followups: "[]",
          source: m.source || "local",
          grounded: arr(m.evidence).length ? 1 : 0,
          status: m.status === "done" ? "done"
            : m.status === "pending" ? "pending" : "failed",
          createdAt: iso(m.at), updatedAt: iso(m.at)});
      });
    });

    const qaHistory = arr(state.qaHistory).length ? arr(state.qaHistory)
      : arr(state.askHist).map((h, i) => ({id: h.at || i + 1,
          question: h.q || "", answer: "", createdAt: iso(h.at)}));

    return {data: {
      version: 2, exportedAt: iso(opts.now || Date.now()), app: "八字命理书库",
      note: "本备份含笔记与问答原文，请妥善保管；典籍原文不在备份内（随空间打包）。由莫问小馆导出。",
      userBooks, qaHistory, analyses, aiSessions, aiMessages, bookmarks,
      userNotes: arr(state.userNotes)
    }, skipped};
  }

  function numericId(id){
    if (typeof id === "number" && isFinite(id)) return Math.trunc(id);
    const m = String(id == null ? "" : id).match(/(\d{6,})/);
    return m ? Number(m[1]) : 0;
  }

  /* ---------- 空间版备份 -> APK 状态补丁（只含文件里有的字段） ---------- */
  function fromSpaceFormat(data, catalog, opts){
    opts = opts || {};
    const {spaceToApk} = bookMaps(catalog);
    const deepOrder = opts.deepOrder || [];
    const patch = {}, skipped = {books: 0, bookmarks: 0, reports: 0,
      sessions: 0, messages: 0, duplicateIds: 0};
    const counts = {};

    if (Array.isArray(data.userBooks)){
      const kept = [];
      let latest = null;
      data.userBooks.forEach(u => {
        const ab = u && spaceToApk.get(u.bookId);
        if (!ab){ skipped.books++; return; }
        kept.push({...u});
        const pct = typeof u.progressPct === "number" ? u.progressPct
          : (u.progressPara && ab.blocks ? u.progressPara : 0);
        const ratio = Math.min(1, Math.max(0, pct > 1 ? pct / 100 : pct));
        if (ratio > 0 && (!latest || tsOf(u.updatedAt) >= tsOf(latest.updatedAt)))
          latest = {bookId: ab.id, ratio,
            block: Math.round(ratio * Math.max(0, ab.blocks - 1)),
            updatedAt: u.updatedAt};
      });
      patch.userBooks = kept;
      counts.userBooks = kept.length;
      if (latest) patch.progress = {bookId: latest.bookId,
        block: latest.block, ratio: latest.ratio};
    }

    if (Array.isArray(data.bookmarks)){
      const favs = [];
      data.bookmarks.forEach(b => {
        const ab = b && spaceToApk.get(b.bookId);
        if (!ab){ skipped.bookmarks++; return; }
        const sb = SPACE_BOOKS.find(x => x.id === b.bookId);
        const para = b.paraIndex != null ? b.paraIndex
          : b.paragraphIndex != null ? b.paragraphIndex
          : b.para != null ? b.para : b.blockIndex;
        const ratio = sb && sb.paraCount > 1 && typeof para === "number"
          ? Math.min(1, Math.max(0, para / (sb.paraCount - 1))) : 0;
        favs.push({bookId: ab.id, title: ab.title,
          block: Math.round(ratio * Math.max(0, ab.blocks - 1)),
          text: b.excerpt || b.text || "", chapter: b.chapter || "",
          at: tsOf(b.createdAt) || Date.now()});
      });
      patch.favs = favs; counts.bookmarks = favs.length;
    }

    if (Array.isArray(data.analyses)){
      const reports = [], seen = new Set();
      data.analyses.forEach(a => {
        if (!a){ skipped.reports++; return; }
        if (a.id != null && seen.has(a.id)){ skipped.duplicateIds++; return; }
        if (a.id != null) seen.add(a.id);
        const input = parseMaybeJson(a.input) || {};
        const chart = parseMaybeJson(a.chart) || {};
        const report = parseMaybeJson(a.report) || {};
        let pillars = [input.year, input.month, input.day, input.hour];
        if (pillars.some(p => !p) && Array.isArray(chart.pillars))
          pillars = chart.pillars.map(p => p.ganzhi || ((p.stem || "") + (p.branch || "")));
        if (pillars.length !== 4 || pillars.some(p => !p || p.length !== 2)){
          skipped.reports++; return;
        }
        const deep = {sections: {}, updatedAt: tsOf(a.createdAt)};
        const spaceSections = [];
        arr(report.sections).forEach(s => {
          const normH = h => String(h || "").replace(/[与和及\s]/g, "");
          const meta = deepOrder.find(d => s.heading &&
            (normH(s.heading).includes(normH(d.title))
              || normH(d.title).includes(normH(s.heading))));
          if (meta && !deep.sections[meta.key])
            deep.sections[meta.key] = {status: "done", text: s.body || "",
              evidence: [], note: "由空间版报告导入"};
          else spaceSections.push({heading: s.heading || "", body: s.body || ""});
        });
        const r = {id: typeof a.id === "number" ? a.id : tsOf(a.createdAt),
          createdAt: iso(a.createdAt), title: a.title || input.name || "命盘报告",
          kind: "manual", pillars, input: null,
          spaceInput: input, spaceChart: chart,
          spaceReport: {structure: report.structure || {},
            conclusion: report.conclusion || "",
            citations: arr(report.citations)},
          spaceSections};
        if (Object.keys(deep.sections).length) r.deep = deep;
        reports.push(r);
      });
      patch.reports = reports; counts.reports = reports.length;
    }

    if (Array.isArray(data.aiSessions) || Array.isArray(data.aiMessages)){
      const sessions = arr(data.aiSessions), messages = arr(data.aiMessages);
      const bySession = new Map();
      const sessionIds = new Set(sessions.map(s => s && s.id));
      messages.forEach(m => {
        if (!m || !sessionIds.has(m.sessionId)){ skipped.messages++; return; }
        if (!bySession.has(m.sessionId)) bySession.set(m.sessionId, []);
        const citations = parseMaybeJson(m.citations) || [];
        bySession.get(m.sessionId).push({
          id: (m.role === "user" ? "u" : "a") + m.id,
          role: m.role, content: m.content || "",
          status: m.status === "done" ? "done"
            : (m.status === "pending" || m.status === "running")
              ? "interrupted" : "failed",
          evidence: arr(citations).map(c => ({
            bookId: "", block: 0,
            title: c.bookTitle || c.title || c.book || "",
            text: c.excerpt || c.text || ""})),
          error: null, at: tsOf(m.createdAt)});
      });
      const chats = [];
      sessions.forEach(s => {
        if (!s || s.id == null){ skipped.sessions++; return; }
        chats.push({id: "c" + s.id, title: s.title || "",
          reportId: s.reportId || null,
          messages: (bySession.get(s.id) || [])
            .sort((x, y) => x.at - y.at),
          createdAt: tsOf(s.createdAt), updatedAt: tsOf(s.updatedAt),
          at: tsOf(s.updatedAt) || tsOf(s.createdAt)});
      });
      patch.chats = chats; counts.chats = chats.length;
      counts.messages = chats.reduce((n, c) => n + c.messages.length, 0);
    }

    if (Array.isArray(data.qaHistory)){
      patch.qaHistory = data.qaHistory;
      patch.askHist = data.qaHistory.map(q => ({
        q: q.question || q.q || "", at: tsOf(q.createdAt || q.at),
        n: 0})).filter(h => h.q);
      counts.qaHistory = data.qaHistory.length;
    }
    if (Array.isArray(data.userNotes)){
      patch.userNotes = data.userNotes;
      counts.userNotes = data.userNotes.length;
    }
    return {patch, counts, skipped};
  }

  /* ---------- APK 完整备份（v3：v2 全部字段 + 3.1 研究数据 research；
     旧版 app 导入 v3 时白名单忽略 research，旧备份导入 3.1 不动新数据） ---------- */
  function toApkFormat(state, opts){
    opts = opts || {};
    return {app: "莫问小馆", version: 3, exportedAt: iso(opts.now || Date.now()),
      note: "莫问小馆完整备份，不含密钥；含命盘与问答原文，请妥善保管。",
      favs: arr(state.favs), progress: state.progress || null,
      askHist: arr(state.askHist), lastPillars: state.lastPillars || null,
      reports: arr(state.reports), lastBirth: state.lastBirth || null,
      chats: arr(state.chats), askMode: state.askMode || "local",
      settings: state.settings || null,
      userBooks: arr(state.userBooks), userNotes: arr(state.userNotes),
      qaHistory: arr(state.qaHistory),
      research: (state.research && typeof state.research === "object") ? state.research : null,
      local4: (state.local4 && typeof state.local4 === "object") ? state.local4 : null};
  }

  /* 识别并解析任意一种备份，返回 {kind, patch, counts, skipped, warnings}。
   * patch 只含文件里实际有的字段，旧备份缺字段不覆盖本机现有数据。 */
  function parseBackup(text, catalog, opts){
    let data;
    try { data = JSON.parse(text); }
    catch (e) { throw new Error("文件不是有效的 JSON 备份"); }
    if (!data || typeof data !== "object") throw new Error("备份文件内容不对");
    const warnings = [];
    if (data.app === "莫问小馆" || data.app === "莫问书库"){
      const patch = {}, counts = {};
      const fields = ["favs","progress","askHist","lastPillars","reports",
        "lastBirth","chats","askMode","settings","userBooks","userNotes","qaHistory","research","local4"];
      fields.forEach(f => {
        if (data[f] === undefined || data[f] === null) return;
        patch[f] = data[f];
        counts[f] = f === "research"
          ? ["profiles","reports","notes","topics"].reduce(
              (n, k) => n + (Array.isArray(data[f][k]) ? data[f][k].length : 0), 0)
          : f === "local4"
          ? ["projects","basket","termFavs","feedback"].reduce(
              (n, k) => n + (Array.isArray(data[f][k]) ? data[f][k].length : 0), 0)
          : Array.isArray(data[f]) ? data[f].length : 1;
      });
      /* 进行中的作答/深断导入后标中断，可续作不重复 */
      arr(patch.chats).forEach(c => arr(c.messages).forEach(m => {
        if (m.status === "pending") m.status = "interrupted";
      }));
      arr(patch.reports).forEach(r => {
        if (r.deep && r.deep.sections)
          Object.values(r.deep.sections).forEach(s => {
            if (s.status === "pending") s.status = "interrupted";
          });
      });
      if (!Object.keys(patch).length) throw new Error("备份里没有可导入的数据");
      return {kind: "apk", version: data.version || 1, patch, counts,
        skipped: {}, warnings};
    }
    if (data.app === "八字命理书库" || Array.isArray(data.userBooks)
        || Array.isArray(data.analyses) || Array.isArray(data.aiSessions)){
      const {patch, counts, skipped} = fromSpaceFormat(data, catalog, opts);
      if (!Object.keys(patch).length) throw new Error("空间版备份里没有可导入的数据");
      warnings.push("段落收藏与阅读进度位置按两边段落口径比例换算，摘录原文保留。");
      return {kind: "space", version: data.version || 2, patch, counts,
        skipped, warnings};
    }
    throw new Error("这不是莫问小馆或空间版书库的备份文件");
  }

  return {SPACE_BOOKS, bookMaps, toSpaceFormat, fromSpaceFormat,
    toApkFormat, parseBackup};
})();
if (typeof module !== "undefined" && module.exports) module.exports = BACKUP;
if (typeof window !== "undefined") window.BACKUP = BACKUP;
