const FolderStore = {
  open() {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open("claude-chat-saver", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("kv");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  },
  async get() {
    const db = await this.open();
    return new Promise(resolve => {
      const q = db.transaction("kv").objectStore("kv").get("folder");
      q.onsuccess = () => resolve(q.result || null);
      q.onerror = () => resolve(null);
    });
  },
  async put(value) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const t = db.transaction("kv", "readwrite");
      if (value) t.objectStore("kv").put(value, "folder"); else t.objectStore("kv").delete("folder");
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
  }
};
