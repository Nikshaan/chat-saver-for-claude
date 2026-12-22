// Hidden page: Chrome's background worker can't create file links or write to your folder by itself.
const data = m => (m.base64 ? Uint8Array.from(atob(m.base64), c => c.charCodeAt(0)) : m.text);
async function folder() {
  const dir = await CCSDB.folder();
  if (!dir) throw new Error("no folder chosen");
  if ((await dir.queryPermission({ mode: "readwrite" })) !== "granted") throw new Error("permission");
  return dir;
}
const ops = {
  url: async m => ({ ok: true, url: URL.createObjectURL(new Blob([data(m)], { type: m.mime })) }),
  revoke: async m => { URL.revokeObjectURL(m.url); return { ok: true }; },
  async write(m) {
    const dir = await folder(), out = await (await dir.getFileHandle(m.name, { create: true })).createWritable();
    await out.write(data(m));
    await out.close();
    return { ok: true, folder: dir.name };
  },
  async exists(m) {
    const dir = await folder();
    try { await dir.getFileHandle(m.name); return { ok: true, exists: true }; }
    catch (e) { if (e.name === "NotFoundError") return { ok: true, exists: false }; throw e; }
  }
};
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (sender.tab || m.target !== "offscreen" || !ops[m.op]) return;
  ops[m.op](m).then(reply, e => reply({ ok: false, error: String((e && e.message) || e) }));
  return true;
});
