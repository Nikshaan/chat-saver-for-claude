// Settings, chat matching and every output format. Used by all parts of the extension.
globalThis.CCS = (() => {
  "use strict";
  const DEFAULTS = {
    autoSave: true, autoScope: "incognito", autoMode: "reply", autoEvery: 300, autoFormat: "md", minMessages: 2,
    keepCopies: true, showDot: true, dotPos: null, showUsage: true,
    frontMatter: true, timestamps: false, includeThinking: false,
    nameTemplate: "{date} {time} {title}", subfolder: "Claude chats", useFolder: false
  };
  const FORMATS = { md: "Markdown", pdf: "PDF", docx: "Word", html: "HTML", txt: "Text", json: "JSON" };
  const MIME = { md: "text/markdown", html: "text/html", txt: "text/plain", json: "application/json",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
  const WHO = { user: "You", assistant: "Claude", excerpt: "Selection" };

  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const hm = (d, sep = ":") => `${pad(d.getHours())}${sep}${pad(d.getMinutes())}`;
  const asDate = v => { const d = new Date(v); return isNaN(d) ? null : d; };
  const when = v => { const d = asDate(v); return d ? `${ymd(d)} ${hm(d)}` : ""; };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // ---------- names
  function clip(str, bytes) {
    const enc = new TextEncoder();
    let out = "", n = 0;
    for (const ch of str) { n += enc.encode(ch).length; if (n > bytes) break; out += ch; }
    return out;
  }
  const safeName = s => clip(String(s).normalize("NFC").replace(/[^\p{L}\p{M}\p{N} ._,()+&'-]+/gu, " ").replace(/\s+/g, " ").trim(), 180)
    .replace(/^[. ]+|[. ]+$/g, "") || "chat";
  function plainTitle(md) {
    const line = (md || "").split("\n").filter(l => !l.startsWith("_Attached:"))
      .map(l => l.replace(/[#*_`>\[\]()!|~]/g, " ").replace(/\s+/g, " ").trim()).find(Boolean);
    return line ? line.slice(0, 80) : "Claude chat";
  }
  function fileBase(title, started, s) {
    const d = asDate(started) || new Date();
    const short = safeName(title || "chat").split(" ").slice(0, 9).join(" ");
    return safeName((s.nameTemplate || DEFAULTS.nameTemplate).replace(/\{date\}/g, ymd(d)).replace(/\{time\}/g, hm(d, "-")).replace(/\{title\}/g, short));
  }
  function autoSummary(s) {
    const t = s.autoEvery, every = t % 60 ? `${t} seconds` : t === 60 ? "minute" : `${t / 60} minutes`;
    const mode = s.autoMode === "interval" ? `Every ${every}` : s.autoMode === "leave" ? "When you leave the chat" : "After each reply";
    return `${mode} · ${FORMATS[s.autoFormat]}`;
  }

  // ---------- recognising the same chat
  function keyOf(m) {
    const t = m.md.replace(/^(_Attached:|>).*$/gm, "").replace(/^`{3,}.*$/gm, "").replace(/\]\([^)]*\)/g, "]");
    return (m.role === "user" ? "u:" : "a:") + (t.replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase().slice(0, 60) || m.md.slice(0, 20));
  }
  const like = (a, b) => a === b || (Math.min(a.length, b.length) >= 22 && (a.startsWith(b) || b.startsWith(a)));
  const related = (a, b) => a.some(k => k.startsWith("u:") && b.some(x => like(k, x)));
  function sameChat(saved, now) {
    const core = saved.length >= 4 ? saved.slice(0, -1) : saved;  // the last reply may have been cut short
    if (saved.length >= 2 && core.length <= now.length && core.every((k, i) => like(k, now[i]))) return true;
    const part = now.length >= 4 ? now.slice(0, -1) : now;
    if (part.length < 3) return false;
    for (let i = 0; i + part.length <= saved.length; i++) if (part.every((k, j) => like(k, saved[i + j]))) return true;
    return false;
  }
  // Looser comparison for reopened chats: the same reply can carry extra labels on the page.
  const flat = m => m.md.replace(/^(_Attached:|>).*$/gm, "").replace(/^`{3,}.*$/gm, "").replace(/\]\([^)]*\)/g, "]").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
  function alike(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    const [s, l] = a.length < b.length ? [a, b] : [b, a];
    if (s.length < 12) return false;
    return l.includes(s.slice(0, 60)) || (s.length >= 60 && l.includes(s.slice(-40))) || (s.length >= 100 && l.includes(s.slice(40, 100)));
  }
  function sameTalk(saved, now, sameTab) {
    const pick = (list, role) => list.filter(m => m.role === role).map(flat).filter(Boolean);
    const su = pick(saved, "user"), nu = pick(now, "user");
    const [few, many] = su.length <= nu.length ? [su, nu] : [nu, su];
    if (!few.length) return false;
    let run = false;
    for (let i = 0; i + few.length <= many.length && !run; i++) run = few.every((t, k) => alike(t, many[i + k]));
    if (!run) return false;
    const replies = pick(saved, "assistant"), reply = pick(now, "assistant").some(t => replies.some(x => alike(t, x)));
    return sameTab ? reply || few.length >= 2 : reply && (nu.length >= su.length || few.length >= 2);
  }
  // Lines up what is visible now with what was seen before, so nothing is lost or repeated.
  function merge(acc, vis) {
    if (!acc.length) return vis.slice();
    if (!vis.length) return acc.slice();
    const A = acc.map(keyOf), V = vis.map(keyOf);
    let at = null, top = 0;
    for (let d = 1 - V.length; d < A.length; d++) {
      let score = 0;
      for (let k = Math.max(0, -d); k < V.length && d + k < A.length; k++) if (like(A[d + k], V[k])) score++;
      if (score > top) { top = score; at = d; }
    }
    if (at === null) return acc.concat(vis);
    const mid = vis.map((m, k) => {
      const old = acc[at + k];
      return old && old.role === m.role && old.md.length >= m.md.length && (like(A[at + k], V[k]) || alike(flat(old), flat(m))) ? old : m;
    });
    return acc.slice(0, Math.max(0, at)).concat(mid, acc.slice(Math.max(0, at + vis.length)));
  }
  function hash(str) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36);
  }

  // ---------- Markdown parsing (for HTML, PDF and Word)
  const splitRow = line => line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, "|"));
  function parseBlocks(md) {
    const lines = String(md).split("\n"), blocks = [];
    let i = 0, m;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }
      if ((m = line.match(/^(`{3,})(.*)$/))) {
        const body = [];
        i++;
        while (i < lines.length && !lines[i].startsWith(m[1])) body.push(lines[i++]);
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
          const li = lines[i].match(/^([-*+]|\d+[.)])\s+(.*)$/);
          if (li) { items.push([li[2]]); i++; }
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
  const isLink = h => /^(https?:|mailto:)/i.test(h || "");

  // ---------- document pieces
  function turns(doc) {
    const out = [];
    for (const m of doc.messages) {
      const last = out[out.length - 1];
      if (last && last.role === m.role) last.parts.push(m.md);
      else out.push({ role: m.role, time: m.time, parts: [m.md] });
    }
    return out;
  }
  const metaLine = doc => `Saved from Claude${doc.incognito ? " (incognito chat)" : ""} · started ${when(doc.startedAt)} · saved ${when(doc.savedAt)} · ${doc.messages.length} messages`;
  const whoLine = (t, s, sep) => { const d = s.timestamps && t.time ? asDate(t.time) : null; return (WHO[t.role] || t.role) + (d ? sep + hm(d) : ""); };

  const tokens = msgs => Math.round(msgs.reduce((n, m) => n + m.md.length, 0) / 2.7);  // rough, English text

  // ---------- formats
  const DOC_CSS = `body{font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#1a1a1a;background:#fff}
h1{font-size:1.45rem;margin:0 0 .25rem}.meta{color:#666;font-size:.85rem;margin:0 0 2rem}
.turn{margin:1.5rem 0;padding-top:1rem;border-top:1px solid #e3e3e3}.who{font-weight:600;color:#555;margin-bottom:.5rem}
pre{background:#f5f5f5;padding:.75rem;overflow:auto;font-size:.85rem;border-radius:4px}code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.9em}
table{border-collapse:collapse;margin:.5rem 0}td,th{border:1px solid #ddd;padding:.3rem .55rem;text-align:left}
blockquote{margin:0;padding-left:1rem;border-left:3px solid #ddd;color:#555}a{color:#1a5fb4}
@media print{body{margin:0;max-width:none}pre{white-space:pre-wrap;overflow-wrap:anywhere}}`;
  function inlineHtml(text) {
    return inline(text).map(t => {
      let h = esc(t.text).replace(/\n/g, "<br>");
      if (t.code) h = `<code>${h}</code>`;
      if (t.b) h = `<strong>${h}</strong>`;
      if (t.i) h = `<em>${h}</em>`;
      if (t.s) h = `<del>${h}</del>`;
      return isLink(t.href) ? `<a href="${esc(t.href)}">${h}</a>` : h;
    }).join("");
  }
  function blocksHtml(blocks) {
    return blocks.map(b => {
      switch (b.t) {
        case "h": { const n = Math.min(b.level + 1, 6); return `<h${n}>${inlineHtml(b.text)}</h${n}>`; }
        case "p": return `<p>${inlineHtml(b.text)}</p>`;
        case "code": return `<pre><code>${esc(b.text)}</code></pre>`;
        case "quote": return `<blockquote>${blocksHtml(b.blocks)}</blockquote>`;
        case "hr": return "<hr>";
        case "list": { const tag = b.ordered ? "ol" : "ul"; return `<${tag}>${b.items.map(it => `<li>${blocksHtml(it)}</li>`).join("")}</${tag}>`; }
        case "table": return `<table>${b.rows.map((r, i) => `<tr>${r.map(c => (i ? `<td>${inlineHtml(c)}</td>` : `<th>${inlineHtml(c)}</th>`)).join("")}</tr>`).join("")}</table>`;
        default: return "";
      }
    }).join("");
  }
  const renderBody = (doc, s) => `<h1>${esc(doc.title)}</h1><p class="meta">${esc(metaLine(doc))}</p>` +
    turns(doc).map(t => `<section class="turn"><div class="who">${esc(whoLine(t, s, " · "))}</div>${t.parts.map(p => blocksHtml(parseBlocks(p))).join("")}</section>`).join("");
  const toHTML = (doc, s) => `<!doctype html>\n<html><head><meta charset="utf-8"><title>${esc(doc.title)}</title><style>${DOC_CSS}</style></head><body>${renderBody(doc, s)}</body></html>\n`;
  function toMarkdown(doc, s) {
    let out = "";
    if (s.frontMatter) out += `---\ntitle: ${JSON.stringify(doc.title)}\ndate: ${doc.startedAt}\nsaved: ${doc.savedAt}\nincognito: ${!!doc.incognito}\nmessages: ${doc.messages.length}\ntags: [${["claude", ...(doc.tags || [])].map(t => JSON.stringify(t)).join(", ")}]\n---\n\n`;
    out += `# ${doc.title}\n\n_${metaLine(doc)}_\n`;
    for (const t of turns(doc)) out += `\n## ${whoLine(t, s, " · ")}\n\n${t.parts.join("\n\n")}\n`;
    return out;
  }
  const toText = (doc, s) => `${doc.title}\n${metaLine(doc)}\n` + turns(doc).map(t => `\n${whoLine(t, s, " ")}:\n${t.parts.join("\n\n")}\n`).join("");
  const toJSON = doc => JSON.stringify({ title: doc.title, incognito: !!doc.incognito, started: doc.startedAt, saved: doc.savedAt,
    messages: doc.messages.map(m => ({ role: m.role, text: m.md, ...(m.time ? { time: m.time } : {}) })) }, null, 2);
  function toBase64(bytes) {
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function render(fmt, doc, s) {
    if (fmt === "docx") return { mime: MIME.docx, base64: toBase64(globalThis.CCS.toDocx(doc, s)) };
    return { mime: MIME[fmt], text: { md: toMarkdown, html: toHTML, txt: toText, json: toJSON }[fmt](doc, s) };
  }

  // Talks to a claude.ai tab; attaches the saver first if the tab doesn't have it yet.
  async function tab(id, msg) {
    try { return await chrome.tabs.sendMessage(id, msg); }
    catch {
      await chrome.scripting.executeScript({ target: { tabId: id }, files: ["shared.js", "content.js", "prompts.js"] });
      await new Promise(r => setTimeout(r, 500));
      return chrome.tabs.sendMessage(id, msg);
    }
  }

  return { DEFAULTS, FORMATS, when, plainTitle, fileBase, autoSummary, keyOf, like, related, sameChat, sameTalk, merge, hash, tokens,
    parseBlocks, inline, isLink, turns, metaLine, whoLine, DOC_CSS, blocksHtml, renderBody, toMarkdown, render, tab };
})();
