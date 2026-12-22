// Claude Chat Saver 2.1: one file per chat, updated in place. Works on incognito and regular chats.
(() => {
  "use strict";
  if (window.__claudeChatSaver) return;
  window.__claudeChatSaver = true;
  const S = globalThis.CCS;

  const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
  const RE_ORG = new RegExp(`/api/organizations/(${UUID})`, "i");
  const RE_CONV = new RegExp(`/chat_conversations/(${UUID})/`, "i");
  const RE_ID = new RegExp(UUID, "i");
  const MSG = '[data-testid="user-message"], [data-testid="assistant-message"]';
  const SKIP_IDS = new Set(["message-actions", "user-message-actions", "action-bar-copy", "action-bar-read-aloud",
    "action-bar-retry", "user-message-edit", "user-message-retry", "code-block-copy", "TurnStatus",
    "failed-send-status-region", "activity-panel", "kind-row-pile-item"]);
  const SKIP_TAGS = new Set(["BUTTON", "SVG", "STYLE", "SCRIPT", "NOSCRIPT", "TEXTAREA", "INPUT", "SELECT"]);
  const TICKS3 = "`".repeat(3);

  let settings = { ...S.DEFAULTS };
  chrome.storage.local.get(S.DEFAULTS).then(v => { settings = { ...settings, ...v }; updateUi(); });
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local") return;
    for (const k in ch) if (k in S.DEFAULTS) settings[k] = ch[k].newValue ?? S.DEFAULTS[k];
    updateUi();
  });

  // ---------- one session per chat, so two chats can never mix
  const isIncognitoPage = () => !!document.querySelector('[data-testid="incognito-frame"]') || /[?&]incognito/.test(location.search);
  function pageKey() {
    if (isIncognitoPage()) return "incognito";
    if (location.pathname.startsWith("/share")) return null;
    const m = location.pathname.match(RE_ID);
    return m ? m[0].toLowerCase() : null;
  }
  function newSession(key, staleSig = "") {
    return { key, conv: key && key !== "incognito" ? key : null, tempId: "temp-" + crypto.randomUUID(), incognito: key === "incognito",
      acc: [], lastSig: "", staleSig, since: Date.now(), settleAt: staleSig ? Date.now() + 2000 : 0,
      lastBody: "", lastSaved: null, lastSaveAt: 0, lastChange: 0, startedAt: null, base: null, docTitle: "",
      note: "", error: "", method: "", count: 0, emptyPolls: 0, saveState: "none", where: "", saving: false, again: false };
  }
  let state = newSession(null);
  let org = null;
  const seenIds = [], usedIds = new Set();

  // Incognito addresses have no conversation ID; Claude's background requests do.
  try {
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) {
        const o = RE_ORG.exec(e.name), m = RE_CONV.exec(e.name);
        if (o) org = o[1];
        if (m) seenIds.push(m[1].toLowerCase());
      }
    }).observe({ type: "resource", buffered: true });
  } catch (e) { /* the page method still works */ }

  // ---------- page HTML -> Markdown
  function md(node) { let out = ""; for (const c of node.childNodes) out += nodeMd(c); return out; }
  function labelText(el, pre) {
    let t = "";
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const n = w.currentNode, p = n.parentElement;
      if (pre.contains(n) || (p && p.closest("button,[aria-hidden='true'],[data-testid='code-block-copy']"))) continue;
      t += n.textContent;
    }
    return t.trim();
  }
  function codeBlock(pre, label) {
    const code = pre.querySelector("code") || pre;
    const lang = ((code.className || "").match(/language-([\w+#.-]+)/) || [])[1] || label || "";
    const text = code.textContent.replace(/\n$/, "");
    const fence = text.includes(TICKS3) ? "`".repeat(4) : TICKS3;
    return `\n\n${fence}${lang}\n${text}\n${fence}\n\n`;
  }
  function nodeMd(n) {
    if (n.nodeType === Node.TEXT_NODE) return n.textContent.replace(/\s+/g, " ");
    if (n.nodeType !== Node.ELEMENT_NODE) return "";
    const el = n, tag = el.tagName.toUpperCase(), id = el.getAttribute("data-testid");
    if (SKIP_TAGS.has(tag) || SKIP_IDS.has(id) || el.getAttribute("aria-hidden") === "true") return "";
    if (id === "file-thumbnail") {
      const img = el.querySelector("img");
      const name = (el.getAttribute("title") || el.getAttribute("aria-label") || (img && img.alt) || el.textContent || "").replace(/\s+/g, " ").trim();
      return name ? `\n\n_Attached: ${name}_\n\n` : "";
    }
    const inner = () => md(el).trim();
    switch (tag) {
      case "P": return `\n\n${inner()}\n\n`;
      case "BR": return "\n";
      case "H1": case "H2": case "H3": case "H4": case "H5": case "H6": return `\n\n${"#".repeat(Number(tag[1]))} ${inner()}\n\n`;
      case "STRONG": case "B": { const t = inner(); return t ? `**${t}**` : ""; }
      case "EM": case "I": { const t = inner(); return t ? `*${t}*` : ""; }
      case "DEL": case "S": { const t = inner(); return t ? `~~${t}~~` : ""; }
      case "CODE": { const t = el.textContent; return t.includes("`") ? "`` " + t + " ``" : "`" + t + "`"; }
      case "PRE": return codeBlock(el, "");
      case "A": { const t = inner(), href = el.getAttribute("href") || ""; return t && href && !href.startsWith("javascript:") ? `[${t}](${href})` : t; }
      case "IMG": return `![${el.getAttribute("alt") || "image"}](${el.getAttribute("src") || ""})`;
      case "HR": return "\n\n---\n\n";
      case "BLOCKQUOTE": return "\n\n" + inner().split("\n").map(l => "> " + l).join("\n") + "\n\n";
      case "UL": case "OL": return "\n\n" + listMd(el) + "\n\n";
      case "TABLE": return "\n\n" + tableMd(el) + "\n\n";
      default: {  // a code block with a language label above it: use the label, drop the stray line
        const pres = el.getElementsByTagName("pre");
        if (pres.length === 1 && !el.querySelector("p,ul,ol,h1,h2,h3,h4,h5,h6,table,blockquote")) {
          const label = labelText(el, pres[0]);
          if (!label || (label.length <= 24 && /^[\w+#.\- ]+$/.test(label))) return codeBlock(pres[0], label.toLowerCase());
        }
        return md(el);
      }
    }
  }
  function listMd(list) {
    const ordered = list.tagName.toUpperCase() === "OL";
    let n = Number(list.getAttribute("start") || 1);
    return [...list.children].filter(li => li.tagName.toUpperCase() === "LI").map(li =>
      (ordered ? `${n++}.` : "-") + " " + clean(md(li)).split("\n").map((l, k) => (k ? "   " + l : l)).join("\n")).join("\n");
  }
  function tableMd(table) {
    const rows = [...table.querySelectorAll("tr")].map(tr => [...tr.children].map(td => md(td).replace(/\s+/g, " ").trim().replace(/\|/g, "\\|")));
    if (!rows.length) return "";
    const w = Math.max(...rows.map(r => r.length));
    const line = r => "| " + Array.from({ length: w }, (_, i) => r[i] || "").join(" | ") + " |";
    return [line(rows[0]), "|" + " --- |".repeat(w), ...rows.slice(1).map(line)].join("\n");
  }
  const clean = s => s.replace(/[ \t]+\n/g, "\n").replace(/\n[ \t]+\n/g, "\n\n").replace(/\n{3,}/g, "\n\n").trim();
  const topLevel = list => [...list].filter(n => !n.parentElement || !n.parentElement.closest(MSG));
  const toMessage = n => ({ role: n.getAttribute("data-testid") === "user-message" ? "user" : "assistant", md: clean(md(n)) });

  // Keep every message shown, in case long chats only keep the visible part on the page.
  const head = s => s.slice(0, 80);
  const same = (a, b) => a.role === b.role && (a.md.startsWith(b.md) || b.md.startsWith(a.md) || (a.md.length >= 80 && head(a.md) === head(b.md)));
  function merge(acc, vis) {
    if (!acc.length) return vis.slice();
    if (!vis.length) return acc;
    for (let i = acc.length - 1; i >= 0; i--) if (same(acc[i], vis[0])) return acc.slice(0, i).concat(vis, acc.slice(i + vis.length));
    const j = vis.findIndex(m => same(m, acc[0]));
    if (j > 0) return vis.slice(0, j).concat(merge(acc, vis.slice(j)));
    return acc.concat(vis);
  }

  // ---------- on-page dot and toast
  let host = null, dot = null, toastEl = null, toastTimer = 0;
  function ensureUi() {
    if (host || !document.body) return;
    host = document.createElement("div");
    host.style.cssText = "position:fixed;right:14px;bottom:14px;z-index:2147483647;";
    const root = host.attachShadow({ mode: "closed" });
    root.innerHTML = `<style>
      .dot{width:9px;height:9px;border-radius:50%;background:#9a9a9a;cursor:pointer;border:2px solid rgba(255,255,255,.85)}
      .dot[data-s=saved]{background:#3f8f5f}.dot[data-s=unsaved]{background:#c9952b}.dot[data-s=error]{background:#c0392b}
      .toast{position:absolute;right:0;bottom:20px;white-space:nowrap;font:13px system-ui,sans-serif;background:#222;color:#fff;
        padding:6px 10px;border-radius:3px;opacity:0;transition:opacity .15s;pointer-events:none}
      .toast.on{opacity:1}</style><div class="toast"></div><div class="dot"></div>`;
    dot = root.querySelector(".dot");
    toastEl = root.querySelector(".toast");
    dot.addEventListener("click", () => { poll(); save("manual"); });
    document.body.appendChild(host);
  }
  function toast(text, ms = 3000) {
    ensureUi();
    if (!toastEl) return;
    host.style.display = "";
    toastEl.textContent = text;
    toastEl.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.classList.remove("on"); updateUi(); }, ms);
  }
  function tip(s) {
    if (s === "saved") return `Saved ${state.lastSaved} · ${state.count} messages · click to save again`;
    if (s === "unsaved") return "Unsaved changes · click to save";
    if (s === "error") return `Save failed: ${state.error} · click to retry`;
    return "Claude Chat Saver";
  }
  function updateUi() {
    const s = state.acc.length ? state.saveState : "none";
    const show = settings.showDot && state.acc.length > 0 && (state.incognito || settings.saveRegular);
    if (show) ensureUi();
    if (host) host.style.display = show ? "" : "none";
    if (dot) { dot.dataset.s = s; dot.title = tip(s); }
    chrome.runtime.sendMessage({ type: "badge", state: s, count: state.count || state.acc.length }).catch(() => {});
  }

  // ---------- watching
  const autoWanted = st => settings.autoSave && !!st.key && (st.incognito || settings.saveRegular);
  const unsaved = st => st.acc.length > 0 && st.lastChange > st.lastSaveAt;
  function flush(st) {
    if (!autoWanted(st) || !unsaved(st)) return;
    if (st.saving) st.again = true; else save("closing", st);
  }
  function switchTo(key) {
    const old = state;
    flush(old);
    if (old.conv) usedIds.add(old.conv);
    state = newSession(key, old.lastSig);
    updateUi();
  }
  function poll() {
    const key = pageKey();
    if (key !== state.key) {
      if (!state.key && key && key !== "incognito" && state.acc.length) { state.key = key; state.conv = key; }  // a new chat just got its ID
      else switchTo(key);
    }
    const st = state;
    if (st.key === "incognito" && !st.conv) st.conv = seenIds.filter(id => !usedIds.has(id)).pop() || null;
    if (Date.now() < st.settleAt) return;  // let the previous chat leave the page first

    const nodes = topLevel(document.querySelectorAll(MSG));
    if (!nodes.length) {
      st.staleSig = "";
      if (st.acc.length) { flush(st); if (++st.emptyPolls >= 2) switchTo(key); }
      return;
    }
    st.emptyPolls = 0;
    const sig = nodes.length + "|" + nodes.map(n => n.textContent.length).join(",") + "|" + nodes[0].textContent.slice(0, 60);
    if (st.staleSig && sig === st.staleSig) return;
    st.staleSig = "";
    if (sig !== st.lastSig) {
      st.lastSig = sig;
      const merged = merge(st.acc, nodes.map(toMessage).filter(m => m.md));
      if (JSON.stringify(merged) !== JSON.stringify(st.acc)) {
        st.acc = merged;
        st.lastChange = Date.now();
        if (st.saveState !== "error") st.saveState = "unsaved";
        updateUi();
      }
    }
    maybeAutoSave(st);
  }
  function maybeAutoSave(st) {
    if (!autoWanted(st) || st.saving || !st.acc.length) return;
    const now = Date.now();
    if (st.saveState === "error" && now - st.lastSaveAt >= 30000) return void save("auto", st);
    if (!unsaved(st)) return;
    const streaming = !!document.querySelector('[data-is-streaming="true"]');
    if ((!streaming && now - st.lastChange >= 4000) || now - Math.max(st.lastSaveAt, st.since) >= 30000) save("auto", st);
  }
  setInterval(poll, 1500);
  addEventListener("pagehide", () => flush(state));
  document.addEventListener("pointerdown", e => {  // save before the incognito "x" closes the chat
    if (!e.target.closest || !e.target.closest('[data-testid="chat-header"] button, [data-testid="chat-header"] a')) return;
    poll();
    if (autoWanted(state) && unsaved(state)) { toast("Saving this chat…"); flush(state); }
  }, true);

  // ---------- Claude's own data (complete chat), used only if it matches the page
  async function fromApi(st) {
    if (!org || !st.conv) return null;
    const r = await fetch(`/api/organizations/${org}/chat_conversations/${st.conv}?tree=True&rendering_mode=messages&render_all_tools=true`, { credentials: "include" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const data = await r.json();
    const all = Array.isArray(data.chat_messages) ? data.chat_messages : [];
    if (!all.length) return null;
    const byId = new Map(all.map(m => [m.uuid, m]));
    let path = [], m = byId.get(data.current_leaf_message_uuid), guard = 0;
    while (m && guard++ < 10000) { path.unshift(m); m = byId.get(m.parent_message_uuid); }
    if (!path.length) path = all;
    return { title: data.name || "", started: data.created_at,
      messages: path.map(x => ({ role: x.sender === "human" ? "user" : "assistant", md: apiText(x), time: x.created_at })).filter(x => x.md) };
  }
  function apiText(m) {
    const parts = [];
    for (const c of m.content || []) {
      if (c.type === "text" && c.text) parts.push(c.text);
      else if (c.type === "thinking" && settings.includeThinking && c.thinking) parts.push("> **Thinking**\n" + c.thinking.split("\n").map(l => "> " + l).join("\n"));
    }
    if (!parts.length && m.text) parts.push(m.text);
    for (const f of [...(m.attachments || []), ...(m.files || []), ...(m.files_v2 || [])]) {
      const name = f && (f.file_name || f.name);
      if (name) parts.push(`_Attached: ${name}_`);
    }
    return parts.join("\n\n").trim();
  }
  const norm = s => s.replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase().slice(0, 40);
  const userKeys = msgs => msgs.filter(m => m.role === "user").map(m => norm(m.md)).filter(Boolean);
  function matchesPage(st, apiMsgs) {
    const page = userKeys(st.acc), api = userKeys(apiMsgs);
    return !page.length || page.some(p => api.some(a => a.startsWith(p.slice(0, 20)) || p.startsWith(a.slice(0, 20))));
  }

  // ---------- building the document and choosing its file
  async function build(st) {
    let messages = null, title = "";
    st.note = "";
    st.method = "page";
    try {
      const api = await fromApi(st);
      if (api && matchesPage(st, api.messages)) {
        messages = api.messages; title = api.title; st.method = "Claude data";
        if (api.started && !isNaN(new Date(api.started))) st.startedAt = new Date(api.started);
      } else if (api) st.note = "Claude data didn't match the page, so the page was used";
    } catch (e) { st.note = `Claude data unavailable (${e.message || e}), so the page was used`; }
    if (!messages) messages = st.acc;
    if (!messages.length) return null;
    st.count = messages.length;
    if (!st.startedAt) st.startedAt = new Date();
    const first = (messages.find(m => m.role === "user") || messages[0]).md;
    st.docTitle = (title || S.plainTitle(first)).slice(0, 80);
    return { title: st.docTitle, incognito: st.incognito, startedAt: st.startedAt.toISOString(), savedAt: new Date().toISOString(), source: st.method, messages };
  }

  // The same chat always gets the same file. A shorter page-only view never replaces a longer saved copy.
  async function pickFile(st, doc) {
    const all = await chrome.storage.local.get(null);
    let id = st.conv || st.tempId, rec = all["chat:" + id];
    if (rec && rec.incognito !== st.incognito) { rec = null; if (st.incognito) id = st.tempId; }
    const users = userKeys(doc.messages);
    if (rec) {
      doc.startedAt = rec.started;
      const complete = doc.source === "Claude data" || (doc.messages.length >= rec.count && (!rec.first || users.includes(rec.first)));
      if (!complete) {
        st.note = "Only part of this chat was visible, so the longer saved copy was left alone";
        return { base: rec.base + " (partial)", partial: true };
      }
      return { id, base: rec.base, started: rec.started, first: users[0] || "" };
    }
    let base = st.base;
    if (!base) {
      const taken = new Set(Object.entries(all).filter(([k, v]) => k.startsWith("chat:") && k !== "chat:" + id && v && v.base).map(([, v]) => v.base.toLowerCase()));
      const wanted = S.fileBase(doc, settings, st.startedAt);
      base = wanted;
      for (let n = 2; taken.has(base.toLowerCase()); n++) base = `${wanted} ${n}`;
    }
    return { id, base, started: doc.startedAt, first: users[0] || "" };
  }

  // ---------- saving
  function fail(st, msg) {
    st.error = msg;
    st.saveState = "error";
    if (st === state) updateUi();
    return { ok: false, error: msg, status: status() };
  }
  async function save(reason, st = state) {
    if (st.saving) return { ok: false, error: "A save is already running.", status: status() };
    st.saving = true;
    st.lastSaveAt = Date.now();
    try {
      const doc = await build(st);
      if (!doc) return { ok: false, error: "No messages found on this page.", status: status() };
      const body = JSON.stringify(doc.messages);
      if (body === st.lastBody && reason !== "manual") {
        if (!unsaved(st)) st.saveState = "saved";
        if (st === state) updateUi();
        return { ok: true, status: status() };
      }
      const pick = await pickFile(st, doc);
      const files = [{ name: pick.base + ".md", mime: "text/markdown", text: S.toMarkdown(doc, settings) }];
      if (settings.autoHtml) files.push({ name: pick.base + ".html", mime: "text/html", text: S.toHTML(doc, settings) });
      const res = await chrome.runtime.sendMessage({ type: "saveFiles", files });
      if (!res || !res.ok) return fail(st, (res && res.error) || "Save failed");
      if (!pick.partial) {
        st.base = pick.base;
        await chrome.storage.local.set({ ["chat:" + pick.id]: { base: pick.base, started: pick.started, first: pick.first, count: doc.messages.length, incognito: st.incognito } });
      }
      Object.assign(st, { lastBody: body, where: res.where, error: "", saveState: unsaved(st) ? "unsaved" : "saved",
        lastSaved: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) });
      if (res.note) st.note = res.note;
      if (st === state) updateUi();
      if (reason === "manual") toast(pick.partial ? "Saved the visible part as a separate file" : `Saved to ${res.where}`);
      else chrome.storage.local.get({ toastShown: false }).then(v => {
        if (!v.toastShown) { toast(`Claude Chat Saver is saving this chat to ${res.where}`, 6000); chrome.storage.local.set({ toastShown: true }); }
      });
      return { ok: true, status: status() };
    } catch (e) {
      return fail(st, String(e.message || e));
    } finally {
      st.saving = false;
      if (st.again) { st.again = false; save("closing", st); }
    }
  }

  async function exportAs(format) {
    poll();
    const st = state, doc = await build(st);
    if (!doc) return { ok: false, error: "No messages found on this page." };
    const { base } = await pickFile(st, doc);
    if (format === "pdf" || format === "docx") return chrome.runtime.sendMessage({ type: "openExport", format, doc, base, settings });
    const kinds = { md: ["md", "text/markdown", S.toMarkdown], html: ["html", "text/html", S.toHTML], txt: ["txt", "text/plain", S.toText], json: ["json", "application/json", S.toJSON] };
    const [ext, mime, render] = kinds[format] || kinds.md;
    const res = await chrome.runtime.sendMessage({ type: "saveFiles", keepInList: true, files: [{ name: `${base}.${ext}`, mime, text: render(doc, settings) }] });
    if (res && res.ok) toast(`Exported to ${res.where}`);
    return res;
  }

  async function saveSelection() {
    const sel = getSelection();
    if (!sel || sel.isCollapsed) return { ok: false, error: "Select some text first." };
    const box = document.createElement("div");
    for (let i = 0; i < sel.rangeCount; i++) box.appendChild(sel.getRangeAt(i).cloneContents());
    const text = clean(md(box));
    if (!text) return { ok: false, error: "Nothing readable in the selection." };
    const now = new Date(), chat = state.docTitle || "Claude chat";
    const doc = { title: `Selection from: ${chat}`.slice(0, 90), incognito: isIncognitoPage(), startedAt: now.toISOString(), savedAt: now.toISOString(), source: "selection", messages: [{ role: "excerpt", md: text }] };
    const base = `${S.fileBase({ title: chat }, settings, now)} selection ${String(now.getTime()).slice(-6)}`;
    const files = [{ name: base + ".md", mime: "text/markdown", text: S.toMarkdown(doc, settings) }];
    if (settings.autoHtml) files.push({ name: base + ".html", mime: "text/html", text: S.toHTML(doc, settings) });
    const res = await chrome.runtime.sendMessage({ type: "saveFiles", files, keepInList: true });
    toast(res && res.ok ? `Selection saved to ${res.where}` : `Couldn't save the selection: ${(res && res.error) || "unknown error"}`);
    return res;
  }

  function status() {
    const st = state;
    return { incognito: st.incognito, count: st.count || st.acc.length, lastSaved: st.lastSaved, method: st.method,
      note: st.note, error: st.error, saveState: st.saveState, where: st.where, file: st.base };
  }
  function diagnostics() {
    const ids = ["incognito-frame", "chat-header", "transcript-list", "user-message", "assistant-message", "file-thumbnail"];
    return { version: chrome.runtime.getManifest().version, page: (location.pathname + location.search).replace(new RegExp(UUID, "gi"), "x"),
      found: Object.fromEntries(ids.map(id => [id, document.querySelectorAll(`[data-testid="${id}"]`).length])),
      conversationIdSeen: !!state.conv, organizationIdSeen: !!org, route: state.method || "(not saved yet)", messages: state.acc.length,
      saveState: state.saveState, lastSaved: state.lastSaved, where: state.where, note: state.note, error: state.error, browser: navigator.userAgent };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    const run = p => { p.then(reply, e => reply({ ok: false, error: String(e.message || e) })); return true; };
    if (msg.type === "status") { poll(); reply(status()); return; }
    if (msg.type === "diagnostics") { reply(diagnostics()); return; }
    if (msg.type === "save") { poll(); return run(save("manual")); }
    if (msg.type === "export") return run(exportAs(msg.format));
    if (msg.type === "saveSelection") return run(saveSelection());
  });
})();
