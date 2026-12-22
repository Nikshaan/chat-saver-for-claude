const S = globalThis.CCS, $ = id => document.getElementById(id);
const BOOL = ["autoSave", "saveRegular", "autoHtml", "showDot", "frontMatter", "timestamps", "includeThinking"];
const TEXT = ["nameTemplate", "subfolder"];
let flashTimer = 0;
const flash = () => { $("saved").textContent = "Saved."; clearTimeout(flashTimer); flashTimer = setTimeout(() => { $("saved").textContent = ""; }, 1200); };
const preview = () => { $("namePreview").textContent = S.fileBase({ title: "How to fix my bike chain" }, { nameTemplate: $("nameTemplate").value || S.DEFAULTS.nameTemplate }, new Date()) + ".md"; };

async function showFolder() {
  const { useFolder } = await chrome.storage.local.get({ useFolder: false });
  const h = useFolder ? await FolderStore.get() : null;
  if (!h) {
    $("folderState").textContent = `Saving to Downloads/${$("subfolder").value || S.DEFAULTS.subfolder}/`;
    $("reallow").hidden = $("useDownloads").hidden = true;
    return;
  }
  const perm = await h.queryPermission({ mode: "readwrite" });
  $("folderState").textContent = `Saving to folder "${h.name}" · ${perm === "granted" ? "allowed" : "needs re-allowing"}`;
  $("reallow").hidden = perm === "granted";
  $("useDownloads").hidden = false;
}

chrome.storage.local.get(S.DEFAULTS).then(s => {
  for (const k of BOOL) { $(k).checked = !!s[k]; $(k).onchange = () => chrome.storage.local.set({ [k]: $(k).checked }).then(flash); }
  for (const k of TEXT) { $(k).value = s[k]; $(k).onchange = () => chrome.storage.local.set({ [k]: $(k).value.trim() || S.DEFAULTS[k] }).then(() => { flash(); showFolder(); }); }
  preview();
  showFolder();
});
$("nameTemplate").oninput = preview;
$("choose").onclick = async () => {
  try {
    const h = await showDirectoryPicker({ mode: "readwrite" });
    await FolderStore.put(h);
    await chrome.storage.local.set({ useFolder: true });
    flash();
  } catch (e) { if (e.name !== "AbortError") alert(e.message); }
  showFolder();
};
$("reallow").onclick = async () => { const h = await FolderStore.get(); if (h) await h.requestPermission({ mode: "readwrite" }); showFolder(); };
$("useDownloads").onclick = async () => { await FolderStore.put(null); await chrome.storage.local.set({ useFolder: false }); flash(); showFolder(); };
$("shortcuts").onclick = () => chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
