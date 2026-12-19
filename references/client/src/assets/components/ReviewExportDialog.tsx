import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CalendarRange, FileDown, Layers3, Loader2, X } from "lucide-react";
import { filterEntries, formatDMY, parseReviewPosts, type ReviewPost } from "@/assets/lib/reviewExport/parseReviews";
import ReviewSectionPicker, { ALL_SECTION_CODES as ALL_CODES, describeSections } from "./ReviewSectionPicker";
import ReviewPartsPreview from "./ReviewPartsPreview";
import { buildReviewDocx, downloadBlob, type GroupBy } from "@/assets/lib/reviewExport/docx";
import { useToast } from "@/assets/hooks/use-toast";

const toInputDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fromInputDate = (s: string) => {
  if (!s) return null;
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};

type Preset = "7" | "30" | "month" | "all";

export default function ReviewExportDialog({
  open,
  onClose,
  posts,
}: {
  open: boolean;
  onClose: () => void;
  posts: ReviewPost[];
}) {
  const { toast } = useToast();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [codes, setCodes] = useState<Set<string>>(() => new Set(ALL_CODES));

  const [includeOtherParts, setIncludeOtherParts] = useState(true);
  const [groupBy, setGroupBy] = useState<GroupBy>("exam");
  const [exporting, setExporting] = useState(false);

  // Parse once per data change (DOMParser over every post).
  const entries = useMemo(() => (open ? parseReviewPosts(posts) : []), [posts, open]);

  // Default range: the latest exam month present in the data.
  useEffect(() => {
    if (!open || from || to) return;
    const dated = entries.filter((e) => e.date).map((e) => e.date as Date);
    if (!dated.length) return;
    const latest = new Date(Math.max(...dated.map((d) => d.getTime())));
    setFrom(toInputDate(new Date(latest.getFullYear(), latest.getMonth(), 1)));
    setTo(toInputDate(new Date(latest.getFullYear(), latest.getMonth() + 1, 0)));
  }, [open, entries, from, to]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !exporting && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, exporting, onClose]);

  const fromDate = fromInputDate(from);
  const toDate = fromInputDate(to);
  const rangeInvalid = !!(fromDate && toDate && fromDate > toDate);

  const result = useMemo(
    () => (rangeInvalid ? [] : filterEntries(entries, { from: fromDate, to: toDate, codes, includeOtherParts })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries, from, to, codes, includeOtherParts, rangeInvalid]
  );
  const itemCount = result.reduce((n, e) => n + e.sections.length, 0);
  const fallbackCount = result.filter((e) => e.dateSource !== "content").length;
  const undatedPosts = posts.length - new Set(entries.map((e) => e.postId)).size;

  if (!open) return null;

  const applyPreset = (p: Preset) => {
    const today = new Date();
    const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (p === "all") { setFrom(""); setTo(""); return; }
    if (p === "month") {
      setFrom(toInputDate(new Date(end.getFullYear(), end.getMonth(), 1)));
      setTo(toInputDate(new Date(end.getFullYear(), end.getMonth() + 1, 0)));
      return;
    }
    const start = new Date(end);
    start.setDate(start.getDate() - (Number(p) - 1));
    setFrom(toInputDate(start));
    setTo(toInputDate(end));
  };

  const selectedLabel = describeSections(codes);

  const rangeLabel = fromDate || toDate
    ? `${fromDate ? formatDMY(fromDate) : "…"} – ${toDate ? formatDMY(toDate) : "…"}`
    : "All dates";

  const doExport = async () => {
    if (!result.length) return;
    setExporting(true);
    try {
      const blob = await buildReviewDocx(result, {
        title: "IELTS Exam Reviews",
        subtitle: `${rangeLabel}  |  Sections: ${selectedLabel || "—"}  |  ${result.length} exam(s), ${itemCount} item(s)  |  Exported ${formatDMY(new Date())}`,
        groupBy,
      });
      const stamp = (d: Date | null) => (d ? toInputDate(d) : "all");
      downloadBlob(blob, `ielts-reviews_${stamp(fromDate)}_${stamp(toDate)}.docx`);
      toast({ title: "Export ready", description: `${result.length} exam(s) and ${itemCount} item(s) exported to Word.` });
      onClose();
    } catch (e) {
      toast({ title: "Export failed", description: (e as Error).message, variant: "destructive" });
    } finally {
      setExporting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[1000] flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-export-title"
      onMouseDown={() => !exporting && onClose()}
    >
      <div
        className="flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl lg:h-[88dvh]"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 bg-gradient-to-r from-sky-50 via-white to-violet-50 px-5 py-4 sm:px-6">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-md">
              <FileDown size={20} />
            </span>
            <div>
              <h2 id="review-export-title" className="text-lg font-black tracking-tight text-slate-800">Export reviews to Word</h2>
              <p className="text-sm text-slate-500">Choose an exam-date range and the sections to include.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} disabled={exporting} className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700" aria-label="Close export dialog">
            <X size={18} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto lg:grid lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] lg:overflow-hidden">
          <div className="space-y-6 px-5 py-5 sm:px-6 lg:overflow-y-auto">
          {/* date range */}
          <section>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-700"><CalendarRange size={16} className="text-sky-600" /> Exam date range</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-500">From</span>
                <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 outline-none transition focus:border-sky-400 focus:bg-white focus:ring-4 focus:ring-sky-100" />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-500">To</span>
                <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 outline-none transition focus:border-sky-400 focus:bg-white focus:ring-4 focus:ring-sky-100" />
              </label>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {([["7", "Last 7 days"], ["30", "Last 30 days"], ["month", "This month"], ["all", "All dates"]] as Array<[Preset, string]>).map(([p, label]) => (
                <button key={p} type="button" onClick={() => applyPreset(p)} className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-600 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700">
                  {label}
                </button>
              ))}
            </div>
            {rangeInvalid && <p className="mt-2 text-xs font-semibold text-rose-600">The start date is after the end date.</p>}
            <p className="mt-2 text-xs text-slate-500">The date is read from the line that starts the exam, e.g. <b>28.11.2026 BC Lancaster</b>.</p>
          </section>

          {/* sections */}
          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-700"><Layers3 size={16} className="text-violet-600" /> Sections</h3>
              <div className="flex gap-2">
                <button type="button" onClick={() => setCodes(new Set(ALL_CODES))} className="text-xs font-semibold text-sky-700 hover:underline">Select all</button>
                <span className="text-slate-300">|</span>
                <button type="button" onClick={() => setCodes(new Set())} className="text-xs font-semibold text-slate-500 hover:underline">Clear</button>
              </div>
            </div>
            <ReviewSectionPicker codes={codes} onChange={setCodes} />
            <label className="mt-3 flex items-center gap-2 text-xs text-slate-600">
              <input type="checkbox" checked={includeOtherParts} onChange={(e) => setIncludeOtherParts(e.target.checked)} className="h-4 w-4 accent-sky-600" />
              When a whole skill is selected, also include unusual codes (e.g. S4, R4).
            </label>
          </section>

          {/* grouping */}
          <section>
            <h3 className="mb-3 text-sm font-bold text-slate-700">Word layout</h3>
            <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
              {([
                ["table", "Table", "Date | Exam | Part | Content, one row per part"],
                ["exam", "Group by exam date", "28.11.2026 BC → Listening → L1, L2…"],
                ["section", "Group by section", "Listening → L1 → every exam's L1…"],
              ] as Array<[GroupBy, string, string]>).map(([value, title, hint]) => (
                <label key={value} className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3 transition ${groupBy === value ? "border-sky-400 bg-sky-50 ring-2 ring-sky-100" : "border-slate-200 hover:border-slate-300"}`}>
                  <input type="radio" name="review-export-group" checked={groupBy === value} onChange={() => setGroupBy(value)} className="mt-1 accent-sky-600" />
                  <span>
                    <span className="block text-sm font-semibold text-slate-800">{title}</span>
                    <span className="block text-xs text-slate-500">{hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </section>

          </div>

          {/* preview: exactly what will be written to the file */}
          <div className="flex min-h-0 flex-col border-t border-slate-100 bg-gradient-to-b from-slate-50/80 to-white px-5 py-5 sm:px-6 lg:overflow-hidden lg:border-l lg:border-t-0">
            <ReviewPartsPreview
              entries={result}
              view={groupBy}
              onViewChange={(v) => v !== "insights" && setGroupBy(v)}
              views={["table", "exam", "section"]}
              title="What will be exported"
              emptyTitle="Nothing to export"
              emptyHint={rangeInvalid ? "The start date is after the end date." : codes.size === 0 ? "Select at least one section." : "No reviews match this date range and these sections."}
              className="lg:flex-1"
            />
            {(fallbackCount > 0 || undatedPosts > 0) && (
              <p className="mt-3 flex items-start gap-1.5 text-xs text-amber-700">
                <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                <span>
                  {fallbackCount > 0 && `${fallbackCount} exam(s) have no date line, so the title/created date is used. `}
                  {undatedPosts > 0 && `${undatedPosts} review(s) have no lines like "L1:" / "W2:" and are skipped.`}
                </span>
              </p>
            )}
          </div>
        </div>

        {/* footer */}
        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/80 px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span className="text-xs text-slate-500">{rangeLabel} · {selectedLabel || "no sections"}</span>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} disabled={exporting} className="h-10 flex-1 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 sm:flex-none">
              Cancel
            </button>
            <button
              type="button"
              onClick={doExport}
              disabled={exporting || !result.length}
              className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 px-5 text-sm font-bold text-white shadow-md transition hover:from-sky-600 hover:to-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
            >
              {exporting ? <Loader2 size={16} className="animate-spin" /> : <FileDown size={16} />}
              {exporting ? "Exporting…" : "Export .docx"}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
