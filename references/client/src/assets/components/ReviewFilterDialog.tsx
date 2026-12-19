import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, CalendarRange, Layers3, SlidersHorizontal, X } from "lucide-react";
import ReviewSectionPicker, { ALL_SECTION_CODES } from "./ReviewSectionPicker";
import { formatDMY } from "@/assets/lib/reviewExport/parseReviews";

export type ReviewFilterValue = { from: string; to: string; codes: Set<string> };

type Preset = "7" | "30" | "month" | "all";
const PRESETS: Array<[Preset, string]> = [["7", "7 days"], ["30", "30 days"], ["month", "Month"], ["all", "All dates"]];

const toInputDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fromInputDate = (s: string) => {
  if (!s) return null;
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};

function presetRange(p: Preset): { from: string; to: string } {
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (p === "all") return { from: "", to: "" };
  if (p === "month") {
    return { from: toInputDate(new Date(end.getFullYear(), end.getMonth(), 1)), to: toInputDate(new Date(end.getFullYear(), end.getMonth() + 1, 0)) };
  }
  const start = new Date(end);
  start.setDate(start.getDate() - (Number(p) - 1));
  return { from: toInputDate(start), to: toInputDate(end) };
}

/** Default filter: exams from the last 7 days (today included), every section. */
export const DEFAULT_REVIEW_FILTER = (): ReviewFilterValue => ({ ...presetRange("7"), codes: new Set(ALL_SECTION_CODES) });

export const isDefaultReviewFilter = (f: ReviewFilterValue) => {
  const d = DEFAULT_REVIEW_FILTER();
  return f.from === d.from && f.to === d.to && f.codes.size === ALL_SECTION_CODES.length;
};

const fmtLong = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/**
 * Date-range + section filter shown in a dialog. Matching parts are displayed separately
 * so this dialog can focus on the filter controls.
 */
export default function ReviewFilterDialog({
  open,
  value,
  onApply,
  onClose,
}: {
  open: boolean;
  value: ReviewFilterValue;
  onApply: (next: ReviewFilterValue) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<ReviewFilterValue>(value);

  useEffect(() => {
    if (open) setDraft({ from: value.from, to: value.to, codes: new Set(value.codes) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const fromDate = fromInputDate(draft.from);
  const toDate = fromInputDate(draft.to);
  const rangeInvalid = !!(draft.from && draft.to && draft.from > draft.to);
  const activePreset = PRESETS.find(([p]) => {
    const r = presetRange(p);
    return r.from === draft.from && r.to === draft.to;
  })?.[0];
  const dayCount = fromDate && toDate && !rangeInvalid ? Math.round((toDate.getTime() - fromDate.getTime()) / 86400000) + 1 : null;

  if (!open) return null;

  const dateInput =
    "h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800 outline-none transition focus:border-sky-400 focus:ring-4 focus:ring-sky-100";

  return createPortal(
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-filter-title"
      onMouseDown={onClose}
    >
      <div
        className="flex max-h-[min(720px,calc(100dvh-2rem))] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-white/70 bg-white shadow-[0_24px_80px_rgba(15,23,42,0.24)] sm:max-h-[min(760px,calc(100dvh-3rem))]"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 bg-gradient-to-r from-sky-50 via-white to-violet-50 px-5 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-md">
              <SlidersHorizontal size={19} />
            </span>
            <div>
              <h2 id="review-filter-title" className="text-lg font-black tracking-tight text-slate-800 sm:text-xl">Filter reviews</h2>
              <p className="text-xs text-slate-500 sm:text-sm">Choose the dates and sections for your review library.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700" aria-label="Close filters">
            <X size={18} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto bg-slate-50/35">
          {/* controls */}
          <div className="mx-auto w-full max-w-3xl space-y-4 px-5 py-4 sm:px-6 sm:py-5">
            <section>
              <h3 className="mb-2 flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-500 sm:text-sm">
                <CalendarRange size={14} className="text-sky-600" /> Exam date
              </h3>
              <div className="grid grid-cols-4 gap-0.5 rounded-lg bg-slate-100 p-0.5 max-sm:grid-cols-2">
                {PRESETS.map(([p, label]) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={activePreset === p}
                    onClick={() => setDraft((d) => ({ ...d, ...presetRange(p) }))}
                    className={`h-9 rounded-md px-1 text-xs font-bold transition ${activePreset === p ? "bg-white text-sky-700 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-400">From</span>
                  <input type="date" value={draft.from} max={draft.to || undefined} onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))} className={dateInput} />
                </label>
                <ArrowRight size={14} className="mb-3 text-slate-300" />
                <label className="block">
                  <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-400">To</span>
                  <input type="date" value={draft.to} min={draft.from || undefined} onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))} className={dateInput} />
                </label>
              </div>
              <p className={`mt-2.5 rounded-lg px-3 py-2.5 text-sm font-semibold ${rangeInvalid ? "bg-rose-50 text-rose-700" : "bg-sky-50 text-sky-800"}`}>
                {rangeInvalid
                  ? "The start date is after the end date."
                  : fromDate && toDate
                  ? `${fmtLong(fromDate)} → ${fmtLong(toDate)} · ${dayCount} day${dayCount === 1 ? "" : "s"}`
                  : fromDate
                  ? `From ${fmtLong(fromDate)} onwards`
                  : toDate
                  ? `Up to ${fmtLong(toDate)}`
                  : "Every exam date"}
              </p>
            </section>

            <section>
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-slate-500">
                  <Layers3 size={15} className="text-violet-600" /> Sections
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold normal-case tracking-normal text-slate-500">
                    {draft.codes.size}/{ALL_SECTION_CODES.length}
                  </span>
                </h3>
                <div className="flex gap-2 text-sm font-bold">
                  <button type="button" onClick={() => setDraft((d) => ({ ...d, codes: new Set(ALL_SECTION_CODES) }))} className="text-sky-700 hover:underline">All</button>
                  <span className="text-slate-300">|</span>
                  <button type="button" onClick={() => setDraft((d) => ({ ...d, codes: new Set() }))} className="text-slate-500 hover:underline">None</button>
                </div>
              </div>
              <ReviewSectionPicker codes={draft.codes} onChange={(codes) => setDraft((d) => ({ ...d, codes }))} variant="rows" />
            </section>
          </div>

        </div>

        {/* footer */}
        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-white px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <button type="button" onClick={() => setDraft(DEFAULT_REVIEW_FILTER())} className="h-11 rounded-xl px-3 text-sm font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-700">
            Reset to last 7 days
          </button>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onClose} className="h-11 flex-1 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 sm:flex-none">
              Cancel
            </button>
            <button
              type="button"
              disabled={rangeInvalid || draft.codes.size === 0}
              onClick={() => { onApply(draft); onClose(); }}
              className="h-11 flex-1 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 px-5 text-sm font-bold text-white shadow-md transition hover:from-sky-600 hover:to-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
            >
              Apply filters
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
