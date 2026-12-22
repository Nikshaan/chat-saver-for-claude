// Writes the Markdown file into Downloads quietly (no download pop-up, no clutter in the downloads list).
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (!msg || msg.type !== "save") return;
    if (typeof msg.filename !== "string" || typeof msg.markdown !== "string") {
        reply({ ok: false, error: "Invalid save request." });
        return;
    }
    saveFile(msg.filename, msg.markdown).then(reply, e => reply({ ok: false, error: String(e && e.message || e) }));
    return true;
});

function toDataUrl(text) {
    const bytes = new TextEncoder().encode(text);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return "data:text/markdown;charset=utf-8;base64," + btoa(bin);
}

function waitDone(id) {
    return new Promise(resolve => {
        let settled = false;
        const timer = setTimeout(() => finish({ state: "timeout" }), 15000);
        function on(d) {
            if (d.id === id && d.state && d.state.current !== "in_progress") {
                finish({ state: d.state.current, error: d.error && d.error.current });
            }
        }
        function finish(result) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            chrome.downloads.onChanged.removeListener(on);
            resolve(result);
        }
        chrome.downloads.onChanged.addListener(on);
        // Avoid hanging if the data URL download finishes before the listener attaches.
        chrome.downloads.search({ id }).then(items => {
            const item = items && items[0];
            if (item && item.state !== "in_progress") finish({ state: item.state, error: item.error });
        }).catch(() => { });
    });
}

let activeSaves = 0;

async function saveFile(filename, markdown) {
    const quiet = typeof chrome.downloads.setUiOptions === "function";
    if (quiet) {
        activeSaves++;
        if (activeSaves === 1) await chrome.downloads.setUiOptions({ enabled: false }).catch(() => { });
    }
    try {
        const id = await chrome.downloads.download({ url: toDataUrl(markdown), filename, conflictAction: "overwrite", saveAs: false });
        const result = await waitDone(id);
        if (result.state === "interrupted") {
            let reason = result.error;
            if (!reason) {
                const items = await chrome.downloads.search({ id }).catch(() => []);
                reason = items && items[0] && items[0].error;
            }
            return { ok: false, error: `Download interrupted${reason ? `: ${reason}` : ""}` };
        }
        if (result.state === "timeout") {
            return { ok: false, error: "Download timed out." };
        }
        await chrome.downloads.erase({ id }).catch(() => { });  // removes the list entry only; the file stays
        return { ok: true };
    } finally {
        if (quiet && --activeSaves <= 0) {
            activeSaves = 0;
            chrome.downloads.setUiOptions({ enabled: true }).catch(() => { });
        }
    }
}