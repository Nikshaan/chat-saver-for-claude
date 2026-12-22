(async () => {
  const { printJob: job } = await chrome.storage.session.get("printJob");
  if (!job) { document.getElementById("doc").textContent = "Nothing to print. Press PDF in the extension again."; return; }
  const style = document.createElement("style");
  style.textContent = CCS.DOC_CSS + "\n@media print{.noprint{display:none}}";
  document.head.appendChild(style);
  document.title = job.base;  // Chrome suggests this as the file name
  document.getElementById("doc").innerHTML = CCS.renderBody(job.doc, job.settings);
  document.getElementById("go").onclick = () => print();
  setTimeout(() => print(), 400);
})();
