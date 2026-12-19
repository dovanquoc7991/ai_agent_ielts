// Minimal .docx (Office Open XML) writer built on jszip — no extra dependency.
import JSZip from "jszip";
import { SKILLS, SKILL_LABEL, formatDMY, type ExamEntry, type Skill } from "./parseReviews";
import { SKILL_COLORS, TABLE_HEADERS, dateText, flattenRows } from "./table";

/** exam / section = grouped lists, table = one row per part (Date | Exam | Part | Content). */
export type GroupBy = "table" | "exam" | "section";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** One run; newlines inside text become line breaks. */
const run = (text: string, opts: { bold?: boolean; color?: string; size?: number } = {}) => {
  const props = [
    opts.bold ? "<w:b/>" : "",
    opts.color ? `<w:color w:val="${opts.color}"/>` : "",
    opts.size ? `<w:sz w:val="${opts.size}"/><w:szCs w:val="${opts.size}"/>` : "",
  ].join("");
  const parts = text.split("\n").map((t, i) => `${i ? "<w:br/>" : ""}<w:t xml:space="preserve">${esc(t)}</w:t>`).join("");
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}${parts}</w:r>`;
};

const para = (runs: string, style?: string, extra = "") =>
  `<w:p>${style || extra ? `<w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ""}${extra}</w:pPr>` : ""}${runs}</w:p>`;

const heading = (text: string, level: 1 | 2 | 3) => para(run(text), `Heading${level}`);

const sectionLine = (code: string, text: string) =>
  para(run(`${code}: `, { bold: true, color: "1D4ED8" }) + run(text || "—"), "Item");

const SKILL_ORDER = (a: { skill: Skill; part: number }, b: { skill: Skill; part: number }) =>
  SKILLS.indexOf(a.skill) - SKILLS.indexOf(b.skill) || a.part - b.part;

function bodyByExam(entries: ExamEntry[]): string {
  return entries
    .map((e) => {
      const head = heading(e.label, 2);
      const note =
        e.dateSource === "created" || e.dateSource === "title"
          ? para(run(`(Date taken from the review ${e.dateSource === "created" ? "creation date" : "title"}: ${e.date ? formatDMY(e.date) : "—"})`, { color: "8797AE", size: 18 }))
          : "";
      const bySkill = SKILLS.map((skill) => {
        const list = e.sections.filter((s) => s.skill === skill).sort(SKILL_ORDER);
        if (!list.length) return "";
        return heading(SKILL_LABEL[skill], 3) + list.map((s) => sectionLine(s.code, s.text)).join("");
      }).join("");
      return head + note + bySkill;
    })
    .join("");
}

function bodyBySection(entries: ExamEntry[]): string {
  const out: string[] = [];
  SKILLS.forEach((skill) => {
    const codes = Array.from(
      new Map(
        entries.flatMap((e) => e.sections.filter((s) => s.skill === skill)).sort(SKILL_ORDER).map((s) => [s.code, s.part])
      ).keys()
    );
    if (!codes.length) return;
    out.push(heading(SKILL_LABEL[skill], 2));
    codes.forEach((code) => {
      out.push(heading(code, 3));
      entries.forEach((e) =>
        e.sections.filter((s) => s.code === code).forEach((s) => out.push(sectionLine(e.label, s.text)))
      );
    });
  });
  return out.join("");
}

/* ---------- table layout ---------- */
const COL_W = [1400, 1750, 800, 5688]; // sums to the 9638 twips between the page margins

const cellXml = (width: number, inner: string, o: { fill?: string; merge?: "restart" | "continue" } = {}) =>
  `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${o.merge ? `<w:vMerge${o.merge === "restart" ? ' w:val="restart"' : ""}/>` : ""}${o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>` : ""}<w:vAlign w:val="top"/></w:tcPr>${inner}</w:tc>`;

const cellPara = (runs: string, align?: "center") =>
  `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="264" w:lineRule="auto"/>${align ? `<w:jc w:val="${align}"/>` : ""}</w:pPr>${runs}</w:p>`;

function bodyByTable(entries: ExamEntry[]): string {
  const header =
    `<w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>` +
    TABLE_HEADERS.map((h, i) => cellXml(COL_W[i], cellPara(run(h, { bold: true, color: "FFFFFF" })), { fill: "2563EB" })).join("") +
    "</w:tr>";

  const rows = flattenRows(entries)
    .map((r) => {
      const c = SKILL_COLORS[r.section.skill];
      const date = r.dayStart
        ? cellXml(COL_W[0], cellPara(run(dateText(r.date), { bold: true })), { fill: "F8FAFC", merge: "restart" })
        : cellXml(COL_W[0], cellPara(""), { fill: "F8FAFC", merge: "continue" });
      const exam = r.examStart
        ? cellXml(COL_W[1], cellPara(run(r.venue, { bold: true })), { fill: "F8FAFC", merge: "restart" })
        : cellXml(COL_W[1], cellPara(""), { fill: "F8FAFC", merge: "continue" });
      return (
        "<w:tr>" +
        date +
        exam +
        cellXml(COL_W[2], cellPara(run(r.section.code, { bold: true, color: c.fg.replace("#", "") }), "center"), { fill: c.fill }) +
        cellXml(COL_W[3], cellPara(run(r.section.text || "—"))) +
        "</w:tr>"
      );
    })
    .join("");

  const line = (side: string) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>`;
  const table =
    `<w:tbl><w:tblPr><w:tblW w:w="${COL_W.reduce((a, b) => a + b, 0)}" w:type="dxa"/>` +
    `<w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(line).join("")}</w:tblBorders>` +
    `<w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="70" w:type="dxa"/><w:left w:w="110" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
    `<w:tblGrid>${COL_W.map((w) => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>` +
    header +
    rows +
    "</w:tbl>";
  // Word requires a paragraph after a table that ends the body.
  return table + "<w:p/>";
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault>
    <w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
  <w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="80"/></w:pPr><w:rPr><w:b/><w:color w:val="0F1F3A"/><w:sz w:val="40"/><w:szCs w:val="40"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:color w:val="4D5F7A"/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="360" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="1E3A8A"/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="2" w:color="BFD3F2"/></w:pBdr><w:spacing w:before="320" w:after="120"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="1D4ED8"/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="180" w:after="60"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:color w:val="334155"/><w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr></w:style>
  <w:style w:type="paragraph" w:styleId="Item"><w:name w:val="Item"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="80"/><w:ind w:left="283" w:hanging="283"/></w:pPr></w:style>
</w:styles>`;

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>`;

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`;

const DOC_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

export async function buildReviewDocx(entries: ExamEntry[], opts: { title: string; subtitle: string; groupBy: GroupBy }): Promise<Blob> {
  const body =
    para(run(opts.title), "Title") +
    para(run(opts.subtitle), "Subtitle") +
    (entries.length
      ? opts.groupBy === "table"
        ? bodyByTable(entries)
        : opts.groupBy === "exam"
        ? bodyByExam(entries)
        : bodyBySection(entries)
      : para(run("No reviews match the selected filters.")));

  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body>
</w:document>`;

  const created = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const core = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${esc(opts.title)}</dc:title><dc:creator>IELTS admin export</dc:creator>
  <dcterms:created xsi:type="dcterms:W3CDTF">${created}</dcterms:created>
</cp:coreProperties>`;

  const zip = new JSZip();
  zip.file("[Content_Types].xml", CONTENT_TYPES);
  zip.file("_rels/.rels", ROOT_RELS);
  zip.file("word/_rels/document.xml.rels", DOC_RELS);
  zip.file("word/document.xml", document);
  zip.file("word/styles.xml", STYLES);
  zip.file("docProps/core.xml", core);
  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
