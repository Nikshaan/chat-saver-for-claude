chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg.target !== "offscreen" || msg.type !== "write") return;
  write(msg.files).then(reply, e => reply({ ok: false, error: String((e && e.message) || e) }));
  return true;
});
async function write(files) {
  const dir = await FolderStore.get();
  if (!dir) return { ok: false, error: "no folder" };
  if ((await dir.queryPermission({ mode: "readwrite" })) !== "granted") return { ok: false, error: "permission" };
  for (const f of files) {
    const handle = await dir.getFileHandle(f.name, { create: true });
    const out = await handle.createWritable();
    await out.write(f.base64 ? Uint8Array.from(atob(f.base64), c => c.charCodeAt(0)) : f.text);
    await out.close();
  }
  return { ok: true, where: `folder "${dir.name}"` };
}
