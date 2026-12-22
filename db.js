// Remembers saved chats and the folder you chose (stored inside Chrome, on this computer).
globalThis.CCSDB = (() => {
  let opening = null;
  const open = () => (opening ||= new Promise((resolve, reject) => {
    const r = indexedDB.open("claude-chat-saver", 2);
    r.onupgradeneeded = () => {
      const have = r.result.objectStoreNames;
      if (!have.contains("kv")) r.result.createObjectStore("kv");
      if (!have.contains("metas")) r.result.createObjectStore("metas", { keyPath: "id" });
      if (!have.contains("bodies")) r.result.createObjectStore("bodies", { keyPath: "id" });
    };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); opening = null; }; resolve(r.result); };
    r.onerror = () => { opening = null; reject(r.error); };
  }));
  async function run(store, mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode), q = fn(t.objectStore(store));
      t.oncomplete = () => resolve(q.result);
      t.onerror = t.onabort = () => reject(t.error);
    });
  }
  return {
    metas: () => run("metas", "readonly", s => s.getAll()),
    meta: id => run("metas", "readonly", s => s.get(id)),
    putMeta: m => run("metas", "readwrite", s => s.put(m)),
    body: id => run("bodies", "readonly", s => s.get(id)),
    bodies: () => run("bodies", "readonly", s => s.getAll()),
    putBody: b => run("bodies", "readwrite", s => s.put(b)),
    dropBody: id => run("bodies", "readwrite", s => s.delete(id)),
    async remove(id) { await run("metas", "readwrite", s => s.delete(id)); await run("bodies", "readwrite", s => s.delete(id)); },
    folder: () => run("kv", "readonly", s => s.get("folder")),
    setFolder: h => run("kv", "readwrite", s => (h ? s.put(h, "folder") : s.delete("folder")))
  };
})();
