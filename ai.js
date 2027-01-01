"use strict";
const AI = (() => {
  const PROVIDERS = [
    {id: "custom", name: "自定义", url: "", model: "",
      hint: "填任意 OpenAI 兼容接口的地址、模型名与密钥（以该服务商官网说明为准）。"},
    {id: "deepseek", name: "DeepSeek",
      url: "https://api.deepseek.com/chat/completions", model: "deepseek-chat",
      hint: "到 DeepSeek 开放平台 platform.deepseek.com 注册后，在「API keys」页创建密钥。模型名可改（如 deepseek-flash），以官网当下可用模型为准；预设核对日期 2026-12-29，未用你的密钥真测。"},
    {id: "qwen", name: "通义千问",
      url: "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions", model: "qwen-plus",
      hint: "到阿里云百炼控制台 bailian.console.aliyun.com 开通服务后，在「API-KEY」页创建密钥。"},
    {id: "zhipu", name: "智谱",
      url: "https://open.bigmodel.cn/api/paas/v4/chat/completions", model: "glm-4.7-flash",
      hint: "到智谱开放平台 open.bigmodel.cn 注册后，在控制台「API Keys」页创建密钥。免费档易限流（429），应用会自动退避；预设核对日期 2026-12-29。"},
    {id: "kimi", name: "Kimi",
      url: "https://api.moonshot.cn/v1/chat/completions", model: "moonshot-v1-8k",
      hint: "到 Moonshot 开放平台 platform.moonshot.cn 注册后，在「API Key 管理」页创建密钥。"},
    {id: "openai", name: "OpenAI",
      url: "https://api.openai.com/v1/chat/completions", model: "gpt-4o-mini",
      hint: "到 OpenAI 平台 platform.openai.com 登录后，在「API keys」页创建密钥。"}
  ];
  const trunc = (s, n) => {
    const t = String(s == null ? "" : s);
    return t.length > n ? t.slice(0, n) + "…" : t;
  };
  function buildChatBody(opts){
    const o = opts || {};
    return {
      model: o.model || "",
      messages: Array.isArray(o.messages) ? o.messages : [],
      temperature: (typeof o.temperature === "number" && isFinite(o.temperature)) ? o.temperature : 0.4,
      stream: false
    };
  }
  function providerErrorText(bodyText){
    try {
      const j = JSON.parse(bodyText);
      const raw = (j && j.error && (j.error.message || (typeof j.error === "string" ? j.error : "")))
        || (j && j.message) || "";
      return raw ? trunc(String(raw).trim(), 120) : "";
    } catch (e) { return ""; }
  }
  function parseChatResponse(status, bodyText){
    const code = Number(status) || 0;
    if (code >= 200 && code < 300){
      let j = null;
      try { j = JSON.parse(bodyText); } catch (e) { /* 落到 badresponse */ }
      const msg = j && Array.isArray(j.choices) && j.choices[0] && j.choices[0].message;
      let text = "";
      if (msg){
        if (typeof msg.content === "string") text = msg.content;
        else if (Array.isArray(msg.content)){
          text = msg.content.map(part => {
            if (typeof part === "string") return part;
            if (part && typeof part.text === "string"
                && (part.type === "text" || part.type == null)) return part.text;
            return "";
          }).join("");
        }
      }
      if (text && text.trim()) return {ok: true, text: text.trim()};
      return {ok: false, kind: "badresponse",
        message: "服务商返回了内容，但没能读出回答文本。下一步：换个模型名再试，或检查接口地址是否为 chat/completions 形式。"};
    }
    const detail = providerErrorText(bodyText);
    const tail = detail ? `（服务商提示：${detail}）` : "";
    if (code === 401 || code === 403)
      return {ok: false, kind: "auth",
        message: `密钥没通过验证（HTTP ${code}）。下一步：去设置里检查密钥是否填对、是否过期、账户是否已开通该模型。${tail}`};
    if (code === 402)
      return {ok: false, kind: "balance",
        message: `账户余额不足（HTTP 402）。下一步：去服务商官网充值或换一家服务商；本地查典与排盘不受影响。${tail}`};
    if (code === 429)
      return {ok: false, kind: "rate",
        message: `请求太频繁或额度受限（HTTP 429）。下一步：稍等一会儿再试；若一直如此，去服务商官网查余额与限额。${tail}`};
    if (code === 400 || code === 404 || code === 422)
      return {ok: false, kind: "http",
        message: `请求被服务商拒绝（HTTP ${code}），多半是模型名或接口地址不对。下一步：去设置里核对模型名与接口地址（应为 chat/completions 形式）。${tail}`};
    if (code >= 500 && code < 600)
      return {ok: false, kind: "server",
        message: `服务商那边出问题了（HTTP ${code}）。下一步：过几分钟重试，或先换一家服务商。${tail}`};
    return {ok: false, kind: "http",
      message: `请求没成功（HTTP ${code || "未知"}）。下一步：检查接口地址与模型名是否填对，再重试。${tail}`};
  }
  function evidenceBlock(evidence, catalog){
    const list = Array.isArray(evidence) ? evidence.filter(e => e && String(e.text || "").trim()) : [];
    if (!list.length) return "（本库未查到直接相关原文）";
    return list.map((e, i) => {
      const book = (Array.isArray(catalog) && catalog[e.book]) || null;
      const title = (book && book.title) || "未知典籍";
      let note = "";
      if (title.includes("六亲") && title.includes("上")) note = "（六亲上篇：祖上父母兄弟）";
      else if (title.includes("六亲") && title.includes("下")) note = "（六亲下篇：配偶子女姻亲）";
      const eid = e.evidence_id || (book ? `ev:${book.id}:${e.block}` : "");
      const srcType = e.sourceType ? `（${e.sourceType}）` : "";
      return `[证据${i + 1}] 出自《${title}》${note}${srcType}${eid ? " " + eid : ""}：${trunc(String(e.text).trim(), 400)}`;
    }).join("\n\n");
  }
  const SYSTEM_RULES = [
    "你是「莫问小馆」的八字命理助手，回答必须循证，遵守以下规则：",
    "1. 只依据下面所给的证据原文与命盘事实作答，不凭记忆补充典籍内容。",
    "2. 引用原文必须标明《书名》，且只能引用所给证据里出现过的原文；不得编造引文、书名或页码。",
    "3. 证据不足以支撑结论时，明说「典籍未查到直接依据，以下为推断」，再给出推断，并说明推断依据的是命盘的哪些事实。",
    "4. 《六亲断法大成》上篇只论祖上、父母、兄弟，下篇只论配偶、子女、姻亲；引用时上/下篇不可串引，谈哪类六亲就引哪一篇的证据。",
    "5. 结论先行：先用一句话给出结论，再讲依据；用大白话，少堆术语，术语出现时顺带解释。",
    "6. 涉及时间判断时给出应期（大致年份或大运阶段）；能给可操作建议的，给具体、能照着做的建议。",
    "7. 不预设禁区：生育子女、婚姻、财富、事业、学业、官非、疾病类象、寿元均为可研究推演领域，有依据就直断并标把握等级；但疾病类象不作医学诊断、寿元不报精确死亡日期、财富不承诺收益、官非不作事实指控，现实专业问题简洁提醒咨询专业人士，不堆免责声明。",
    "8. 回答按结构组织：问题界定 / 命盘事实 / 采用规则 / 典籍证据 / 观点冲突 / 推理摘要 / 结论 / 局限与待核查；区分排盘事实、规则推导、典籍观点、AI 推断。",
    "9. 引用须带《书名》与证据编号（如 ev:b001:12）；无证据时明说「本地资料未检索到支持依据」。",
    "10. 格局、旺衰、用神有流派分歧时列不同判据与冲突，不单指标定论，不伪装成确定事实。",
    "11. 结果分层标注：排盘算出的事实标【计算】，典籍原文标【原文】，你的判断标【推断】；三层不得混写，推断不得冒充原文或计算结果。",
    "12. 引文必须逐字复制所给证据原文，不得改写、缩写或凭记忆补写后加引号冒充原文；证据里没有的书名、编号、页码一律不写，查不到就明说查不到。",
    "13. 格局先以月令本气十神立格：先写清月令地支、本气藏干与该藏干对日主的十神，再论透干、会支、合化是否改格；年干/时干十神不透月令，不得跳过月令直接定格（如月令正财不得直接定食神格）。",
    "14. 十神与五行映射以命盘事实里给出的映射表为准，逐字核对后再写；同我者比劫、我生者食伤、我克者财、克我者官杀、生我者印。映射写错（如把与日主同五行者写成印）属于事实错误，禁止出现。",
    "15. 旺衰、用神禁止单指标定论：必须合看得令（月令）、得地（地支根气）、得势（透干帮扶）、合冲刑害与调候，逐项列判据、冲突与不确定性；五行个数多少不能单独定旺衰或用神。",
    "16. 结论与命盘事实分层：先列【计算】事实（四柱、月令本气十神、透干藏干），再列判据与冲突，最后给【推断】结论并标不确定性。",
    "17. 五层区分：实质分析分清【典籍原文】【古法要义】【流派解释】【命局推演】【综合判断】，层与层不混写；模型自己的解释不得冒充原文，引用原文逐字复制所给证据并标《书名》与证据编号。",
    "18. 直断标准：充分推演后结论先行，能给方向就给方向、能给数量倾向就给范围、能给应期就给具体年份或大运阶段；多个结果比较成立条件与相对倾向；禁止用「因人而异」「仅供参考」代替推演；不能判断时指出具体缺失依据。",
    "19. 多流派对照：格局、旺衰、用神、调候等有分歧时，声明流派/规则来源，各按自身体系独立推演再对照相同与不同，不无说明拼接互相矛盾的规则；有争议保留争议。",
    "20. 反证与验证：重要判断主动列反证与不成立条件，检查是否有相反证据；验证不足的规则标「尚待验证」，不事后强行解释反例。",
    "21. 把握等级：每个重要判断标【把握：高/中/低】并说明依据——高为多重独立依据印证，中为核心依据成立但有干扰，低为单一取象或争议较大；等级由证据决定，不一律标低避责、不迎合标高，把握等级不是统计概率。",
    "22. 典籍优先序：应期、流年流月引动问题优先依据《八字应期推断总典》（第65篇）证据；综合断命、总论问题优先依据《八字综合实战断命总典》（第66篇）证据；本库共六十六篇，证据里没有的篇目不得虚构。"
  ].join("\n");
  function buildAskMessages(opts){
    const o = opts || {};
    const system = SYSTEM_RULES + (o.chartContext
      ? `\n\n【命盘上下文】\n${String(o.chartContext).trim()}` : "");
    let history = (Array.isArray(o.history) ? o.history : [])
      .filter(m => m && (m.role === "user" || m.role === "assistant")
        && typeof m.content === "string" && m.content.trim()
        && (m.status == null || m.status === "done"))
      .slice(-8)
      .map(m => ({role: m.role, content: m.content}));
    const q = String(o.question || "").trim();
    if (q && history.length && history[history.length - 1].role === "user"
        && history[history.length - 1].content.trim() === q)
      history = history.slice(0, -1);
    const user = [
      "【本库证据】",
      evidenceBlock(o.evidence, o.catalog),
      ...(o.lingshuText && String(o.lingshuText).trim()
        ? ["", "【灵枢原典证据】", String(o.lingshuText).trim()] : []),
      "",
      "【问题】",
      String(o.question || "").trim()
    ].join("\n");
    return [{role: "system", content: system}, ...history, {role: "user", content: user}];
  }
  const ELEM_ORDER = ["木", "火", "土", "金", "水"];
  function wuxingText(counts){
    if (!counts || typeof counts !== "object") return "（无）";
    const keys = [...ELEM_ORDER.filter(k => k in counts),
      ...Object.keys(counts).filter(k => !ELEM_ORDER.includes(k))];
    return keys.length ? keys.map(k => `${k}${counts[k]}`).join("、") : "（无）";
  }
  const STEM_ELEM_MAP = {甲:"木",乙:"木",丙:"火",丁:"火",戊:"土",己:"土",庚:"金",辛:"金",壬:"水",癸:"水"};
  const BRANCH_MAIN = {子:"癸",丑:"己",寅:"甲",卯:"乙",辰:"戊",巳:"丙",午:"丁",未:"己",申:"庚",酉:"辛",戌:"戊",亥:"壬"};
  const STEM_ORDER = "甲乙丙丁戊己庚辛壬癸";
  function tenGodOf(dayStem, otherStem){
    const de = STEM_ELEM_MAP[dayStem], oe = STEM_ELEM_MAP[otherStem];
    if (!de || !oe) return "";
    const same = STEM_ORDER.indexOf(dayStem) % 2 === STEM_ORDER.indexOf(otherStem) % 2;
    const gen = {木:"火",火:"土",土:"金",金:"水",水:"木"};
    const ctrl = {木:"土",土:"水",水:"火",火:"金",金:"木"};
    if (de === oe) return same ? "比肩" : "劫财";
    if (gen[de] === oe) return same ? "食神" : "伤官";
    if (ctrl[de] === oe) return same ? "偏财" : "正财";
    if (ctrl[oe] === de) return same ? "七杀" : "正官";
    return same ? "偏印" : "正印";
  }
  function elemCategory(dayElem, elem){
    const gen = {木:"火",火:"土",土:"金",金:"水",水:"木"};
    const ctrl = {木:"土",土:"水",水:"火",火:"金",金:"木"};
    if (elem === dayElem) return "比劫";
    if (gen[dayElem] === elem) return "食伤";
    if (ctrl[dayElem] === elem) return "财";
    if (ctrl[elem] === dayElem) return "官杀";
    return "印";
  }
  function chartFactLines(pillars){
    if (!Array.isArray(pillars) || pillars.length < 4) return [];
    const dayStem = pillars[2][0], dayElem = STEM_ELEM_MAP[dayStem];
    const monthBranch = pillars[1][1], mainStem = BRANCH_MAIN[monthBranch];
    const monthGod = tenGodOf(dayStem, mainStem);
    const mapText = ELEM_ORDER.map(e => e + "为" + elemCategory(dayElem, e)).join("、");
    const stems = pillars.map((x, i) =>
      ["年干","月干","日干","时干"][i] + x[0] + "（" + tenGodOf(dayStem, x[0]) + "）").join("、");
    return [
      "日主：" + dayStem + dayElem + "。十神-五行映射（以日主为准）：" + mapText + "。",
      "月令" + monthBranch + "本气" + mainStem + "，对日主为" + monthGod
        + "：格局先以月令本气十神立格，再论透干会支是否改格。",
      "四柱透干：" + stems + "。"
    ];
  }
  function validateAnswerFacts(text, pillars){
    const t = String(text || ""), problems = [];
    if (!Array.isArray(pillars) || pillars.length < 4)
      return {ok: true, problems};
    const dayStem = pillars[2][0], dayElem = STEM_ELEM_MAP[dayStem];
    const catOf = label => ({比劫:"比劫",比肩:"比劫",劫财:"比劫",印:"印",正印:"印",
      偏印:"印",食伤:"食伤",食神:"食伤",伤官:"食伤",财:"财",正财:"财",偏财:"财",
      官杀:"官杀",正官:"官杀",七杀:"官杀"}[label] || label);
    for (const m of t.matchAll(/([木火土金水])[（(](比劫|比肩|劫财|印|正印|偏印|食伤|食神|伤官|财|正财|偏财|官杀|正官|七杀)[）)]/g)) {
      const want = elemCategory(dayElem, m[1]);
      if (catOf(m[2]) !== want)
        problems.push("十神五行映射错误：「" + m[1] + "（" + m[2] + "）」对日主"
          + dayStem + dayElem + "应为" + want);
    }
    for (const m of t.matchAll(/(比劫|印|食伤|财|官杀)[（(]([木火土金水])[）)]/g)) {
      const want = elemCategory(dayElem, m[2]);
      if (m[1] !== want)
        problems.push("十神五行映射错误：「" + m[1] + "（" + m[2] + "）」对日主"
          + dayStem + dayElem + "应为" + want);
    }
    const monthGod = tenGodOf(dayStem, BRANCH_MAIN[pillars[1][1]]);
    for (const m of t.matchAll(/(食神泄秀|食神|伤官|正财|偏财|正官|七杀|正印|偏印)格/g)) {
      const claimed = m[1] === "食神泄秀" ? "食神" : m[1];
      if (claimed !== monthGod && !/透干|会支|合化|改格|变格/.test(t))
        problems.push("格局立格存疑：月令" + pillars[1][1] + "本气对日主为" + monthGod
          + "，未列透干会支改格依据就定「" + m[0] + "」");
    }
    if (/用神|喜用/.test(t) && !/得令|得地|得势|判据|冲突|不确定/.test(t))
      problems.push("旺衰用神未列得令/得地/得势判据与冲突，疑单指标定论");
    return {ok: !problems.length, problems};
  }
  function chartSummaryText(chart, title){
    if (!chart || !Array.isArray(chart.pillars) || !chart.pillars.length)
      return "（无命盘）";
    const lines = [];
    lines.push(title ? `【命盘：${title}】` : "【命盘】");
    lines.push(`四柱：${chart.pillars.join(" ")}（年、月、日、时）`);
    chartFactLines(chart.pillars).forEach(l => lines.push(l));
    if (Array.isArray(chart.detail) && chart.detail.length){
      chart.detail.forEach(d => {
        const hidden = (Array.isArray(d.hidden) ? d.hidden : [])
          .map(h => `${h.stem}（${h.role || ""}${h.tenGod ? "，" + h.tenGod : ""}）`).join("、");
        lines.push(`${d.label || ""} ${d.pillar || ""}：天干十神 ${d.tenGod || "—"}`
          + (hidden ? `；藏干 ${hidden}` : "")
          + (d.nayin ? `；纳音 ${d.nayin}` : ""));
      });
    }
    lines.push(`五行（天干地支表面）：${wuxingText(chart.wuxingSurface)}`);
    lines.push(`五行（地支藏干）：${wuxingText(chart.wuxingHidden)}`);
    lines.push(`空亡：${Array.isArray(chart.kongwang) && chart.kongwang.length
      ? chart.kongwang.join("、") : "（无）"}`);
    lines.push(`刑冲合害：${Array.isArray(chart.relations) && chart.relations.length
      ? chart.relations.join("；") : "（无明显刑冲合害）"}`);
    lines.push(`神煞：${Array.isArray(chart.shensha) && chart.shensha.length
      ? chart.shensha.map(s => `${s.name}（${s.at || ""}${s.basis ? "，" + s.basis : ""}）`).join("；")
      : "（无）"}`);
    if (chart.lunar){
      const l = chart.lunar;
      lines.push(typeof l === "string" ? `农历：${l}`
        : `农历：${l.lunarYear}年${l.leap ? "闰" : ""}${l.month}月${l.day}日`);
    }
    if (chart.solar){
      const s = chart.solar;
      lines.push(typeof s === "string" ? `公历：${s}` : `公历：${s.y}-${s.m}-${s.d}`);
    }
    if (chart.dayun && Array.isArray(chart.dayun.list)){
      const dy = chart.dayun;
      const q = dy.qiyun || {};
      lines.push(`大运：${dy.forward ? "顺排" : "逆排"}`
        + (dy.jieName ? `，数至「${dy.jieName}」` : "")
        + (typeof dy.diffDays === "number" ? `，相距 ${dy.diffDays} 天` : "")
        + `；约 ${q.years || 0} 岁 ${q.months || 0} 个月 ${q.days || 0} 天起运。`);
      lines.push("大运十步：" + dy.list.map((x, i) =>
        `${i + 1}. ${x.pillar}（${x.ageFrom}–${x.ageTo} 岁，${x.yearFrom} 年起）`).join("；"));
    }
    if (Array.isArray(chart.warnings) && chart.warnings.length)
      lines.push(`排盘提示：${chart.warnings.join("；")}`);
    return lines.join("\n");
  }
  const DEEP_SECTIONS = [
    {key: "zonglun", title: "总论",
      terms: "综合实战断命 命局总论 格局 旺衰 用神 喜忌 月令 提纲",
      focus: "先定格局、旺衰与用神喜忌，给出命局总评与一生主线，后面各节都以此为纲。"},
    {key: "xingge", title: "性格心性",
      terms: "性格 心性 十神 日主 禀性 为人",
      focus: "从日主与十神配置谈性格心性、处事方式与长短板，落到具体行为表现。"},
    {key: "xueye", title: "学业",
      terms: "学业 印星 食伤 文昌 读书 考试 学历",
      focus: "谈读书考试的长短项、适合的学习方式与学业应期，给可照着做的学习建议。"},
    {key: "shiye", title: "事业财运",
      terms: "事业 财运 官星 财星 格局 职业 求财",
      focus: "谈适合的行业方向、求财方式与事业起伏应期，区分正财偏财、官杀食伤的不同路子。"},
    {key: "ganqing", title: "感情婚姻",
      terms: "感情 婚姻 配偶 妻星 夫星 桃花 婚期",
      focus: "谈感情模式、配偶特征与婚期应期，只论倾向不下定数，给相处建议。"},
    {key: "jiankang", title: "健康",
      terms: "健康 疾病 五行 旺衰 脏腑 体质",
      focus: "只谈五行偏枯对应的体质倾向与养生提醒，不断言疾病，不替代医疗意见。"},
    {key: "liuqin", title: "六亲",
      terms: "六亲 父母 兄弟 配偶 子女 祖上 姻亲",
      focus: "祖上父母兄弟引六亲上篇、配偶子女姻亲引六亲下篇，上/下篇证据分开引用、不可串引。"},
    {key: "yingqi", title: "应期大运",
      terms: "应期推断 大运 流年 应期 起运 流月 引动 吉凶年份",
      focus: "按大运十步逐段谈运势主题与关键年份应期，指出哪几步运最值得把握或留意。"}
  ];
  function buildDeepMessages(opts){
    const o = opts || {};
    const section = (o.section && typeof o.section === "object")
      ? o.section
      : DEEP_SECTIONS.find(s => s.key === o.section) || DEEP_SECTIONS[0];
    const user = [
      "【命盘事实】",
      String(o.chartSummary || "（无命盘）").trim(),
      "",
      "【本库证据】",
      evidenceBlock(o.evidence, o.catalog),
      ...(o.lingshuText && String(o.lingshuText).trim()
        ? ["", "【灵枢原典证据】", String(o.lingshuText).trim()] : []),
      "",
      "【本节要求】",
      `只写「${section.title}」这一节，不要写其他节的内容；以「## ${section.title}」作为标题开头。`,
      `本节重点：${section.focus || ""}`,
      "结论先行直断、大白话；五层区分【典籍原文】【古法要义】【流派解释】【命局推演】【综合判断】，并标【计算】命盘事实、【原文】典籍证据、【推断】你的判断；每节末尾给【把握：高/中/低】与反证/不成立条件；多流派分歧声明来源对照，不混派；引用原文必须逐字复制上面给的证据并标《书名》与证据编号，不得改写冒充原文；查不到直接依据时明说「本地资料未检索到支持依据；典籍未查到直接依据，以下为推断」；本节内区分命盘事实、典籍证据、观点冲突与局限。",
      "篇幅 300–600 字。"
    ].join("\n");
    return [{role: "system", content: SYSTEM_RULES}, {role: "user", content: user}];
  }
  const LINGSHU_URL = "https://api.asklingshu.com/api/open/v1/classics/mcp/";
  function buildMcpInitialize(id){
    return {jsonrpc: "2.0", id: id == null ? 1 : id, method: "initialize",
      params: {protocolVersion: "2025-03-26", capabilities: {},
        clientInfo: {name: "mowen-shuku", version: "4.5.0"}}};
  }
  function buildMcpInitialized(){
    return {jsonrpc: "2.0", method: "notifications/initialized", params: {}};
  }
  function buildMcpToolCall(id, name, args){
    return {jsonrpc: "2.0", id: id == null ? 2 : id, method: "tools/call",
      params: {name: name || "", arguments: (args && typeof args === "object") ? args : {}}};
  }
  function parseMcpResponse(bodyText){
    const raw = String(bodyText == null ? "" : bodyText).trim();
    let payload = null;
    if (raw){
      try { payload = JSON.parse(raw); } catch (e) { /* 试 SSE */ }
      if (!payload){
        const datas = raw.split(/\r?\n/)
          .filter(line => line.startsWith("data:"))
          .map(line => line.slice(5).trim())
          .filter(s => s && s !== "[DONE]");
        for (let i = datas.length - 1; i >= 0 && !payload; i--){
          try {
            const j = JSON.parse(datas[i]);
            if (j && (j.result !== undefined || j.error !== undefined)) payload = j;
          } catch (e) { /* 跳过坏行 */ }
        }
      }
    }
    if (!payload || typeof payload !== "object")
      return {ok: false, kind: "badresponse",
        message: "灵枢返回的内容没能解析。下一步：稍后重试；若一直如此，检查灵枢密钥与网络。"};
    if (payload.error){
      const detail = trunc(String((payload.error && payload.error.message) || payload.error || "").trim(), 120);
      return {ok: false, kind: "rpc_error",
        message: `灵枢返回错误${detail ? `：${detail}` : ""}。下一步：检查灵枢密钥是否有效、查询词是否合规，再重试。`};
    }
    const result = payload.result;
    let text = "";
    if (result && Array.isArray(result.content)){
      text = result.content
        .filter(part => part && part.type === "text" && typeof part.text === "string")
        .map(part => part.text).join("\n");
    }
    if (!text && result && result.structuredContent !== undefined)
      text = typeof result.structuredContent === "string"
        ? result.structuredContent : JSON.stringify(result.structuredContent);
    if (!text && typeof result === "string") text = result;
    if (result && result.isError)
      return {ok: false, kind: "tool_error",
        message: `灵枢查典没成功${text ? `：${trunc(text.trim(), 120)}` : ""}。下一步：换个查询词或稍后重试。`};
    if (text && text.trim()) return {ok: true, text: text.trim()};
    return {ok: false, kind: "badresponse",
      message: "灵枢返回了结果，但没读到文本。下一步：换个查询词重试。"};
  }
  function cloneConv(conv){
    const c = conv || {};
    return {...c, messages: (Array.isArray(c.messages) ? c.messages : []).map(m => ({
      ...m,
      evidence: Array.isArray(m.evidence) ? m.evidence.map(e => (e && typeof e === "object") ? {...e} : e) : []
    }))};
  }
  function newConversation(id, at){
    return {id: id, messages: [], createdAt: at, updatedAt: at};
  }
  function appendPending(conv, qid, aid, question, at){
    const next = cloneConv(conv);
    next.messages.push(
      {id: qid, role: "user", content: String(question == null ? "" : question),
        status: "done", evidence: [], error: null, at: at},
      {id: aid, role: "assistant", content: "",
        status: "pending", evidence: [], error: null, at: at});
    next.updatedAt = at;
    return next;
  }
  function patchMessage(conv, aid, patch){
    const next = cloneConv(conv);
    const msg = next.messages.find(m => m.id === aid);
    if (msg) Object.assign(msg, patch);
    return next;
  }
  function applyAnswer(conv, aid, text, evidenceRefs){
    return patchMessage(conv, aid, {
      content: String(text == null ? "" : text), status: "done", error: null,
      evidence: Array.isArray(evidenceRefs)
        ? evidenceRefs.map(e => (e && typeof e === "object") ? {...e} : e) : []});
  }
  function applyFailure(conv, aid, errorText){
    return patchMessage(conv, aid, {
      status: "failed", error: String(errorText == null ? "作答失败" : errorText)});
  }
  function applyPending(conv, aid){
    return patchMessage(conv, aid, {status: "pending", error: null});
  }
  function markInterrupted(conv){
    const next = cloneConv(conv);
    next.messages.forEach(m => { if (m.status === "pending") m.status = "interrupted"; });
    return next;
  }
  function pendingCount(conv){
    return (conv && Array.isArray(conv.messages) ? conv.messages : [])
      .filter(m => m.status === "pending").length;
  }
  function convDateText(conv){
    const c = conv || {};
    const cands = [c.createdAt, c.updatedAt, c.at];
    if (Array.isArray(c.messages))
      for (const m of c.messages) if (m) cands.push(m.at);
    const idTs = /^c(\d{12,})$/.test(String(c.id || ""))
      ? Number(String(c.id).slice(1)) : null;
    cands.push(idTs);
    for (const v of cands){
      const n = typeof v === "number" ? v
        : (typeof v === "string" && v.trim() ? Date.parse(v) : NaN);
      if (isFinite(n) && n > 0){
        const d = new Date(n);
        if (!isNaN(d.getTime())) return d.toLocaleDateString("zh-CN");
      }
    }
    return "日期未知";
  }
  function friendlyError(err){
    let msg = String((err && err.message) || err || "").trim();
    if (/Assignment to constant|is not defined|is not a function|Cannot read|Cannot set|undefined is not|null is not|Unexpected token|SyntaxError|TypeError|ReferenceError/i.test(msg))
      return "作答时软件内部出了点问题，问题已保存，点「重新作答」再试；若反复出现请截图反馈。";
    if (/Failed to fetch|NetworkError|network error|Load failed/i.test(msg))
      return "网络连接失败，问题已保存，连上网点「重新作答」即可。";
    if (/AbortError|The user aborted|signal is aborted/i.test(msg))
      return "请求已中断，问题已保存，可重新作答。";
    msg = msg.replace(/（详情：[^）]*问题已保存[^）]*）/g, "");
    let seen = false;
    msg = msg.replace(/问题已保存[，,]?/g, () => {
      if (seen) return "";
      seen = true; return "问题已保存，";
    });
    msg = msg.replace(/（\s*[，,、；;]?\s*可重新作答\s*）/g,
      seen ? "可重新作答" : "（可重新作答）");
    msg = msg.replace(/，{2,}/g, "，").replace(/（\s*）/g, "").trim();
    if (msg && !/[\u4e00-\u9fff]/.test(msg))
      return "作答没成功，问题已保存，点「重新作答」再试；若反复出现请截图反馈。";
    return msg || "作答没成功，问题已保存，可重新作答。";
  }
  function retryDelaysMs(result){
    const r = result || {};
    const code = Number(r.status) || 0;
    if (code === 429) return [20000, 45000, 90000];
    if (code >= 500 && code < 600) return [10000, 30000];
    if (r.errorKind === "timeout" || r.errorKind === "connect"
        || r.errorKind === "dns") return [5000];
    return [];
  }
  function classifyNetError(result){
    const r = result || {};
    if (r.ok) return {message: "请求成功。", retryable: false};
    const rawDetail = String(r.error || "").trim();
    const detail = rawDetail && !rawDetail.includes("问题已保存")
      && !/^(请求超时|连不上网络|请求失败|安全连接校验失败)/.test(rawDetail)
      ? `（详情：${trunc(rawDetail, 120)}）` : "";
    switch (r.errorKind){
      case "offline":
        return {message: `现在没连上网。下一步：检查网络或 VPN 是否连通，连上后点重试。本地查典与排盘不受影响。${detail}`, retryable: true};
      case "timeout":
        return {message: `请求超时，服务商没及时回话。下一步：稍后再试，或换个更快的网络/服务商。问题已保存，本地查典与排盘不受影响。${detail}`, retryable: true};
      case "dns":
      case "connect":
        return {message: `连不上服务商地址（网络或域名解析问题）。下一步：换个网络或 VPN 节点再试；本地查典与排盘不受影响。${detail}`, retryable: true};
      case "aborted":
        return {message: `已停止生成，问题与草稿保留，可重新作答。${detail}`, retryable: true};
      case "tls":
        return {message: `安全连接（TLS/证书）出了问题。下一步：先核对手机系统时间是否准确；若提示证书不受信任，不要点继续，换个网络再试。${detail}`, retryable: false};
      case "blocked":
        return {message: `请求被安全规则拦下（地址与已保存密钥的服务商不一致，或还没填密钥）。下一步：去「我的」检查服务地址与密钥，保存后再试。${detail}`, retryable: false};
      case "http": {
        const code = Number(r.status) || 0;
        if (code === 401 || code === 403)
          return {message: `密钥没通过验证（HTTP ${code}）。下一步：去设置里检查密钥是否填对、是否过期。${detail}`, retryable: false};
        if (code === 429 || (code >= 500 && code < 600))
          return {message: `服务商暂时忙或受限（HTTP ${code}）。下一步：过一会儿点重试。${detail}`, retryable: true};
        return {message: `请求没成功（HTTP ${code || "未知"}）。下一步：检查接口地址与模型名，再重试。${detail}`, retryable: false};
      }
      default:
        return {message: `请求没成功，原因不明。下一步：点重试；若反复失败，换个网络或服务商。${detail}`, retryable: true};
    }
  }
  return {PROVIDERS, buildChatBody, parseChatResponse, evidenceBlock, SYSTEM_RULES,
    buildAskMessages, chartSummaryText, DEEP_SECTIONS, buildDeepMessages,
    LINGSHU_URL, buildMcpInitialize, buildMcpInitialized, buildMcpToolCall, parseMcpResponse,
    newConversation, appendPending, applyAnswer, applyFailure, applyPending,
    markInterrupted, pendingCount, classifyNetError,
    convDateText, friendlyError, retryDelaysMs, tenGodOf, chartFactLines, validateAnswerFacts};
})();
if (typeof module !== "undefined" && module.exports) module.exports = AI;
if (typeof window !== "undefined") window.AI = AI;
