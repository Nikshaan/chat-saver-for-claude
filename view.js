// Reads a saved chat from the copy kept inside the extension.
(async () => {
  const q = new URLSearchParams(location.search), id = q.get("id"), key = q.get("k"), box = document.getElementById("doc");
  const style = document.createElement("style");
  style.textContent = CCS.DOC_CSS + ".hit{background:#fdf6e3;outline:8px solid #fdf6e3}";
  document.head.appendChild(style);
  const meta = await CCSDB.meta(id), body = await CCSDB.body(id);
  if (!meta || !body) { box.textContent = "No copy of this chat was kept inside the extension. Open the saved file instead."; return; }
  document.title = meta.title;
  const add = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; e.textContent = text; box.appendChild(e); return e; };
  add("h1", "", meta.title);
  add("p", "meta", `${CCS.when(meta.started)} · ${meta.count} messages${meta.incognito ? " · incognito" : ""}`);
  let hit = null;
  for (const m of body.messages) {
    const s = add("section", "turn", ""), who = document.createElement("div"), text = document.createElement("div");
    who.className = "who";
    who.textContent = m.role === "user" ? "You" : m.role === "assistant" ? "Claude" : "Selection";
    text.innerHTML = CCS.blocksHtml(CCS.parseBlocks(m.md));
    s.append(who, text);
    if (key && !hit && CCS.like(CCS.keyOf(m), key)) hit = s;
  }
  if (hit) { hit.classList.add("hit"); hit.scrollIntoView({ block: "center" }); }
})();
