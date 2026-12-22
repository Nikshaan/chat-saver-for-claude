const S = globalThis.CCS, DB = globalThis.CCSDB, $ = id => document.getElementById(id);
const put = o => chrome.storage.local.set(o);
const SWITCHES = ["autoSave", "frontMatter", "timestamps", "includeThinking", "showDot", "showUsage"], CHOICES = ["autoScope", "autoMode", "autoFormat"], TEXTS = ["subfolder", "nameTemplate"];
const pick = (name, value) => { for (const r of document.getElementsByName(name)) r.checked = r.value === value; };
for (const [k, v] of Object.entries(S.FORMATS)) {
  if (k === "pdf") continue;  // needs a print window, so it can't run by itself
  const label = document.createElement("label");
  label.append(Object.assign(document.createElement("input"), { type: "radio", name: "autoFormat", value: k }), Object.assign(document.createElement("span"), { textContent: v }));
  $("autoFormat").append(label);
}

async function draw() {
  const s = await chrome.storage.local.get(S.DEFAULTS);
  for (const k of [...SWITCHES, "keepCopies"]) $(k).checked = s[k];
  for (const k of CHOICES) pick(k, s[k]);
  for (const k of [...TEXTS, "minMessages"]) $(k).value = s[k];
  const unit = s.autoEvery % 60 ? 1 : 60;
  $("unit").value = unit;
  $("every").value = s.autoEvery / unit;
  $("everyRow").hidden = s.autoMode !== "interval";
  $("example").textContent = `${S.fileBase("How to fix my bike chain", new Date(), s)}.${s.autoFormat}`;
  pick("place", s.useFolder ? "folder" : "downloads");
  $("inDownloads").hidden = s.useFolder;
  $("inFolder").hidden = !s.useFolder;
  const h = await DB.folder(), ok = h && (await h.queryPermission({ mode: "readwrite" })) === "granted";
  $("folderInfo").textContent = !h ? "No folder chosen yet" : ok ? h.name : `${h.name} (Chrome needs your OK again)`;
  $("allow").hidden = !h || ok;
}
for (const k of SWITCHES) $(k).onchange = () => put({ [k]: $(k).checked });
for (const k of CHOICES) $(k).onchange = e => put({ [k]: e.target.value }).then(draw);
for (const k of TEXTS) $(k).onchange = () => put({ [k]: $(k).value.trim() || S.DEFAULTS[k] }).then(draw);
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

// ---------- folder
async function choose() {
  try {
    if (!window.showDirectoryPicker) throw new Error("This browser doesn't let extensions pick a folder.");
    await DB.setFolder(await showDirectoryPicker({ id: "claude-chats", mode: "readwrite", startIn: "documents" }));
    await put({ useFolder: true });
  } catch (e) { if (e.name !== "AbortError") alert(e.message); }
  draw();
}
$("choose").onclick = choose;
$("place").onchange = async e => {
  const own = e.target.value === "folder";
  if (own && !(await DB.folder())) { choose(); return; }
  await put({ useFolder: own });
  draw();
};
$("allow").onclick = async () => { const h = await DB.folder(); await h.requestPermission({ mode: "readwrite" }); draw(); };

// ---------- the dot and shortcuts
$("resetDot").onclick = () => put({ dotPos: null });
$("keys").onclick = () => chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
chrome.commands.getAll().then(all => { for (const c of all) { const k = $("key-" + c.name); if (k) k.textContent = c.shortcut || "Not set"; } });
draw();
