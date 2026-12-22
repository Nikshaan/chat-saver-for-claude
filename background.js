// Writes files (to your chosen folder or Downloads), keeps the toolbar badge, handles the shortcut and right-click menu.
const DEFAULT_SUB = "Claude chats";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => chrome.contextMenus.create({
    id: "save-selection", title: "Save selection as Markdown", contexts: ["selection"], documentUrlPatterns: ["https://claude.ai/*"] }));
});

async function toTab(tabId, msg) {
  try { return await chrome.tabs.sendMessage(tabId, msg); }
  catch {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["shared.js", "content.js"] });
    await new Promise(r => setTimeout(r, 400));
    return chrome.tabs.sendMessage(tabId, msg);
  }
}
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "save-selection" && tab) toTab(tab.id, { type: "saveSelection" }).catch(() => {});
});
chrome.commands.onCommand.addListener(async cmd => {
  if (cmd !== "save-chat") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab && /^https:\/\/claude\.ai\//.test(tab.url || "")) toTab(tab.id, { type: "save" }).catch(() => {});
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.target === "offscreen") return;
  if (msg.type === "saveFiles") {
    saveFiles(msg.files, !!msg.keepInList).then(reply, e => reply({ ok: false, error: String((e && e.message) || e) }));
    return true;
  }
  if (msg.type === "badge" && sender.tab) { setBadge(sender.tab.id, msg.state, msg.count); return; }
  if (msg.type === "openExport") {
    chrome.storage.session.set({ exportJob: { format: msg.format, doc: msg.doc, base: msg.base, settings: msg.settings } })
      .then(() => chrome.tabs.create({ url: "export.html" }))
      .then(() => reply({ ok: true, where: "a new tab" }), e => reply({ ok: false, error: String(e) }));
    return true;
  }
  if (msg.type === "lastFile") { chrome.storage.session.get({ lastId: null }).then(reply); return true; }
});

function setBadge(tabId, state, count) {
  const text = state === "error" ? "!" : state === "unsaved" ? "•" : state === "saved" && count ? String(Math.min(count, 999)) : "";
  const color = state === "error" ? "#c0392b" : state === "unsaved" ? "#c9952b" : "#3f8f5f";
  chrome.action.setBadgeText({ tabId, text }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ tabId, color }).catch(() => {});
}

async function saveFiles(files, keepInList) {
  const s = await chrome.storage.local.get({ useFolder: false, subfolder: DEFAULT_SUB });
  if (s.useFolder) {
    try {
      await ensureOffscreen();
      const r = await chrome.runtime.sendMessage({ target: "offscreen", type: "write", files });
      if (r && r.ok) return r;
      const note = r && r.error === "permission" ? "Your folder needs re-allowing in Settings; saved to Downloads instead" : "Couldn't write to your folder; saved to Downloads instead";
      return { ...(await toDownloads(files, s.subfolder, keepInList)), note };
    } catch (e) {
      return { ...(await toDownloads(files, s.subfolder, keepInList)), note: "Folder write failed; saved to Downloads instead" };
    }
  }
  return toDownloads(files, s.subfolder, keepInList);
}

async function ensureOffscreen() {
  const existing = chrome.runtime.getContexts ? await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"] }) : [];
  if (existing.length) return;
  await chrome.offscreen.createDocument({ url: "offscreen.html", reasons: ["BLOBS"], justification: "Write saved chats to the folder you chose" })
    .catch(e => { if (!/single offscreen/i.test(String(e))) throw e; });
}

function dataUrl(f) {
  if (f.base64) return `data:${f.mime};base64,${f.base64}`;
  const bytes = new TextEncoder().encode(f.text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${f.mime};charset=utf-8;base64,${btoa(bin)}`;
}
function waitDone(id) {
  return new Promise(resolve => {
    const timer = setTimeout(done, 20000);
    function on(d) { if (d.id === id && d.state && d.state.current !== "in_progress") done(); }
    function done() { clearTimeout(timer); chrome.downloads.onChanged.removeListener(on); resolve(); }
    chrome.downloads.onChanged.addListener(on);
  });
}
async function toDownloads(files, sub, keepInList) {
  const folder = String(sub || "").replace(/[\\:*?"<>|]+/g, " ").replace(/^\/+|\/+$/g, "").trim();
  const quiet = typeof chrome.downloads.setUiOptions === "function" && !keepInList;
  if (quiet) await chrome.downloads.setUiOptions({ enabled: false }).catch(() => {});
  try {
    const { lastId } = await chrome.storage.session.get({ lastId: null });
    let newLast = null;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const id = await chrome.downloads.download({ url: dataUrl(f), filename: folder ? `${folder}/${f.name}` : f.name, conflictAction: "overwrite", saveAs: false });
      await waitDone(id);
      if (i === 0) newLast = id;
      else if (!keepInList) await chrome.downloads.erase({ id }).catch(() => {});  // removes the list entry only
    }
    if (lastId && lastId !== newLast && !keepInList) await chrome.downloads.erase({ id: lastId }).catch(() => {});
    if (newLast !== null) await chrome.storage.session.set({ lastId: newLast });
    return { ok: true, where: `Downloads/${folder ? folder + "/" : ""}` };
  } finally {
    if (quiet) chrome.downloads.setUiOptions({ enabled: true }).catch(() => {});
  }
}
