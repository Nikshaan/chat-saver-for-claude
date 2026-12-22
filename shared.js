globalThis.CCS = globalThis.CCS || (() => {
  "use strict";
  const DEFAULTS = { autoSave: true, saveRegular: true, autoHtml: true, showDot: true, frontMatter: true, timestamps: false,
    includeThinking: false, nameTemplate: "{date} {time} {title}", subfolder: "Claude chats", useFolder: false };
  const WHO = { user: "You", assistant: "Claude", excerpt: "Selection" };
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const hm = (d, sep = ":") => `${pad(d.getHours())}${sep}${pad(d.getMinutes())}`;
  const asDate = v => { const d = v instanceof Date ? v : new Date(v); return isNaN(d) ? null : d; };
  const when = v => { const d = asDate(v); return d ? `${ymd(d)} ${hm(d)}` : ""; };
  const hmOf = v => { const d = asDate(v); return d ? hm(d) : ""; };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function plainTitle(md) {
    const line = (md || "").split("\n").map(l => l.replace(/[#*_`>\[\]()!|~]/g, " ").replace(/\s+/g, " ").trim()).find(Boolean);
    return line ? line.slice(0, 80) : "Claude chat";
  }
  function fileBase(doc, s, started) {
    const d = asDate(started || doc.startedAt) || new Date();
    const title = (doc.title || "chat").replace(/[\\/:*?"<>|#%{}~&]+/g, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, 8).join(" ").slice(0, 60);
    const name = (s.nameTemplate || DEFAULTS.nameTemplate).replace(/\{date\}/g, ymd(d)).replace(/\{time\}/g, hm(d, "-")).replace(/\{title\}/g, title);
    return name.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+|\.+$/g, "").slice(0, 120) || "chat";
  }
  function turns(doc) {
    const out = [];
    for (const m of doc.messages) {
      const last = out[out.length - 1];
      if (last && last.role === m.role) last.parts.push(m.md);
      else out.push({ role: m.role, time: m.time, parts: [m.md] });
    }
    return out;
  }
  const metaLine = doc => `Saved from Claude${doc.incognito ? " (incognito chat)" : ""} · started ${when(doc.startedAt)} · saved ${when(doc.savedAt)} · ${doc.messages.length} messages · source: ${doc.source}`;
  const whoLine = (t, s, sep) => (WHO[t.role] || t.role) + (s.timestamps && t.time ? sep + hmOf(t.time) : "");

  // ---------- Markdown parsing (used for HTML, PDF and Word)
  function splitRow(line) {
    return line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, "|"));
  }
  function parseBlocks(md) {
    const lines = String(md).split("\n"), blocks = [];
    let i = 0, m;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }
      if ((m = line.match(/^(`{3,})(.*)$/))) {
        const fence = m[1], body = [];
        i++;
        while (i < lines.length && !lines[i].startsWith(fence)) body.push(lines[i++]);
        i++;
        blocks.push({ t: "code", lang: m[2].trim(), text: body.join("\n") });
      } else if ((m = line.match(/^(#{1,6})\s+(.*)$/))) {
        blocks.push({ t: "h", level: m[1].length, text: m[2] }); i++;
      } else if (/^(-{3,}|\*{3,})\s*$/.test(line)) {
        blocks.push({ t: "hr" }); i++;
      } else if (line.startsWith(">")) {
        const q = [];
        while (i < lines.length && lines[i].startsWith(">")) q.push(lines[i++].replace(/^>\s?/, ""));
        blocks.push({ t: "quote", blocks: parseBlocks(q.join("\n")) });
      } else if (/^\|.*\|\s*$/.test(line) && /^\|[\s:|-]+\|\s*$/.test(lines[i + 1] || "")) {
        const rows = [splitRow(line)];
        i += 2;
        while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) rows.push(splitRow(lines[i++]));
        blocks.push({ t: "table", rows });
      } else if (/^([-*+]|\d+[.)])\s+/.test(line)) {
        const ordered = /^\d/.test(line), items = [];
        while (i < lines.length) {
          const lm = lines[i].match(/^([-*+]|\d+[.)])\s+(.*)$/);
          if (lm) { items.push([lm[2]]); i++; }
          else if (/^\s{2,}\S/.test(lines[i])) { items[items.length - 1].push(lines[i].replace(/^\s{2,4}/, "")); i++; }
          else if (!lines[i].trim() && /^(\s{2,}\S|([-*+]|\d+[.)])\s)/.test(lines[i + 1] || "")) { items[items.length - 1].push(""); i++; }
          else break;
        }
        blocks.push({ t: "list", ordered, items: items.map(it => parseBlocks(it.join("\n"))) });
      } else {
        const para = [];
        while (i < lines.length && lines[i].trim() && !/^(`{3,}|#{1,6}\s|>|\|.*\|\s*$|([-*+]|\d+[.)])\s)/.test(lines[i])) para.push(lines[i++]);
        if (!para.length) para.push(lines[i++]);
        blocks.push({ t: "p", text: para.join("\n") });
      }
    }
    return blocks;
  }
  function inline(text, f = {}) {
    const out = [], re = /(`+)([^`][\s\S]*?)\1|\*\*([\s\S]+?)\*\*|\*([^*\s](?:[\s\S]*?[^*\s])?)\*|~~([\s\S]+?)~~|!\[([^\]]*)\]\(([^)\s]*)\)|\[([^\]]+)\]\(([^)\s]+)\)/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) out.push({ ...f, text: text.slice(last, m.index) });
      if (m[1]) out.push({ ...f, code: true, text: m[2].replace(/^ ([\s\S]*) $/, "$1") });
      else if (m[3] !== undefined) out.push(...inline(m[3], { ...f, b: true }));
      else if (m[4] !== undefined) out.push(...inline(m[4], { ...f, i: true }));
      else if (m[5] !== undefined) out.push(...inline(m[5], { ...f, s: true }));
      else if (m[7] !== undefined) out.push({ ...f, text: m[6] ? `[image: ${m[6]}]` : "[image]", href: m[7] });
      else out.push(...inline(m[8], { ...f, href: m[9] }));
      last = re.lastIndex;
    }
    if (last < text.length) out.push({ ...f, text: text.slice(last) });
    return out;
  }

  // ---------- HTML (also used for PDF)
  const DOC_CSS = `body{font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#1a1a1a;background:#fff}
h1{font-size:1.45rem;margin:0 0 .25rem}.meta{color:#666;font-size:.85rem;margin:0 0 2rem}
.turn{margin:1.5rem 0;padding-top:1rem;border-top:1px solid #e3e3e3}.who{font-weight:600;font-size:.8rem;color:#555;margin-bottom:.5rem;text-transform:uppercase;letter-spacing:.03em}
pre{background:#f5f5f5;padding:.75rem;overflow:auto;font-size:.85rem;border-radius:3px}code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.9em}
table{border-collapse:collapse;margin:.5rem 0}td,th{border:1px solid #ddd;padding:.3rem .55rem;text-align:left}
blockquote{margin:0;padding-left:1rem;border-left:3px solid #ddd;color:#555}a{color:#1a5fb4}
@media print{body{margin:0;max-width:none}pre{white-space:pre-wrap}.turn{break-inside:auto}}`;
  function inlineHtml(text) {
    return inline(text).map(t => {
      let h = esc(t.text).replace(/\n/g, "<br>");
      if (t.code) h = `<code>${h}</code>`;
      if (t.b) h = `<strong>${h}</strong>`;
      if (t.i) h = `<em>${h}</em>`;
      if (t.s) h = `<del>${h}</del>`;
      if (t.href && /^(https?:|mailto:)/i.test(t.href)) h = `<a href="${esc(t.href)}">${h}</a>`;
      return h;
    }).join("");
  }
  function blocksHtml(blocks) {
    return blocks.map(b => {
      switch (b.t) {
        case "h": { const n = Math.min(b.level + 1, 6); return `<h${n}>${inlineHtml(b.text)}</h${n}>`; }
        case "p": return `<p>${inlineHtml(b.text)}</p>`;
        case "code": return `<pre><code${b.lang ? ` class="language-${esc(b.lang)}"` : ""}>${esc(b.text)}</code></pre>`;
        case "quote": return `<blockquote>${blocksHtml(b.blocks)}</blockquote>`;
        case "hr": return "<hr>";
        case "list": { const tag = b.ordered ? "ol" : "ul"; return `<${tag}>${b.items.map(it => `<li>${blocksHtml(it)}</li>`).join("")}</${tag}>`; }
        case "table": return `<table>${b.rows.map((r, i) => `<tr>${r.map(c => i ? `<td>${inlineHtml(c)}</td>` : `<th>${inlineHtml(c)}</th>`).join("")}</tr>`).join("")}</table>`;
        default: return "";
      }
    }).join("");
  }
  function renderBody(doc, s) {
    let h = `<h1>${esc(doc.title)}</h1><p class="meta">${esc(metaLine(doc))}</p>`;
    for (const t of turns(doc)) h += `<section class="turn"><div class="who">${esc(whoLine(t, s, " · "))}</div>${t.parts.map(p => blocksHtml(parseBlocks(p))).join("")}</section>`;
    return h;
  }
  const toHTML = (doc, s) => `<!doctype html>\n<html><head><meta charset="utf-8"><title>${esc(doc.title)}</title><style>${DOC_CSS}</style></head><body>${renderBody(doc, s)}</body></html>\n`;

  // ---------- Markdown, text, JSON
  function toMarkdown(doc, s) {
    let out = "";
    if (s.frontMatter) out += `---\ntitle: ${JSON.stringify(doc.title)}\ndate: ${doc.startedAt}\nsaved: ${doc.savedAt}\nsource: ${doc.incognito ? "claude.ai incognito" : "claude.ai"}\nmessages: ${doc.messages.length}\ntags: [claude]\n---\n\n`;
    out += `# ${doc.title}\n\n_${metaLine(doc)}_\n`;
    for (const t of turns(doc)) out += `\n## ${whoLine(t, s, " · ")}\n\n${t.parts.join("\n\n")}\n`;
    return out;
  }
  function toText(doc, s) {
    let out = `${doc.title}\n${metaLine(doc)}\n`;
    for (const t of turns(doc)) out += `\n${whoLine(t, s, " ")}:\n${t.parts.join("\n\n")}\n`;
    return out;
  }
  const toJSON = doc => JSON.stringify({ title: doc.title, incognito: doc.incognito, started: doc.startedAt, saved: doc.savedAt, source: doc.source,
    messages: doc.messages.map(m => ({ role: m.role, text: m.md, ...(m.time ? { time: m.time } : {}) })) }, null, 2);

  // ---------- Word (.docx), needs vendor/docx.js
  async function toDocx(doc, s) {
    const D = globalThis.docx;
    if (!D || !D.Document) throw new Error("the Word library is missing (vendor/docx.js)");
    const runs = toks => toks.flatMap(t => {
      if (t.href && /^(https?:|mailto:)/i.test(t.href)) return [new D.ExternalHyperlink({ link: t.href, children: [new D.TextRun({ text: t.text, style: "Hyperlink" })] })];
      return t.text.split("\n").map((p, k) => new D.TextRun({ text: p, bold: !!t.b, italics: !!t.i, strike: !!t.s, font: t.code ? "Courier New" : undefined, break: k ? 1 : undefined }));
    });
    const out = [];
    const add = (blocks, level) => {
      for (const b of blocks) {
        if (b.t === "h") out.push(new D.Paragraph({ heading: D.HeadingLevel["HEADING_" + Math.min(b.level + 2, 6)], children: runs(inline(b.text)) }));
        else if (b.t === "p") out.push(new D.Paragraph({ children: runs(inline(b.text)), spacing: { after: 120 }, indent: level ? { left: 360 * level } : undefined }));
        else if (b.t === "code") for (const l of b.text.split("\n")) out.push(new D.Paragraph({ children: [new D.TextRun({ text: l || " ", font: "Courier New", size: 18 })], shading: { type: D.ShadingType.CLEAR, color: "auto", fill: "F2F2F2" } }));
        else if (b.t === "quote") add(b.blocks, level + 1);
        else if (b.t === "hr") out.push(new D.Paragraph({ children: [], border: { bottom: { style: D.BorderStyle.SINGLE, size: 6, color: "CCCCCC", space: 1 } } }));
        else if (b.t === "list") b.items.forEach((item, n) => item.forEach((ib, k) => {
          if (k === 0 && ib.t === "p") out.push(new D.Paragraph({ children: [new D.TextRun(b.ordered ? `${n + 1}. ` : "• "), ...runs(inline(ib.text))], indent: { left: 360 * (level + 1), hanging: 240 }, spacing: { after: 60 } }));
          else add([ib], level + 1);
        }));
        else if (b.t === "table") {
          const w = Math.max(...b.rows.map(r => r.length));
          out.push(new D.Table({ rows: b.rows.map((r, i) => new D.TableRow({ children: Array.from({ length: w }, (_, c) => new D.TableCell({
            children: [new D.Paragraph({ children: runs(inline(r[c] || "").map(t => (i ? t : { ...t, b: true }))) })] })) })) }));
          out.push(new D.Paragraph({ children: [] }));
        }
      }
    };
    out.push(new D.Paragraph({ heading: D.HeadingLevel.TITLE, children: [new D.TextRun(doc.title)] }));
    out.push(new D.Paragraph({ children: [new D.TextRun({ text: metaLine(doc), italics: true, color: "666666", size: 18 })], spacing: { after: 240 } }));
    for (const t of turns(doc)) {
      out.push(new D.Paragraph({ heading: D.HeadingLevel.HEADING_2, children: [new D.TextRun(whoLine(t, s, " · "))] }));
      for (const p of t.parts) add(parseBlocks(p), 0);
    }
    return D.Packer.toBlob(new D.Document({ sections: [{ children: out }] }));
  }

  return { DEFAULTS, plainTitle, fileBase, toMarkdown, toHTML, toText, toJSON, toDocx, renderBody, DOC_CSS };
})();
