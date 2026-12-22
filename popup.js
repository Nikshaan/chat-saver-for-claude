const S = globalThis.CCS, $ = id => document.getElementById(id);

async function activeTab() { const [t] = await chrome.tabs.query({ active: true, currentWindow: true }); return t; }
async function ask(msg) {
  const t = await activeTab();
  if (!t || !/^https:\/\/claude\.ai\//.test(t.url || "")) throw new Error("Open a claude.ai chat to use this.");
  try { return await chrome.tabs.sendMessage(t.id, msg); }
  catch {  // tab was open before the extension was installed: attach without reloading
    await chrome.scripting.executeScript({ target: { tabId: t.id }, files: ["shared.js", "content.js"] });
    await new Promise(r => setTimeout(r, 400));
    return chrome.tabs.sendMessage(t.id, msg);
  }
}
function note(text) { $("note").textContent = text || ""; $("note").hidden = !text; }
function show(s) {
  if (!s) return;
  const st = s.count ? s.saveState : "none";
  $("dot").dataset.s = st;
  $("line1").textContent = st === "saved" ? `Saved ${s.lastSaved} · ${s.count} messages`
    : st === "unsaved" ? `Unsaved changes · ${s.count} messages`
    : st === "error" ? "Save failed" : "No messages yet";
  $("line2").textContent = [s.incognito ? "Incognito chat" : "Regular chat", s.method && (s.method === "page" ? "read from the page" : "Claude data"), s.where].filter(Boolean).join(" · ");
  note([s.error, s.note].filter(Boolean).join(" · "));
}
async function folderNote() {
  const { useFolder } = await chrome.storage.local.get({ useFolder: false });
  if (!useFolder) return;
  const h = await FolderStore.get();
  if (h && (await h.queryPermission({ mode: "readwrite" })) !== "granted") note(`Folder "${h.name}" needs re-allowing. Open Settings.`);
}

ask({ type: "status" }).then(show).then(folderNote).catch(e => { $("line1").textContent = e.message; });

$("save").onclick = async () => {
  $("save").disabled = true;
  try { const r = await ask({ type: "save" }); show(r.status); if (!r.ok) note(r.error); }
  catch (e) { note(e.message); }
  $("save").disabled = false;
};
$("export").onclick = async () => {
  $("export").disabled = true;
  try {
    const r = await ask({ type: "export", format: $("format").value });
    note(r && r.ok ? `Exported to ${r.where}${r.note ? " · " + r.note : ""}` : (r && r.error) || "Export failed");
  } catch (e) { note(e.message); }
  $("export").disabled = false;
};
$("openFile").onclick = async e => {
  e.preventDefault();
  const { lastId } = await chrome.runtime.sendMessage({ type: "lastFile" });
  if (!lastId) return note("No file saved to Downloads yet in this browser session. Files saved to your own folder open from your file manager.");
  try { await chrome.downloads.open(lastId); } catch (err) { note("Couldn't open the file: " + err.message); }
};
$("showFolder").onclick = async e => {
  e.preventDefault();
  const { lastId } = await chrome.runtime.sendMessage({ type: "lastFile" });
  if (lastId) chrome.downloads.show(lastId); else chrome.downloads.showDefaultFolder();
};
$("settings").onclick = e => { e.preventDefault(); chrome.runtime.openOptionsPage(); };
$("diag").onclick = async e => {
  e.preventDefault();
  const d = await ask({ type: "diagnostics" }).catch(err => ({ error: err.message }));
  d.settings = await chrome.storage.local.get(S.DEFAULTS);
  const h = d.settings.useFolder ? await FolderStore.get() : null;
  d.folder = h ? { name: h.name, permission: await h.queryPermission({ mode: "readwrite" }) } : "Downloads";
  await navigator.clipboard.writeText(JSON.stringify(d, null, 2));
  note("Diagnostics copied (no chat text included).");
};
