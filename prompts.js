// The prompt picker on claude.ai, and putting text into Claude's message box.
(() => {
  "use strict";
  const rt = chrome.runtime;
  const alive = () => { try { return !!rt.id; } catch { return false; } };
  if (window.__ccsPrompts && window.__ccsPrompts()) return;
  window.__ccsPrompts = alive;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const toast = (t, ms) => window.__ccs3 && window.__ccs3.toast && window.__ccs3.toast(t, ms);

  function composer() {
    const box = document.querySelector('[data-testid="chat-input"]');
    if (box && (box.isContentEditable || box.tagName === "TEXTAREA")) return box;
    return (box && box.querySelector('[contenteditable="true"],textarea')) || [...document.querySelectorAll('.ProseMirror[contenteditable="true"]')].pop() || null;
  }
  const textOf = el => (el.tagName === "TEXTAREA" ? el.value : el.innerText);
  const size = el => textOf(el).trim().length + document.querySelectorAll('[data-testid="file-thumbnail"]').length;

  async function insert(text) {
    const el = composer();
    if (!el) return false;
    const before = size(el);
    el.focus();
    if (el.tagName !== "TEXTAREA") {
      const r = document.createRange(), s = getSelection();
      r.selectNodeContents(el);
      r.collapse(false);
      s.removeAllRanges();
      s.addRange(r);
    }
    await sleep(60);
    const type = () => document.execCommand("insertText", false, text);
    const paste = () => {
      const d = new DataTransfer();
      d.setData("text/plain", text);
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true }));
    };
    const ways = text.length > 5000 ? [paste] : text.includes("\n") ? [paste, type] : [type, paste];
    for (const way of ways) {
      way();
      for (let i = 0; i < 15; i++) { await sleep(200); if (size(el) !== before) return true; }  // long text may become an attachment
    }
    return false;
  }
  async function insertOrCopy(text, done) {
    if (await insert(text)) { if (done) toast(done, 5000); return; }
    try { await navigator.clipboard.writeText(text); toast("Copied. Click the message box and press Ctrl+V.", 7000); }
    catch { toast("Couldn't put the text in the message box."); }
  }

  // ---------- picker
  let host = null;
  const close = () => { if (host) host.remove(); host = null; };
  async function openPicker() {
    if (host) return close();
    let { prompts } = await chrome.storage.local.get({ prompts: [] });
    host = document.createElement("div");
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>
      :host{color-scheme:light dark}
      .p{--fg:#1c1c1a;--soft:#66645e;--line:#d3d0c8;--bg:#faf9f6;--key:#fff;position:fixed;left:50%;bottom:150px;transform:translateX(-50%);width:min(480px,92vw);max-height:60vh;display:flex;flex-direction:column;gap:8px;
        z-index:2147483646;background:var(--bg);color:var(--fg);border:1px solid var(--line);border-radius:10px;padding:12px;box-shadow:0 8px 30px rgba(0,0,0,.25);font:14px/1.45 system-ui,sans-serif;box-sizing:border-box}
      @media (prefers-color-scheme:dark){.p{--fg:#ecebe6;--soft:#a5a299;--line:#4a4843;--bg:#23221f;--key:#33312d}}
      input,button{font:inherit;color:inherit;background:var(--key);border:1px solid var(--line);border-radius:7px;padding:8px 10px;box-sizing:border-box}
      input{width:100%}button{cursor:pointer;border-bottom-width:3px}button:active{border-bottom-width:1px;margin-top:2px}
      :focus-visible{outline:2px solid #2f7d55;outline-offset:1px}
      .list{overflow:auto;display:flex;flex-direction:column;gap:6px;padding:2px}.list button{text-align:left}
      small{display:block;color:var(--soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.foot{display:flex;gap:8px}.foot button{flex:1}label{display:block;margin-bottom:8px}
    </style><div class="p" role="dialog" aria-label="Prompts"></div>`;
    const p = root.querySelector(".p");
    for (const ev of ["keydown", "keyup", "keypress"]) host.addEventListener(ev, e => {
      e.stopPropagation();
      if (ev === "keydown" && e.key === "Escape") close();
    });
    document.body.appendChild(host);
    const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

    function use(item) {
      const names = [...new Set([...item.text.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map(m => m[1]))];
      const go = values => {
        close();
        insertOrCopy(item.text.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_, n) => values[n] || ""));
      };
      if (!names.length) return go({});
      const fields = names.map(n => make("input", { name: n }));
      const form = make("form", {}, ...names.map((n, i) => make("label", {}, n, fields[i])), make("button", { type: "submit", textContent: "Insert" }));
      form.onsubmit = e => { e.preventDefault(); go(Object.fromEntries(fields.map(f => [f.name, f.value]))); };
      p.replaceChildren(make("b", { textContent: item.title }), form);
      fields[0].focus();
    }
    function show() {
      const q = make("input", { placeholder: "Search prompts" }), list = make("div", { className: "list" });
      q.setAttribute("aria-label", "Search prompts");
      const fill = () => {
        const t = q.value.toLowerCase(), hits = prompts.filter(x => (x.title + " " + x.text).toLowerCase().includes(t));
        list.replaceChildren(...hits.map(x => make("button", { onclick: () => use(x) }, x.title, make("small", { textContent: x.text.slice(0, 120) }))));
        if (!hits.length) list.append(make("small", { textContent: prompts.length ? "No match." : "No prompts yet." }));
      };
      q.oninput = fill;
      p.onkeydown = e => {
        const items = [q, ...list.querySelectorAll("button")], at = items.indexOf(root.activeElement);
        if (e.key === "ArrowDown" && at >= 0) { e.preventDefault(); items[Math.min(at + 1, items.length - 1)].focus(); }
        if (e.key === "ArrowUp" && at >= 0) { e.preventDefault(); items[Math.max(at - 1, 0)].focus(); }
        if (e.key === "Enter" && root.activeElement === q && items[1]) { e.preventDefault(); items[1].click(); }
      };
      const keep = make("button", { textContent: "Save what I've typed", onclick: async () => {
        const el = composer(), text = el ? textOf(el).trim() : "";
        if (!text) return toast("The message box is empty.");
        prompts = [{ id: crypto.randomUUID(), title: text.split("\n")[0].slice(0, 60), text }, ...prompts];
        await chrome.storage.local.set({ prompts });
        fill();
      } });
      const manage = make("button", { textContent: "Edit prompts", onclick: () => { close(); chrome.runtime.sendMessage({ type: "openPrompts" }); } });
      p.replaceChildren(q, list, make("div", { className: "foot" }, keep, manage));
      fill();
      q.focus();
    }
    show();
  }
  document.addEventListener("pointerdown", e => { if (alive() && host && e.target !== host) close(); }, true);
  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (m.type !== "prompts") return;
    openPicker().then(() => reply({ ok: true }), e => reply({ ok: false, error: String(e.message || e) }));
    return true;
  });

  // ---------- a chat being continued in this new tab
  if (location.pathname === "/new") (async () => {
    await sleep(700);
    const r = await chrome.runtime.sendMessage({ type: "takeFork" }).catch(() => null);
    if (!r || !r.text) return;
    for (let i = 0; i < 40 && !composer(); i++) await sleep(500);
    await sleep(1200);
    await insertOrCopy(r.text, "Your earlier chat is in the message box. Add your next message and send.");
  })();
})();
