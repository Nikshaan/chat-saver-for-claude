// Writes Word files directly, with no outside library: a .docx is a zip of small XML files.
CCS.toDocx = (doc, s) => {
  "use strict";
  const links = [];
  const x = t => String(t).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function run(t) {
    const link = CCS.isLink(t.href), color = link ? "1A5FB4" : t.color;
    const p = (t.code ? '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/>' : "") + (t.b ? "<w:b/>" : "") + (t.i ? "<w:i/>" : "") +
      (t.s ? "<w:strike/>" : "") + (color ? `<w:color w:val="${color}"/>` : "") + (t.size ? `<w:sz w:val="${t.size}"/>` : "") + (link ? '<w:u w:val="single"/>' : "");
    const body = x(t.text).split("\n").map(l => `<w:t xml:space="preserve">${l}</w:t>`).join("<w:br/>");
    const r = `<w:r>${p ? `<w:rPr>${p}</w:rPr>` : ""}${body}</w:r>`;
    if (!link) return r;
    links.push(t.href);
    return `<w:hyperlink r:id="rId${links.length + 1}">${r}</w:hyperlink>`;
  }
  const runs = text => CCS.inline(text).map(run).join("");
  const para = (inner, o = {}) => `<w:p><w:pPr>${o.style ? `<w:pStyle w:val="${o.style}"/>` : ""}` +
    (o.rule ? '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="CCCCCC"/></w:pBdr>' : "") +
    (o.shade ? '<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>' : "") +
    (o.after !== undefined ? `<w:spacing w:after="${o.after}"/>` : "") +
    (o.left ? `<w:ind w:left="${o.left}"${o.hang ? ` w:hanging="${o.hang}"` : ""}/>` : "") + `</w:pPr>${inner}</w:p>`;

  function blocks(list, level) {
    return list.map(b => {
      const left = 360 * level;
      if (b.t === "h") return para(runs(b.text), { style: "Heading" + Math.min(b.level + 1, 4) });
      if (b.t === "p") return para(runs(b.text), { left });
      if (b.t === "code") return b.text.split("\n").map(l => para(run({ text: l || " ", code: true, size: 18 }), { shade: true, after: 0, left })).join("") + para("", { after: 60 });
      if (b.t === "quote") return blocks(b.blocks, level + 1);
      if (b.t === "hr") return para("", { rule: true });
      if (b.t === "list") return b.items.map((it, n) => it.map((ib, k) => (k === 0 && ib.t === "p"
        ? para(run({ text: b.ordered ? `${n + 1}. ` : "• " }) + runs(ib.text), { left: left + 360, hang: 260, after: 60 })
        : blocks([ib], level + 1))).join("")).join("");
      if (b.t === "table") {
        const w = Math.max(...b.rows.map(r => r.length)), cw = Math.floor(9000 / w);
        const edge = ["top", "left", "bottom", "right", "insideH", "insideV"].map(e => `<w:${e} w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/>`).join("");
        const cell = (text, head) => `<w:tc><w:tcPr><w:tcW w:w="${cw}" w:type="dxa"/></w:tcPr>${para(CCS.inline(text || "").map(t => run(head ? { ...t, b: true } : t)).join(""), { after: 0 })}</w:tc>`;
        return `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>${edge}</w:tblBorders></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${cw}"/>`.repeat(w)}</w:tblGrid>` +
          b.rows.map((r, i) => `<w:tr>${Array.from({ length: w }, (_, c) => cell(r[c], i === 0)).join("")}</w:tr>`).join("") + "</w:tbl>" + para("", { after: 60 });
      }
      return "";
    }).join("");
  }

  let body = para(run({ text: doc.title }), { style: "Title" }) + para(run({ text: CCS.metaLine(doc), color: "666666", size: 18 }), { after: 240 });
  for (const t of CCS.turns(doc)) body += para(run({ text: CCS.whoLine(t, s, " · ") }), { style: "Heading1" }) + t.parts.map(p => blocks(CCS.parseBlocks(p), 0)).join("");

  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", P = "http://schemas.openxmlformats.org/package/2006";
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const style = (id, name, size, lvl) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>` +
    `<w:pPr><w:keepNext/><w:spacing w:before="${lvl === null ? 0 : 240}" w:after="80"/>${lvl === null ? "" : `<w:outlineLvl w:val="${lvl}"/>`}</w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/></w:rPr></w:style>`;
  const files = {
    "[Content_Types].xml": `${head}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
    "_rels/.rels": `${head}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`,
    "word/document.xml": `${head}<w:document ${W} xmlns:r="${R}"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="600" w:footer="600" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    "word/styles.xml": `${head}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${style("Title", "Title", 40, null)}${style("Heading1", "heading 1", 28, 0)}${style("Heading2", "heading 2", 26, 1)}${style("Heading3", "heading 3", 24, 2)}${style("Heading4", "heading 4", 22, 3)}</w:styles>`,
    "word/_rels/document.xml.rels": `${head}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/styles" Target="styles.xml"/>${links.map((h, i) => `<Relationship Id="rId${i + 2}" Type="${R}/hyperlink" Target="${x(h)}" TargetMode="External"/>`).join("")}</Relationships>`
  };

  // ---------- zip (stored, uncompressed)
  const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = d => { let c = 0xFFFFFFFF; for (const b of d) c = table[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const pack = parts => {  // [value, byteCount] pairs, little-endian
    const out = new Uint8Array(parts.reduce((n, p) => n + p[1], 0));
    let o = 0;
    for (const [v, n] of parts) for (let k = 0; k < n; k++) out[o++] = Math.floor(v / 2 ** (8 * k)) & 255;
    return out;
  };
  const enc = new TextEncoder(), chunks = [], central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = enc.encode(name), d = enc.encode(text);
    const common = [[20, 2], [0x0800, 2], [0, 2], [0, 2], [33, 2], [crc(d), 4], [d.length, 4], [d.length, 4], [n.length, 2], [0, 2]];
    const local = pack([[0x04034b50, 4], ...common]);
    central.push(pack([[0x02014b50, 4], [20, 2], ...common, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]]), n);
    chunks.push(local, n, d);
    offset += local.length + n.length + d.length;
  }
  const count = Object.keys(files).length, cdSize = central.reduce((n, c) => n + c.length, 0);
  const all = [...chunks, ...central, pack([[0x06054b50, 4], [0, 2], [0, 2], [count, 2], [count, 2], [cdSize, 4], [offset, 4], [0, 2]])];
  const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of all) { out.set(c, at); at += c.length; }
  return out;
};
