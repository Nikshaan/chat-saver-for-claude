(async () => {
  const S = globalThis.CCS, bar = document.getElementById("bar");
  const { exportJob: job } = await chrome.storage.session.get({ exportJob: null });
  if (!job) { bar.textContent = "Nothing to export. Start an export from the extension's popup."; return; }
  await chrome.storage.session.remove("exportJob");
  document.title = job.base;  // Chrome uses this as the PDF's file name

  if (job.format === "pdf") {
    document.body.style.background = "#fff";
    const style = document.createElement("style");
    style.textContent = S.DOC_CSS.replace(/^body\{/, "#doc{");
    document.head.appendChild(style);
    document.getElementById("doc").innerHTML = S.renderBody(job.doc, job.settings);
    bar.textContent = 'In the print dialog, set Destination to "Save as PDF". ';
    const again = document.createElement("button");
    again.textContent = "Print again";
    again.onclick = () => print();
    bar.appendChild(again);
    setTimeout(() => print(), 300);
    return;
  }

  bar.textContent = "Creating the Word file…";
  try {
    const blob = await S.toDocx(job.doc, job.settings);
    const base64 = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(",")[1]);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
    const res = await chrome.runtime.sendMessage({ type: "saveFiles", keepInList: true, files: [{ name: job.base + ".docx",
      mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", base64 }] });
    bar.textContent = res && res.ok ? `Saved to ${res.where}${res.note ? " (" + res.note + ")" : ""}. You can close this tab.`
      : `Couldn't save: ${(res && res.error) || "unknown error"}`;
  } catch (e) {
    bar.textContent = `Couldn't create the Word file: ${e.message || e}`;
  }
})();
