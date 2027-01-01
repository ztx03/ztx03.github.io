const REPORT_EXPORT = (() => {
  "use strict";
  const arr = v => Array.isArray(v) ? v : [];
  const str = v => v == null ? "" : String(v);
  function buildDoc(opts){
    const report = opts.report || {};
    const chart = opts.chart || {};
    const pillars = arr(chart.pillars).length ? chart.pillars : arr(report.pillars);
    const doc = {
      title: (report.title || "命盘报告") + (pillars.length
        ? " · " + pillars.join(" ") : ""),
      subtitle: "莫问小馆 · 命局分析报告",
      meta: arr(opts.metaLines).filter(Boolean),
      pillars: [],
      facts: [],
      dayun: null,
      sections: [],
      watermark: "莫问小馆",
      footer: "莫问小馆导出 · " + str(opts.exportedAt || "").slice(0, 10) + " · 但行好事，莫问前程"
    };
    if (report.createdAt)
      doc.meta.push("报告保存于 " + str(report.createdAt).slice(0, 10));
    const labels = ["年柱", "月柱", "日柱", "时柱"];
    arr(chart.detail).forEach((d, i) => {
      doc.pillars.push({
        label: d.label || labels[i] || "",
        ganzhi: d.pillar || pillars[i] || "",
        tenGod: d.tenGod || "",
        nayin: d.nayin || "",
        hidden: arr(d.hidden).map(h =>
          h.stem + (h.role ? "·" + h.role : "") +
          (h.tenGod ? "·" + h.tenGod : "")).join("  ")
      });
    });
    if (!doc.pillars.length)
      pillars.forEach((p, i) => doc.pillars.push(
        {label: labels[i] || "", ganzhi: p, tenGod: "", nayin: "", hidden: ""}));
    if (chart.wuxingSurface)
      doc.facts.push({label: "五行表面",
        text: Object.entries(chart.wuxingSurface)
          .map(([k, v]) => k + " " + v).join("　")});
    if (chart.wuxingHidden)
      doc.facts.push({label: "藏干计数",
        text: Object.entries(chart.wuxingHidden)
          .map(([k, v]) => k + " " + v).join("　")});
    if (arr(chart.kongwang).length)
      doc.facts.push({label: "日柱空亡", text: chart.kongwang.join("、")});
    if (arr(chart.relations).length)
      doc.facts.push({label: "刑冲合害", text: chart.relations.join("；")});
    if (arr(chart.shensha).length)
      doc.facts.push({label: "神煞", text: chart.shensha.map(s =>
        s.name + "·" + s.at + (s.basis ? "（" + s.basis + "）" : "")).join("；")});
    arr(chart.warnings).forEach(w =>
      doc.facts.push({label: "提示", text: str(w)}));
    if (chart.dayun && arr(chart.dayun.list).length){
      const dy = chart.dayun;
      doc.dayun = {
        head: "大运（" + (dy.forward ? "顺排" : "逆排") + "）" +
          (dy.qiyun ? " · 起运约 " + dy.qiyun.years + " 岁 " +
            dy.qiyun.months + " 个月" : ""),
        rows: dy.list.map(x => [x.pillar,
          x.ageFrom + "–" + x.ageTo + "岁", x.yearFrom + "年起"])
      };
    }
    const sr = report.spaceReport || {};
    const structureLabels = {pattern: "格局", strength: "旺衰",
      usefulGod: "用神", climate: "调候", diseaseMedicine: "病药",
      keyRelations: "关键关系"};
    if (sr.structure && typeof sr.structure === "object"){
      const parts = Object.entries(sr.structure)
        .filter(([, v]) => v)
        .map(([k, v]) => "【" + (structureLabels[k] || k) + "】" + v);
      if (parts.length)
        doc.sections.push({heading: "命局总断", body: parts.join("\n\n"),
          evidence: []});
    }
    if (sr.conclusion)
      doc.sections.push({heading: "结论", body: str(sr.conclusion), evidence: []});
    const deep = report.deep && report.deep.sections ? report.deep.sections : {};
    const order = arr(opts.deepOrder);
    const keys = order.length ? order.map(s => s.key) : Object.keys(deep);
    keys.forEach(k => {
      const sec = deep[k];
      if (!sec || sec.status !== "done" || !sec.text) return;
      const meta = order.find(s => s.key === k);
      doc.sections.push({heading: meta ? meta.title : k,
        body: sec.text + (sec.note ? "\n（" + sec.note + "）" : ""),
        evidence: arr(sec.evidence).map(e =>
          ({title: e.title || "", text: e.text || "",
            evidence_id: e.evidence_id || ""}))});
    });
    arr(report.spaceSections).forEach(s => {
      if (s && (s.heading || s.body))
        doc.sections.push({heading: s.heading || "断语", body: s.body || "",
          evidence: []});
    });
    if (arr(sr.citations).length && !doc.sections.some(s => s.evidence.length))
      doc.sections.push({heading: "引用出处", body: "",
        evidence: sr.citations.map(c => ({title: c.bookTitle || c.title || "",
          text: c.excerpt || c.text || "", evidence_id: c.evidence_id || ""}))});
    return doc;
  }
  function docToText(doc){
    const lines = [];
    lines.push(doc.title);
    lines.push(doc.subtitle);
    lines.push("=".repeat(28));
    arr(doc.meta).forEach(m => lines.push(m));
    if (doc.meta.length) lines.push("");
    if (doc.pillars.length){
      lines.push("【四柱】");
      doc.pillars.forEach(p => lines.push(
        p.label + " " + p.ganzhi +
        (p.tenGod ? " · " + p.tenGod : "") +
        (p.nayin ? " · 纳音" + p.nayin : "") +
        (p.hidden ? " · 藏干 " + p.hidden : "")));
      lines.push("");
    }
    arr(doc.facts).forEach(f => lines.push("【" + f.label + "】" + f.text));
    if (doc.facts.length) lines.push("");
    if (doc.dayun){
      lines.push("【" + doc.dayun.head + "】");
      doc.dayun.rows.forEach(r => lines.push(r.join(" · ")));
      lines.push("");
    }
    arr(doc.sections).forEach(s => {
      lines.push("## " + s.heading);
      if (s.body) lines.push(s.body);
      arr(s.evidence).forEach(e => lines.push(
        "  出自《" + e.title + "》" + (e.evidence_id ? " " + e.evidence_id : "") + "：" + e.text));
      lines.push("");
    });
    lines.push("— " + doc.footer + " —");
    lines.push("【" + (doc.watermark || "莫问小馆") + "】");
    return lines.join("\n");
  }
  function safeFilename(title, ext){
    const base = str(title).replace(/[\\/:*?"<>|·\s]+/g, "-")
      .replace(/^-+|-+$/g, "").slice(0, 40) || "莫问小馆报告";
    return base + "." + ext;
  }
  return {buildDoc, docToText, safeFilename};
})();
if (typeof module !== "undefined" && module.exports) module.exports = REPORT_EXPORT;
if (typeof window !== "undefined") window.REPORT_EXPORT = REPORT_EXPORT;
