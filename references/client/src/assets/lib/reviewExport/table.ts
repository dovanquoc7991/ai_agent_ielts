// Table form of the filtered reviews: one row per part (L1, R2, W1, S2 …).
// Shared by the on-screen table, "Copy table", the .html download and the Word table.
import { SKILLS, SKILL_LABEL, formatDMY, type ExamEntry, type ReviewSection, type Skill } from "./parseReviews";

const LEADING_DATE = /^(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{1,2}-\d{1,2})\s*/;
/** "28.11.2026 BC Lancaster" -> "BC Lancaster" (the date has its own column). */
export const venueOf = (e: ExamEntry) => e.label.replace(LEADING_DATE, "").trim() || "Exam";

export const dayKey = (d: Date | null) => (d ? `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}` : "none");

const partOrder = (a: ReviewSection, b: ReviewSection) => SKILLS.indexOf(a.skill) - SKILLS.indexOf(b.skill) || a.part - b.part;

export type TableRow = {
  entry: ExamEntry;
  section: ReviewSection;
  date: Date | null;
  venue: string;
  /** First row of a calendar day / of an exam, with the number of rows to merge. */
  dayStart: boolean;
  daySpan: number;
  examStart: boolean;
  examSpan: number;
  examEnd: boolean;
};

/** Flattens exams into table rows and works out the merged Date / Exam cells. */
export function flattenRows(entries: ExamEntry[]): TableRow[] {
  const rows: TableRow[] = [];
  let prevDay = "";
  entries.forEach((entry) => {
    const sections = [...entry.sections].sort(partOrder);
    const key = dayKey(entry.date);
    sections.forEach((section, i) => {
      rows.push({
        entry,
        section,
        date: entry.date,
        venue: venueOf(entry),
        dayStart: false,
        daySpan: 0,
        examStart: i === 0,
        examSpan: sections.length,
        examEnd: i === sections.length - 1,
      });
    });
    if (sections.length) {
      const first = rows.length - sections.length;
      if (key !== prevDay) {
        rows[first].dayStart = true;
        prevDay = key;
      }
    }
  });
  // Day spans: count rows from each dayStart to the next one.
  let start = -1;
  rows.forEach((r, i) => {
    if (r.dayStart) {
      if (start >= 0) rows[start].daySpan = i - start;
      start = i;
    }
  });
  if (start >= 0) rows[start].daySpan = rows.length - start;
  return rows;
}

export const dateText = (d: Date | null) => (d ? formatDMY(d) : "No date");

export const SKILL_COLORS: Record<Skill, { bg: string; fg: string; fill: string }> = {
  L: { bg: "#e0f2fe", fg: "#0369a1", fill: "E0F2FE" },
  R: { bg: "#d1fae5", fg: "#047857", fill: "D1FAE5" },
  W: { bg: "#ede9fe", fg: "#6d28d9", fill: "EDE9FE" },
  S: { bg: "#fef3c7", fg: "#b45309", fill: "FEF3C7" },
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const br = (s: string) => esc(s).replace(/\n/g, "<br>");

export const TABLE_HEADERS = ["Date", "Exam", "Part", "Content"] as const;

/** Self-contained <table> (inline styles) so it pastes into Word / Excel / email with its look intact. */
export function tableHtml(entries: ExamEntry[]): string {
  const rows = flattenRows(entries);
  const cell = "border:1px solid #cbd5e1;padding:7px 10px;vertical-align:top;";
  const head = TABLE_HEADERS.map(
    (h) => `<th style="${cell}background:#2563eb;color:#ffffff;text-align:left;font-weight:700;">${h}</th>`
  ).join("");
  const body = rows
    .map((r) => {
      const c = SKILL_COLORS[r.section.skill];
      return (
        "<tr>" +
        (r.dayStart ? `<td rowspan="${r.daySpan}" style="${cell}font-weight:700;white-space:nowrap;background:#f8fafc;">${esc(dateText(r.date))}</td>` : "") +
        (r.examStart
          ? `<td rowspan="${r.examSpan}" style="${cell}font-weight:600;background:#f8fafc;">${esc(r.venue)}${
              r.entry.dateSource !== "content" ? `<br><span style="font-weight:400;color:#b45309;font-size:12px;">(date from ${r.entry.dateSource === "title" ? "title" : "created date"})</span>` : ""
            }</td>`
          : "") +
        `<td style="${cell}background:${c.bg};color:${c.fg};font-weight:700;text-align:center;white-space:nowrap;">${esc(r.section.code)}</td>` +
        `<td style="${cell}line-height:1.5;">${br(r.section.text || "—")}</td>` +
        "</tr>"
      );
    })
    .join("");
  return `<table style="border-collapse:collapse;width:100%;font-family:Calibri,Arial,sans-serif;font-size:14px;color:#0f172a;"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

/** Tab-separated text (pastes into Excel / Google Sheets as cells). */
export function tableText(entries: ExamEntry[]): string {
  const one = (s: string) => s.replace(/\s*\n\s*/g, " ").replace(/\t/g, " ");
  return [
    TABLE_HEADERS.join("\t"),
    ...flattenRows(entries).map((r) => [dateText(r.date), one(r.venue), r.section.code, one(r.section.text)].join("\t")),
  ].join("\n");
}

/** Full HTML page (opens in any browser, prints cleanly). */
export function tableHtmlDocument(entries: ExamEntry[], opts: { title: string; subtitle: string }): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(opts.title)}</title>
<style>
  body { margin: 0; padding: 28px; background: #f1f5f9; font-family: Calibri, "Segoe UI", Arial, sans-serif; color: #0f172a; }
  .sheet { max-width: 1100px; margin: 0 auto; background: #fff; border-radius: 14px; padding: 24px 28px; box-shadow: 0 6px 24px rgba(15, 23, 42, .08); }
  h1 { margin: 0 0 4px; font-size: 24px; letter-spacing: -.02em; }
  p.sub { margin: 0 0 18px; color: #475569; font-size: 13px; }
  @media print { body { background: #fff; padding: 0; } .sheet { box-shadow: none; padding: 0; max-width: none; } tr { page-break-inside: avoid; } thead { display: table-header-group; } }
</style>
</head>
<body>
<div class="sheet">
<h1>${esc(opts.title)}</h1>
<p class="sub">${esc(opts.subtitle)}</p>
${entries.length ? tableHtml(entries) : "<p>No reviews match the selected filters.</p>"}
</div>
</body>
</html>`;
}

/** Copies the table as rich HTML (+ plain TSV fallback). Throws when the browser blocks it. */
export async function copyTable(entries: ExamEntry[]): Promise<void> {
  const html = tableHtml(entries);
  const text = tableText(entries);

  if (navigator.clipboard && typeof ClipboardItem !== "undefined") {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([text], { type: "text/plain" }),
      }),
    ]);
    return;
  }

  // Fallback: select a hidden copy of the table and use the legacy command.
  const holder = document.createElement("div");
  holder.contentEditable = "true";
  holder.style.cssText = "position:fixed;left:-9999px;top:0;background:#fff;";
  holder.innerHTML = html;
  document.body.appendChild(holder);
  const range = document.createRange();
  range.selectNodeContents(holder);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
  const ok = document.execCommand("copy");
  sel?.removeAllRanges();
  holder.remove();
  if (!ok) throw new Error("This browser blocked copying. Use the .html or .docx download instead.");
}

export const skillName = (s: Skill) => SKILL_LABEL[s];
