import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CalendarClock, ChevronDown, Flame, Info, ListOrdered, Sparkles, Tags } from "lucide-react";
import { SKILLS, SKILL_LABEL, type ExamEntry, type Skill } from "@/assets/lib/reviewExport/parseReviews";
import { buildInsights, type Cluster, type SectionStat } from "@/assets/lib/reviewExport/insights";

const COLOR: Record<Skill, string> = { L: "#0ea5e9", R: "#10b981", W: "#8b5cf6", S: "#f59e0b" };
const TEXT: Record<Skill, string> = { L: "text-sky-700", R: "text-emerald-700", W: "text-violet-700", S: "text-amber-700" };
const PILL: Record<Skill, string> = {
  L: "bg-sky-50 text-sky-700 ring-sky-200",
  R: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  W: "bg-violet-50 text-violet-700 ring-violet-200",
  S: "bg-amber-50 text-amber-700 ring-amber-200",
};
const ROW_H = 46;

const short = (t: number | null) => (t ? new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "—");
const pct = (p: number) => `${Math.round(p * 100)}%`;
const level = (p: number) =>
  p >= 0.35
    ? { label: "High", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200" }
    : p >= 0.15
    ? { label: "Medium", cls: "bg-amber-50 text-amber-700 ring-amber-200" }
    : { label: "Low", cls: "bg-slate-100 text-slate-600 ring-slate-200" };
const clamp = (lines: number) => ({ display: "-webkit-box", WebkitLineClamp: lines, WebkitBoxOrient: "vertical" as const, overflow: "hidden" });
const partName = (s: SectionStat) => `${SKILL_LABEL[s.skill]} · Part ${s.part}`;

/** Narrow screens get a narrower label column in the horizontal charts. */
function useNarrow() {
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 640px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 640px)");
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return narrow;
}

/** Greedy word wrap for SVG text; the last line gets an ellipsis when the text is longer. */
function wrap(text: string, width: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let cur = "";
  for (let i = 0; i < words.length; i++) {
    const next = cur ? `${cur} ${words[i]}` : words[i];
    if (next.length <= width || !cur) {
      cur = next;
    } else {
      lines.push(cur);
      cur = words[i];
    }
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  const used = lines.join(" ").length;
  const out = lines.slice(0, maxLines).map((l) => (l.length > width ? `${l.slice(0, width - 1)}…` : l));
  if (used < text.replace(/\s+/g, " ").trim().length) out[out.length - 1] = `${out[out.length - 1].replace(/…$/, "").slice(0, width - 1)}…`;
  return out;
}

function Card({ icon, title, hint, children }: { icon: ReactNode; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-sky-100/80 bg-white p-4 shadow-[0_4px_16px_rgba(14,165,233,0.06)]">
      <header className="mb-3 flex items-start gap-2.5">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-100 text-sky-700 ring-1 ring-sky-200">{icon}</span>
        <div>
          <h4 className="text-sm font-black tracking-tight text-slate-800">{title}</h4>
          {hint && <p className="text-xs leading-5 text-slate-500">{hint}</p>}
        </div>
      </header>
      {children}
    </section>
  );
}

function Stat({ label, value, tone = "text-slate-800" }: { label: string; value: number | string; tone?: string }) {
  const accent = label === "Exams"
    ? "border-sky-200 bg-sky-50/70"
    : label === "Parts"
    ? "border-indigo-200 bg-indigo-50/60"
    : label === "Distinct questions"
    ? "border-emerald-200 bg-emerald-50/60"
    : "border-amber-200 bg-amber-50/60";
  return (
    <div className={`rounded-2xl border px-3.5 py-3 shadow-[0_2px_10px_rgba(15,23,42,0.04)] ${accent}`}>
      <div className="text-[10.5px] font-black uppercase tracking-wider text-slate-500">{label}</div>
      <div className={`mt-0.5 text-2xl font-black tracking-tight ${tone}`}>{value}</div>
    </div>
  );
}

function Legend() {
  return (
    <div className="mt-2 flex flex-wrap justify-center gap-3 text-[11px] font-bold text-slate-500">
      {SKILLS.map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: COLOR[s] }} />
          {SKILL_LABEL[s]}
        </span>
      ))}
    </div>
  );
}

/* ---------- shared chart pieces ---------- */
type TickProps = { x?: number; y?: number; payload?: { value: string } };

/** Y-axis label: small bold code on the first line, the question wrapped below. */
function questionTick(rows: Array<{ id: string; label: string; text: string }>, chars: number) {
  return function Tick({ x = 0, y = 0, payload }: TickProps) {
    const row = rows.find((r) => r.id === payload?.value);
    if (!row) return <g />;
    const lines = wrap(row.text, chars, 2);
    const top = -((lines.length - 1) * 7);
    return (
      <g transform={`translate(${x},${y})`}>
        {lines.map((line, i) => (
          <text key={i} x={-8} y={top + i * 14} dy={4} textAnchor="end" fontSize={12} fontWeight={i === 0 ? 700 : 600} fill={i === 0 ? "#1e293b" : "#475569"}>
            {i === 0 && row.label ? <tspan fill="#94a3b8" fontWeight={800}>{row.label} </tspan> : null}
            {line}
          </text>
        ))}
      </g>
    );
  };
}

type QRow = { id: string; label: string; text: string; count: number; q: Cluster };

function QuestionTip({ active, payload, exams }: { active?: boolean; payload?: Array<{ payload: QRow }>; exams: number }) {
  if (!active || !payload?.length) return null;
  const { q } = payload[0].payload;
  return (
    <div className="max-w-[320px] rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs shadow-lg">
      <p className="mb-1.5 font-bold leading-snug text-slate-800">{q.text}</p>
      <div className="space-y-0.5 text-slate-600">
        <div>
          Seen <b>×{q.count}</b> in <b>{exams}</b> exam{exams === 1 ? "" : "s"} ({pct(q.count / Math.max(1, exams))})
        </div>
        <div>
          Chance next time <b>{pct(q.probability)}</b> · last seen {short(q.lastSeen)}
        </div>
        {q.avgGapDays !== null && (
          <div>
            Usually every ~{q.avgGapDays} days · {q.due === "overdue" ? "due now" : `next ~${short(q.nextExpected)}`}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- 1. most likely next ---------- */
function Picks({ rows, narrow }: { rows: Array<{ id: string; label: string; text: string; percent: number; skill: Skill; q: Cluster; exams: number }>; narrow: boolean }) {
  const Tick = useMemo(() => questionTick(rows, narrow ? 16 : 34), [rows, narrow]);
  return (
    <>
      <div style={{ height: rows.length * ROW_H + 36 }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 40, left: 4, bottom: 4 }} barCategoryGap={12}>
            <CartesianGrid horizontal={false} stroke="#e2e8f0" strokeDasharray="3 3" />
            <XAxis type="number" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v) => `${v}%`} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#94a3b8" }} />
            <YAxis type="category" dataKey="id" width={narrow ? 130 : 270} tickLine={false} axisLine={false} interval={0} tick={Tick} />
            <Tooltip cursor={{ fill: "rgba(148,163,184,0.12)" }} content={(p) => <QuestionTip active={p.active} payload={p.payload as never} exams={(p.payload?.[0]?.payload as { exams: number } | undefined)?.exams ?? 0} />} />
            <Bar dataKey="percent" radius={[0, 8, 8, 0]} barSize={18} isAnimationActive={false}>
              <LabelList dataKey="percent" position="right" formatter={(v: unknown) => `${v}%`} style={{ fontSize: 12, fontWeight: 800, fill: "#334155" }} />
              {rows.map((r) => (
                <Cell key={r.id} fill={COLOR[r.skill]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Legend />
    </>
  );
}

/* ---------- 2. one chart per section ---------- */
function QuestionDetails({ s, list }: { s: SectionStat; list: Cluster[] }) {
  return (
    <ul className="space-y-2 px-3 pb-3">
      {list.map((q) => {
        const lv = level(q.probability);
        return (
          <li key={q.id} className="flex items-start gap-3 rounded-xl bg-slate-50/80 px-3 py-2.5 ring-1 ring-slate-200/60">
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold leading-snug text-slate-800" style={clamp(3)} title={q.text}>
                {q.text}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                <b className="text-slate-700">×{q.count}</b>
                <span>· {pct(q.count / Math.max(1, s.exams))} of exams</span>
                <span>· last {short(q.lastSeen)}</span>
                {q.avgGapDays !== null && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-white px-1.5 py-0.5 ring-1 ring-slate-200">
                    <CalendarClock size={11} />
                    every ~{q.avgGapDays}d ·{" "}
                    {q.due === "overdue" ? <b className="text-amber-700">due now</b> : <b className={q.due === "soon" ? "text-emerald-700" : "text-slate-600"}>~{short(q.nextExpected)}</b>}
                  </span>
                )}
              </div>
            </div>
            <div className="w-[58px] shrink-0 text-center" title="Estimated chance this question comes up the next time this part is asked">
              <div className="text-base font-black leading-none tracking-tight text-slate-800">{pct(q.probability)}</div>
              <span className={`mt-1 inline-block rounded-full px-1.5 py-0.5 text-[10px] font-black ring-1 ${lv.cls}`}>{lv.label}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function SectionChart({ s, narrow }: { s: SectionStat; narrow: boolean }) {
  const [details, setDetails] = useState(false);
  // Every question of the part is drawn — no cap.
  const list = s.questions;
  const rows: QRow[] = useMemo(() => list.map((q) => ({ id: q.id, label: "", text: q.text, count: q.count, q })), [list]);
  const Tick = useMemo(() => questionTick(rows, narrow ? 16 : 34), [rows, narrow]);
  const repeated = s.questions.filter((q) => q.count >= 2).length;
  const max = Math.max(s.exams, ...s.questions.map((q) => q.count));

  return (
    <section id={`ins-${s.code}`} className="scroll-mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-100 px-4 py-3" style={{ boxShadow: `inset 4px 0 0 ${COLOR[s.skill]}` }}>
        <span className={`inline-flex h-7 min-w-[2.5rem] items-center justify-center rounded-lg px-2 text-xs font-black ring-1 ${PILL[s.skill]}`}>{s.code}</span>
        <h4 className={`text-sm font-black tracking-tight ${TEXT[s.skill]}`}>{partName(s)}</h4>
        <span className="ml-auto text-xs font-semibold text-slate-500">
          asked in <b className="text-slate-700">{s.exams}</b> exam{s.exams === 1 ? "" : "s"} · <b className="text-slate-700">{s.questions.length}</b> question{s.questions.length === 1 ? "" : "s"}
          {repeated > 0 && (
            <>
              {" "}
              · <b className="text-sky-700">{repeated} repeated</b>
            </>
          )}
        </span>
      </header>

      <div className="px-2 pt-3" style={{ height: rows.length * ROW_H + 44 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 40, left: 4, bottom: 4 }} barCategoryGap={12}>
            <CartesianGrid horizontal={false} stroke="#e2e8f0" strokeDasharray="3 3" />
            <XAxis
              type="number"
              domain={[0, max]}
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 11, fill: "#94a3b8" }}
              label={{ value: "times asked in the selected dates", position: "insideBottomRight", offset: -2, fontSize: 10, fill: "#94a3b8" }}
            />
            <YAxis type="category" dataKey="id" width={narrow ? 130 : 270} tickLine={false} axisLine={false} interval={0} tick={Tick} />
            <Tooltip cursor={{ fill: "rgba(148,163,184,0.12)" }} content={(p) => <QuestionTip active={p.active} payload={p.payload as never} exams={s.exams} />} />
            <Bar dataKey="count" radius={[0, 8, 8, 0]} barSize={18} isAnimationActive={false}>
              <LabelList dataKey="count" position="right" formatter={(v: unknown) => `×${v}`} style={{ fontSize: 12, fontWeight: 800, fill: "#334155" }} />
              {rows.map((r) => (
                <Cell key={r.id} fill={COLOR[s.skill]} fillOpacity={r.count >= 2 ? 1 : 0.55} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-2 text-xs">
        <span className="text-[11px] text-slate-400">Solid bars = asked more than once. Hover a bar for the full question and forecast.</span>
        <span className="flex items-center gap-3 font-bold text-sky-700">
          <button type="button" onClick={() => setDetails((v) => !v)} aria-expanded={details} className="inline-flex items-center gap-1 hover:underline">
            Details & forecast <ChevronDown size={13} className={details ? "rotate-180" : ""} />
          </button>
        </span>
      </footer>
      {details && (
        <div className="border-t border-slate-100 bg-slate-50/40 pt-3">
          <QuestionDetails s={s} list={list} />
        </div>
      )}
    </section>
  );
}

/** Charts (forecast, one per part) built from the reviews currently filtered. */
export default function ReviewInsights({ entries }: { entries: ExamEntry[] }) {
  const ins = useMemo(() => buildInsights(entries), [entries]);
  const narrow = useNarrow();

  const picks = useMemo(
    () =>
      ins.sections
        .map((s) => {
          const top = [...s.questions].sort((a, b) => b.probability - a.probability || b.count - a.count)[0];
          return top ? { id: top.id, label: s.code, text: top.text, percent: Math.round(top.probability * 100), skill: s.skill, q: top, exams: s.exams } : null;
        })
        .filter((x): x is NonNullable<typeof x> => !!x),
    [ins]
  );
  const kwMax = Math.max(1, ...ins.keywords.map((k) => k.count));
  const lowData = ins.confidence === "low";

  const jump = (code: string) => document.getElementById(`ins-${code}`)?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <div className="space-y-3.5 p-3">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Stat label="Exams" value={ins.examCount} />
        <Stat label="Parts" value={ins.partCount} />
        <Stat label="Distinct questions" value={ins.distinctQuestions} />
        <Stat label="Repeated" value={ins.repeatedQuestions} tone="text-sky-700" />
      </div>

      <div className={`flex items-start gap-2 rounded-xl px-3 py-2.5 text-xs leading-5 ${lowData ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200" : "bg-sky-50 text-sky-900 ring-1 ring-sky-100"}`}>
        <Info size={15} className="mt-0.5 shrink-0" />
        <span>
          {lowData
            ? `Only ${ins.examCount} exam${ins.examCount === 1 ? "" : "s"} in this range — treat the percentages as a rough guide and widen the date range for better estimates.`
            : `Based on ${ins.examCount} exams over ${ins.rangeDays ?? "?"} days. Recent exams count more. Percentages are estimates from past patterns, not a guarantee.`}
        </span>
      </div>

      {ins.sections.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-400">No questions in this range.</p>
      ) : (
        <>
          <Card icon={<Sparkles size={15} />} title="Most likely next, per section" hint="Chance that the top question of each part comes up the next time that part is asked.">
            <Picks rows={picks} narrow={narrow} />
          </Card>

          <Card icon={<ListOrdered size={15} />} title="Questions by section" hint="One chart per part: every question that came up in it and how many times it appeared in the selected dates.">
            <div className="mb-3 flex flex-wrap gap-1.5">
              {ins.sections.map((s) => (
                <button
                  key={s.code}
                  type="button"
                  onClick={() => jump(s.code)}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-black ring-1 transition hover:brightness-95 ${PILL[s.skill]}`}
                >
                  {s.code} <span className="font-bold opacity-60">{s.questions.length}</span>
                </button>
              ))}
            </div>
            <div className="space-y-3">
              {ins.sections.map((s) => (
                <SectionChart key={s.code} s={s} narrow={narrow} />
              ))}
            </div>
          </Card>

          <Card icon={<Tags size={15} />} title="Hot keywords" hint="Words that keep showing up across questions.">
            {ins.keywords.length ? (
              <div className="flex flex-wrap gap-1.5">
                {ins.keywords.map((k) => (
                  <span
                    key={k.word}
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-bold ring-1 ${PILL[k.skill]}`}
                    style={{ fontSize: `${11 + Math.round((k.count / kwMax) * 4)}px` }}
                  >
                    {k.count >= 3 && <Flame size={11} />}
                    {k.word}
                    <span className="opacity-60">×{k.count}</span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-slate-200 px-3 py-5 text-center text-xs text-slate-400">No keyword appears more than once.</p>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
