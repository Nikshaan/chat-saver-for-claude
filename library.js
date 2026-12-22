const S = globalThis.CCS, DB = globalThis.CCSDB, $ = id => document.getElementById(id);
const MODES = ["saved", "claude", "marks", "prompts"];
const tell = m => chrome.runtime.sendMessage(m);
const say = t => { $("msg").textContent = t; };
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const count = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
let mode = "", rows = [], picked = new Set(), texts = null, tabId = null, busy = false, turn = 0, editing = null;
for (const [k, v] of Object.entries(S.FORMATS)) $("fmt").add(new Option(v, k));

// Today shows the time, older days show the date.
function day(v) {
  const d = new Date(v);
  if (isNaN(d)) return "";
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
}

// ---------- loading
async function loadSaved() {
  const metas = (await DB.metas()).sort((a, b) => b.updated.localeCompare(a.updated));
  rows = metas.map(m => ({ id: m.id, title: m.title, meta: m, time: m.updated, href: `view.html?id=${m.id}`,
    sub: [count(m.count, "message"), m.incognito && "incognito", m.folder, ...(m.tags || []).map(t => "#" + t)].filter(Boolean).join(", ") }));
  const keep = $("filter").value, folders = [...new Set(metas.map(m => m.folder).filter(Boolean))].sort(), tags = [...new Set(metas.flatMap(m => m.tags || []))].sort();
  $("filter").replaceChildren(new Option("All chats", ""), new Option("Starred", "*"), new Option("Incognito", "i"), ...folders.map(f => new Option("Folder: " + f, "f:" + f)), ...tags.map(t => new Option("Tag: " + t, "t:" + t)));
  $("filter").value = keep;
  if ($("filter").selectedIndex < 0) $("filter").value = "";
  say(rows.length ? count(rows.length, "chat") : "Nothing saved yet.");
}
async function loadClaude(mine) {
  const [t] = await chrome.tabs.query({ url: "https://claude.ai/*" });
  if (!t) return say("Open claude.ai in another tab, then press On Claude again.");
  tabId = t.id;
  const metas = new Map((await DB.metas()).filter(m => m.convId).map(m => [m.convId, m])), seen = new Set();
  for (let offset = 0; offset < 10000; offset += 50) {
    say(`Loading your chats… ${rows.length}`);
    const r = await S.tab(tabId, { type: "listChats", offset });
    if (mine !== turn) return;
    if (!r.ok) return say(`Couldn't load the list: ${r.error}`);
    const fresh = r.items.filter(c => !seen.has(c.id));
    if (!fresh.length) break;
    for (const c of fresh) {
      seen.add(c.id);
      const m = metas.get(c.id);
      rows.push({ id: c.id, title: c.title, meta: m, updated: c.updated, time: c.updated, href: `https://claude.ai/chat/${c.id}`,
        sub: !m ? "Not saved" : m.remoteUpdated === c.updated ? "Saved" : "Changed since last save" });
    }
    draw();
    if (r.items.length < 50) break;
  }
  say(count(rows.length, "chat"));
}
async function loadMarks() {
  rows = (await DB.metas()).flatMap(m => (m.marks || []).map(k => ({ id: m.id + k.key, chatId: m.id, key: k.key, title: k.text, time: k.at,
    href: `view.html?id=${m.id}&k=${encodeURIComponent(k.key)}`, sub: `${k.who === "user" ? "You" : "Claude"}, in ${m.title}` }))).sort((a, b) => b.time.localeCompare(a.time));
  say(rows.length ? count(rows.length, "bookmark") : "Right-click a message on Claude to bookmark it.");
}
async function loadPrompts() {
  const { prompts } = await chrome.storage.local.get({ prompts: [] });
  rows = prompts.map(p => ({ id: p.id, title: p.title, sub: p.text.slice(0, 160), prompt: p }));
  say(rows.length ? `${count(rows.length, "prompt")}. Open them on Claude from the popup or with the shortcut.` : "Add your first prompt below.");
}

// ---------- showing
function visible() {
  const q = $("q").value.trim().toLowerCase(), f = mode === "saved" ? $("filter").value : "";
  return rows.filter(r => {
    if (f === "*" && !r.meta.star) return false;
    if (f === "i" && !r.meta.incognito) return false;
    if (f.startsWith("f:") && r.meta.folder !== f.slice(2)) return false;
    if (f.startsWith("t:") && !(r.meta.tags || []).includes(f.slice(2))) return false;
    return !q || `${r.title} ${r.sub} ${S.when(r.time)}`.toLowerCase().includes(q) || (mode === "saved" && texts && (texts.get(r.id) || "").includes(q));
  });
}
function bar() {
  $("acts").hidden = !picked.size;
  $("n").textContent = `${picked.size} selected`;
}
function rowOf(r) {
  const item = el("div", { className: "item" });
  if (mode === "saved" || mode === "claude") {
    const c = el("input", { type: "checkbox", checked: picked.has(r.id), ariaLabel: `Select ${r.title}` });
    c.onchange = () => { if (c.checked) picked.add(r.id); else picked.delete(r.id); bar(); };
    item.append(c);
  }
  if (mode === "saved") item.append(el("button", { className: "star", textContent: r.meta.star ? "★" : "☆", ariaLabel: `Star ${r.title}`, ariaPressed: String(!!r.meta.star),
    onclick: async () => { await tell({ type: "edit", id: r.id, patch: { star: !r.meta.star } }); refresh(); } }));
  const title = r.href ? el("a", { href: r.href, target: mode === "claude" ? "_blank" : "", textContent: r.title }) : el("b", { textContent: r.title });
  item.append(el("div", { className: "t" }, title, el("small", { textContent: r.sub })));
  if (r.time) item.append(el("small", { textContent: day(r.time), title: S.when(r.time) }));
  if (mode === "marks") item.append(el("button", { className: "key s", textContent: "Remove", onclick: async () => { await tell({ type: "mark", chatId: r.chatId, key: r.key }); refresh(); } }));
  if (mode === "prompts") item.append(
    el("button", { className: "key s", textContent: "Edit", onclick: () => editPrompt(r.prompt) }),
    el("button", { className: "key s", textContent: "Delete", onclick: async () => { if (confirm(`Delete “${r.title}”?`)) { await changePrompts(l => l.filter(p => p.id !== r.id)); refresh(); } } }));
  return item;
}
function draw() {
  const found = visible();
  $("list").replaceChildren(...found.map(rowOf));
  if (rows.length && !found.length) $("list").append(el("p", { textContent: "Nothing matches. Try another word." }));
  bar();
}
async function refresh() {
  const mine = ++turn;
  rows = [];
  try { await { saved: loadSaved, claude: () => loadClaude(mine), marks: loadMarks, prompts: loadPrompts }[mode](); } catch (e) { say(e.message); }
  if (mine === turn) draw();
}
function show(next) {
  if (busy) return;
  if (next !== mode) $("q").value = "";
  mode = next;
  picked.clear();
  const prompts = mode === "prompts";
  document.title = $("title").textContent = prompts ? "Prompts" : "Library";
  $(prompts ? "navPrompts" : "navLibrary").setAttribute("aria-current", "page");
  $(prompts ? "navLibrary" : "navPrompts").removeAttribute("aria-current");
  document.querySelectorAll("[data-mode]").forEach(b => b.setAttribute("aria-pressed", b.dataset.mode === mode));
  $("sources").hidden = prompts;
  $("form").hidden = !prompts;
  $("all").hidden = !["saved", "claude"].includes(mode);
  $("filter").hidden = $("folder").hidden = $("tags").hidden = $("remove").hidden = mode !== "saved";
  $("list").replaceChildren();
  return refresh();
}
const wanted = () => { const m = location.hash.slice(1); return MODES.includes(m) ? m : "saved"; };
const keepAddress = m => history.replaceState(null, "", "#" + m);
document.querySelectorAll("[data-mode]").forEach(b => { b.onclick = () => { if (!busy) { keepAddress(b.dataset.mode); show(b.dataset.mode); } }; });
addEventListener("hashchange", () => { if (busy) keepAddress(mode); else show(wanted()); });
$("filter").onchange = draw;
$("q").oninput = async () => {
  if (mode === "saved" && !texts) texts = new Map((await DB.bodies()).map(b => [b.id, b.messages.map(m => m.md).join("\n").toLowerCase()]));
  draw();
};
$("all").onclick = () => { const v = visible(), on = v.some(r => !picked.has(r.id)); v.forEach(r => (on ? picked.add(r.id) : picked.delete(r.id))); draw(); };

// ---------- organising
async function editPicked(patch) { for (const id of picked) await tell({ type: "edit", id, patch }); await refresh(); }
const firstPicked = () => rows.find(r => picked.has(r.id));
$("folder").onclick = async () => {
  const first = firstPicked();
  if (busy || !first) return;
  const name = prompt("Folder name. Leave empty to take the chats out of their folder.", first.meta.folder || "");
  if (name !== null) await editPicked({ folder: name.trim() });
};
$("tags").onclick = async () => {
  const first = firstPicked();
  if (busy || !first) return;
  const t = prompt("Tags, separated by commas. These replace the current tags.", (first.meta.tags || []).join(", "));
  if (t !== null) await editPicked({ tags: [...new Set(t.split(",").map(x => x.trim().replace(/^#/, "")).filter(Boolean))] });
};
$("remove").onclick = async () => {
  if (busy || !confirm(`Remove ${count(picked.size, "chat")} from the library, with bookmarks and tags? Your saved files stay.`)) return;
  for (const id of picked) await DB.remove(id);
  texts = null;
  show("saved");
};

// ---------- prompts
async function changePrompts(fn) { const { prompts } = await chrome.storage.local.get({ prompts: [] }); await chrome.storage.local.set({ prompts: fn(prompts) }); }
function promptForm(heading, button) { $("formTitle").textContent = heading; $("pSave").textContent = button; }
function editPrompt(p) {
  editing = p.id;
  $("pTitle").value = p.title;
  $("pText").value = p.text;
  promptForm("Edit prompt", "Save changes");
  $("pTitle").focus();
}
$("form").onsubmit = async e => {
  e.preventDefault();
  const p = { id: editing || crypto.randomUUID(), title: $("pTitle").value.trim(), text: $("pText").value.trim() };
  await changePrompts(l => (l.some(x => x.id === p.id) ? l.map(x => (x.id === p.id ? p : x)) : [p, ...l]));
  editing = null;
  $("form").reset();
  promptForm("New prompt", "Add prompt");
  refresh();
};

// ---------- exporting
$("export").onclick = async () => {
  if (busy) return;
  const todo = rows.filter(r => picked.has(r.id)), format = $("fmt").value;
  if (!todo.length) return;
  if (format === "pdf" && todo.length > 1 && !confirm(`This opens ${todo.length} print views, one for each chat. Continue?`)) return;
  busy = true;
  let done = 0, same = 0, failed = 0, lastError = "", note = "";
  for (const r of todo) {
    say(`Exporting ${done + same + failed + 1} of ${todo.length}…`);
    try {
      let doc;
      if (mode === "saved") {
        const body = await DB.body(r.id);
        if (!body) throw new Error("no copy was kept for this chat");
        doc = { convId: r.meta.convId, incognito: r.meta.incognito, title: r.title, startedAt: r.meta.started, source: "copy", messages: body.messages };
      } else {
        if (r.meta && r.updated && r.meta.remoteUpdated === r.updated && r.meta.files[format] && (await tell({ type: "exists", chatId: r.meta.id, format })).state === "ok") { same++; continue; }
        const got = await S.tab(tabId, { type: "getChat", id: r.id });
        if (!got.ok) throw new Error(got.error);
        doc = { ...got.doc, title: got.doc.title || r.title, incognito: false, remoteUpdated: r.updated || got.doc.remoteUpdated };
        await new Promise(x => setTimeout(x, 400));
      }
      const res = await tell({ type: "save", doc, chatId: r.meta && r.meta.id, format, manual: true });
      if (!res.ok) throw new Error(res.error);
      if (res.note) note = res.note;
      done++;
    } catch (e) { failed++; lastError = e.message; }
  }
  busy = false;
  await show(mode);
  say(`Exported ${done}.${same ? ` ${same} already up to date.` : ""}${failed ? ` ${failed} failed: ${lastError}` : ""}${note ? ` ${note}` : ""}`);
};
show(wanted());
