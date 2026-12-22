(async () => {
  const key = location.hash.slice(1);
  const job = key ? (await chrome.storage.session.get(key))[key] : null;
  if (key) await chrome.storage.session.remove(key);
  if (!job) { document.getElementById("doc").textContent = "Export the chat again."; return; }
  const style = document.createElement("style");
  style.textContent = CCS.DOC_CSS + "\n@media print{.noprint{display:none}}";
  document.head.appendChild(style);
  document.title = job.base;  // Chrome suggests this as the file name
  document.getElementById("doc").innerHTML = CCS.renderBody(job.doc, job.settings);
  document.getElementById("go").onclick = () => print();
  setTimeout(() => print(), 400);
})();
