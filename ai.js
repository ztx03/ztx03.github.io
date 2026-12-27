"use strict";
/* 莫问小馆 AI 纯逻辑（阶段三）：服务商预设、OpenAI 兼容请求/响应、
   循证提示词拼装、命盘摘要、深断分节、问灵枢 MCP 报文、对话状态机、
   网络错误分类。无 DOM 依赖，Node 可 require 单测，浏览器挂 window.AI。
   本文件不发网络请求、不存密钥：发请求与存密钥由界面层/原生桥负责。 */
const AI = (() => {

  /* ---------- 1. 服务商预设 ---------- */
  /* url/model 为各家 OpenAI 兼容接口的常用默认值，用户可在设置里改；
     hint 只指路去官网领密钥，以各官网当下页面为准。 */
  const PROVIDERS = [
    {id: "custom", name: "自定义", url: "", model: "",
      hint: "填任意 OpenAI 兼容接口的地址、模型名与密钥（以该服务商官网说明为准）。"},
    {id: "deepseek", name: "DeepSeek",
      url: "https://api.deepseek.com/chat/completions", model: "deepseek-chat",
      hint: "到 DeepSeek 开放平台 platform.deepseek.com 注册后，在「API keys」页创建密钥。"},
    {id: "qwen", name: "通义千问",
      url: "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions", model: "qwen-plus",
      hint: "到阿里云百炼控制台 bailian.console.aliyun.com 开通服务后，在「API-KEY」页创建密钥。"},
    {id: "zhipu", name: "智谱",
      url: "https://open.bigmodel.cn/api/paas/v4/chat/completions", model: "glm-4.7-flash",
      hint: "到智谱开放平台 open.bigmodel.cn 注册后，在控制台「API Keys」页创建密钥。"},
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

  /* ---------- 2. OpenAI 兼容请求体 ---------- */
  function buildChatBody(opts){
    const o = opts || {};
    return {
      model: o.model || "",
      messages: Array.isArray(o.messages) ? o.messages : [],
      temperature: (typeof o.temperature === "number" && isFinite(o.temperature)) ? o.temperature : 0.4,
      stream: false
    };
  }

  /* ---------- 3. OpenAI 兼容响应解析 ---------- */
  /* 从错误响应体里摘服务商的 error.message（或 message/error 字符串），截断 120 字 */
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
          /* content 为分段数组时，只拼 text 段（兼容 {type:"text",text} 与裸字符串） */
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
    if (code === 429)
      return {ok: false, kind: "rate",
        message: `请求太频繁或额度受限（HTTP 429）。下一步：稍等一会儿再试；若一直如此，去服务商官网查余额与限额。${tail}`};
    if (code >= 500 && code < 600)
      return {ok: false, kind: "server",
        message: `服务商那边出问题了（HTTP ${code}）。下一步：过几分钟重试，或先换一家服务商。${tail}`};
    return {ok: false, kind: "http",
      message: `请求没成功（HTTP ${code || "未知"}）。下一步：检查接口地址与模型名是否填对，再重试。${tail}`};
  }

  /* ---------- 4. 证据拼装 ---------- */
  /* evidence: askEvidence 返回的 [{book:目录下标, block, text, score}]；
     catalog: CATALOG 条目 [{id,title,cat}]。原文每条截断 400 字。 */
  function evidenceBlock(evidence, catalog){
    const list = Array.isArray(evidence) ? evidence.filter(e => e && String(e.text || "").trim()) : [];
    if (!list.length) return "（本库未查到直接相关原文）";
    return list.map((e, i) => {
      const book = (Array.isArray(catalog) && catalog[e.book]) || null;
      const title = (book && book.title) || "未知典籍";
      /* 六亲上/下篇防串引：上篇管祖上父母兄弟，下篇管配偶子女姻亲 */
      let note = "";
      if (title.includes("六亲") && title.includes("上")) note = "（六亲上篇：祖上父母兄弟）";
      else if (title.includes("六亲") && title.includes("下")) note = "（六亲下篇：配偶子女姻亲）";
      const eid = e.evidence_id || (book ? `ev:${book.id}:${e.block}` : "");
      const srcType = e.sourceType ? `（${e.sourceType}）` : "";
      return `[证据${i + 1}] 出自《${title}》${note}${srcType}${eid ? " " + eid : ""}：${trunc(String(e.text).trim(), 400)}`;
    }).join("\n\n");
  }

  /* ---------- 5. 循证系统规则 ---------- */
  const SYSTEM_RULES = [
    "你是「莫问小馆」的八字命理助手，回答必须循证，遵守以下规则：",
    "1. 只依据下面所给的证据原文与命盘事实作答，不凭记忆补充典籍内容。",
    "2. 引用原文必须标明《书名》，且只能引用所给证据里出现过的原文；不得编造引文、书名或页码。",
    "3. 证据不足以支撑结论时，明说「典籍未查到直接依据，以下为推断」，再给出推断，并说明推断依据的是命盘的哪些事实。",
    "4. 《六亲断法大成》上篇只论祖上、父母、兄弟，下篇只论配偶、子女、姻亲；引用时上/下篇不可串引，谈哪类六亲就引哪一篇的证据。",
    "5. 结论先行：先用一句话给出结论，再讲依据；用大白话，少堆术语，术语出现时顺带解释。",
    "6. 涉及时间判断时给出应期（大致年份或大运阶段）；能给可操作建议的，给具体、能照着做的建议。",
    "7. 不断言生死灾祸，不把命理判断说成定数；健康、法律、投资等问题不替代医疗与法律意见及专业意见，必要时提醒咨询专业人士。",
    "8. 回答按结构组织：问题界定 / 命盘事实 / 采用规则 / 典籍证据 / 观点冲突 / 推理摘要 / 结论 / 局限与待核查；区分排盘事实、规则推导、典籍观点、AI 推断。",
    "9. 引用须带《书名》与证据编号（如 ev:b001:12）；无证据时明说「本地资料未检索到支持依据」。",
    "10. 格局、旺衰、用神有流派分歧时列不同判据与冲突，不单指标定论，不伪装成确定事实。"
  ].join("\n");

  /* ---------- 6. 问命 messages ---------- */
  /* history: 已有对话消息 [{role, content, status?}]，只取最近 8 条已完成的问答 */
  function buildAskMessages(opts){
    const o = opts || {};
    const system = SYSTEM_RULES + (o.chartContext
      ? `\n\n【命盘上下文】\n${String(o.chartContext).trim()}` : "");
    const history = (Array.isArray(o.history) ? o.history : [])
      .filter(m => m && (m.role === "user" || m.role === "assistant")
        && typeof m.content === "string" && m.content.trim()
        && (m.status == null || m.status === "done"))
      .slice(-8)
      .map(m => ({role: m.role, content: m.content}));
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

  /* ---------- 7. 命盘摘要（给模型的事实文本） ---------- */
  const ELEM_ORDER = ["木", "火", "土", "金", "水"];
  function wuxingText(counts){
    if (!counts || typeof counts !== "object") return "（无）";
    const keys = [...ELEM_ORDER.filter(k => k in counts),
      ...Object.keys(counts).filter(k => !ELEM_ORDER.includes(k))];
    return keys.length ? keys.map(k => `${k}${counts[k]}`).join("、") : "（无）";
  }
  function chartSummaryText(chart, title){
    if (!chart || !Array.isArray(chart.pillars) || !chart.pillars.length)
      return "（无命盘）";
    const lines = [];
    lines.push(title ? `【命盘：${title}】` : "【命盘】");
    lines.push(`四柱：${chart.pillars.join(" ")}（年、月、日、时）`);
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

  /* ---------- 8. 深断八节 ---------- */
  /* terms: 离线查典检索词（空格分隔，喂给 askEvidence）；focus: 本节写作要求 */
  const DEEP_SECTIONS = [
    {key: "zonglun", title: "总论",
      terms: "命局总论 格局 旺衰 用神 喜忌 月令 提纲",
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
      terms: "大运 流年 应期 起运 运势 吉凶年份",
      focus: "按大运十步逐段谈运势主题与关键年份应期，指出哪几步运最值得把握或留意。"}
  ];

  /* ---------- 9. 深断 messages ---------- */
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
      "结论先行、大白话；引用原文必须标《书名》与证据编号且只能引上面给的证据；查不到直接依据时明说「本地资料未检索到支持依据；典籍未查到直接依据，以下为推断」；本节内区分命盘事实、典籍证据、观点冲突与局限。",
      "篇幅 300–600 字。"
    ].join("\n");
    return [{role: "system", content: SYSTEM_RULES}, {role: "user", content: user}];
  }

  /* ---------- 10. 问灵枢 MCP 纯逻辑 ---------- */
  const LINGSHU_URL = "https://api.asklingshu.com/api/open/v1/classics/mcp/";
  function buildMcpInitialize(id){
    return {jsonrpc: "2.0", id: id == null ? 1 : id, method: "initialize",
      params: {protocolVersion: "2025-03-26", capabilities: {},
        clientInfo: {name: "mowen-shuku", version: "4.0.0"}}};
  }
  function buildMcpInitialized(){
    return {jsonrpc: "2.0", method: "notifications/initialized", params: {}};
  }
  function buildMcpToolCall(id, name, args){
    return {jsonrpc: "2.0", id: id == null ? 2 : id, method: "tools/call",
      params: {name: name || "", arguments: (args && typeof args === "object") ? args : {}}};
  }
  /* 兼容纯 JSON 与 SSE（data: 行）两种响应体 */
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
        /* 取最后一个带 result/error 的事件（前面可能是通知） */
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

  /* ---------- 11. 对话状态机（纯函数，不改入参） ---------- */
  /* 消息结构 {id, role, content, status, evidence, error, at}；
     status: done / pending / failed / interrupted */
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
  /* 提问先落盘：user 消息 + assistant 占位（pending），防卡退丢问题 */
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
  /* 重试：把该 assistant 消息置回 pending 并清 error（内容与证据保留不动） */
  function applyPending(conv, aid){
    return patchMessage(conv, aid, {status: "pending", error: null});
  }
  /* 重开续作：上次没答完的 pending 一律标 interrupted，界面据此续作/重试 */
  function markInterrupted(conv){
    const next = cloneConv(conv);
    next.messages.forEach(m => { if (m.status === "pending") m.status = "interrupted"; });
    return next;
  }
  function pendingCount(conv){
    return (conv && Array.isArray(conv.messages) ? conv.messages : [])
      .filter(m => m.status === "pending").length;
  }

  /* ---------- 12. 原生桥网络错误分类 ---------- */
  /* result: {ok, status, errorKind, error} → {message, retryable} */
  function classifyNetError(result){
    const r = result || {};
    if (r.ok) return {message: "请求成功。", retryable: false};
    const detail = r.error ? `（详情：${trunc(String(r.error).trim(), 120)}）` : "";
    switch (r.errorKind){
      case "offline":
        return {message: `现在没连上网。下一步：检查网络或 VPN 是否连通，连上后点重试。${detail}`, retryable: true};
      case "timeout":
        return {message: `请求超时，服务商没及时回话。下一步：稍后再试，或换个更快的网络/服务商。${detail}`, retryable: true};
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
    markInterrupted, pendingCount, classifyNetError};
})();
if (typeof module !== "undefined" && module.exports) module.exports = AI;
if (typeof window !== "undefined") window.AI = AI;
