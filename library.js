const S = globalThis.CCS, DB = globalThis.CCSDB, $ = id => document.getElementById(id);
let mode = "saved", rows = [], picked = new Set(), texts = null, tabId = null, busy = false;
for (const [k, v] of Object.entries(S.FORMATS)) if (k !== "pdf") $("fmt").add(new Option(v, k));
const say = t => { $("msg").textContent = t; };

async function loadSaved() {
  rows = (await DB.metas()).sort((a, b) => b.updated.localeCompare(a.updated))
    .map(m => ({ id: m.id, title: m.title, sub: `${S.when(m.updated)} · ${m.count} messages${m.incognito ? " · incognito" : ""}`, meta: m }));
  say(rows.length ? `${rows.length} chats` : "Nothing saved yet.");
}
async function loadClaude() {
  rows = [];
  const [t] = await chrome.tabs.query({ url: "https://claude.ai/*" });
  if (!t) return say("Open claude.ai in another tab, then come back and press On Claude again.");
  tabId = t.id;
  const metas = new Map((await DB.metas()).filter(m => m.convId).map(m => [m.convId, m])), seen = new Set();
  for (let offset = 0; mode === "claude" && offset < 10000; offset += 50) {
    say(`Loading your chats… ${rows.length}`);
    const r = await S.tab(tabId, { type: "listChats", offset });
    if (!r.ok) return say(`Couldn't load the list: ${r.error}`);
    const fresh = r.items.filter(c => !seen.has(c.id));
    if (!fresh.length) break;
    for (const c of fresh) {
      seen.add(c.id);
      const m = metas.get(c.id);
      rows.push({ id: c.id, title: c.title, meta: m, updated: c.updated, sub: `${S.when(c.updated)} · ${!m ? "not saved" : m.remoteUpdated === c.updated ? "saved" : "changed since last save"}` });
    }
    draw();
    if (r.items.length < 50) break;
  }
  say(`${rows.length} chats`);
}
function visible() {
  const q = $("q").value.trim().toLowerCase();
  return rows.filter(r => !q || r.title.toLowerCase().includes(q) || (mode === "saved" && texts && (texts.get(r.id) || "").includes(q)));
}
function draw() {
  $("list").replaceChildren(...visible().map(r => {
    const l = document.createElement("label"), c = document.createElement("input"), d = document.createElement("div"), a = document.createElement("span"), b = document.createElement("span");
    l.className = "item"; c.type = "checkbox"; c.checked = picked.has(r.id); a.textContent = r.title; b.textContent = r.sub; b.className = "small soft";
    c.onchange = () => { if (c.checked) picked.add(r.id); else picked.delete(r.id); };
    d.append(a, b); l.append(c, d);
    return l;
  }));
}
async function open(next) {
  if (busy) return;
  mode = next; picked.clear();
  $("tabSaved").setAttribute("aria-pressed", next === "saved");
  $("tabClaude").setAttribute("aria-pressed", next === "claude");
  $("remove").hidden = next !== "saved";
  try { await (next === "saved" ? loadSaved() : loadClaude()); } catch (e) { say(e.message); }
  draw();
}
$("tabSaved").onclick = () => open("saved");
$("tabClaude").onclick = () => open("claude");
$("q").oninput = async () => {
  if (mode === "saved" && !texts) texts = new Map((await DB.bodies()).map(b => [b.id, b.messages.map(m => m.md).join("\n").toLowerCase()]));
  draw();
};
$("all").onclick = () => { const v = visible(), on = v.some(r => !picked.has(r.id)); v.forEach(r => (on ? picked.add(r.id) : picked.delete(r.id))); draw(); };
$("remove").onclick = async () => {
  if (busy || !picked.size || !confirm(`Remove ${picked.size} chats from this list? Your saved files stay.`)) return;
  for (const id of picked) await DB.remove(id);
  texts = null;
  open("saved");
};
$("export").onclick = async () => {
  if (busy) return;
  const todo = rows.filter(r => picked.has(r.id)), format = $("fmt").value;
  if (!todo.length) return say("Select some chats first.");
  busy = true;
  let done = 0, same = 0, failed = 0, lastError = "";
  for (const r of todo) {
    say(`Exporting ${done + same + failed + 1} of ${todo.length}…`);
    try {
      let doc;
      if (mode === "saved") {
        const body = await DB.body(r.id);
        if (!body) throw new Error("no copy was kept for this chat");
        doc = { convId: r.meta.convId, incognito: r.meta.incognito, title: r.title, startedAt: r.meta.started, source: "copy", messages: body.messages };
      } else {
        if (r.meta && r.updated && r.meta.remoteUpdated === r.updated && r.meta.files[format] &&
          (await chrome.runtime.sendMessage({ type: "exists", chatId: r.meta.id, format })).state === "ok") { same++; continue; }
        const got = await S.tab(tabId, { type: "getChat", id: r.id });
        if (!got.ok) throw new Error(got.error);
        doc = { ...got.doc, title: got.doc.title || r.title, incognito: false, remoteUpdated: r.updated || got.doc.remoteUpdated };
        await new Promise(x => setTimeout(x, 400));
      }
      const res = await chrome.runtime.sendMessage({ type: "save", doc, chatId: r.meta && r.meta.id, format, manual: true });
      if (!res.ok) throw new Error(res.error);
      done++;
    } catch (e) { failed++; lastError = e.message; }
  }
  busy = false;
  await open(mode);
  say(`Exported ${done}.${same ? ` ${same} already up to date.` : ""}${failed ? ` ${failed} failed: ${lastError}` : ""}`);
};
open("saved");
