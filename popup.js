const S = globalThis.CCS, DB = globalThis.CCSDB, $ = id => document.getElementById(id);
let tabId = null, lastNote = "";
const ask = msg => S.tab(tabId, msg);
const say = t => { $("msg").textContent = t || ""; $("msg").hidden = !t; };

async function show(s) {
  const heads = { saved: `Saved at ${s.lastSaved}`, unsaved: s.auto ? "Waiting to save" : "Not saved yet", missing: "File deleted from disk", error: "Couldn't save", none: "No messages yet" };
  $("lamp").dataset.s = s.state;
  $("head").textContent = heads[s.state];
  $("sub").textContent = s.state === "error" ? s.error : s.state === "missing" ? "Save again to bring it back."
    : [s.incognito ? "Incognito chat" : "Regular chat", s.count ? `${s.count} messages` : "", s.tokens > 200 ? `about ${s.tokens < 1000 ? s.tokens : Math.round(s.tokens / 1000) + "k"} tokens` : "", s.name ? `${s.where}/${s.name}` : ""].filter(Boolean).join(" · ");
  if (s.note) { lastNote = s.note; say(s.note); } else if (lastNote) { lastNote = ""; say(""); }
  $("pause").hidden = !(s.auto || s.paused);
  $("pause").textContent = s.paused ? "Resume auto-save for this chat" : "Pause for this chat";
  const meta = s.chatId ? await DB.meta(s.chatId) : null, f = meta && meta.files[s.format];
  const inDownloads = !!(f && f.dlId) && s.state !== "missing";
  $("open").hidden = $("show").hidden = !inDownloads;
  $("open").onclick = e => { e.preventDefault(); Promise.resolve(chrome.downloads.open(f.dlId)).catch(err => say(err.message)); };
  $("show").onclick = e => { e.preventDefault(); chrome.downloads.show(f.dlId); };
}
async function showAuto() {
  const s = await chrome.storage.local.get(S.DEFAULTS);
  $("autoSave").checked = s.autoSave;
  $("autoName").textContent = s.autoScope === "all" ? "Auto-save all chats" : "Auto-save incognito chats";
  $("autoInfo").textContent = s.autoSave ? S.autoSummary(s) : "Off";
  return s;
}
$("autoSave").onchange = async () => { await chrome.storage.local.set({ autoSave: $("autoSave").checked }); await showAuto(); if (tabId) setTimeout(() => ask({ type: "status" }).then(show), 150); };
$("pause").onclick = async () => show(await ask({ type: "pause" }));
$("settings").onclick = e => { e.preventDefault(); chrome.runtime.openOptionsPage(); };
$("library").onclick = e => { e.preventDefault(); chrome.tabs.create({ url: "library.html" }); };

for (const [fmt, label] of Object.entries(S.FORMATS)) {
  const b = document.createElement("button");
  b.className = "key" + (fmt === "md" ? " main" : "");
  b.textContent = label;
  b.onclick = async () => {
    const all = [...document.querySelectorAll("#saveBox button")];
    all.forEach(x => { x.disabled = true; });
    say(`Saving as ${label}…`);
    try {
      const r = await ask({ type: "saveAs", format: fmt });
      if (r.status) await show(r.status);
      say(!r.ok ? r.error : fmt === "pdf" ? "Opened the print view." : `Saved ${r.name}${r.note ? ". " + r.note : ""}`);
    } catch (e) { say(e.message); }
    all.forEach(x => { x.disabled = false; });
  };
  $("formats").appendChild(b);
}
$("prompts").onclick = async () => { try { await ask({ type: "prompts" }); window.close(); } catch (e) { say(e.message); } };
$("fork").onclick = async () => { try { const r = await ask({ type: "fork" }); if (!r.ok) say(r.error); } catch (e) { say(e.message); } };
$("copy").onclick = async () => {
  try {
    const r = await ask({ type: "markdown" });
    if (!r.ok) return say(r.error);
    await navigator.clipboard.writeText(r.text);
    say("Copied.");
  } catch (e) { say(e.message); }
};

(async () => {
  const s = await showAuto();
  const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!t || !/^https:\/\/claude\.ai\//.test(t.url || "")) {
    $("head").textContent = "Open a Claude chat";
    $("sub").textContent = "Then you can save it from here.";
    $("saveBox").hidden = true;
    return;
  }
  tabId = t.id;
  try { await show(await ask({ type: "status" })); } catch (e) { $("head").textContent = "Couldn't read this page"; $("sub").textContent = e.message; }
  setInterval(() => ask({ type: "status" }).then(show).catch(() => {}), 2000);
  if (!s.showUsage) return;
  const u = await ask({ type: "usage" }).catch(() => null);
  if (!u || !u.ok || !u.items.length) return;
  for (const i of u.items) {
    const row = document.createElement("div"), m = document.createElement("div"), bar = document.createElement("i");
    row.className = "small"; m.className = "meter";
    row.textContent = `${i.label}: ${i.pct}% used${i.resets ? ", resets " + new Date(i.resets).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" }) : ""}`;
    bar.style.width = Math.min(100, i.pct) + "%";
    m.appendChild(bar);
    $("usage").append(row, m);
  }
  $("usage").hidden = false;
})();