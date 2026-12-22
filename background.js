// Decides which file a chat belongs to, then writes it. One save at a time, so files never clash.
importScripts("shared.js", "docx.js", "db.js");
const S = globalThis.CCS, DB = globalThis.CCSDB;
const getSettings = () => chrome.storage.local.get(S.DEFAULTS);
const sleep = ms => new Promise(r => setTimeout(r, ms));

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    const page = ["page", "selection", "link", "image"];
    for (const [id, title, contexts] of [["saveSelection", "Save selection", ["selection"]], ["bookmark", "Bookmark this message", page], ["fork", "Continue from here in a new chat", page]])
      chrome.contextMenus.create({ id, title, contexts, documentUrlPatterns: ["https://claude.ai/*"] });
  });
});
// Runs once each time the extension is loaded, reloaded or switched back on: session storage is empty then, but survives worker restarts.
async function attachOpenTabs() {
  const { attached } = await chrome.storage.session.get("attached");
  if (attached) return;
  await chrome.storage.session.set({ attached: true });
  savePending(true).catch(() => {});
  for (const t of await chrome.tabs.query({ url: "https://claude.ai/*" })) S.tab(t.id, { type: "status" }).catch(() => {});
}
attachOpenTabs().catch(() => {});
chrome.contextMenus.onClicked.addListener((info, tab) => { if (tab) S.tab(tab.id, { type: info.menuItemId, here: true }).catch(() => {}); });
chrome.commands.onCommand.addListener(async cmd => {
  const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (t && /^https:\/\/claude\.ai\//.test(t.url || "")) S.tab(t.id, { type: cmd === "prompts" ? "prompts" : "saveAs" }).catch(() => {});
});

// ---------- messages
let queue = Promise.resolve();
const inLine = fn => { const p = queue.then(fn); queue = p.catch(() => {}); return p; };
// Chats handed over as their page closed. A chat that was already saved is recognised and not written twice.
const PENDING = "pending:", DRAFT = "draft:";
// drafts: true only when the extension starts, because a draft of an open chat is not finished yet.
const savePending = drafts => inLine(async () => {
  for (const [key, job] of Object.entries(await chrome.storage.local.get(null))) {
    if (!key.startsWith(PENDING) && !(drafts && key.startsWith(DRAFT))) continue;
    const r = await saveChat(job).catch(() => null);
    if (r && r.ok) await chrome.storage.local.remove([key, DRAFT + job.doc.sid]);
  }
});
chrome.runtime.onStartup.addListener(() => { savePending(true).catch(() => {}); });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && Object.entries(changes).some(([k, c]) => k.startsWith(PENDING) && c.newValue)) savePending().catch(() => {});
});
const handlers = {
  save: m => inLine(() => saveChat(m)),
  exists: async m => { const meta = await DB.meta(m.chatId); return { state: meta ? await fileState(meta, m.format) : "none" }; },
  mark: m => inLine(async () => {
    const meta = await DB.meta(m.chatId);
    if (!meta) return { ok: false, error: "This chat isn't saved yet." };
    const marks = meta.marks || [], had = marks.some(x => x.key === m.key);
    meta.marks = had ? marks.filter(x => x.key !== m.key) : [...marks, { key: m.key, text: m.text, who: m.who, at: new Date().toISOString() }];
    await DB.putMeta(meta);
    return { ok: true, added: !had };
  }),
  edit: m => inLine(async () => {
    const meta = await DB.meta(m.id);
    if (!meta) return { ok: false };
    const patch = {};
    for (const k of ["star", "folder", "tags"]) if (m.patch && Object.hasOwn(m.patch, k)) patch[k] = m.patch[k];
    await DB.putMeta({ ...meta, ...patch });
    return { ok: true };
  }),
  fork: async m => {
    const t = await chrome.tabs.create({ url: `https://claude.ai/new${m.incognito ? "?incognito" : ""}` });
    await chrome.storage.session.set({ fork: { text: m.text, tabId: t.id } });
    return { ok: true };
  },
  takeFork: async (_m, sender) => {
    const { fork } = await chrome.storage.session.get("fork");
    if (!fork || !sender.tab || fork.tabId !== sender.tab.id) return {};
    await chrome.storage.session.remove("fork");
    return { text: fork.text };
  },
  openPrompts: async () => { await chrome.tabs.create({ url: "library.html#prompts" }); return { ok: true }; },
  badge: (m, sender) => { if (sender.tab) setBadge(sender.tab.id, m.state, m.count); return {}; }
};
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.target === "offscreen" || !handlers[msg.type]) return;
  Promise.resolve().then(() => handlers[msg.type](msg, sender)).then(reply, e => reply({ ok: false, error: String((e && e.message) || e) }));
  return true;
});
function setBadge(tabId, state, count) {
  const bad = state === "error" || state === "missing";
  chrome.action.setBadgeText({ tabId, text: bad ? "!" : state === "unsaved" ? "•" : state === "saved" ? String(Math.min(count, 999)) : "" }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ tabId, color: state === "error" ? "#b3372b" : state === "saved" ? "#2f7d55" : "#b9821f" }).catch(() => {});
}

// ---------- finding the chat's existing file
async function findMeta(doc, chatId) {
  for (const id of [chatId, doc.sid]) { const m = id ? await DB.meta(id) : null; if (m) return m; }  // sid: an earlier save from the same page session
  const metas = await DB.metas(), sameId = m => !!doc.convId && m.convId === doc.convId;
  if (!doc.incognito) return metas.find(m => !m.incognito && sameId(m)) || null;
  const keys = doc.messages.map(S.keyOf), near = m => m.id === doc.lastChat || sameId(m);
  const list = metas.filter(m => m.incognito).sort((a, b) => near(b) - near(a) || b.updated.localeCompare(a.updated)).slice(0, 200);
  for (const m of list) {
    const body = await DB.body(m.id);
    if (body ? S.sameTalk(body.messages, doc.messages, near(m)) || (near(m) && (S.covers(body.messages, doc.messages.slice(-6)) || S.covers(doc.messages, body.messages.slice(-6)))) : S.sameChat(m.keys, keys, near(m))) return m;
  }
  return null;
}
async function newBase(doc, s, fmt) {
  const taken = new Set((await DB.metas()).map(m => m.base.toLowerCase()));
  const want = S.fileBase(doc.title, doc.startedAt, s);
  for (let n = 1; ; n++) {
    const base = n === 1 ? want : `${want} ${n}`;
    if (taken.has(base.toLowerCase())) continue;
    if (s.useFolder && fmt !== "pdf") { const r = await offscreen({ op: "exists", name: `${base}.${fmt}` }); if (r.ok && r.exists) continue; }
    return base;
  }
}

async function saveChat({ doc, chatId, format, manual, fresh }) {
  const s = await getSettings(), fmt = format || s.autoFormat, now = new Date().toISOString();
  let meta = fresh ? null : await findMeta(doc, chatId), messages = doc.messages;
  if (meta && doc.source === "page") {
    const body = await DB.body(meta.id);
    if (body) messages = S.merge(body.messages, messages);
    else if (messages.length < meta.keys.length) return { ok: false, chatId: meta.id, error: "Only part of this chat is on screen. Scroll to the top, then save again." };
  }
  const sig = S.hash(JSON.stringify(messages.map(m => [m.role, m.md]))), place = s.useFolder ? "folder" : "downloads";
  const old = meta && meta.files[fmt];
  const result = m => ({ ok: true, chatId: m.id, format: fmt, count: messages.length });
  if (meta && !manual && old && old.sig === sig && old.place === place) return { ...result(meta), name: old.name, where: old.where, unchanged: true };

  const partial = doc.source === "copy" ? !!(meta && meta.partial) : !!doc.partial && (!meta || !!meta.partial);
  const title = doc.title || (meta && meta.title) || "Claude chat";
  const out = { title, incognito: !!doc.incognito, startedAt: (meta && meta.started) || doc.startedAt, savedAt: now, messages, tags: (meta && meta.tags) || [] };
  meta = { files: {}, ...(meta || { id: doc.sid || crypto.randomUUID(), base: await newBase({ ...doc, title }, s, fmt), started: doc.startedAt }),
    convId: doc.convId || (meta && meta.convId) || null, title, incognito: !!doc.incognito, updated: now,
    remoteUpdated: doc.remoteUpdated || (meta && meta.remoteUpdated) || null, keys: messages.map(S.keyOf), count: messages.length, partial };
  await DB.putMeta(meta);  // the inside copy is safe before the file is written
  if (s.keepCopies) await DB.putBody({ id: meta.id, messages }); else await DB.dropBody(meta.id);

  if (fmt === "pdf") {
    const job = "print:" + crypto.randomUUID();
    await chrome.storage.session.set({ [job]: { doc: out, base: meta.base, settings: s } });
    await chrome.tabs.create({ url: `print.html#${job}` });
    return { ...result(meta), where: "a print view" };
  }
  let w;
  try { w = await writeFile(`${meta.base}.${fmt}`, S.render(fmt, out, s), s, old); }
  catch (e) { return { ok: false, chatId: meta.id, error: String((e && e.message) || e) }; }
  meta.files[fmt] = { ...w.file, where: w.where, sig };
  meta.last = fmt;
  await DB.putMeta(meta);
  return { ...result(meta), name: w.file.name, where: w.where, note: w.note || (partial ? "Only part of this chat could be saved. Scroll slowly through it, then save again." : "") };
}

// ---------- writing
let opening = null;
async function offscreen(msg) {
  opening ||= (async () => {
    if (!(await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"] })).length)
      await chrome.offscreen.createDocument({ url: "offscreen.html", reasons: ["BLOBS"], justification: "Prepare chat files and write them to the folder you chose" });
  })().finally(() => { opening = null; });
  await opening;
  return (await chrome.runtime.sendMessage({ target: "offscreen", ...msg })) || { ok: false, error: "no answer" };
}
async function writeFile(name, file, s, old) {
  if (!s.useFolder) return download(name, file, s, old);
  const r = await offscreen({ op: "write", name, ...file });
  if (r.ok) return { where: r.folder, file: { place: "folder", name } };
  const d = await download(name, file, s, old);
  d.note = r.error === "permission" ? "Chrome needs your OK for the folder again, so this went to Downloads. Open Settings to allow it."
    : `Couldn't write to your folder (${r.error}), so this went to Downloads.`;
  return d;
}
const ours = d => (d.url || "").startsWith("blob:" + chrome.runtime.getURL(""));
async function hideDownloadUi() {  // the button stays hidden until you download something yourself
  const busy = await chrome.downloads.search({ state: "in_progress" });
  if (!busy.some(d => !ours(d))) await chrome.downloads.setUiOptions({ enabled: false }).catch(() => {});
}
const showDownloadUi = () => chrome.downloads.setUiOptions({ enabled: true }).catch(() => {});
chrome.downloads.onCreated.addListener(d => { if (!ours(d)) showDownloadUi(); });
chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && c.useFolder && c.useFolder.newValue) showDownloadUi(); });

async function download(name, file, s, old) {
  const { url, error } = await offscreen({ op: "url", ...file });
  if (!url) throw new Error(error || "couldn't prepare the file");
  try {
    await hideDownloadUi();
    const sub = String(s.subfolder || "").split("/").map(p => p.replace(/[\\:*?"<>|~]+/g, " ").trim().replace(/^\.+/, "")).filter(Boolean).join("/");
    const id = await chrome.downloads.download({ url, filename: sub ? `${sub}/${name}` : name, conflictAction: "overwrite", saveAs: false });
    for (let n = 0; ; n++) {
      const [d] = await chrome.downloads.search({ id });
      if (d && d.state === "complete") break;
      if (!d || d.state === "interrupted" || n > 100) {
        const why = (d && d.error) || "no response";
        throw new Error(why === "USER_CANCELED" ? "Chrome couldn't write to the Downloads folder." : `Chrome couldn't save the file (${why})`);
      }
      await sleep(200);
    }
    if (old && old.dlId && old.dlId !== id) chrome.downloads.erase({ id: old.dlId }).catch(() => {});  // list entry only, not the file
    return { where: `Downloads${sub ? "/" + sub : ""}`, file: { place: "downloads", name, dlId: id } };
  } finally { offscreen({ op: "revoke", url }).catch(() => {}); }
}
chrome.downloads.onChanged.addListener(async c => {  // Chrome noticed that a saved file was deleted
  if (!c.exists) return;
  for (const t of await chrome.tabs.query({ url: "https://claude.ai/*" })) chrome.tabs.sendMessage(t.id, { type: "recheck" }).catch(() => {});
});
async function fileState(meta, fmt) {
  const f = meta.files[fmt || meta.last];
  if (!f) return "none";
  if (f.place === "folder") { const r = await offscreen({ op: "exists", name: f.name }); return !r.ok ? "unknown" : r.exists ? "ok" : "missing"; }
  const look = async () => (await chrome.downloads.search({ id: f.dlId }))[0];
  let d = await look();  // the first look asks Chrome to check the disk
  if (d && d.exists) { await sleep(600); d = await look(); }
  return !d ? "unknown" : d.exists ? "ok" : "missing";
}
