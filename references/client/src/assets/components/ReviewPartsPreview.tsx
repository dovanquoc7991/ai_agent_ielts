import { useMemo, useState } from "react";
import { CalendarDays, Check, ChevronDown, ClipboardCopy, Copy, FileCode, FileText, Inbox, LayoutList, Loader2, Rows3, Sparkles, Table2 } from "lucide-react";
import { SKILLS, SKILL_LABEL, formatDMY, type ExamEntry, type ReviewSection, type Skill } from "@/assets/lib/reviewExport/parseReviews";
import { copyTable, dayKey, flattenRows, tableHtmlDocument, venueOf } from "@/assets/lib/reviewExport/table";
import { buildReviewDocx, downloadBlob } from "@/assets/lib/reviewExport/docx";
import { useToast } from "@/assets/hooks/use-toast";
import ReviewInsights from "./ReviewInsights";

export type PreviewView = "table" | "exam" | "section" | "insights";
const ALL_VIEWS: PreviewView[] = ["table", "exam", "section", "insights"];

/** Lets the table be copied / downloaded. `fileBase` is the download name without extension. */
export type PreviewExportMeta = { rangeLabel: string; sectionsLabel: string; fileBase: string };
type Focus = Skill | "all";

const BAR: Record<Skill, string> = { L: "bg-sky-500", R: "bg-emerald-500", W: "bg-violet-500", S: "bg-amber-500" };
const PILL: Record<Skill, string> = {
  L: "bg-sky-50 text-sky-700 ring-sky-200",
  R: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  W: "bg-violet-50 text-violet-700 ring-violet-200",
  S: "bg-amber-50 text-amber-700 ring-amber-200",
};
const SOLID: Record<Skill, string> = { L: "bg-sky-600", R: "bg-emerald-600", W: "bg-violet-600", S: "bg-amber-500" };
const HEAD: Record<Skill, string> = { L: "text-sky-700", R: "text-emerald-700", W: "text-violet-700", S: "text-amber-700" };
const PAGE = 20;
const OPEN_BY_DEFAULT = 3;

function dayLabel(d: Date | null) {
  if (!d) return { text: "No exam date", hint: "" };
  const today = new Date();
  const diff = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - d.getTime()) / 86400000);
  const hint = diff === 0 ? "Today" : diff === 1 ? "Yesterday" : diff > 1 && diff < 7 ? `${diff} days ago` : "";
  return { text: d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }), hint };
}

const partOrder = (a: ReviewSection, b: ReviewSection) => SKILLS.indexOf(a.skill) - SKILLS.indexOf(b.skill) || a.part - b.part;

/* ---------- small pieces ---------- */
function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(text).then(
          () => {
            setDone(true);
            window.setTimeout(() => setDone(false), 1400);
          },
          () => undefined
        );
      }}
      title={done ? "Copied" : "Copy text"}
      aria-label="Copy text"
      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition ${done ? "bg-emerald-50 text-emerald-600" : "text-slate-300 hover:bg-slate-100 hover:text-slate-600 group-hover:text-slate-400"}`}
    >
      {done ? <Check size={14} /> : <Copy size={14} />}
    </button>
  );
}

function PartText({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const long = text.length > 240 || text.split("\n").length > 4;
  return (
    <div className="min-w-0 flex-1">
      <p
        className="whitespace-pre-line break-words text-[15.5px] leading-[1.7] text-slate-700"
        style={expanded || !long ? undefined : { display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden" }}
      >
        {text || "—"}
      </p>
      {long && (
        <button type="button" onClick={() => setExpanded((v) => !v)} className="mt-1 text-xs font-bold text-sky-700 hover:underline">
          {expanded ? "Show less" : "Read full text"}
        </button>
      )}
    </div>
  );
}

function PartRow({ section, meta }: { section: ReviewSection; meta?: React.ReactNode }) {
  return (
    <li className="group relative flex gap-3 rounded-xl bg-white py-3 pl-4 pr-2 ring-1 ring-slate-200/70 transition hover:ring-slate-300">
      <span className={`absolute inset-y-2.5 left-0 w-1 rounded-r-full ${BAR[section.skill]}`} />
      <span className={`mt-0.5 inline-flex h-7 min-w-[2.75rem] shrink-0 items-center justify-center rounded-md px-2 text-xs font-black ring-1 ${PILL[section.skill]}`}>
        {section.code}
      </span>
      <div className="min-w-0 flex-1">
        {meta}
        <PartText text={section.text} />
      </div>
      <CopyButton text={section.text} />
    </li>
  );
}

function SourceChip({ source }: { source: ExamEntry["dateSource"] }) {
  if (source === "content") return null;
  return (
    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700 ring-1 ring-amber-200" title="The content has no date line">
      date from {source === "title" ? "title" : source === "created" ? "created date" : "unknown"}
    </span>
  );
}

function SkillMini({ entry, small = false }: { entry: ExamEntry; small?: boolean }) {
  return (
    <span className="flex flex-wrap gap-1">
      {SKILLS.map((s) => {
        const n = entry.sections.filter((x) => x.skill === s).length;
        return n ? (
          <span key={s} className={`inline-flex items-center gap-1 rounded-md py-0.5 font-bold ring-1 ${small ? "px-1 text-[10px]" : "px-2 text-xs"} ${PILL[s]}`}>
            {s} <span className="opacity-70">×{n}</span>
          </span>
        ) : null;
      })}
    </span>
  );
}

/* ---------- by exam ---------- */
function ExamCard({ entry, open, onToggle }: { entry: ExamEntry; open: boolean; onToggle: () => void }) {
  const skills = SKILLS.filter((s) => entry.sections.some((x) => x.skill === s));
  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/60 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 bg-white px-3.5 py-3 text-left transition hover:bg-slate-50">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate text-base font-black tracking-tight text-slate-800">{venueOf(entry)}</span>
            <SourceChip source={entry.dateSource} />
          </span>
          <span className="mt-1.5 block">
            <SkillMini entry={entry} />
          </span>
        </span>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
          <ChevronDown size={16} className={`transition-transform ${open ? "rotate-180" : ""}`} />
        </span>
      </button>

      {open && (
        <div className="space-y-3.5 border-t border-slate-200/70 p-3">
          {skills.map((skill) => (
            <div key={skill}>
              <h4 className={`mb-1.5 flex items-center gap-2 text-xs font-black uppercase tracking-[0.14em] ${HEAD[skill]}`}>
                {SKILL_LABEL[skill]}
                <span className="h-px flex-1 bg-slate-200/80" />
              </h4>
              <ul className="space-y-1.5">
                {entry.sections
                  .filter((s) => s.skill === skill)
                  .sort(partOrder)
                  .map((s, i) => (
                    <PartRow key={`${s.code}-${i}`} section={s} />
                  ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

function DayHeader({ date, exams, parts }: { date: Date | null; exams: number; parts: number }) {
  const { text, hint } = dayLabel(date);
  return (
    <div className="sticky top-0 z-10 -mx-1 mb-2 flex items-center gap-2 bg-slate-50/95 px-1 py-1.5 backdrop-blur">
      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-sm">
        <CalendarDays size={14} />
      </span>
      <span className="text-sm font-black text-slate-800">{text}</span>
      {hint && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-bold text-sky-700">{hint}</span>}
      <span className="h-px flex-1 bg-slate-200" />
      <span className="text-xs font-semibold text-slate-400">
        {exams} exam{exams === 1 ? "" : "s"} · {parts} part{parts === 1 ? "" : "s"}
      </span>
    </div>
  );
}

/* ---------- table ---------- */
function TableView({ entries }: { entries: ExamEntry[] }) {
  const rows = useMemo(() => flattenRows(entries), [entries]);
  const th = "sticky top-0 z-10 bg-gradient-to-r from-blue-600 to-sky-600 py-2 text-left text-[10px] font-black uppercase tracking-wide text-white";
  return (
    <table className="w-full min-w-[620px] border-separate border-spacing-0 bg-white text-left">
      <thead>
        <tr>
          <th className={`${th} w-[84px] px-2`}>Date</th>
          <th className={`${th} w-[120px] px-2`}>Exam</th>
          <th className={`${th} w-[60px] px-1 text-center`}>Part</th>
          <th className={`${th} px-3`}>Content</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => {
          const line = r.examEnd ? "border-b border-slate-300" : "border-b border-slate-100";
          return (
            <tr key={`${r.entry.key}-${r.section.code}-${i}`} className="align-top transition-colors hover:bg-sky-50/60">
              {r.dayStart && (
                <td rowSpan={r.daySpan} className="border-b border-r border-slate-300 bg-slate-50 px-2 py-2.5 align-top">
                  {r.date ? (
                    <div className="sticky top-14 leading-tight">
                      <div className="text-lg font-black tracking-tight text-slate-800">{r.date.getDate()}</div>
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        {r.date.toLocaleDateString("en-GB", { month: "short" })} {r.date.getFullYear()}
                      </div>
                      <div className="mt-0.5 text-[11px] font-semibold text-sky-700">{r.date.toLocaleDateString("en-GB", { weekday: "long" })}</div>
                    </div>
                  ) : (
                    <span className="text-xs font-semibold text-slate-400">No date</span>
                  )}
                </td>
              )}
              {r.examStart && (
                <td rowSpan={r.examSpan} className="border-b border-r border-slate-300 bg-white px-2 py-2.5 align-top">
                  <div className="text-xs font-bold leading-snug text-slate-800">{r.venue}</div>
                  <div className="mt-1">
                    <SkillMini entry={r.entry} small />
                  </div>
                  {r.entry.dateSource !== "content" && (
                    <div className="mt-1">
                      <SourceChip source={r.entry.dateSource} />
                    </div>
                  )}
                </td>
              )}
              <td className={`${line} px-1 py-2.5 text-center`}>
                <span className={`inline-flex h-5 min-w-[2rem] items-center justify-center rounded-md px-1 text-[10px] font-black ring-1 ${PILL[r.section.skill]}`}>{r.section.code}</span>
              </td>
              <td className={`${line} px-3 py-2.5`}>
                <p className="whitespace-pre-line break-words text-[13px] leading-6 text-slate-700">{r.section.text || "—"}</p>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/* ---------- by section ---------- */
function SectionView({ entries }: { entries: ExamEntry[] }) {
  const groups = SKILLS.map((skill) => {
    const rows = entries
      .flatMap((e) => e.sections.filter((s) => s.skill === skill).map((s) => ({ entry: e, section: s })))
      .sort((a, b) => a.section.part - b.section.part);
    return { skill, rows, codes: Array.from(new Set(rows.map((r) => r.section.code))) };
  }).filter((g) => g.rows.length > 0);

  return (
    <div className="space-y-5">
      {groups.map(({ skill, rows, codes }) => (
        <section key={skill}>
          <h3 className={`mb-2 flex items-center gap-2 text-base font-black ${HEAD[skill]}`}>
            <span className={`h-5 w-1.5 rounded-full ${BAR[skill]}`} />
            {SKILL_LABEL[skill]}
            <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold text-slate-500 ring-1 ring-slate-200">{rows.length}</span>
          </h3>
          <div className="space-y-3">
            {codes.map((code) => (
              <div key={code} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-2.5">
                <p className="mb-2 flex items-center gap-2 px-1 text-xs font-black uppercase tracking-[0.14em] text-slate-400">
                  {code}
                  <span className="h-px flex-1 bg-slate-200/80" />
                </p>
                <ul className="space-y-1.5">
                  {rows
                    .filter((r) => r.section.code === code)
                    .map(({ entry, section }, i) => (
                      <PartRow
                        key={`${entry.key}-${i}`}
                        section={section}
                        meta={
                          <div className="mb-1 flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-500">
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-slate-600">
                              {entry.date ? entry.date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "No date"}
                            </span>
                            <span className="truncate">{venueOf(entry)}</span>
                            <SourceChip source={entry.dateSource} />
                          </div>
                        }
                      />
                    ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/**
 * Shows every part (L1, R2, W1, S2 …) that matches the current filter.
 * Used inside the filter dialog (live) and the export dialog (what will be written to the file).
 */
export default function ReviewPartsPreview({
  entries,
  view: controlledView,
  onViewChange,
  views = ALL_VIEWS,
  title = "Review explorer",
  emptyTitle = "No parts match",
  emptyHint = "Try a wider date range or select more sections.",
  className = "",
  exportMeta,
}: {
  entries: ExamEntry[];
  view?: PreviewView;
  onViewChange?: (view: PreviewView) => void;
  /** Which view tabs to offer (default: all). */
  views?: PreviewView[];
  /** When set, the table view shows Copy / HTML / Word buttons. */
  exportMeta?: PreviewExportMeta;
  title?: string;
  emptyTitle?: string;
  emptyHint?: string;
  className?: string;
}) {
  const [innerView, setInnerView] = useState<PreviewView>("table");
  const view = controlledView ?? innerView;
  const setView = (v: PreviewView) => (onViewChange ? onViewChange(v) : setInnerView(v));

  const [focus, setFocus] = useState<Focus>("all");
  const [limit, setLimit] = useState(PAGE);
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});

  const counts = useMemo(() => {
    const bySkill = Object.fromEntries(SKILLS.map((s) => [s, entries.reduce((n, e) => n + e.sections.filter((x) => x.skill === s).length, 0)])) as Record<Skill, number>;
    return { bySkill, parts: SKILLS.reduce((n, s) => n + bySkill[s], 0) };
  }, [entries]);

  // A focus that no longer has any parts falls back to "all".
  const activeFocus: Focus = focus !== "all" && counts.bySkill[focus] === 0 ? "all" : focus;

  const visible = useMemo(
    () =>
      activeFocus === "all"
        ? entries
        : entries.map((e) => ({ ...e, sections: e.sections.filter((s) => s.skill === activeFocus) })).filter((e) => e.sections.length > 0),
    [entries, activeFocus]
  );

  const shown = visible.slice(0, limit);
  const isOpen = (e: ExamEntry, index: number) => overrides[e.key] ?? index < OPEN_BY_DEFAULT;
  const allOpen = shown.length > 0 && shown.every((e, i) => isOpen(e, i));
  const setAll = (open: boolean) => setOverrides(Object.fromEntries(shown.map((e) => [e.key, open])));

  const days = useMemo(() => {
    const out: Array<{ key: string; date: Date | null; items: Array<{ entry: ExamEntry; index: number }> }> = [];
    shown.forEach((entry, index) => {
      const key = dayKey(entry.date);
      let g = out[out.length - 1];
      if (!g || g.key !== key) {
        g = { key, date: entry.date, items: [] };
        out.push(g);
      }
      g.items.push({ entry, index });
    });
    return out;
  }, [shown]);

  /* copy / download the table exactly as shown (skill focus applied, nothing paginated) */
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  const [wordBusy, setWordBusy] = useState(false);
  const visibleParts = visible.reduce((n, e) => n + e.sections.length, 0);
  const exportSubtitle = exportMeta
    ? `${exportMeta.rangeLabel}  |  Sections: ${exportMeta.sectionsLabel || "—"}${activeFocus !== "all" ? `  |  Only ${SKILL_LABEL[activeFocus]}` : ""}  |  ${visible.length} exam(s), ${visibleParts} part(s)  |  Exported ${formatDMY(new Date())}`
    : "";
  const EXPORT_TITLE = "IELTS Exam Reviews";

  const doCopy = async () => {
    try {
      await copyTable(visible);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      toast({ title: "Table copied", description: "Paste it into Word, Excel, Google Docs or an email." });
    } catch (e) {
      toast({ title: "Copy failed", description: (e as Error).message, variant: "destructive" });
    }
  };
  const doHtml = () => {
    if (!exportMeta) return;
    const html = tableHtmlDocument(visible, { title: EXPORT_TITLE, subtitle: exportSubtitle });
    downloadBlob(new Blob([html], { type: "text/html;charset=utf-8" }), `${exportMeta.fileBase}.html`);
    toast({ title: "HTML downloaded", description: "Open it in any browser, or print it." });
  };
  const doWord = async () => {
    if (!exportMeta) return;
    setWordBusy(true);
    try {
      const blob = await buildReviewDocx(visible, { title: EXPORT_TITLE, subtitle: exportSubtitle, groupBy: "table" });
      downloadBlob(blob, `${exportMeta.fileBase}.docx`);
      toast({ title: "Word file downloaded", description: `${visible.length} exam(s), ${visibleParts} part(s).` });
    } catch (e) {
      toast({ title: "Export failed", description: (e as Error).message, variant: "destructive" });
    } finally {
      setWordBusy(false);
    }
  };

  const moreButton = visible.length > limit && (
    <button
      type="button"
      onClick={() => setLimit((n) => n + PAGE)}
      className="mt-3 w-full rounded-xl border border-dashed border-slate-300 bg-white py-2.5 text-xs font-bold text-slate-600 transition hover:border-sky-300 hover:text-sky-700"
    >
      Show {Math.min(PAGE, visible.length - limit)} more exam(s) · {visible.length - limit} remaining
    </button>
  );

  return (
    <div className={`flex min-h-0 flex-col ${className}`}>
      {/* header */}
      <div className="mb-1 flex flex-col items-stretch gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-x-2">
        <div>
          {title && <h3 className="text-base font-black tracking-tight text-slate-800 sm:text-lg">{title}</h3>}
          <p className="text-xs leading-5 text-slate-500">
            <b className="text-base font-black text-slate-800">{entries.length}</b> exam{entries.length === 1 ? "" : "s"} ·{" "}
            <b className="text-base font-black text-slate-800">{counts.parts}</b> part{counts.parts === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center justify-start gap-1 sm:w-auto sm:justify-end">
        {view === "table" && exportMeta && visible.length > 0 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={doCopy}
              title="Copy the table (pastes into Word, Excel, email)"
              className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-bold transition ${copied ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
            >
              {copied ? <Check size={14} /> : <ClipboardCopy size={14} />} {copied ? "Copied" : "Copy"}
            </button>
            <button
              type="button"
              onClick={doHtml}
              title="Download the table as an HTML page"
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-bold text-slate-700 transition hover:bg-slate-50"
            >
              <FileCode size={14} /> HTML
            </button>
            <button
              type="button"
              onClick={doWord}
              disabled={wordBusy}
              title="Download the table as a Word document"
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
            >
              {wordBusy ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />} Word
            </button>
          </div>
        )}
          {view === "exam" && visible.length > 0 && (
            <button type="button" onClick={() => setAll(!allOpen)} className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-700">
              {allOpen ? "Collapse all" : "Expand all"}
            </button>
          )}
          <div className="flex max-w-full flex-wrap rounded-lg border border-slate-200 bg-slate-100/80 p-0.5" role="tablist" aria-label="Preview layout">
            {([["table", "Table", Table2], ["exam", "By exam", LayoutList], ["section", "By section", Rows3], ["insights", "Insights", Sparkles]] as const)
              .filter(([value]) => views.includes(value))
              .map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={view === value}
                onClick={() => setView(value)}
                className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-bold transition sm:text-xs ${view === value ? "bg-white text-sky-700 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
              >
                <Icon size={13} /> {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* skill focus tabs */}
      {counts.parts > 0 && (
        <div className="mb-1 flex flex-wrap gap-0.5" role="tablist" aria-label="Show a single skill">
          <button
            type="button"
            role="tab"
            aria-selected={activeFocus === "all"}
            onClick={() => setFocus("all")}
            className={`inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold transition ${activeFocus === "all" ? "bg-slate-800 text-white shadow-sm" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"}`}
          >
            All <span className={activeFocus === "all" ? "text-slate-300" : "text-slate-400"}>{counts.parts}</span>
          </button>
          {SKILLS.filter((s) => counts.bySkill[s] > 0).map((s) => {
            const on = activeFocus === s;
            return (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setFocus(on ? "all" : s)}
                className={`inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold transition ${on ? `${SOLID[s]} text-white shadow-sm` : `bg-white ${HEAD[s]} ring-1 ring-slate-200 hover:bg-slate-50`}`}
              >
                {!on && <span className={`h-2 w-2 rounded-full ${BAR[s]}`} />}
                {SKILL_LABEL[s]} <span className={on ? "text-white/75" : "opacity-60"}>{counts.bySkill[s]}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* list */}
      <div className={`min-h-0 flex-1 overflow-auto rounded-2xl bg-slate-50 ring-1 ring-slate-200/70 ${(view === "table" || view === "insights") && entries.length > 0 ? "p-0" : "p-3"}`}>
        {entries.length === 0 ? (
          <div className="flex flex-col items-center gap-1.5 px-4 py-16 text-center">
            <span className="mb-1 flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-slate-400 shadow-sm ring-1 ring-slate-200">
              <Inbox size={24} />
            </span>
            <p className="text-sm font-black text-slate-700">{emptyTitle}</p>
            <p className="max-w-xs text-xs leading-5 text-slate-500">{emptyHint}</p>
          </div>
        ) : view === "insights" ? (
          <ReviewInsights entries={visible} />
        ) : view === "table" ? (
          <TableView entries={visible} />
        ) : view === "exam" ? (
          <div className="space-y-4">
            {days.map((day) => (
              <section key={day.key}>
                <DayHeader date={day.date} exams={day.items.length} parts={day.items.reduce((n, i) => n + i.entry.sections.length, 0)} />
                <div className="space-y-2.5">
                  {day.items.map(({ entry, index }) => (
                    <ExamCard
                      key={entry.key}
                      entry={entry}
                      open={isOpen(entry, index)}
                      onToggle={() => setOverrides((prev) => ({ ...prev, [entry.key]: !isOpen(entry, index) }))}
                    />
                  ))}
                </div>
              </section>
            ))}
            {moreButton}
          </div>
        ) : (
          <>
            <SectionView entries={shown} />
            {moreButton}
          </>
        )}
      </div>
    </div>
  );
}
