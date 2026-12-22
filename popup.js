const S = globalThis.CCS, DB = globalThis.CCSDB, $ = id => document.getElementById(id);
let tabId = null, lastNote = "";
const ask = msg => S.tab(tabId, msg);
const say = t => { $("msg").textContent = t || ""; };

// ---------- the display
function display(state, head, sub, turning = false) {
  $("screen").dataset.s = state;
  $("screen").classList.toggle("turning", turning);
  $("head").textContent = head;
  $("sub").textContent = sub || "";
}
async function show(s) {
  const heads = { saved: `Saved ${s.lastSaved}`, unsaved: s.auto ? "Waiting to save" : "Not saved yet", missing: "File deleted", error: "Couldn't save", none: "No messages yet" };
  const info = [s.incognito ? "Incognito chat" : "Regular chat", s.count ? `${s.count} message${s.count === 1 ? "" : "s"}` : "",
    s.tokens > 200 ? `about ${s.tokens < 1000 ? s.tokens : Math.round(s.tokens / 1000) + "k"} tokens` : ""].filter(Boolean).join(", ");
  if (s.paused && s.state === "unsaved") display("paused", "Paused", "Auto-save is off for this chat.");
  else display(s.state, heads[s.state], { error: s.error, missing: "Press Save to bring it back." }[s.state] || info, s.auto && s.state === "unsaved");
  $("file").textContent = s.name ? `${s.where}/${s.name}` : "";
  if (s.note) { lastNote = s.note; say(s.note); } else if (lastNote) { lastNote = ""; say(""); }
  $("pause").hidden = !(s.auto || s.paused);
  $("pause").textContent = s.paused ? "Resume" : "Pause";
  $("pause").title = s.paused ? "Resume auto-save for this chat" : "Pause auto-save for this chat";
  const meta = s.chatId ? await DB.meta(s.chatId) : null, f = meta && meta.files[s.format];
  $("links").hidden = !(f && f.dlId) || s.state === "missing";
  $("open").onclick = () => Promise.resolve(chrome.downloads.open(f.dlId)).catch(e => say(e.message));
  $("show").onclick = () => chrome.downloads.show(f.dlId);
}

// ---------- keys for this chat
async function run(note, msg, done) {
  const keys = [...$("chat").querySelectorAll("button")], at = document.activeElement;
  keys.forEach(b => { b.disabled = true; });
  say(note);
  try {
    const r = await ask(msg);
    if (r.status) await show(r.status);
    say(r.ok ? await done(r) : r.error);
  } catch (e) { say(e.message); }
  keys.forEach(b => { b.disabled = false; });
  at.focus();
}
const saved = r => `Saved ${r.name}${r.note ? ". " + r.note : ""}`;
const drawer = open => { $("formats").hidden = !open; $("export").setAttribute("aria-expanded", open); };
$("save").onclick = () => run("Saving…", { type: "saveAs" }, saved);
$("export").onclick = () => drawer($("formats").hidden);
$("copy").onclick = () => run("", { type: "markdown" }, async r => { await navigator.clipboard.writeText(r.text); return "Copied."; });
$("fork").onclick = () => run("Opening a new chat…", { type: "fork" }, () => "");
for (const [format, label] of Object.entries(S.FORMATS)) {
  const b = Object.assign(document.createElement("button"), { className: "key", textContent: label });
  b.onclick = () => {
    drawer(false);
    $("export").focus();
    run(`Exporting as ${label}…`, { type: "saveAs", format }, r => (format === "pdf" ? "Opened the print view." : saved(r)));
  };
  $("formats").append(b);
}

// ---------- auto-save and pages
async function showAuto() {
  const s = await chrome.storage.local.get(S.DEFAULTS);
  $("autoSave").checked = s.autoSave;
  $("autoName").textContent = s.autoScope === "all" ? "Auto-save all chats" : "Auto-save incognito";
  $("autoInfo").textContent = s.autoSave ? S.autoSummary(s) : "Off";
  return s;
}
$("autoSave").onchange = async () => {
  await chrome.storage.local.set({ autoSave: $("autoSave").checked });
  await showAuto();
  if (tabId) setTimeout(() => ask({ type: "status" }).then(show).catch(() => {}), 150);
};
$("pause").onclick = () => ask({ type: "pause" }).then(show).catch(e => say(e.message));
$("library").onclick = () => chrome.tabs.create({ url: "library.html" });
$("settings").onclick = () => chrome.runtime.openOptionsPage();
$("prompts").onclick = async () => {  // on Claude: the picker; elsewhere: the page
  if (!tabId) { chrome.tabs.create({ url: "library.html#prompts" }); return; }
  try { await ask({ type: "prompts" }); window.close(); } catch (e) { say(e.message); }
};

// ---------- usage
function usageRow({ label, pct, resets }) {
  const make = (tag, className, ...kids) => { const e = document.createElement(tag); e.className = className; e.append(...kids); return e; };
  const lit = Math.round(Math.min(100, pct) * 24 / 100), when = resets ? new Date(resets).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" }) : "";
  $("usage").append(make("div", "meter-label", make("span", "", `${label}, ${pct}%`), make("small", "", when && `resets ${when}`)),
    make("div", "meter", ...Array.from({ length: 24 }, (_, n) => make("i", n < lit ? "on" : ""))));
}

(async () => {
  const s = await showAuto();
  const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!t || !/^https:\/\/claude\.ai\//.test(t.url || "")) {
    display("none", "Open a Claude chat", "Then you can save it from here.");
    $("chat").hidden = true;
    return;
  }
  tabId = t.id;
  try { await show(await ask({ type: "status" })); } catch (e) { display("error", "Couldn't read this page", e.message); }
  setInterval(() => ask({ type: "status" }).then(show).catch(() => {}), 2000);
  if (!s.showUsage) return;
  const u = await ask({ type: "usage" }).catch(() => null);
  if (!u || !u.ok || !u.items.length) return;
  u.items.forEach(usageRow);
  $("usage").hidden = false;
})();
