// Claude Chat Saver: saves Claude chats (incognito by default) as Markdown in Downloads/Claude chats/.
(() => {
    "use strict";
    if (window.__claudeChatSaver) return;
    window.__claudeChatSaver = true;

    const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
    const RE_CONV = new RegExp(`/api/organizations/(${UUID})/chat_conversations/(${UUID})/`, "i");
    const MSG = '[data-testid="user-message"], [data-testid="assistant-message"]';
    const SKIP_IDS = new Set(["message-actions", "user-message-actions", "action-bar-copy", "action-bar-read-aloud",
        "action-bar-retry", "user-message-edit", "user-message-retry", "code-block-copy", "TurnStatus",
        "failed-send-status-region", "activity-panel", "kind-row-pile-item"]);
    const SKIP_TAGS = new Set(["BUTTON", "SVG", "STYLE", "SCRIPT", "NOSCRIPT", "TEXTAREA", "INPUT", "SELECT"]);
    const TICKS3 = "`".repeat(3);

    let settings = { autoSave: true, incognitoOnly: true, includeThinking: false };
    chrome.storage.local.get(settings).then(s => { settings = { ...settings, ...s }; }).catch(() => { });
    chrome.storage.onChanged.addListener((ch, area) => {
        if (area !== "local") return;
        for (const k in ch) settings[k] = ch[k].newValue;
    });

    const state = { org: null, conv: null };
    let saving = false, lastSig = "";
    function resetSession() {
        Object.assign(state, {
            conv: null, acc: [], lastBody: "", lastSaved: null, lastSaveAt: 0, lastChange: 0,
            fileName: null, startedAt: null, error: "", method: "", count: 0, emptyPolls: 0, incognito: false
        });
        lastSig = "";
    }
    resetSession();

    // Catch the conversation ID from Claude's own background requests (the address bar has none).
    try {
        new PerformanceObserver(list => {
            for (const e of list.getEntries()) {
                const m = RE_CONV.exec(e.name);
                if (m) { state.org = m[1]; state.conv = m[2]; }
            }
        }).observe({ type: "resource", buffered: true });
    } catch (e) { /* the page method still works */ }

    // ---------- page HTML -> Markdown
    function md(node) { let out = ""; for (const c of node.childNodes) out += nodeMd(c); return out; }
    function nodeMd(n) {
        if (n.nodeType === Node.TEXT_NODE) return n.textContent.replace(/\s+/g, " ");
        if (n.nodeType !== Node.ELEMENT_NODE) return "";
        const el = n, tag = el.tagName.toUpperCase();
        if (SKIP_TAGS.has(tag) || SKIP_IDS.has(el.getAttribute("data-testid")) || el.getAttribute("aria-hidden") === "true") return "";
        const inner = () => md(el).trim();
        switch (tag) {
            case "P": return `\n\n${inner()}\n\n`;
            case "BR": return "\n";
            case "H1": case "H2": case "H3": case "H4": case "H5": case "H6":
                return `\n\n${"#".repeat(Number(tag[1]))} ${inner()}\n\n`;
            case "STRONG": case "B": { const t = inner(); return t ? `**${t}**` : ""; }
            case "EM": case "I": { const t = inner(); return t ? `*${t}*` : ""; }
            case "DEL": case "S": { const t = inner(); return t ? `~~${t}~~` : ""; }
            case "CODE": { const t = el.textContent; return t.includes("`") ? "`` " + t + " ``" : "`" + t + "`"; }
            case "PRE": {
                const code = el.querySelector("code") || el;
                const lang = ((code.className || "").match(/language-([\w+#.-]+)/) || [])[1] || "";
                const text = code.textContent.replace(/\n$/, "");
                const fence = text.includes(TICKS3) ? "`".repeat(4) : TICKS3;
                return `\n\n${fence}${lang}\n${text}\n${fence}\n\n`;
            }
            case "A": { const t = inner(), href = el.getAttribute("href") || ""; return t && href && !href.startsWith("javascript:") ? `[${t}](${href})` : t; }
            case "IMG": return `![${el.getAttribute("alt") || "image"}](${el.getAttribute("src") || ""})`;
            case "HR": return "\n\n---\n\n";
            case "BLOCKQUOTE": return "\n\n" + inner().split("\n").map(l => "> " + l).join("\n") + "\n\n";
            case "UL": case "OL": return "\n\n" + listMd(el) + "\n\n";
            case "TABLE": return "\n\n" + tableMd(el) + "\n\n";
            default: return md(el);
        }
    }
    function listMd(list) {
        const ordered = list.tagName.toUpperCase() === "OL";
        let n = Number(list.getAttribute("start") || 1);
        return [...list.children].filter(li => li.tagName.toUpperCase() === "LI").map(li => {
            const body = clean(md(li)).split("\n").map((l, k) => (k ? "   " + l : l)).join("\n");
            return (ordered ? `${n++}.` : "-") + " " + body;
        }).join("\n");
    }
    function tableMd(table) {
        const rows = [...table.querySelectorAll("tr")].map(tr => [...tr.children].map(td => md(td).replace(/\s+/g, " ").trim().replace(/\|/g, "\\|")));
        if (!rows.length) return "";
        const w = Math.max(...rows.map(r => r.length));
        const line = r => "| " + Array.from({ length: w }, (_, i) => r[i] || "").join(" | ") + " |";
        return [line(rows[0]), "|" + " --- |".repeat(w), ...rows.slice(1).map(line)].join("\n");
    }
    const clean = s => s.replace(/[ \t]+\n/g, "\n").replace(/\n[ \t]+\n/g, "\n\n").replace(/\n{3,}/g, "\n\n").trim();
    const topLevel = list => [...list].filter(n => !n.parentElement || !n.parentElement.closest(MSG));
    const toMessage = n => ({ role: n.getAttribute("data-testid") === "user-message" ? "user" : "assistant", md: clean(md(n)) });

    // Keep every message ever shown, in case Claude only keeps the visible part of long chats on the page.
    const head = s => s.slice(0, 80);
    const same = (a, b) => a.role === b.role && (a.md.startsWith(b.md) || b.md.startsWith(a.md) || (a.md.length >= 80 && head(a.md) === head(b.md)));
    function merge(acc, vis) {
        if (!acc.length) return vis.slice();
        if (!vis.length) return acc;
        for (let i = acc.length - 1; i >= 0; i--) if (same(acc[i], vis[0])) return acc.slice(0, i).concat(vis, acc.slice(i + vis.length));
        const j = vis.findIndex(m => same(m, acc[0]));
        if (j > 0) return vis.slice(0, j).concat(merge(acc, vis.slice(j)));
        return acc.concat(vis);
    }
    const isIncognitoPage = () => !!document.querySelector('[data-testid="incognito-frame"]') || /[?&]incognito/.test(location.search);

    // ---------- watching and auto-save
    function poll() {
        if (!chrome.runtime || !chrome.runtime.id) { clearInterval(pollTimer); return; }
        const nodes = topLevel(document.querySelectorAll(MSG));
        if (!nodes.length) {  // chat closed or a new chat started
            if (state.acc.length) {
                const wanted = settings.autoSave && (state.incognito || !settings.incognitoOnly);
                if (wanted && state.lastChange > state.lastSaveAt && !saving) save("closing");
                if (++state.emptyPolls >= 6) resetSession();
            }
            return;
        }
        state.emptyPolls = 0;
        state.incognito = isIncognitoPage();
        const sig = nodes.length + "|" + nodes.map(n => n.textContent.length).join(",") + "|" + nodes[0].textContent.slice(0, 60);
        if (sig !== lastSig) {
            lastSig = sig;
            const merged = merge(state.acc, nodes.map(toMessage).filter(m => m.md));
            if (JSON.stringify(merged) !== JSON.stringify(state.acc)) { state.acc = merged; state.lastChange = Date.now(); }
        }
        maybeAutoSave();
    }
    function maybeAutoSave() {
        if (!settings.autoSave || (settings.incognitoOnly && !state.incognito)) return;
        if (saving || !state.acc.length || state.lastChange <= state.lastSaveAt) return;
        const now = Date.now(), streaming = !!document.querySelector('[data-is-streaming="true"]');
        if ((!streaming && now - state.lastChange >= 4000) || now - state.lastSaveAt >= 30000) save("auto");
    }
    const pollTimer = setInterval(poll, 1500);
    addEventListener("pagehide", () => {
        const wanted = settings.autoSave && (state.incognito || !settings.incognitoOnly);
        if (wanted && state.acc.length && state.lastChange > state.lastSaveAt && !saving) save("leave");
    });

    // ---------- Claude's own data (complete chat), used only if it matches the page
    async function fromApi() {
        if (!state.org || !state.conv) return null;
        const r = await fetch(`/api/organizations/${state.org}/chat_conversations/${state.conv}?tree=True&rendering_mode=messages&render_all_tools=true`, { credentials: "include" });
        if (!r.ok) throw new Error("HTTP " + r.status);
        const data = await r.json();
        const all = Array.isArray(data.chat_messages) ? data.chat_messages : [];
        if (!all.length) return null;
        const byId = new Map(all.map(m => [m.uuid, m]));
        let path = [], m = byId.get(data.current_leaf_message_uuid), guard = 0;
        while (m && guard++ < 10000) { path.unshift(m); m = byId.get(m.parent_message_uuid); }
        if (!path.length) path = all;
        return { title: data.name || "", messages: path.map(x => ({ role: x.sender === "human" ? "user" : "assistant", md: apiText(x) })).filter(x => x.md) };
    }
    function apiText(m) {
        const parts = [];
        for (const c of m.content || []) {
            if (c.type === "text" && c.text) parts.push(c.text);
            else if (c.type === "thinking" && settings.includeThinking && c.thinking) parts.push("> **Thinking**\n" + c.thinking.split("\n").map(l => "> " + l).join("\n"));
        }
        if (!parts.length && m.text) parts.push(m.text);
        for (const f of [...(m.attachments || []), ...(m.files || []), ...(m.files_v2 || [])]) {
            const name = f && (f.file_name || f.name);
            if (name) parts.push(`_Attached: ${name}_`);
        }
        return parts.join("\n\n").trim();
    }
    const norm = s => s.replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase().slice(0, 40);
    function matchesPage(apiMsgs) {
        const pageUsers = state.acc.filter(m => m.role === "user").map(m => norm(m.md)).filter(Boolean);
        if (!pageUsers.length) return true;
        const apiUsers = apiMsgs.filter(m => m.role === "user").map(m => norm(m.md)).filter(Boolean);
        return pageUsers.some(p => apiUsers.some(a => a.startsWith(p.slice(0, 20)) || p.startsWith(a.slice(0, 20))));
    }

    // ---------- building and saving the file
    const pad = n => String(n).padStart(2, "0");
    const stamp = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}-${pad(d.getMinutes())}`;
    const slug = s => s.replace(/[^\p{L}\p{N} -]+/gu, " ").trim().split(/\s+/).slice(0, 7).join(" ").slice(0, 60).trim() || "chat";

    async function build(reason) {
        let messages = null, title = "";
        state.error = "";
        state.method = "page";
        if (reason !== "leave" || !state.acc.length) {
            try {
                const api = await fromApi();
                if (api && matchesPage(api.messages)) { messages = api.messages; title = api.title; state.method = "Claude data"; }
                else if (api) state.error = "Claude data didn't match the page, so the page was used";
            } catch (e) { state.error = `Claude data unavailable (${e.message || e}), so the page was used`; }
        }
        if (!messages) messages = state.acc;
        if (!messages.length) return null;
        state.count = messages.length;
        const firstUser = (messages.find(m => m.role === "user") || messages[0]).md;
        if (!state.fileName) {
            state.startedAt = new Date();
            state.fileName = `Claude chats/${stamp(state.startedAt)} ${slug(title || firstUser)}.md`;
        }
        let body = "", prev = "";
        for (const m of messages) {
            if (m.role !== prev) body += `\n## ${m.role === "user" ? "You" : "Claude"}\n\n`;
            body += m.md + "\n\n";
            prev = m.role;
        }
        const titleLine = (title || firstUser.split("\n")[0]).slice(0, 80);
        const meta = `_Saved from Claude${state.incognito ? " (incognito chat)" : ""} · started ${stamp(state.startedAt)} · saved ${stamp(new Date())} · ${messages.length} messages · source: ${state.method}_`;
        return { body, text: `# ${titleLine}\n\n${meta}\n${body}` };
    }

    async function save(reason) {
        if (saving) return { ok: false, error: "A save is already running.", status: status() };
        saving = true;
        state.lastSaveAt = Date.now();
        try {
            const doc = await build(reason);
            if (!doc) return { ok: false, error: "No messages found on this page.", status: status() };
            if (doc.body === state.lastBody && reason !== "manual") return { ok: true, status: status() };
            const res = await chrome.runtime.sendMessage({ type: "save", filename: state.fileName, markdown: doc.text });
            if (res && res.ok) { state.lastBody = doc.body; state.lastSaved = new Date().toLocaleTimeString(); }
            else state.error = (res && res.error) || "Save failed";
            return { ...(res || { ok: false }), status: status() };
        } catch (e) {
            state.error = String(e.message || e);
            return { ok: false, error: state.error, status: status() };
        } finally {
            saving = false;
        }
    }

    function status() {
        return {
            incognito: isIncognitoPage() || state.incognito, count: state.count || state.acc.length, lastSaved: state.lastSaved,
            method: state.method, error: state.error, file: state.fileName
        };
    }
    chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
        if (!msg) return;
        if (msg.type === "status") { poll(); reply(status()); return; }
        if (msg.type === "save") { poll(); save("manual").then(reply); return true; }
    });
})();