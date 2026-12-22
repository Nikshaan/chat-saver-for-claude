const S = globalThis.CCS, DB = globalThis.CCSDB, $ = id => document.getElementById(id);
const put = o => chrome.storage.local.set(o);
for (const [k, v] of Object.entries(S.FORMATS)) if (k !== "pdf") $("autoFormat").add(new Option(v, k));

async function draw() {
  const s = await chrome.storage.local.get(S.DEFAULTS);
  for (const k of ["autoSave", "frontMatter", "timestamps", "includeThinking", "showDot", "showUsage", "keepCopies"]) $(k).checked = s[k];
  for (const k of ["autoScope", "autoMode", "autoFormat", "minMessages", "subfolder", "nameTemplate"]) $(k).value = s[k];
  const unit = s.autoEvery % 60 ? 1 : 60;
  $("unit").value = unit;
  $("every").value = s.autoEvery / unit;
  $("everyRow").hidden = s.autoMode !== "interval";
  $("example").textContent = S.fileBase("How to fix my bike chain", new Date(), s) + ".md";
  $("inDownloads").checked = !s.useFolder;
  $("inFolder").checked = s.useFolder;
  $("subfolder").disabled = s.useFolder;
  $("subfolder").closest(".row").classList.toggle("off", s.useFolder);
  const h = await DB.folder(), ok = h && (await h.queryPermission({ mode: "readwrite" })) === "granted";
  $("folderInfo").textContent = !h ? "Not chosen yet" : ok || !s.useFolder ? h.name : `${h.name} (Chrome needs your OK again)`;
  $("allow").hidden = !h || ok || !s.useFolder;
  $("choose").textContent = h ? "Change…" : "Choose…";
}
for (const k of ["autoSave", "frontMatter", "timestamps", "includeThinking", "showDot", "showUsage"]) $(k).onchange = () => put({ [k]: $(k).checked });
for (const k of ["autoScope", "autoMode", "autoFormat"]) $(k).onchange = () => put({ [k]: $(k).value }).then(draw);
for (const k of ["subfolder", "nameTemplate"]) $(k).onchange = () => put({ [k]: $(k).value.trim() || S.DEFAULTS[k] }).then(draw);
$("minMessages").onchange = () => put({ minMessages: Math.min(50, Math.max(1, Math.round(+$("minMessages").value) || 2)) }).then(draw);
const saveEvery = () => put({ autoEvery: Math.max(10, Math.round((+$("every").value || 5) * +$("unit").value)) }).then(draw);
$("every").onchange = saveEvery;
$("unit").onchange = saveEvery;
$("keepCopies").onchange = async () => {
  if (!$("keepCopies").checked) {
    if (!confirm("Delete the copies kept inside the extension? Your saved files stay.")) { $("keepCopies").checked = true; return; }
    for (const m of await DB.metas()) await DB.dropBody(m.id);
  }
  put({ keepCopies: $("keepCopies").checked });
};
async function choose() {
  try {
    if (!window.showDirectoryPicker) throw new Error("This browser doesn't let extensions pick a folder.");
    await DB.setFolder(await showDirectoryPicker({ id: "claude-chats", mode: "readwrite", startIn: "documents" }));
    await put({ useFolder: true });
  } catch (e) { if (e.name !== "AbortError") alert(e.message); }
  draw();
}
$("choose").onclick = choose;
$("inFolder").onchange = async () => { if (await DB.folder()) { await put({ useFolder: true }); draw(); } else choose(); };
$("inDownloads").onchange = () => put({ useFolder: false }).then(draw);
$("allow").onclick = async () => { const h = await DB.folder(); await h.requestPermission({ mode: "readwrite" }); draw(); };
$("resetDot").onclick = () => put({ dotPos: null });
$("keys").onclick = () => chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
draw();
