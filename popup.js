const DEFAULTS = { autoSave: true, incognitoOnly: true, includeThinking: false };
const $ = id => document.getElementById(id);

chrome.storage.local.get(DEFAULTS).then(s => {
    for (const k in DEFAULTS) { $(k).checked = s[k]; $(k).onchange = () => chrome.storage.local.set({ [k]: $(k).checked }); }
});

async function ask(msg) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !/^https:\/\/claude\.ai\//.test(tab.url || "")) throw new Error("Open a claude.ai chat first.");
    try {
        return await chrome.tabs.sendMessage(tab.id, msg);
    } catch {  // tab was open before the extension was installed: add the saver without reloading
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
        await new Promise(r => setTimeout(r, 400));
        return chrome.tabs.sendMessage(tab.id, msg);
    }
}

function show(s) {
    if (!s) { $("status").textContent = "No chat found."; return; }
    let t = `${s.incognito ? "Incognito chat" : "Regular chat"} · ${s.count} messages found`;
    t += s.lastSaved ? ` · saved ${s.lastSaved} (${s.method})` : " · not saved yet";
    if (s.file) t += `\n${s.file}`;
    if (s.error) t += `\nNote: ${s.error}`;
    $("status").textContent = t;
    $("status").style.whiteSpace = "pre-line";
}

ask({ type: "status" }).then(show).catch(e => { $("status").textContent = e.message; });
$("save").onclick = async () => {
    $("save").disabled = true;
    try {
        const r = await ask({ type: "save" });
        if (!r) throw new Error("No response from page. Reload the tab and try again.");
        show(r.status);
        if (!r.ok) $("status").textContent += `\n${r.error || "Save failed"}`;
    } catch (e) { $("status").textContent = e.message; }
    $("save").disabled = false;
};