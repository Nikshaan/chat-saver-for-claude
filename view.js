// Reads a saved chat from the copy kept inside the extension.
(async () => {
  const S = globalThis.CCS, DB = globalThis.CCSDB, q = new URLSearchParams(location.search), id = q.get("id") || "", key = q.get("k");
  const box = document.getElementById("doc"), back = document.getElementById("back");
  const el = (tag, className, text = "") => Object.assign(document.createElement(tag), { className, textContent: text });
  if (key) { back.href = "library.html#marks"; back.textContent = "Back to Bookmarks"; }
  const meta = await DB.meta(id), body = await DB.body(id);
  if (!meta || !body) { box.append(el("p", "", "No copy of this chat was kept inside the extension. Open the saved file instead.")); return; }
  document.title = meta.title;
  box.append(el("h1", "", meta.title), el("small", "", `${S.when(meta.started)}, ${meta.count} messages${meta.incognito ? ", incognito" : ""}`));

  const marked = new Set((meta.marks || []).map(x => x.key)), buttons = [];
  const paint = () => { for (const [b, k] of buttons) { b.textContent = marked.has(k) ? "Remove bookmark" : "Bookmark"; } };
  let hit = null;
  for (const m of body.messages) {
    const k = S.keyOf(m), turn = el("section", "turn"), who = el("div", "who"), text = el("div", "text"), b = el("button", "key s");
    who.append(el("span", "", (m.role === "user" ? "You" : m.role === "assistant" ? "Claude" : "Selection") + (m.time ? `, ${S.when(m.time)}` : "")), b);
    text.innerHTML = S.blocksHtml(S.parseBlocks(m.md));
    b.onclick = async () => {
      const r = await chrome.runtime.sendMessage({ type: "mark", chatId: id, key: k, text: S.plainTitle(m.md), who: m.role });
      if (!r.ok) return;
      if (r.added) marked.add(k); else marked.delete(k);
      paint();
    };
    buttons.push([b, k]);
    turn.append(who, text);
    box.append(turn);
    if (key && !hit && S.like(k, key)) hit = turn;
  }
  paint();
  if (hit) { hit.classList.add("hit"); hit.scrollIntoView({ block: "center" }); }
})();
