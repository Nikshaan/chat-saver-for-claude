// Runs on claude.ai: reads the chat, decides when to auto-save, shows the dot.
(() => {
  "use strict";
  const rt = chrome.runtime, S = globalThis.CCS;
  const alive = () => { try { return !!rt.id; } catch { return false; } };
  if (window.__ccs3 && window.__ccs3.alive()) return;
  window.__ccs3 = { alive, toast: (t, ms) => toast(t, ms) };
  const send = async msg => chrome.runtime.sendMessage(msg);

  const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
  const RE_ORG = new RegExp(`/api/organizations/(${UUID})`, "i"), RE_CONV = new RegExp(`/chat_conversations/(${UUID})(?=[/?]|$)`, "i"), RE_ID = new RegExp(UUID, "i");
  const MSG = '[data-testid="user-message"], [data-testid="assistant-message"]';
  const SKIP_IDS = new Set(["message-actions", "user-message-actions", "action-bar-copy", "action-bar-read-aloud", "action-bar-retry", "user-message-edit",
    "user-message-retry", "code-block-copy", "TurnStatus", "failed-send-status-region", "activity-panel", "kind-row-pile-item"]);
  const SKIP_TAGS = new Set(["BUTTON", "SVG", "STYLE", "SCRIPT", "NOSCRIPT", "TEXTAREA", "INPUT", "SELECT"]);
  const TICKS3 = "`".repeat(3);

  let settings = { ...S.DEFAULTS };
  chrome.storage.local.get(S.DEFAULTS).then(v => { settings = { ...settings, ...v }; placeDot(); updateUi(); });
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local") return;
    for (const k in ch) if (k in S.DEFAULTS) settings[k] = ch[k].newValue ?? S.DEFAULTS[k];
    if (ch.dotPos) placeDot();
    updateUi();
  });

  // ---------- one session per chat
  const isIncognitoPage = () => !!document.querySelector('[data-testid="incognito-frame"]') || /[?&]incognito/.test(location.search);
  function pageKey() {
    if (isIncognitoPage()) return "incognito";
    if (location.pathname.startsWith("/share")) return null;
    const m = location.pathname.match(RE_ID);
    return m ? m[0].toLowerCase() : null;
  }
  const newSession = (key, staleSig = "") => ({ key, conv: key && key !== "incognito" ? key : null, chatId: null, sid: crypto.randomUUID(), incognito: key === "incognito", acc: [],
    lastSig: "", staleSig, settleAt: staleSig ? Date.now() + 2000 : 0, firstChange: 0, lastChange: 0, savedChange: 0, lastSaveAt: 0, draftAt: 0, draftTime: 0, startedAt: null,
    fromPage: false, tokens: 0, notMine: new Set(), rows: new Map(), loaded: new Set(), total: 0, full: null, fullAt: 0, asked: 0, open: false, tip: "", waits: 0, emptyPolls: 0, state: "none", lastSaved: "", where: "", name: "", format: "", note: "", noteShown: false, error: "", count: 0, paused: false, saving: null, again: false });
  let cur = newSession(null), org = null;
  const MEMO = "claude-chat-saver";  // this tab's chat; Chrome brings it back with a reopened tab
  let lastChat = null;
  try { lastChat = sessionStorage.getItem(MEMO); } catch { /* matching by content still works */ }
  const remember = id => { lastChat = id; try { sessionStorage.setItem(MEMO, id); } catch { /* matching by content still works */ } };
  const seenIds = [], usedIds = new Set();
  try {  // incognito addresses have no chat ID, but Claude's own requests do
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) {
        const o = RE_ORG.exec(e.name), m = RE_CONV.exec(e.name);
        if (o) org = o[1];
        if (m) seenIds.push(m[1].toLowerCase());
      }
    }).observe({ type: "resource", buffered: true });
  } catch { /* reading the page still works */ }

  // ---------- page -> Markdown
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
    const text = code.textContent.replace(/\n$/, ""), fence = text.includes(TICKS3) ? "`".repeat(4) : TICKS3;
    return `\n\n${fence}${lang}\n${text}\n${fence}\n\n`;
  }
  function nodeMd(n) {
    if (n.nodeType === Node.TEXT_NODE) return n.textContent.replace(/\s+/g, " ");
    if (n.nodeType !== Node.ELEMENT_NODE) return "";
    const el = n, tag = el.tagName.toUpperCase(), id = el.getAttribute("data-testid");
    if (SKIP_TAGS.has(tag) || SKIP_IDS.has(id) || el.getAttribute("aria-hidden") === "true" || el.classList.contains("sr-only")) return "";
    if (id === "file-thumbnail") {
      const img = el.querySelector("img");
      const name = (el.getAttribute("title") || el.getAttribute("aria-label") || (img && img.alt) || el.textContent || "").replace(/\s+/g, " ").trim();
      return name ? `\n\n_Attached: ${name}_\n\n` : "";
    }
    const inner = () => md(el).trim(), wrap = c => { const t = inner(); return t ? c + t + c : ""; };
    switch (tag) {
      case "P": return `\n\n${inner()}\n\n`;
      case "BR": return "\n";
      case "H1": case "H2": case "H3": case "H4": case "H5": case "H6": return `\n\n${"#".repeat(Number(tag[1]))} ${inner()}\n\n`;
      case "STRONG": case "B": return wrap("**");
      case "EM": case "I": return wrap("*");
      case "DEL": case "S": return wrap("~~");
      case "CODE": { const t = el.textContent; return t.includes("`") ? "`` " + t + " ``" : "`" + t + "`"; }
      case "PRE": return codeBlock(el, "");
      case "A": { const t = inner(), href = el.getAttribute("href") || ""; return t && href && !href.startsWith("javascript:") ? `[${t}](${href})` : t; }
      case "IMG": return `![${el.getAttribute("alt") || "image"}](${el.getAttribute("src") || ""})`;
      case "HR": return "\n\n---\n\n";
      case "BLOCKQUOTE": return "\n\n" + inner().split("\n").map(l => "> " + l).join("\n") + "\n\n";
      case "UL": case "OL": return "\n\n" + listMd(el) + "\n\n";
      case "TABLE": return "\n\n" + tableMd(el) + "\n\n";
      default: {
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
    let n = Number(list.getAttribute("start") || 1);
    const ordered = list.tagName.toUpperCase() === "OL";
    return [...list.children].filter(li => li.tagName.toUpperCase() === "LI").map(li =>
      (ordered ? `${n++}.` : "-") + " " + clean(md(li)).split("\n").map((l, k) => (k ? "   " + l : l)).join("\n")).join("\n");
  }
  function tableMd(table) {
    const rows = [...table.querySelectorAll("tr")].map(tr => [...tr.children].map(td => md(td).replace(/\s+/g, " ").trim().replace(/\|/g, "\\|")));
    if (!rows.length) return "";
    const w = Math.max(...rows.map(r => r.length)), line = r => "| " + Array.from({ length: w }, (_, i) => r[i] || "").join(" | ") + " |";
    return [line(rows[0]), "|" + " --- |".repeat(w), ...rows.slice(1).map(line)].join("\n");
  }
  const clean = s => s.replace(/[ \t]+\n/g, "\n").replace(/\n[ \t]+\n/g, "\n\n").replace(/\n{3,}/g, "\n\n").trim();
  const toMessage = n => ({ role: n.getAttribute("data-testid") === "user-message" ? "user" : "assistant", md: clean(md(n)) });

  // ---------- Claude's own data (complete chat)
  async function getJson(path) {
    const r = await fetch(path, { credentials: "include" });
    if (!r.ok) throw new Error(`Claude answered ${r.status}`);
    return r.json();
  }
  async function orgPath() {
    let o = (document.cookie.match(/(?:^|;\s*)lastActiveOrg=([^;]+)/) || [])[1] || org;
    if (!o) { const l = await getJson("/api/organizations"); o = (l.find(x => (x.capabilities || []).includes("chat")) || l[0] || {}).uuid; }
    if (!o) throw new Error("couldn't find your Claude account");
    return `/api/organizations/${o}`;
  }
  async function fetchChat(id) {
    const data = await getJson(`${await orgPath()}/chat_conversations/${id}?tree=True&rendering_mode=messages&render_all_tools=true`);
    const all = data.chat_messages || [], byId = new Map(all.map(m => [m.uuid, m]));
    let path = [], m = byId.get(data.current_leaf_message_uuid) || all.at(-1), guard = 0;
    while (m && guard++ < 10000) { path.unshift(m); m = byId.get(m.parent_message_uuid); }
    const messages = path.map(x => ({ role: x.sender === "human" ? "user" : "assistant", md: apiText(x), time: x.created_at })).filter(x => x.md);
    return { convId: id, title: data.name || "", startedAt: data.created_at || new Date().toISOString(), remoteUpdated: data.updated_at, source: "claude", messages };
  }
  function apiText(m) {
    const parts = [];
    for (const c of m.content || []) {
      if (c.type === "text" && c.text) parts.push(c.text);
      else if (c.type === "thinking" && settings.includeThinking && c.thinking) parts.push("> **Thinking**\n" + c.thinking.split("\n").map(l => "> " + l).join("\n"));
    }
    if (!parts.length && m.text) parts.push(m.text);
    const names = new Set([...(m.attachments || []), ...(m.files || []), ...(m.files_v2 || [])].map(f => f && (f.file_name || f.name)).filter(Boolean));
    for (const n of names) parts.push(`_Attached: ${n}_`);
    return parts.join("\n\n").trim();
  }
  async function listChats(offset) {
    const base = await orgPath(), rows = j => (Array.isArray(j) ? j : Object.values(j || {}).find(Array.isArray) || []);
    let list;
    try { list = rows(await getJson(`${base}/chat_conversations_v2?limit=50&offset=${offset}&consistency=strong`)); }
    catch { list = rows(await getJson(`${base}/chat_conversations?limit=50&offset=${offset}`)); }
    return list.map(c => ({ id: c.uuid, title: c.name || "Untitled", updated: c.updated_at || "" })).filter(c => c.id);
  }
  async function usage() {
    const j = await getJson(`${await orgPath()}/usage`), out = [];
    for (const [key, label] of [["five_hour", "5-hour usage"], ["seven_day", "7-day usage"]])
      if (j[key] && typeof j[key].utilization === "number") out.push({ label, pct: Math.round(j[key].utilization), resets: j[key].resets_at });
    return out;
  }

  // ---------- building the document
  const bare = m => ({ role: m.role, md: m.md });
  // Claude keeps only the rows near the screen on the page. This takes the newest stretch with no unseen rows inside it and adds it to the last full copy, if there is one.
  function pageDoc(st) {
    const last = Math.max(0, ...st.loaded);
    let from = last;
    while (from > 0 && st.loaded.has(from)) from--;
    const seen = st.acc.filter(m => !m.row || m.row > from).map(bare), part = from > 0 || last < st.total, joined = part && !!st.full;
    if (!seen.length) return null;
    const messages = joined ? S.merge(st.full, seen) : seen, partial = part && !joined;
    st.startedAt ||= new Date().toISOString();
    return { convId: st.conv, incognito: st.incognito, title: partial ? "" : S.plainTitle((messages.find(m => m.role === "user") || messages[0]).md), startedAt: st.startedAt,
      source: joined ? "claude" : "page", partial, sid: st.sid, lastChat: st.incognito ? lastChat : null, messages };
  }
  // Incognito addresses have no ID, so a chat found by a recent ID needs strong proof. A regular chat has its ID in the address.
  const isMine = (st, id, all, recent, page) => (st.key === "incognito" ? S.covers(all, recent) || (!usedIds.has(id) && S.sameTalk(all, page.messages, true)) : S.found(all, recent).length > 0);
  // The complete chat from Claude's own data.
  async function fullDoc(st) {
    const page = pageDoc(st), recent = st.acc.slice(-6), change = st.lastChange;
    if (!page) return null;
    const ids = (st.conv ? [st.conv] : [...new Set([...seenIds].reverse())].slice(0, 5)).filter(id => !st.notMine.has(id));
    for (const id of ids) {
      try {
        const api = await fetchChat(id), all = api.messages;
        if (!all.length || all.length * 2 < st.total) continue;
        if (!isMine(st, id, all, recent, page)) { if (st.key === "incognito") st.conv = null; continue; }
        const tip = `${all.length}|${all.at(-1).md.length}`, open = all.at(-1).role === "user" || tip !== st.tip;
        const at = recent.findLastIndex(m => S.same(m, all.at(-1)));  // Claude's data can be a moment behind the page
        if (at >= 0) all.push(...recent.slice(at + 1).map(bare));
        Object.assign(st, { conv: id, fromPage: false, tokens: S.tokens(all), full: all, fullAt: change, tip, open });
        return { ...api, title: api.title || S.plainTitle((all.find(m => m.role === "user") || all[0]).md), incognito: st.incognito, sid: st.sid, lastChat: page.lastChat };
      } catch (e) { if (/\b40[34]\b/.test(String(e && e.message))) st.notMine.add(id); }
    }
    st.fromPage = st.open = true;
    return page;
  }
  // The newest reply is off screen and may still be growing, so look again in a moment.
  function lookAgain(st) {
    const onScreen = !st.total || [...document.querySelectorAll(`[role="feed"] [aria-posinset="${st.total}"]`)].some(e => e.textContent.trim());
    if (onScreen || !st.open || st.waits >= 60) return;
    st.waits++;
    st.lastChange = Date.now() + 10000;
  }

  // ---------- saving
  const autoOn = st => settings.autoSave && !st.paused && !!st.key && (st.incognito || settings.autoScope === "all");
  const unsaved = st => st.acc.length > 0 && st.lastChange > st.savedChange;
  const ready = st => autoOn(st) && unsaved(st) && st.acc.length >= settings.minMessages;
  async function save(st, opt = {}) {
    if (st.saving && !opt.manual) { st.again = true; return { ok: true }; }
    while (st.saving) await st.saving;
    const job = doSave(st, opt);
    st.saving = job;
    const r = await job;
    st.saving = null;
    if (st.again) { st.again = false; if (ready(st)) save(st); }
    return r;
  }
  async function doSave(st, { format, manual, quick }) {
    const upTo = st.lastChange, fmt = format || settings.autoFormat, other = autoOn(st) && fmt !== settings.autoFormat;
    const prevState = st.state;
    st.lastSaveAt = Date.now();
    try {
      const doc = quick ? pageDoc(st) : await fullDoc(st);
      if (!doc) return { ok: false, error: "No messages on this page yet." };
      const r = await send({ type: "save", doc, chatId: st.chatId, format: fmt, manual: !!manual });
      if (r && r.chatId) { st.chatId = r.chatId; if (st === cur && st.incognito) remember(r.chatId); }
      if (!r || !r.ok) throw new Error((r && r.error) || "The save didn't finish.");
      if (fmt === "pdf") return r;
      if (other) { st.note = r.note || ""; return r; }
      Object.assign(st, { where: r.where, name: r.name, format: fmt, count: r.count, note: r.note || "", error: "",
        lastSaved: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) });
      if (fmt === settings.autoFormat || !autoOn(st)) { st.savedChange = upTo; dropDraft(st); }
      if (!quick) lookAgain(st);
      st.state = r.unchanged && prevState === "missing" ? "missing" : unsaved(st) ? "unsaved" : "saved";
      if (!manual) {
        if (r.note && !st.noteShown) { st.noteShown = true; toast(r.note, 7000); }
        else firstToast(r.where);
      }
      return r;
    } catch (e) {
      if (other) return { ok: false, error: String(e.message || e) };
      st.error = String(e.message || e);
      st.state = "error";
      return { ok: false, error: st.error };
    } finally { if (st === cur) updateUi(); }
  }
  function flush(st) { if (ready(st)) save(st, { quick: true }); }
  // A spare copy of unsaved text, in case Chrome quits without warning.
  const DRAFT = "draft:";
  function dropDraft(st) {
    if (!st.draftAt) return;
    st.draftAt = 0;
    chrome.storage.local.remove(DRAFT + st.sid).catch(() => {});
  }
  function keepDraft(st) {
    if (st.draftAt === st.lastChange || Date.now() - st.draftTime < 10000) return;
    const doc = pageDoc(st);
    if (!doc) return;
    st.draftAt = st.lastChange;
    st.draftTime = Date.now();
    if (st.incognito && !st.chatId && !lastChat) remember(st.sid);
    chrome.storage.local.set({ [DRAFT + st.sid]: { doc, chatId: st.chatId } }).catch(() => {});
  }
  function maybeAutoSave(st) {
    if (!autoOn(st)) dropDraft(st);
    if (!ready(st) || st.saving) return;
    keepDraft(st);
    const now = Date.now();
    if (st.state === "error" && now - st.lastSaveAt < 30000) return;
    const quiet = !document.querySelector('[data-is-streaming="true"]') && now - st.lastChange >= 4000;
    if (settings.autoMode === "reply" && quiet) save(st);
    if (settings.autoMode === "interval" && now - Math.max(st.lastSaveAt, st.firstChange) >= settings.autoEvery * 1000) save(st);
    if (settings.autoMode !== "reply" && quiet && st.total && st.fullAt !== st.lastChange && now - st.asked >= 30000) {  // so a quick save while leaving has the whole chat
      st.asked = now;
      fullDoc(st).then(() => lookAgain(st)).catch(() => {});
    }
  }

  // ---------- watching the page
  function switchTo(key, stale = cur.lastSig) {
    flush(cur);
    if (cur.conv) usedIds.add(cur.conv);
    cur = newSession(key, stale);
    updateUi();
  }
  const numberOf = (n, name) => { const row = n.closest(`[${name}]`); return row ? Number(row.getAttribute(name)) || 0 : 0; };
  // Adds the visible messages to what this page has shown. True only if the chat changed, not just the part on screen.
  function addVisible(st, vis, total, feed) {
    if (!total || vis.some(m => !m.row)) {  // no row numbers: the whole chat is on the page
      const merged = S.merge(st.acc, vis);
      if (JSON.stringify(merged) === JSON.stringify(st.acc)) return false;
      st.acc = merged;
      return true;
    }
    let changed = total !== st.total;
    if (total < st.total) { st.full = null; st.asked = 0; }
    st.total = total;
    for (const r of [...st.loaded]) if (r > total) { st.loaded.delete(r); st.rows.delete(r); }
    for (const e of feed.querySelectorAll("[aria-posinset]")) if (e.textContent.trim()) st.loaded.add(numberOf(e, "aria-posinset"));
    const now = new Map();
    for (const m of vis) now.set(m.row, [...(now.get(m.row) || []), m]);
    for (const [row, list] of now) {
      const old = st.rows.get(row), kept = list.map((m, i) => S.longer(old && old[i], m)), newest = row > total - 2;
      if (!old) changed ||= newest || st.fromPage;
      else if (kept.some((m, i) => !old[i] || (m.md !== old[i].md && (newest || !S.same(m, old[i]))))) changed = true;
      st.rows.set(row, kept);
    }
    st.acc = [...st.rows.keys()].sort((a, b) => a - b).flatMap(r => st.rows.get(r));
    return changed;
  }
  function poll() {
    const key = pageKey();
    if (key !== cur.key) {
      if (!cur.key && key && key !== "incognito" && cur.acc.length) { cur.key = key; cur.conv = key; }  // a new chat just got its ID
      else switchTo(key);
    }
    let st = cur;
    if (Date.now() < st.settleAt) return;
    const nodes = [...document.querySelectorAll(MSG)].filter(n => !n.parentElement || !n.parentElement.closest(MSG));
    if (!nodes.length) {
      st.staleSig = "";
      if (st.acc.length) { flush(st); if (++st.emptyPolls >= 2) switchTo(key, ""); }
      return;
    }
    const gap = st.emptyPolls > 0;
    st.emptyPolls = 0;
    const total = numberOf(nodes[0], "aria-setsize"), feed = nodes[0].closest('[role="feed"]') || document;
    const sig = total + "|" + nodes.length + "|" + nodes.map(n => n.textContent.length).join(",") + "|" + nodes[0].textContent.slice(0, 60);
    if (st.staleSig && sig === st.staleSig) return;
    st.staleSig = "";
    if (sig !== st.lastSig) {
      const vis = nodes.map(n => ({ ...toMessage(n), row: numberOf(n, "aria-posinset") })).filter(m => m.md);
      if ((gap || total < st.total) && st.acc.length && vis.length && !S.covers(st.acc, vis) && !S.sameTalk(st.acc, vis, true)) {
        switchTo(key);
        st = cur;
        st.settleAt = 0;
        st.staleSig = "";
      }
      st.lastSig = sig;
      if (addVisible(st, vis, total, feed)) {
        st.waits = 0;
        st.count = Math.max(st.count, st.acc.length);
        st.lastChange = Date.now();
        st.firstChange ||= st.lastChange;
        if (st.state !== "error") st.state = "unsaved";
        updateUi();
      }
    }
    maybeAutoSave(st);
  }
  async function checkFile(st = cur) {
    if (!alive() || !st.chatId || !["saved", "missing"].includes(st.state)) return;
    const r = await send({ type: "exists", chatId: st.chatId, format: st.format }).catch(() => null);
    if (!r || !["saved", "missing"].includes(st.state)) return;
    const next = r.state === "missing" ? "missing" : "saved";
    if (next !== st.state) { st.state = next; if (st === cur) updateUi(); }
  }
  let ticks = 0;
  const timer = setInterval(() => {
    if (!alive()) { clearInterval(timer); if (host) host.remove(); return; }
    poll();
    if (++ticks % 4 === 0 && !document.hidden) checkFile();
  }, 1500);
  addEventListener("pagehide", () => {
    if (!alive()) return;
    poll();
    if (!ready(cur)) return;
    const doc = pageDoc(cur);
    if (!doc) return;
    if (cur.incognito && !cur.chatId && !lastChat) remember(cur.sid);  // the page closes before the save can answer
    const job = { doc, chatId: cur.chatId };
    chrome.storage.local.set({ ["pending:" + crypto.randomUUID()]: job }).catch(() => {});  // kept even if the worker is asleep
    send({ type: "save", ...job }).catch(() => {});
  });
  document.addEventListener("visibilitychange", () => { if (alive() && document.hidden && settings.autoMode === "leave") { poll(); flush(cur); } });
  document.addEventListener("pointerdown", e => {  // save before the incognito "x" closes the chat
    if (!alive() || !e.target.closest || !e.target.closest('[data-testid="chat-header"] button, [data-testid="chat-header"] a')) return;
    poll();
    flush(cur);
  }, true);

  // ---------- the dot (drag to move, click to save)
  let host = null, box = null, dot = null, toastEl = null, toastTimer = 0;
  const SIZE = 28;
  function ensureUi() {
    if (host || !document.body) return;
    document.querySelectorAll("#claude-chat-saver-dot").forEach(e => e.remove());
    host = document.createElement("div");
    host.id = "claude-chat-saver-dot";
    const root = host.attachShadow({ mode: "closed" });
    root.innerHTML = `<style>
      .box{position:fixed;width:${SIZE}px;height:${SIZE}px;z-index:2147483647;display:grid;place-items:center;cursor:pointer;touch-action:none;user-select:none}
      .box.drag{cursor:grabbing}
      .dot{width:24px;height:24px;box-sizing:border-box;border-radius:50%;background:#15181a;border:1px solid #6b7479;display:grid;place-items:center;transition:transform .1s}
      .dot::after{content:"";width:9px;height:9px;border-radius:50%;background:#a9b1b4}
      .box:hover .dot{transform:scale(1.12)}.box:active .dot{transform:scale(.92)}
      .dot[data-s=saved]::after{background:#8fe3ab}.dot[data-s=unsaved]::after{background:#ffbd66}.dot[data-s=missing]::after,.dot[data-s=error]::after{background:#ff9a8a}
      .toast{position:absolute;width:max-content;max-width:min(340px,80vw);font:15px/1.4 system-ui,sans-serif;background:#0d1011;color:#f1f3f2;border:1px solid #6b7479;padding:8px 12px;border-radius:4px;opacity:0;transition:opacity .15s;pointer-events:none}
      .toast.on{opacity:1}</style><div class="box"><div class="dot"></div><div class="toast"></div></div>`;
    box = root.querySelector(".box"); dot = root.querySelector(".dot"); toastEl = root.querySelector(".toast");
    let start = null;
    box.addEventListener("pointerdown", e => { const r = box.getBoundingClientRect(); start = { x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false }; box.setPointerCapture(e.pointerId); });
    box.addEventListener("pointermove", e => {
      if (!start) return;
      if (!start.moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 5) return;
      start.moved = true;
      box.classList.add("drag");
      moveTo(e.clientX - start.dx, e.clientY - start.dy);
    });
    box.addEventListener("pointerup", () => {
      if (!start) return;
      const moved = start.moved;
      start = null;
      box.classList.remove("drag");
      if (moved) {
        const r = box.getBoundingClientRect();
        chrome.storage.local.set({ dotPos: { x: r.left / Math.max(1, innerWidth - SIZE), y: r.top / Math.max(1, innerHeight - SIZE) } });
      } else manualSave();
    });
    box.addEventListener("pointercancel", () => { start = null; box.classList.remove("drag"); });
    document.body.appendChild(host);
    placeDot();
  }
  function moveTo(x, y) {
    const left = Math.min(Math.max(0, x), innerWidth - SIZE), top = Math.min(Math.max(0, y), innerHeight - SIZE);
    box.style.left = left + "px";
    box.style.top = top + "px";
    toastEl.style.cssText = `${left > innerWidth / 2 ? "right:0" : "left:0"};${top > innerHeight / 2 ? `bottom:${SIZE + 4}px` : `top:${SIZE + 4}px`}`;
  }
  function placeDot() {
    if (!box) return;
    const p = settings.dotPos || { x: 0.99, y: 0.98 };
    moveTo(p.x * (innerWidth - SIZE), p.y * (innerHeight - SIZE));
  }
  addEventListener("resize", () => { if (alive()) placeDot(); });
  const look = () => { if (alive() && !document.hidden) { poll(); checkFile(); setTimeout(() => checkFile(), 1500); } };
  addEventListener("focus", look);
  document.addEventListener("visibilitychange", look);
  function toast(text, ms = 3000) {
    ensureUi();
    if (!host) return;
    host.style.display = "";
    toastEl.textContent = text;
    toastEl.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.classList.remove("on"); updateUi(); }, ms);
  }
  async function firstToast(where) {
    const { toastShown } = await chrome.storage.local.get({ toastShown: false });
    if (!toastShown) { toast(`Auto-saving this chat to ${where}`, 6000); chrome.storage.local.set({ toastShown: true }); }
  }
  async function manualSave(format) {
    poll();
    const r = await save(cur, { manual: true, format });
    toast(!r.ok ? r.error : format === "pdf" ? "Opening the print view" : `Saved to ${r.where}${r.note ? ". " + r.note : ""}`);
    return r;
  }
  function updateUi() {
    if (!alive()) return;
    const st = cur, s = st.acc.length ? st.state : "none";
    const show = settings.showDot && st.acc.length > 0;
    if (show) ensureUi();
    if (host) host.style.display = show ? "" : "none";
    if (dot) {
      dot.dataset.s = s;
      box.title = ({ saved: `Saved at ${st.lastSaved}`, unsaved: st.paused ? "Auto-save paused for this chat" : "Changes not saved yet", missing: "The file was deleted from disk", error: st.error }[s] || "Not saved yet") + ". Click to save, drag to move.";
    }
    send({ type: "badge", state: s, count: st.count }).catch(() => {});
  }

  async function saveSelection() {
    const sel = getSelection();
    if (!sel || sel.isCollapsed) return { ok: false };
    const holder = document.createElement("div");
    for (let i = 0; i < sel.rangeCount; i++) holder.appendChild(sel.getRangeAt(i).cloneContents());
    const text = clean(md(holder));
    if (!text) return { ok: false };
    const doc = { incognito: isIncognitoPage(), title: "Selection - " + S.plainTitle(text).slice(0, 60), startedAt: new Date().toISOString(), source: "selection", messages: [{ role: "excerpt", md: text }] };
    const r = await send({ type: "save", doc, manual: true, fresh: true });
    toast(r && r.ok ? `Selection saved to ${r.where}` : `Couldn't save: ${(r && r.error) || "unknown error"}`);
    return r;
  }
  // ---------- right-click on a message
  let aimed = null;
  document.addEventListener("contextmenu", e => { aimed = e.target.closest ? e.target.closest(MSG) : null; }, true);
  async function bookmark() {
    if (!aimed) return toast("Right-click a message to bookmark it.");
    const m = toMessage(aimed);
    poll();
    if (!cur.chatId) { const s = await save(cur, { manual: true }); if (!s.ok) return toast(s.error); }
    const r = await send({ type: "mark", chatId: cur.chatId, key: S.keyOf(m), text: S.plainTitle(m.md), who: m.role });
    toast(!r || !r.ok ? "Couldn't bookmark this message." : r.added ? "Bookmarked" : "Bookmark removed");
  }
  async function fork(here) {
    poll();
    if (here && !aimed) { toast("Right-click the message you want to continue from."); return { ok: false }; }
    const key = here ? S.keyOf(toMessage(aimed)) : "", doc = await fullDoc(cur);
    if (!doc) return { ok: false, error: "No messages on this page yet." };
    let list = doc.messages;
    if (here) {
      let at = -1;
      list.forEach((m, i) => { if (S.like(S.keyOf(m), key)) at = i; });
      if (at < 0) { toast("Couldn't find that message in the chat."); return { ok: false }; }
      list = list.slice(0, at + 1);
    }
    const text = "Here is an earlier chat for context. Continue from where it ends.\n\n" +
      list.map(m => `## ${m.role === "user" ? "Me" : "Claude"}\n\n${m.md}`).join("\n\n");
    return send({ type: "fork", text, incognito: cur.incognito });
  }
  const status = () => ({ state: cur.acc.length ? cur.state : "none", incognito: cur.incognito, count: cur.count, lastSaved: cur.lastSaved, where: cur.where, name: cur.name,
    note: cur.note, error: cur.error, paused: cur.paused, auto: autoOn(cur), chatId: cur.chatId, format: cur.format, tokens: Math.max(cur.tokens, S.tokens(cur.acc)) });
  const actions = {
    status: async () => { poll(); await checkFile(); return status(); },
    saveAs: async m => ({ ...(await manualSave(m.format)), status: status() }),
    pause: async () => { cur.paused = !cur.paused; updateUi(); return status(); },
    markdown: async () => { poll(); const d = await fullDoc(cur); return d ? { ok: true, text: S.toMarkdown({ ...d, savedAt: new Date().toISOString() }, { ...settings, frontMatter: false }) } : { ok: false, error: "No messages on this page yet." }; },
    recheck: async () => { await checkFile(); return { ok: true }; },
    saveSelection, bookmark: async () => { await bookmark(); return { ok: true }; }, fork: m => fork(m.here),
    usage: async () => ({ ok: true, items: await usage() }),
    listChats: async m => ({ ok: true, items: await listChats(m.offset) }),
    getChat: async m => ({ ok: true, doc: await fetchChat(m.id) })
  };
  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (!actions[m.type]) return;
    actions[m.type](m).then(reply, e => reply({ ok: false, error: String(e.message || e) }));
    return true;
  });
})();
