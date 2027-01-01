"use strict";
const RESEARCH = (() => {
  const ENGINE_VERSION = "paipan-3.0-compat";
  const SCHEMA_VERSION = 1;
  const KEYS = {
    schema: "mw31.schema", profiles: "mw31.profiles", reports: "mw31.reports",
    notes: "mw31.notes", topics: "mw31.topics", settings: "mw31.settings",
    rollback: "mw31.rollback", conclusions: "mw31.conclusions"
  };
  const arr = v => Array.isArray(v) ? v : [];
  const clone = v => v == null ? v : JSON.parse(JSON.stringify(v));
  const str = v => v == null ? "" : String(v);
  function hash(s){
    let h = 2166136261;
    const t = str(s);
    for (let i = 0; i < t.length; i++){ h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  }
  let uidSeq = 0;
  function uid(prefix, at){
    return (prefix || "id") + "-" + (at || Date.now()).toString(36) + "-" + (++uidSeq).toString(36)
      + "-" + hash(Math.random() + ":" + uidSeq).slice(0, 4);
  }
  const tagsOf = v => arr(v).map(x => str(x).trim()).filter(Boolean)
    .filter((x, i, a) => a.indexOf(x) === i).slice(0, 20);
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  function sha256Hex(text){
    const K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
    const bytes = new TextEncoder().encode(String(text));
    const bitLen = bytes.length * 8;
    const total = (((bytes.length + 9 + 63) >> 6) << 6);
    const buf = new Uint8Array(total);
    buf.set(bytes); buf[bytes.length] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(total - 4, bitLen >>> 0);
    dv.setUint32(total - 8, Math.floor(bitLen / 4294967296));
    let h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    const w = new Uint32Array(64);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let off = 0; off < total; off += 64){
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
      for (let i = 16; i < 64; i++){
        const s0 = rotr(w[i-15],7) ^ rotr(w[i-15],18) ^ (w[i-15] >>> 3);
        const s1 = rotr(w[i-2],17) ^ rotr(w[i-2],19) ^ (w[i-2] >>> 10);
        w[i] = (w[i-16] + s0 + w[i-7] + s1) >>> 0;
      }
      let [a,b,c,d,e,f,g,hh] = h;
      for (let i = 0; i < 64; i++){
        const t1 = (hh + (rotr(e,6)^rotr(e,11)^rotr(e,25)) + ((e&f)^(~e&g)) + K[i] + w[i]) >>> 0;
        const t2 = ((rotr(a,2)^rotr(a,13)^rotr(a,22)) + ((a&b)^(a&c)^(b&c))) >>> 0;
        hh=g; g=f; f=e; e=(d+t1)>>>0; d=c; c=b; b=a; a=(t1+t2)>>>0;
      }
      h = h.map((v, i) => (v + [a,b,c,d,e,f,g,hh][i]) >>> 0);
    }
    return h.map(v => v.toString(16).padStart(8, "0")).join("");
  }
  function canonicalJson(v){
    if (v === null || typeof v !== "object") return JSON.stringify(v);
    if (Array.isArray(v)) return "[" + v.map(canonicalJson).join(",") + "]";
    const keys = Object.keys(v).filter(k => v[k] !== undefined).sort();
    return "{" + keys.map(k => JSON.stringify(k) + ":" + canonicalJson(v[k])).join(",") + "}";
  }
  function ruleProfileId(input){
    const i = input || {};
    return "rule-" + (i.ziSchool === "ziZheng" ? "ziZheng" : "ziChu")
      + "-" + (i.useTrueSolar ? "trueSolar" : "clockTime") + "-cst8";
  }
  function describeRules(input, chart){
    const i = input || {}, c = chart || {};
    const lines = [
      {label: "时区", value: "北京时间 UTC+8（固定，不随手机时区变化）"},
      {label: "年柱规则", value: "立春换年（立春前属上一年干支）"},
      {label: "月柱规则", value: "节气定月（十二节为月界，非农历月）"},
      {label: "子时换日", value: i.ziSchool === "ziZheng"
        ? "子正换日：0 点起算次日" : "子初换日：23 点起算次日（典籍主口径）"},
      {label: "真太阳时", value: i.useTrueSolar
        ? `已启用：经度 ${i.longitude}°，总校正 ${c.correction ? c.correction.total : "?"} 分钟（经度校正 ${c.correction ? c.correction.longitude : "?"} 分 + 均时差 ${c.correction ? c.correction.eot : "?"} 分）`
        : "未启用：按北京时间钟表时刻排盘"},
      {label: "夏令时", value: "1986–1991 年中国夏令时未处理：该时段出生请自行核对钟表时刻是否已拨快 1 小时，必要时手动减 1 小时再排"},
      {label: "节气精度", value: "节气/朔为天文近似（分钟级），交节前后数分钟内请与权威历书复核"},
      {label: "引擎版本", value: ENGINE_VERSION + "（与 3.0 同算法，结果逐字段对照零差异为目标）"},
      {label: "规则档案", value: ruleProfileId(i)}
    ];
    if (c.beijingText) lines.push({label: "输入时刻", value: c.beijingText + "（北京时间）"});
    if (c.correctedText && c.correctedText !== c.beijingText)
      lines.push({label: "校正后排盘时刻", value: c.correctedText});
    if (c.dayun && c.dayun.jieName)
      lines.push({label: "大运节界", value: `${c.dayun.forward ? "顺排数至下一节" : "逆排数至上一节"}「${c.dayun.jieName}」${c.dayun.jieText || ""}，相距 ${c.dayun.diffDays} 天`});
    const warnings = arr(c.warnings).slice();
    if (i.year >= 1986 && i.year <= 1991)
      warnings.push("出生年份在 1986–1991 夏令时实行期，本应用未自动处理夏令时，请核对出生钟表时刻。");
    return {lines, warnings, ruleProfileId: ruleProfileId(i), engineVersion: ENGINE_VERSION};
  }
  function schemeFromChart(opts){
    const o = opts || {}, at = o.at || Date.now();
    return {
      id: o.id || uid("scheme", at), name: o.name || "方案一",
      kind: o.kind || (o.input ? "birth" : "manual"),
      inputSnapshot: clone(o.input || null),
      pillars: arr(o.chart && o.chart.pillars).slice(),
      resultSnapshot: o.chart ? {
        pillars: arr(o.chart.pillars), detail: clone(o.chart.detail || []),
        wuxingSurface: clone(o.chart.wuxingSurface || {}),
        wuxingHidden: clone(o.chart.wuxingHidden || {}),
        relations: arr(o.chart.relations), shensha: clone(o.chart.shensha || []),
        kongwang: arr(o.chart.kongwang), dayun: clone(o.chart.dayun || null),
        solar: clone(o.chart.solar || null), lunar: clone(o.chart.lunar || null),
        beijingText: o.chart.beijingText || "", correctedText: o.chart.correctedText || "",
        correction: clone(o.chart.correction || null), warnings: arr(o.chart.warnings)
      } : null,
      engineVersion: ENGINE_VERSION,
      ruleProfileId: ruleProfileId(o.input),
      createdAt: at, updatedAt: at
    };
  }
  function createProfile(opts){
    const o = opts || {}, at = o.at || Date.now();
    const scheme = o.scheme || null;
    return {
      id: o.id || uid("profile", at),
      displayName: str(o.displayName || o.name || "未命名档案").trim() || "未命名档案",
      birth: clone(o.birth || (scheme && scheme.inputSnapshot) || null),
      tags: tagsOf(o.tags), note: str(o.note || ""),
      locked: !!o.locked, archived: !!o.archived,
      schemes: scheme ? [scheme] : [],
      currentSchemeId: scheme ? scheme.id : "",
      source: o.source || "manual",
      createdAt: at, updatedAt: at
    };
  }
  function publicProfile(p){
    if (!p) return null;
    if (!p.locked) return clone(p);
    return {id: p.id, displayName: p.displayName, tags: arr(p.tags).slice(),
      locked: true, archived: !!p.archived, schemeCount: arr(p.schemes).length,
      currentSchemeId: p.currentSchemeId || "", createdAt: p.createdAt, updatedAt: p.updatedAt,
      birth: null, note: "", schemes: []};
  }
  function searchProfiles(profiles, query, opts){
    const o = opts || {}, q = str(query).trim();
    return arr(profiles).filter(p => {
      if (!o.includeArchived && p.archived) return false;
      if (o.tag && !arr(p.tags).includes(o.tag)) return false;
      if (!q) return true;
      const hay = [p.displayName, arr(p.tags).join(" "),
        p.locked ? "" : p.note,
        arr(p.schemes).map(s => arr(s.pillars).join("")).join(" ")].join(" ");
      return hay.includes(q);
    });
  }
  function copyProfile(p, at){
    const c = clone(p), t = at || Date.now();
    c.id = uid("profile", t);
    c.displayName = p.displayName + "（副本）";
    c.schemes = arr(c.schemes).map(s => ({...s, id: uid("scheme", t)}));
    const idx = arr(p.schemes).findIndex(s => s.id === p.currentSchemeId);
    c.currentSchemeId = idx >= 0 && c.schemes[idx] ? c.schemes[idx].id
      : (c.schemes[0] ? c.schemes[0].id : "");
    c.createdAt = t; c.updatedAt = t; c.source = "copy";
    return c;
  }
  function addScheme(profile, scheme, opts){
    const p = clone(profile), o = opts || {};
    p.schemes = arr(p.schemes).concat([scheme]);
    if (o.makeCurrent || !p.currentSchemeId) p.currentSchemeId = scheme.id;
    p.updatedAt = o.at || Date.now();
    return p;
  }
  function setCurrentScheme(profile, schemeId, at){
    const p = clone(profile);
    if (!arr(p.schemes).some(s => s.id === schemeId))
      throw new Error("方案不存在，不能设为当前采用");
    p.currentSchemeId = schemeId; p.updatedAt = at || Date.now();
    return p;
  }
  function migrateFromLegacy(legacy, existing, at){
    const t = at || Date.now();
    const out = arr(existing).map(clone);
    const have = new Set(out.map(p => p.id));
    let created = 0;
    arr(legacy && legacy.reports).forEach(r => {
      const id = "legacy-report-" + hash(str(r.id) + ":" + arr(r.pillars).join(""));
      if (have.has(id)) return;
      const chart = {pillars: arr(r.pillars), detail: [], warnings: []};
      const scheme = schemeFromChart({id: id + "-s1", name: "原报告方案",
        kind: r.kind || (r.input ? "birth" : "manual"), input: r.input || null,
        chart, at: Date.parse(r.createdAt) || t});
      out.push(createProfile({id, displayName: r.title || "命盘档案",
        birth: r.input || null, scheme, source: "legacy-report",
        note: "由 3.0 命盘报告迁移生成，原报告保留不动。", at: scheme.createdAt}));
      have.add(id); created++;
    });
    const lb = legacy && legacy.lastBirth;
    if (lb && lb.year){
      const id = "legacy-lastbirth-" + hash(JSON.stringify(lb));
      if (!have.has(id)){
        out.push(createProfile({id, displayName: lb.name || "上次出生排盘",
          birth: clone(lb), source: "legacy-lastbirth",
          note: "由上次出生表单迁移生成（无结果快照，打开后可重新排盘补方案）。", at: t}));
        created++;
      }
    }
    return {profiles: out, created};
  }
  const ELEM = ["木", "火", "土", "金", "水"];
  const GEN = {木: "火", 火: "土", 土: "金", 金: "水", 水: "木"};
  const CTRL = {木: "土", 土: "水", 水: "火", 火: "金", 金: "木"};
  const STEM_ELEM = {甲:"木",乙:"木",丙:"火",丁:"火",戊:"土",己:"土",庚:"金",辛:"金",壬:"水",癸:"水"};
  function analyzeChart(chart){
    const c = chart || {}, detail = arr(c.detail);
    const dayStem = c.pillars && c.pillars[2] ? c.pillars[2][0] : "";
    const dayElem = STEM_ELEM[dayStem] || "";
    const month = detail[1] || {};
    const surface = c.wuxingSurface || {}, hidden = c.wuxingHidden || {};
    const total = e => (surface[e] || 0) + (hidden[e] || 0);
    const same = dayElem ? total(dayElem) + total(Object.keys(GEN).find(k => GEN[k] === dayElem)) : 0;
    const all = ELEM.reduce((s, e) => s + total(e), 0) || 1;
    const roots = [];
    detail.forEach(d => arr(d.hidden).forEach(h => {
      if (h.elem === dayElem) roots.push(`${d.label}${d.branch}藏${h.stem}（${h.role}）`);
    }));
    const tenGods = {};
    detail.forEach(d => {
      if (d.tenGod && d.tenGod !== "日主") tenGods[d.tenGod] = (tenGods[d.tenGod] || 0) + 1;
      arr(d.hidden).forEach(h => { if (h.tenGod) tenGods[h.tenGod] = (tenGods[h.tenGod] || 0) + 0.5; });
    });
    const monthHidden = arr(month.hidden);
    const patternCandidates = monthHidden.map(h => ({
      name: h.tenGod === "比肩" ? "建禄格候选" : h.tenGod === "劫财" ? "月劫格候选"
        : (h.tenGod || "") + "格候选",
      basis: `月支${month.branch || ""}藏${h.stem}（${h.role}，对日主为${h.tenGod}）`,
      uncertainty: "仅月令取格候选，须看透干、成败救应与全局结构，不能单凭此定格。"
    })).filter(x => x.name && x.name !== "格候选");
    const season = {"寅":"春","卯":"春","辰":"春末","巳":"夏","午":"夏","未":"夏末",
      "申":"秋","酉":"秋","戌":"秋末","亥":"冬","子":"冬","丑":"冬末"}[month.branch] || "";
    const tiaohou = [];
    if (["亥","子","丑"].includes(month.branch)) tiaohou.push("冬月寒湿，调候多先看火（丙丁）暖局，次看木疏土/生火");
    if (["巳","午","未"].includes(month.branch)) tiaohou.push("夏月炎燥，调候多先看水（壬癸）润局，次看金生水");
    if (["寅","卯","辰"].includes(month.branch)) tiaohou.push("春月木旺，调候看金制木、火泄秀与土培根的配合");
    if (["申","酉","戌"].includes(month.branch)) tiaohou.push("秋月金旺，调候看火炼金、水泄秀与土生金的配合");
    const yongCandidates = [];
    if (dayElem){
      const mother = Object.keys(GEN).find(k => GEN[k] === dayElem);
      yongCandidates.push({elem: dayElem, role: "同党（比劫）",
        basis: `同党计数约 ${same}/${all}（表面+藏干粗计）`});
      yongCandidates.push({elem: mother, role: "印星（生我）", basis: "扶抑取用候选之一"});
      yongCandidates.push({elem: GEN[dayElem], role: "食伤（我生）", basis: "泄秀/调候候选之一"});
      yongCandidates.push({elem: CTRL[dayElem], role: "财星（我克）", basis: "耗身/成格候选之一"});
      yongCandidates.push({elem: CTRL[Object.keys(CTRL).find(k => CTRL[k] === dayElem)] ? Object.keys(CTRL).find(k => CTRL[k] === dayElem) : "", role: "官杀（克我）", basis: "制身/成格候选之一"});
    }
    const modules = [
      {key: "overview", title: "命盘概览", kind: "排盘事实",
        items: [`四柱 ${arr(c.pillars).join(" ")}`, `日主 ${dayStem}${dayElem}`,
          `月令 ${month.pillar || ""}（${season}）`,
          "五行表面 " + ELEM.map(e => e + (surface[e] || 0)).join("、"),
          "藏干计数 " + ELEM.map(e => e + (hidden[e] || 0)).join("、"),
          "空亡 " + (arr(c.kongwang).join("、") || "无")]},
      {key: "wangshuai", title: "旺衰指标", kind: "规则推导（指标）",
        items: [`同党（日主五行+印）粗计 ${same}，全局粗计 ${all}，占比约 ${Math.round(same / all * 100)}%`,
          roots.length ? "日主根气：" + roots.join("；") : "地支藏干未见日主同五行根气（粗查）",
          `月令本气对日主：${monthHidden[0] ? monthHidden[0].stem + "·" + monthHidden[0].tenGod : "未知"}`,
          "说明：这是计数指标，不是旺衰定论；旺衰须合月令、得地、得势、透干与刑冲合害综合判。"]},
      {key: "pattern", title: "格局候选", kind: "候选判据",
        items: patternCandidates.length
          ? patternCandidates.map(x => `${x.name}——${x.basis}。${x.uncertainty}`)
          : ["月令藏干信息不足，无法给格局候选。"]},
      {key: "tiaohou", title: "调候提示", kind: "规则推导（候选）",
        items: tiaohou.length ? tiaohou : ["月令季节信息不足。"]},
      {key: "yongshen", title: "用神/喜忌候选", kind: "候选判据",
        items: yongCandidates.filter(x => x.elem).map(x => `${x.elem}（${x.role}）：${x.basis}`)
          .concat(["冲突提示：扶抑、调候、通关、病药四路取用可能互相冲突，须结合格局成败与典籍证据再定；本工作台不自动定用神。"])},
      {key: "tengod", title: "十神结构", kind: "排盘事实",
        items: [Object.entries(tenGods).sort((a, b) => b[1] - a[1])
          .map(([k, v]) => `${k} ${v}`).join("、") || "无",
          "计数口径：天干计 1、藏干计 0.5，仅作结构概览。"]},
      {key: "relations", title: "地支关系与神煞", kind: "排盘事实",
        items: [arr(c.relations).join("；") || "无明显刑冲合害",
          arr(c.shensha).map(s => `${s.name}（${s.at}）`).join("；") || "无神煞命中"]},
      {key: "dayun", title: "大运流年", kind: "排盘事实",
        items: c.dayun && arr(c.dayun.list).length
          ? [`${c.dayun.forward ? "顺排" : "逆排"}，约 ${c.dayun.qiyun.years} 岁 ${c.dayun.qiyun.months} 个月起运`,
             c.dayun.list.map(x => `${x.pillar} ${x.ageFrom}–${x.ageTo}岁`).join("；")]
          : ["手动四柱无出生时刻，不排大运。"]}
    ];
    return {dayStem, dayElem, season, sameParty: same, totalCount: all,
      roots, tenGods, patternCandidates, yongCandidates, modules,
      disclaimer: "格局/旺衰/用神自动判断未做：以上为指标与候选判据，结论须研究者结合典籍证据手动确认。"};
  }
  const SYNONYMS = {
    "旺衰": ["强弱", "身旺", "身弱"], "用神": ["喜用", "喜忌", "取用"],
    "格局": ["成格", "破格", "立格"], "调候": ["寒暖", "燥湿", "气候"],
    "大运": ["运程", "行运"], "流年": ["太岁", "岁运"],
    "子午冲": ["子午相冲"], "空亡": ["旬空"], "神煞": ["吉神", "凶煞"],
    "日主": ["日元", "命主"], "月令": ["月支", "提纲"]
  };
  function parseQuery(query, opts){
    const o = opts || {};
    const raw = str(query).trim();
    const phrases = [];
    const rest = raw.replace(/["“「]([^"”」]+)["”」]/g, (m, p) => { phrases.push(p.trim()); return " "; });
    const keywords = rest.split(/[\s,，、;；]+/).map(x => x.trim()).filter(Boolean);
    const expanded = [];
    if (o.synonyms){
      keywords.concat(phrases).forEach(k => arr(SYNONYMS[k]).forEach(s => {
        if (!keywords.includes(s) && !expanded.includes(s)) expanded.push(s);
      }));
    }
    return {raw, phrases, keywords, expanded};
  }
  function evidenceId(bookId, block){ return "ev:" + bookId + ":" + block; }
  function searchEvidence(index, catalog, query, opts){
    const o = opts || {};
    const parsed = parseQuery(query, o);
    const terms = parsed.phrases.concat(parsed.keywords);
    if (!terms.length) return {parsed, results: []};
    const expanded = parsed.expanded;
    const limit = o.limit || 100;
    const out = [];
    const seen = new Set();
    for (let i = 0; i < arr(index).length; i++){
      const e = index[i], book = arr(catalog)[e[0]];
      if (!book) continue;
      if (o.bookId && book.id !== o.bookId) continue;
      if (o.cat && book.cat !== o.cat) continue;
      const text = str(e[2]);
      const hitTerms = terms.filter(t => text.includes(t));
      const hitExpanded = expanded.filter(t => text.includes(t));
      const mode = o.mode || "all";
      const ok = mode === "any"
        ? (hitTerms.length + hitExpanded.length > 0)
        : (hitTerms.length === terms.length || (hitTerms.length > 0 && hitExpanded.length > 0 && hitTerms.length + 1 >= terms.length));
      if (!ok) continue;
      const key = book.id + ":" + e[1];
      if (seen.has(key)) continue;
      seen.add(key);
      let score = 0;
      hitTerms.forEach(t => { score += t.length * 3 + Math.min(5, text.split(t).length - 1); });
      hitExpanded.forEach(t => { score += t.length; });
      const first = hitTerms[0] || hitExpanded[0] || terms[0];
      const pos = Math.max(0, text.indexOf(first));
      out.push({
        evidence_id: evidenceId(book.id, e[1]), book_id: book.id, block_id: e[1],
        book: e[0], block: e[1], title: book.title, cat: book.cat,
        text, context: text.slice(Math.max(0, pos - 60), pos + first.length + 120),
        hitTerms, hitExpanded, score,
        sourceType: "本地典籍", quality: "本地典籍原文（结构化文本）",
        retrievedAt: o.at || null
      });
    }
    if (o.sort === "book") out.sort((a, b) => a.book - b.book || a.block - b.block);
    else out.sort((a, b) => b.score - a.score || a.book - b.book || a.block - b.block);
    return {parsed, results: out.slice(0, limit), total: out.length};
  }
  function validateCitations(text, evidence, opts){
    const t = str(text), ev = arr(evidence), o = opts || {};
    const extra = str(o.extraText || "");
    const norm = s => str(s).replace(/[\s，。；：、,.!?！？「」『』“”"'《》()（）·—-]/g, "");
    const segments = ev.map(e => norm(e && e.text));
    if (extra.trim()) segments.push(norm(extra));
    const knownIds = new Set(ev.map(e => e.evidence_id || evidenceId(e.book_id || "", e.block_id)));
    const citedIds = [...t.matchAll(/ev:b\d{3}:\d+/g)].map(m => m[0]);
    const unknownIds = citedIds.filter(id => !knownIds.has(id) && !extra.includes(id));
    const knownTitles = new Set(ev.map(e => e.title).filter(Boolean));
    const citedTitles = [...t.matchAll(/《([^》]{2,40})》/g)].map(m => m[1]);
    const unknownTitles = citedTitles.filter(x => !knownTitles.has(x)
      && !extra.includes("《" + x + "》"));
    const byId = new Map(ev.map(e =>
      [e.evidence_id || evidenceId(e.book_id || "", e.block_id), e.title]));
    const titlesFromIds = new Set(citedIds.map(id => byId.get(id)).filter(Boolean));
    const pairMismatch = (citedIds.length && citedTitles.length)
      ? citedTitles.filter(x => knownTitles.has(x) && !titlesFromIds.has(x)
          && !extra.includes("《" + x + "》")) : [];
    const quotes = [...t.matchAll(/[「『“"]([^」』”"]{6,200})[」』”"]/g)].map(m => m[1])
      .concat([...t.matchAll(/【原文】[：:]?\s*([^【\n《「『“]{6,200})/g)].map(m => m[1]));
    const unverifiedQuotes = quotes.filter(q =>
      !segments.some(seg => seg.includes(norm(q))));
    const pages = [...t.matchAll(/第\s*\d+\s*页/g)].map(m => m[0].replace(/\s/g, ""));
    const unverifiedPages = pages.filter(p => !extra.replace(/\s/g, "").includes(p)
      && !ev.some(e => str(e && e.text).replace(/\s/g, "").includes(p)));
    const hasEvidence = ev.length > 0 || !!extra.trim();
    const problems = [];
    if (unknownIds.length) problems.push("证据编号不在所给证据中：" + unknownIds.join("、"));
    if (unknownTitles.length) problems.push("书名无出处：" + unknownTitles.map(x => "《" + x + "》").join("、"));
    if (pairMismatch.length) problems.push("证据编号与书名对不上：" + pairMismatch.map(x => "《" + x + "》").join("、"));
    if (unverifiedQuotes.length) problems.push("引文在证据原文中查不到（疑似编造或改写）：" +
      unverifiedQuotes.map(q => "「" + q.slice(0, 30) + "」").join("、"));
    if (unverifiedPages.length) problems.push("页码无出处：" + unverifiedPages.join("、"));
    return {citedIds, unknownIds, citedTitles, unknownTitles,
      quotes, unverifiedQuotes, unverifiedPages,
      ok: !problems.length,
      hasEvidence,
      note: hasEvidence ? problems.join("；")
        : "本地资料未检索到支持依据" + (problems.length ? "；" + problems.join("；") : "")};
  }
  const RESEARCH_MODES = [
    {id: "local", name: "只基于本地典籍", external: false, chart: true},
    {id: "localExternal", name: "本地典籍＋外部资料（灵枢）", external: true, chart: true},
    {id: "noChart", name: "不带命盘上下文", external: false, chart: false}
  ];
  function providerAdapter(meta){
    const m = meta || {};
    return {
      id: m.provider || "custom", url: m.url || "", model: m.model || "",
      kind: "openai-compatible",
      describe: () => `${m.provider || "自定义"} / ${m.model || "未填模型"}（OpenAI 兼容接口，密钥走原生加密槽）`
    };
  }
  function sendScope(opts){
    const o = opts || {};
    const mode = RESEARCH_MODES.find(m => m.id === o.mode) || RESEARCH_MODES[0];
    const withChart = mode.chart && !!o.hasChart;
    const items = [
      {label: "你的问题原文", included: true},
      {label: "本地典籍证据段落", included: true},
      {label: "外部资料（灵枢检索词与返回）", included: mode.external},
      {label: "命盘四柱与结构摘要", included: withChart},
      {label: "姓名/称呼", included: withChart && !!o.chartTitle},
      {label: "精确出生时间", included: false, note: "命盘摘要不含出生年月日时原文"},
      {label: "出生地点/经度", included: false},
      {label: "历史对话（最近数轮）", included: (o.historyCount || 0) > 0}
    ];
    return {mode: mode.id, modeName: mode.name, withChart, items,
      text: "发送范围：" + items.map(x => `${x.label}${x.included ? "（含）" : "（不含）"}`).join("、")};
  }
  const ANSWER_STRUCTURE = ["问题界定", "命盘事实", "采用规则", "典籍证据",
    "观点冲突", "推理摘要", "结论", "局限与待核查"];
  function researchPromptRules(){
    return [
      "回答按此结构组织（可合并小节但不得缺项）：问题界定 / 命盘事实 / 采用规则 / 典籍证据 / 观点冲突 / 推理摘要 / 结论 / 局限与待核查。",
      "五层区分：【典籍原文】【古法要义】【流派解释】【命局推演】【综合判断】，排盘事实标【计算】，典籍原文标【原文】带《书名》，推演判断标【推断】与证据编号（如 ev:b001:12）；层与层不混写，推断不得冒充原文或计算结果。",
      "直断与把握：结论先行，能给方向/数量倾向/应期就给，多结果比较成立条件；重要判断标【把握：高/中/低】并列反证与不成立条件；多流派声明来源独立推演再对照，不混派；不预设禁区，生育婚姻财富事业学业官非疾病类象寿元均可推演，现实专业边界简洁一句。",
      "典籍优先序：应期问题优先《八字应期推断总典》（第65篇），综合断命优先《八字综合实战断命总典》（第66篇）；本库六十六篇。",
      "引文必须逐字复制所给证据原文，不得改写、缩写或凭记忆补写后加引号冒充原文；只能引所给证据里出现过的书名、编号与原文。",
      "没有证据支撑时明说「本地资料未检索到支持依据，以下为推断」，不得编造引文、出处、页码；查不到就说查不到。",
      "格局、旺衰、用神存在流派分歧时列不同判据与冲突，不伪装成确定事实，不单指标定论。",
      "敏感主题（疾病、寿命、婚姻、投资、法律）不恐吓式断言，不作确定性预测，必要时提醒咨询专业人士。"
    ].join("\n");
  }
  const ARRAY_FIELDS = ["favs", "reports", "chats", "userNotes", "userBooks", "qaHistory", "askHist"];
  const idOf = (field, item) => {
    if (!item || typeof item !== "object") return "";
    if (item.id != null) return str(item.id);
    if (field === "favs") return item.bookId + ":" + item.block;
    return hash(JSON.stringify(item));
  };
  function previewRowsFor(rows, field, incoming, existing){
    const ids = new Set(arr(existing).map(x => idOf(field, x)));
    const seen = new Set();
    let add = 0, conflict = 0, skip = 0;
    arr(incoming).forEach(x => {
      const id = idOf(field, x);
      if (seen.has(id)){ skip++; return; }
      seen.add(id);
      if (ids.has(id)) conflict++; else add++;
    });
    rows.push({field, add, overwrite: conflict, conflict, skip,
      total: arr(incoming).length});
  }
  function previewScalarRow(rows, field, incoming, existing){
    if (incoming === undefined || incoming === null) return;
    const same = JSON.stringify(incoming) === JSON.stringify(existing ?? null);
    rows.push({field, add: existing == null ? 1 : 0,
      overwrite: existing == null || same ? 0 : 1,
      conflict: existing == null || same ? 0 : 1, skip: 0, total: 1});
  }
  function previewImport(current, patch){
    const cur = current || {}, p = patch || {};
    const rows = [];
    Object.keys(p).forEach(field => {
      if (field === "local4" || field === "research"){
        const r = isObj(p[field]) ? p[field] : {};
        const curSub = isObj(cur[field]) ? cur[field] : {};
        const arrays = field === "local4"
          ? ["projects", "basket", "termFavs", "feedback"]
          : ["profiles", "reports", "notes", "topics"];
        arrays.forEach(k => {
          if (Array.isArray(r[k]))
            previewRowsFor(rows, field + "." + k, r[k], curSub[k]);
        });
        previewScalarRow(rows, field + ".settings", r.settings, curSub.settings);
        if (field === "research" && isObj(r.conclusions)){
          const curC = isObj(curSub.conclusions) ? curSub.conclusions : {};
          const keys = Object.keys(r.conclusions);
          const add = keys.filter(k => !(k in curC)).length;
          rows.push({field: "research.conclusions", add,
            overwrite: 0, conflict: keys.length - add, skip: 0,
            total: keys.length});
        }
        return;
      }
      if (ARRAY_FIELDS.includes(field)){
        if (Array.isArray(p[field])) previewRowsFor(rows, field, p[field], cur[field]);
        else rows.push({field, add: 0, overwrite: 0, conflict: 0,
          skip: 1, total: 0});
      } else {
        previewScalarRow(rows, field, p[field], cur[field]);
      }
    });
    const sum = k => rows.reduce((s, r) => s + r[k], 0);
    return {rows, add: sum("add"), overwrite: sum("overwrite"),
      conflict: sum("conflict"), skip: sum("skip")};
  }
  function mergeArray(existing, incoming, field, strategy){
    const cur = arr(existing).map(clone), inc = arr(incoming).map(clone);
    if (strategy === "replace"){
      const seen = new Set(), out = [];
      inc.forEach(x => {
        const id = idOf(field, x);
        if (!seen.has(id)){ seen.add(id); out.push(x); }
      });
      return out;
    }
    const byId = new Map(cur.map(x => [idOf(field, x), x]));
    inc.forEach(x => {
      const id = idOf(field, x);
      if (!byId.has(id)) byId.set(id, x);
      else if (strategy === "overwrite") byId.set(id, x);
    });
    return [...byId.values()];
  }
  function mergeState(current, patch, strategy){
    const s = strategy || "merge";
    const out = clone(current || {});
    Object.entries(patch || {}).forEach(([field, value]) => {
      if (field === "local4" || field === "research"){
        if (!isObj(value)) return;
        const cur = isObj(out[field]) ? out[field] : {};
        const next = {...cur};
        const arrays = field === "local4"
          ? ["projects", "basket", "termFavs", "feedback"]
          : ["profiles", "reports", "notes", "topics"];
        arrays.forEach(k => {
          if (Array.isArray(value[k]))
            next[k] = mergeArray(cur[k], value[k], k, s);
        });
        if (isObj(value.settings)
            && (s === "replace" || s === "overwrite" || !cur.settings
                || !Object.keys(cur.settings).length))
          next.settings = clone(value.settings);
        else if (isObj(value.settings) && s === "merge")
          next.settings = {...clone(value.settings), ...cur.settings};
        if (field === "research" && isObj(value.conclusions)){
          if (s === "replace" || s === "overwrite")
            next.conclusions = clone(value.conclusions);
          else if (s !== "skipExisting")
            next.conclusions = {...(cur.conclusions || {}),
              ...Object.fromEntries(Object.entries(value.conclusions)
                .filter(([k]) => !(cur.conclusions || {})[k]))};
        }
        if (s === "replace") {
          arrays.forEach(k => { if (!Array.isArray(value[k])) next[k] = []; });
          if (!isObj(value.settings)) next.settings = {};
          if (field === "research" && !isObj(value.conclusions)) next.conclusions = {};
        }
        out[field] = next;
      } else if (ARRAY_FIELDS.includes(field)){
        if (Array.isArray(value)) out[field] = mergeArray(out[field], value, field, s);
      } else if (s === "replace" || s === "overwrite" || out[field] == null
          || (field === "askMode" && out[field] === "local")
          || (field === "settings" && isObj(out[field])
              && out[field].theme === "light" && out[field].font === 18
              && out[field].paper === "xuan")){
        out[field] = clone(value);
      }
    });
    return out;
  }
  const b64 = buf => {
    const bytes = new Uint8Array(buf);
    let bin = "";
    bytes.forEach(b => { bin += String.fromCharCode(b); });
    return typeof btoa !== "undefined" ? btoa(bin)
      : Buffer.from(bytes).toString("base64");
  };
  const unb64 = s => {
    const bin = typeof atob !== "undefined" ? atob(s)
      : Buffer.from(s, "base64").toString("binary");
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  };
  async function deriveKey(password, salt, iterations){
    const subtle = (typeof crypto !== "undefined" && crypto.subtle) || null;
    if (!subtle) throw new Error("当前环境不支持 WebCrypto，无法加密备份");
    const base = await subtle.importKey("raw", new TextEncoder().encode(password),
      "PBKDF2", false, ["deriveKey"]);
    return subtle.deriveKey(
      {name: "PBKDF2", salt, iterations: iterations || 150000, hash: "SHA-256"},
      base, {name: "AES-GCM", length: 256}, false, ["encrypt", "decrypt"]);
  }
  async function encryptBackup(data, password, opts){
    if (!password || str(password).length < 6) throw new Error("加密口令至少 6 位");
    const o = opts || {};
    const salt = o.salt ? unb64(o.salt) : crypto.getRandomValues(new Uint8Array(16));
    const iv = o.iv ? unb64(o.iv) : crypto.getRandomValues(new Uint8Array(12));
    const iterations = o.iterations || 150000;
    const key = await deriveKey(password, salt, iterations);
    const plain = new TextEncoder().encode(JSON.stringify(data));
    const cipher = await crypto.subtle.encrypt({name: "AES-GCM", iv}, key, plain);
    const cryptoMeta = {kdf: "PBKDF2-SHA256", iterations, salt: b64(salt),
      cipher: "AES-256-GCM", iv: b64(iv)};
    const dataB64 = b64(cipher);
    const checksum = {algo: "SHA-256", value: sha256Hex(canonicalJson(
      {app: "莫问小馆", encrypted: true, version: 3, crypto: cryptoMeta, data: dataB64}))};
    return {app: "莫问小馆", encrypted: true, version: 3, vault: "excluded",
      exportedAt: (isNaN(new Date(o.at).getTime()) ? new Date() : new Date(o.at)).toISOString(),
      crypto: cryptoMeta,
      note: "加密备份：口令丢失无法恢复；不含任何 API 密钥。",
      data: dataB64, checksum};
  }
  async function decryptBackup(envelope, password){
    if (!envelope || !envelope.encrypted) throw new Error("这不是加密备份文件");
    const c = envelope.crypto || {};
    if (!Number.isInteger(c.iterations) || c.iterations < 10000 || c.iterations > 2000000
        || typeof c.salt !== "string" || typeof c.iv !== "string"
        || typeof envelope.data !== "string" || !envelope.data)
      throw new Error("加密备份参数损坏，已取消导入，本机数据未动。");
    let salt, iv, cipherBytes;
    try {
      salt = unb64(c.salt); iv = unb64(c.iv); cipherBytes = unb64(envelope.data);
    } catch (e){
      throw new Error("加密备份内容损坏（编码不对），已取消导入，本机数据未动。");
    }
    if (salt.length < 8 || iv.length < 8 || cipherBytes.length < 16)
      throw new Error("加密备份内容损坏（长度不对），已取消导入，本机数据未动。");
    let checksumState = "absent";
    if (envelope.checksum !== undefined){
      const cs = envelope.checksum;
      const expect = sha256Hex(canonicalJson(
        {app: envelope.app, encrypted: true, version: envelope.version,
         crypto: c, data: envelope.data}));
      if (!isObj(cs) || cs.algo !== "SHA-256" || cs.value !== expect)
        throw new Error("备份校验失败（SHA-256 不符）：文件已损坏或被改动，不是口令问题；已取消导入，本机数据未动。");
      checksumState = "ok";
    }
    try {
      const key = await deriveKey(password, salt, c.iterations);
      const plain = await crypto.subtle.decrypt(
        {name: "AES-GCM", iv}, key, cipherBytes);
      return JSON.parse(new TextDecoder().decode(plain));
    } catch (e){
      throw new Error(checksumState === "ok"
        ? "解密失败：文件校验通过，是口令不对；本机数据未动，核对口令再试。"
        : "解密失败：口令不对或文件已损坏，本机数据未动。");
    }
  }
  function makeRollback(state, at){
    return {version: 1, at: at || Date.now(), state: clone(state)};
  }
  const CLEAR_SCOPES = {
    chats: {label: "清除 AI 对话", keys: ["chats", "activeChatId", "pendingChartContext"]},
    profile: {label: "清除单个档案", keys: []},
    all: {label: "清除全部本地数据",
      keys: ["favs", "progress", "reports", "chats", "userNotes", "userBooks",
        "qaHistory", "askHist", "searchHist", "lastBirth", "lastPillars",
        "pendingChartContext", "activeChatId", "keyMeta", "theme", "font",
        "paper", "askMode", "lastView",
        KEYS.profiles, KEYS.reports, KEYS.notes, KEYS.topics, KEYS.conclusions,
        KEYS.settings, KEYS.rollback,
        "mw4.projects", "mw4.basket", "mw4.termFavs", "mw4.feedback", "mw4.diag",
        "mw4.settings", "mw4.rollback"]}
  };
  const REPORT_SECTIONS = ["基本资料", "排盘参数", "命盘结构", "研究问题",
    "证据摘录", "分析", "反证与争议", "结论", "参考来源"];
  function createResearchReport(opts){
    const o = opts || {}, at = o.at || Date.now();
    const sections = {};
    REPORT_SECTIONS.forEach(name => { sections[name] = ""; });
    if (o.profile) sections["基本资料"] = o.profile.locked
      ? `称呼：${o.profile.displayName}（敏感档案，出生资料已隐藏）`
      : `称呼：${o.profile.displayName}` + (o.profile.birth
        ? `\n出生资料：${JSON.stringify(o.profile.birth)}` : "");
    if (o.scheme) sections["排盘参数"] =
      `方案：${o.scheme.name}；规则档案：${o.scheme.ruleProfileId}；引擎：${o.scheme.engineVersion}`;
    if (o.chart) sections["命盘结构"] =
      `四柱：${arr(o.chart.pillars).join(" ")}\n` +
      analyzeChart(o.chart).modules.map(m => `【${m.title}·${m.kind}】\n` + m.items.join("\n")).join("\n\n");
    const evidence = arr(o.evidence).map(e => ({
      evidence_id: e.evidence_id || evidenceId(e.book_id || e.bookId || "", e.block_id ?? e.block),
      book_id: e.book_id || e.bookId || "", block_id: e.block_id ?? e.block,
      title: e.title || "", cat: e.cat || "", text: str(e.text).slice(0, 400),
      sourceType: e.sourceType || "本地典籍"}));
    if (evidence.length) sections["证据摘录"] = evidence
      .map((e, i) => `[${i + 1}] 《${e.title}》${e.evidence_id}：${e.text}`).join("\n\n");
    sections["参考来源"] = evidence.map((e, i) =>
      `[${i + 1}] 《${e.title}》 ${e.evidence_id}（${e.sourceType}）`).join("\n");
    return {id: o.id || uid("rreport", at), title: o.title || "研究报告",
      status: "draft", profileId: o.profile ? o.profile.id : "",
      schemeId: o.scheme ? o.scheme.id : "", sections, evidence,
      versions: [{at, note: "创建"}], createdAt: at, updatedAt: at};
  }
  function updateReportSection(report, section, text, at){
    const r = clone(report), t = at || Date.now();
    if (!REPORT_SECTIONS.includes(section)) throw new Error("报告章节不存在：" + section);
    r.versions = arr(r.versions).concat([{at: t, note: "修改「" + section + "」",
      snapshot: clone(r.sections)}]).slice(-30);
    r.sections[section] = str(text);
    r.updatedAt = t;
    return r;
  }
  function redactReport(report, opts){
    const o = opts || {}, r = clone(report);
    const scrub = s => {
      let t = str(s);
      if (o.removeName && o.name) t = t.split(o.name).join("（已脱敏）");
      if (o.removeBirthTime)
        t = t.replace(/\d{4}[-年]\d{1,2}[-月]\d{1,2}日?\s*\d{0,2}:?\d{0,2}/g, "（出生时间已脱敏）")
          .replace(/"year":\s*\d+[^}]*}/g, "（出生资料已脱敏）");
      if (o.removePlace) t = t.replace(/经度\s*[-0-9.]+/g, "经度（已脱敏）");
      if (o.removeChat) t = t.replace(/【对话】[\s\S]*?(?=\n【|$)/g, "");
      return t;
    };
    Object.keys(r.sections || {}).forEach(k => { r.sections[k] = scrub(r.sections[k]); });
    if (Array.isArray(r.evidence)) r.evidence = r.evidence.map(e =>
      isObj(e) ? {...e, text: scrub(e.text)} : e);
    if (Array.isArray(r.versions)) r.versions = r.versions.map(v =>
      isObj(v) && isObj(v.snapshot)
        ? {...v, snapshot: Object.fromEntries(
            Object.entries(v.snapshot).map(([k, x]) => [k, scrub(x)]))} : v);
    if (o.removeName && o.name) r.title = r.title.split(o.name).join("（已脱敏）");
    r.redacted = true;
    return r;
  }
  function reportToText(report){
    const r = report || {};
    const lines = [r.title || "研究报告",
      `状态：${{draft: "草稿", done: "已完成", archived: "已归档"}[r.status] || "草稿"}`,
      `更新：${(isNaN(new Date(r.updatedAt).getTime()) ? new Date() : new Date(r.updatedAt)).toISOString().slice(0, 10)}`, ""];
    REPORT_SECTIONS.forEach(name => {
      lines.push("## " + name);
      lines.push(str(r.sections && r.sections[name]) || "（未填写）");
      lines.push("");
    });
    if (arr(r.evidence).length){
      lines.push("## 脚注");
      r.evidence.forEach((e, i) => lines.push(
        `[${i + 1}] 《${e.title}》 ${e.evidence_id}：${e.text}`));
      lines.push("");
    }
    lines.push("— 莫问小馆 · 研究报告导出 · 但行好事，莫问前程 —");
    return lines.join("\n");
  }
  const PRESET_TOPICS = ["旺衰判断研究", "调候法案例", "格局争议汇编"];
  function createTopic(name, at){
    const t = at || Date.now();
    return {id: uid("topic", t), name: str(name).trim() || "未命名专题",
      refs: [], createdAt: t, updatedAt: t};
  }
  function createNote(opts){
    const o = opts || {}, at = o.at || Date.now();
    return {id: o.id || uid("note", at), title: str(o.title || "笔记"),
      body: str(o.body || ""), tags: tagsOf(o.tags),
      source: clone(o.source || null),
      profileId: o.profileId || "", reportId: o.reportId || "",
      topicIds: arr(o.topicIds), createdAt: at, updatedAt: at};
  }
  const escHtml = s => str(s).replace(/[&<>"']/g,
    c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  function markdownToHtml(md){
    if (typeof window !== "undefined" && window.MD42) return window.MD42.render(md);
    const lines = str(md).split(/\r?\n/);
    const inline = s => escHtml(s)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");
    const out = [];
    let inList = false;
    lines.forEach(line => {
      const t = line.trim();
      if (/^[-*]\s+/.test(t)){
        if (!inList){ out.push("<ul>"); inList = true; }
        out.push("<li>" + inline(t.replace(/^[-*]\s+/, "")) + "</li>");
        return;
      }
      if (inList){ out.push("</ul>"); inList = false; }
      if (!t) return;
      if (t.startsWith("### ")) out.push("<h4>" + inline(t.slice(4)) + "</h4>");
      else if (t.startsWith("## ")) out.push("<h3>" + inline(t.slice(3)) + "</h3>");
      else if (t.startsWith("# ")) out.push("<h3>" + inline(t.slice(2)) + "</h3>");
      else if (t.startsWith("> ")) out.push("<blockquote>" + inline(t.slice(2)) + "</blockquote>");
      else out.push("<p>" + inline(t) + "</p>");
    });
    if (inList) out.push("</ul>");
    return out.join("");
  }
  function searchNotes(notes, query, tag){
    const q = str(query).trim();
    return arr(notes).filter(n =>
      (!tag || arr(n.tags).includes(tag)) &&
      (!q || (n.title + " " + n.body + " " + arr(n.tags).join(" ")).includes(q)));
  }
  function excerptRef(evidence){
    const e = evidence || {};
    return {type: "evidence",
      evidence_id: e.evidence_id || evidenceId(e.book_id || e.bookId || "", e.block_id ?? e.block),
      book_id: e.book_id || e.bookId || "", block_id: e.block_id ?? e.block,
      title: e.title || "", text: str(e.text).slice(0, 400),
      sourceType: e.sourceType || "本地典籍"};
  }
  function addRefToTopic(topic, ref, at){
    const t = clone(topic);
    const key = ref.evidence_id || ref.id || hash(JSON.stringify(ref));
    if (!arr(t.refs).some(r => (r.evidence_id || r.id) === key))
      t.refs = arr(t.refs).concat([ref]);
    t.updatedAt = at || Date.now();
    return t;
  }
  function notesToText(notes){
    return arr(notes).map(n =>
      `# ${n.title}\n标签：${arr(n.tags).join("、") || "无"}\n` +
      (n.source ? `来源：《${n.source.title || ""}》 ${n.source.evidence_id || ""}\n` : "") +
      `\n${n.body}\n`).join("\n---\n");
  }
  function diffDeep(a, b, path, out){
    const p = path || "", acc = out || [];
    if (JSON.stringify(a) === JSON.stringify(b)) return acc;
    if (a && b && typeof a === "object" && typeof b === "object"){
      const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
      keys.forEach(k => diffDeep(a[k], b[k], p ? p + "." + k : k, acc));
      return acc;
    }
    acc.push({path: p, before: a, after: b});
    return acc;
  }
  return {ENGINE_VERSION, SCHEMA_VERSION, KEYS, hash, uid, tagsOf,
    ruleProfileId, describeRules, schemeFromChart, createProfile, publicProfile,
    searchProfiles, copyProfile, addScheme, setCurrentScheme, migrateFromLegacy,
    analyzeChart, SYNONYMS, parseQuery, evidenceId, searchEvidence, validateCitations,
    RESEARCH_MODES, providerAdapter, sendScope, ANSWER_STRUCTURE, researchPromptRules,
    previewImport, mergeState, encryptBackup, decryptBackup, makeRollback, CLEAR_SCOPES,
    REPORT_SECTIONS, createResearchReport, updateReportSection, redactReport, reportToText,
    PRESET_TOPICS, createTopic, createNote, markdownToHtml, searchNotes,
    excerptRef, addRefToTopic, notesToText, diffDeep, sha256Hex, canonicalJson};
})();
if (typeof module !== "undefined" && module.exports) module.exports = RESEARCH;
if (typeof window !== "undefined") window.RESEARCH = RESEARCH;
