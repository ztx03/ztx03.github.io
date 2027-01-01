(function (root) {
  "use strict";
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  var LABELS = ["计算", "规则", "原文", "解释", "推断", "用户判断", "证据不足", "请勿直接采信"];
  function inline(s) {
    var out = esc(s);
    var codes = [];
    out = out.replace(/`([^`]+)`/g, function (_, c) {
      codes.push("<code>" + c + "</code>");
      return "\u0001" + (codes.length - 1) + "\u0002";
    });
    out = out.replace(/\[([^\]]{1,120})\]\(([^)\s]{1,500})\)/g, function (m, text, url) {
      var u = url.replace(/&amp;/g, "&");
      if (/^https:\/\/[^\s"'<>]+$/i.test(u))
        return '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + text + "</a>";
      return text;
    });
    out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    out = out.replace(/\bev:(b\d{3}):(\d{1,6})\b/g,
      '<button type="button" class="ev-ref" data-ev-book="$1" data-ev-block="$2" aria-label="打开引用原文 ev:$1:$2">ev:$1:$2</button>');
    LABELS.forEach(function (lab) {
      out = out.split("【" + lab + "】").join('<span class="md-label md-label-' +
        (lab === "推断" || lab === "证据不足" || lab === "请勿直接采信" ? "warn" : "ok") +
        '">【' + lab + "】</span>");
    });
    out = out.replace(/\u0001(\d+)\u0002/g, function (_, i) { return codes[+i] || ""; });
    return out;
  }
  function isTableSep(line) {
    return /^\s*\|?[\s:|-]+\|?\s*$/.test(line) && line.indexOf("-") >= 0 && line.indexOf("|") >= 0;
  }
  function splitRow(line) {
    var t = line.trim().replace(/^\|/, "").replace(/\|$/, "");
    return t.split("|").map(function (c) { return c.trim(); });
  }
  function render(md, opts) {
    var text = String(md == null ? "" : md);
    if (opts && opts.streaming) {
      text = text.replace(/\*\*[^*]*$/, "").replace(/`[^`]*$/, "")
        .replace(/\n#{1,6}\s*$/, "\n").replace(/\n[-*]\s*$/, "\n");
    }
    if (text.length > 200000) text = text.slice(0, 200000) + "\n\n（内容过长，已截断显示）";
    var lines = text.split(/\r?\n/);
    var out = [], i = 0, listType = null;
    function closeList() { if (listType) { out.push(listType === "ul" ? "</ul>" : "</ol>"); listType = null; } }
    while (i < lines.length) {
      var line = lines[i], t = line.trim();
      if (/^```/.test(t)) {
        closeList();
        var buf = []; i++;
        while (i < lines.length && !/^```/.test(lines[i].trim())) { buf.push(lines[i]); i++; }
        i++;
        out.push("<pre class=\"md-code\"><code>" + esc(buf.join("\n")) + "</code></pre>");
        continue;
      }
      if (t.indexOf("|") >= 0 && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        closeList();
        var head = splitRow(t); i += 2;
        var rows = [];
        while (i < lines.length && lines[i].trim().indexOf("|") >= 0 && lines[i].trim()) {
          rows.push(splitRow(lines[i])); i++;
        }
        var th = head.map(function (c) { return "<th>" + inline(c) + "</th>"; }).join("");
        var tb = rows.map(function (r) {
          return "<tr>" + head.map(function (_, j) { return "<td>" + inline(r[j] || "") + "</td>"; }).join("") + "</tr>";
        }).join("");
        out.push('<div class="md-table-wrap" tabindex="0"><table class="md-table"><thead><tr>' +
          th + "</tr></thead><tbody>" + tb + "</tbody></table></div>");
        continue;
      }
      if (!t) { closeList(); i++; continue; }
      var h = t.match(/^(#{1,6})\s+(.+)$/);
      if (h) {
        closeList();
        var lvl = Math.min(h[1].length + 2, 6);
        out.push("<h" + lvl + " class=\"md-h\">" + inline(h[2]) + "</h" + lvl + ">");
        i++; continue;
      }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) { closeList(); out.push("<hr class=\"md-hr\">"); i++; continue; }
      if (/^>\s?/.test(t)) {
        closeList();
        var q = [];
        while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
          q.push(lines[i].trim().replace(/^>\s?/, "")); i++;
        }
        out.push("<blockquote class=\"md-quote\">" + inline(q.join(" ")) + "</blockquote>");
        continue;
      }
      var ul = t.match(/^[-*+]\s+(.+)$/);
      var ol = t.match(/^\d{1,3}[.、)]\s+(.+)$/);
      if (ul || ol) {
        var want = ul ? "ul" : "ol";
        if (listType !== want) { closeList(); out.push("<" + want + " class=\"md-list\">"); listType = want; }
        out.push("<li>" + inline((ul || ol)[1]) + "</li>");
        i++; continue;
      }
      closeList();
      var p = [t]; i++;
      while (i < lines.length) {
        var n = lines[i].trim();
        if (!n || /^(#{1,6})\s/.test(n) || /^[-*+]\s/.test(n) || /^\d{1,3}[.、)]\s/.test(n) ||
            /^>/.test(n) || /^```/.test(n) || (n.indexOf("|") >= 0 && i + 1 < lines.length && isTableSep(lines[i + 1]))) break;
        p.push(n); i++;
      }
      out.push("<p class=\"md-p\">" + inline(p.join("\n")).replace(/\n/g, "<br>") + "</p>");
    }
    closeList();
    return '<div class="md-body42">' + out.join("") + "</div>";
  }
  var api = { render: render, esc: esc, VERSION: "4.2.0" };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.MD42 = api;
})(typeof window !== "undefined" ? window : globalThis);
