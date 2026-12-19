import { Check } from "lucide-react";
import { SKILLS, SKILL_LABEL, SKILL_PARTS, type Skill } from "@/assets/lib/reviewExport/parseReviews";

export const ALL_SECTION_CODES = SKILLS.flatMap((s) => SKILL_PARTS[s].map((p) => `${s}${p}`));

export const SKILL_TONE: Record<Skill, { on: string; ring: string; text: string; dot: string }> = {
  L: { on: "bg-sky-600 text-white border-sky-600", ring: "border-sky-200 bg-sky-50/60", text: "text-sky-700", dot: "bg-sky-500" },
  R: { on: "bg-emerald-600 text-white border-emerald-600", ring: "border-emerald-200 bg-emerald-50/60", text: "text-emerald-700", dot: "bg-emerald-500" },
  W: { on: "bg-violet-600 text-white border-violet-600", ring: "border-violet-200 bg-violet-50/60", text: "text-violet-700", dot: "bg-violet-500" },
  S: { on: "bg-amber-500 text-white border-amber-500", ring: "border-amber-200 bg-amber-50/60", text: "text-amber-700", dot: "bg-amber-500" },
};

/** Human summary of the selection, e.g. "Listening · R2, R3 · Writing". */
export function describeSections(codes: Set<string>) {
  return SKILLS.map((s) => {
    const parts = SKILL_PARTS[s].filter((p) => codes.has(`${s}${p}`));
    if (!parts.length) return null;
    return parts.length === SKILL_PARTS[s].length ? SKILL_LABEL[s] : parts.map((p) => `${s}${p}`).join(", ");
  })
    .filter(Boolean)
    .join(" · ");
}

type Variant = "cards" | "rows";

/**
 * Skill groups with per-part toggles (L1–L4, R1–R3, W1–W2, S1–S3). Shared by the admin export and the student filter.
 * - `cards`: one tinted card per skill (roomy, used in the export dialog).
 * - `rows`: one compact line per skill (used in the filter dialog's side column).
 */
export default function ReviewSectionPicker({
  codes,
  onChange,
  compact = false,
  stack = false,
  variant = "cards",
}: {
  codes: Set<string>;
  onChange: (next: Set<string>) => void;
  compact?: boolean;
  /** One skill per row (for narrow side columns). Only for the `cards` variant. */
  stack?: boolean;
  variant?: Variant;
}) {
  const toggleCode = (code: string) => {
    const next = new Set(codes);
    next.has(code) ? next.delete(code) : next.add(code);
    onChange(next);
  };

  const toggleSkill = (skill: Skill) => {
    const next = new Set(codes);
    const all = SKILL_PARTS[skill].every((p) => next.has(`${skill}${p}`));
    SKILL_PARTS[skill].forEach((p) => (all ? next.delete(`${skill}${p}`) : next.add(`${skill}${p}`)));
    onChange(next);
  };

  const chips = (skill: Skill, small = false) =>
    SKILL_PARTS[skill].map((p) => {
      const code = `${skill}${p}`;
      const on = codes.has(code);
      return (
        <button
          key={code}
          type="button"
          aria-pressed={on}
          onClick={() => toggleCode(code)}
          className={`inline-flex items-center justify-center gap-1 rounded-lg border text-xs font-bold transition ${small ? "h-8 min-w-[2.5rem] px-2" : "h-9 min-w-[3rem] px-2.5"} ${on ? SKILL_TONE[skill].on : "border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-700"}`}
        >
          {on && !small && <Check size={11} strokeWidth={3} />}{code}
        </button>
      );
    });

  const skillCheckbox = (skill: Skill) => {
    const selected = SKILL_PARTS[skill].filter((p) => codes.has(`${skill}${p}`)).length;
    const all = selected === SKILL_PARTS[skill].length;
    return (
      <input
        type="checkbox"
        checked={all}
        ref={(el) => { if (el) el.indeterminate = selected > 0 && !all; }}
        onChange={() => toggleSkill(skill)}
        className="h-[18px] w-[18px] shrink-0 accent-sky-600"
        aria-label={`Select all ${SKILL_LABEL[skill]} parts`}
      />
    );
  };

  if (variant === "rows") {
    return (
      <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {SKILLS.map((skill) => (
          <div key={skill} className="flex items-center gap-2.5 px-3 py-2.5">
            <label className="flex w-[118px] shrink-0 cursor-pointer items-center gap-2">
              {skillCheckbox(skill)}
              <span className={`flex items-center gap-1.5 text-xs font-bold sm:text-sm ${SKILL_TONE[skill].text}`}>
                <span className={`h-2 w-2 rounded-full ${SKILL_TONE[skill].dot}`} />
                {SKILL_LABEL[skill]}
              </span>
            </label>
            <div className="flex flex-wrap gap-1.5">{chips(skill, true)}</div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className={`grid gap-2 ${stack ? "grid-cols-1" : compact ? "sm:grid-cols-2 xl:grid-cols-4" : "gap-3 sm:grid-cols-2"}`}>
      {SKILLS.map((skill) => {
        const tone = SKILL_TONE[skill];
        const parts = SKILL_PARTS[skill];
        const selected = parts.filter((p) => codes.has(`${skill}${p}`)).length;
        return (
          <div key={skill} className={`rounded-2xl border ${compact ? "p-2.5" : "p-3"} ${tone.ring}`}>
            <label className="flex cursor-pointer items-center justify-between gap-2">
              <span className={`text-sm font-bold ${tone.text}`}>{SKILL_LABEL[skill]}</span>
              <span className="flex items-center gap-2 text-xs text-slate-500">
                {selected}/{parts.length}
                {skillCheckbox(skill)}
              </span>
            </label>
            <div className="mt-2 flex flex-wrap gap-1.5">{chips(skill)}</div>
          </div>
        );
      })}
    </div>
  );
}
