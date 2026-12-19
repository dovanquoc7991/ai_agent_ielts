// Statistics + a simple, explainable forecast built from the filtered exam reviews.
//
// - Per section:  every question (passage / prompt / topic) that came up in a part (R1, W2, S1 …) and how many
//                  times it appeared in the selected range.
// - Matching:     the same question is recognised across exams even if the wording changes a little.
// - Forecast:   "chance to appear in the next exam" = recency-weighted share of exams that contained the
//               question, smoothed with one pseudo-exam so a single sighting never looks like a certainty.
//               For questions seen at least twice we also estimate when they usually return.
//
// It is a heuristic over recalled exam data, not a guarantee.
import { SKILLS, type ExamEntry, type Skill } from "./parseReviews";

const DAY = 86_400_000;

const STOP = new Set(
  "the a an and or of to in on at for with from by as is are was were be been being this that these those it its into than then them their there here which who whom whose what when where how why do does did have has had will would can could should may might not but if so such about over under between among your you our we they he she his her him us me my more most some any each very also just only own other another one two three four five six seven eight nine ten".split(
    " "
  )
);
/** Boilerplate that appears in almost every prompt and says nothing about the topic. */
const PROMPT_WORDS_RAW =
  "both below above show shown shows graph graphs chart charts pie bar table percentage following describe discuss opinion opinions view views give agree disagree extent think thing things something someone somewhere important time times year years people person say says said lot many much good bad new old make makes made use used using like well get gets going day days place places".split(
    " "
  );

const stem = (w: string) => (w.length > 5 && /(ing|ed)$/.test(w) ? w.replace(/(ing|ed)$/, "") : w.length > 4 ? w.replace(/(ies)$/, "y").replace(/s$/, "") : w);

/** Lower-cased content words paired with their stem (the stem is used for matching, the raw form for display). */
function words(text: string): Array<{ stem: string; raw: string }> {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w))
    .map((raw) => ({ stem: stem(raw), raw }));
}

export const tokenize = (text: string): string[] => words(text).map((w) => w.stem);

const PROMPT_WORDS = new Set(PROMPT_WORDS_RAW.map(stem));

const jaccard = (a: Set<string>, b: Set<string>) => {
  let inter = 0;
  a.forEach((x) => b.has(x) && inter++);
  return inter / (a.size + b.size - inter || 1);
};

function similar(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return false;
  // Short titles ("The Tasmanian Tiger") must match exactly; longer prompts may be reworded slightly.
  return a.size >= 4 && b.size >= 4 ? jaccard(a, b) >= 0.7 : a.size === b.size && jaccard(a, b) === 1;
}

type Item = { skill: Skill; code: string; text: string; tokens: Set<string>; entryKey: string; time: number | null };

export type Cluster = {
  id: string;
  skill: Skill;
  /** Wording of the most recent sighting. */
  text: string;
  codes: string[];
  /** Number of distinct exams that contained it (in this part). */
  count: number;
  firstSeen: number | null;
  lastSeen: number | null;
  /** 0..0.95 — chance it appears the next time this part is asked. */
  probability: number;
  avgGapDays: number | null;
  nextExpected: number | null;
  /** Returning "soon" = expected within two weeks (or already overdue). */
  due: "overdue" | "soon" | "later" | null;
};

/** One part of the exam (e.g. Reading part 1) and all the questions that came up in it. */
export type SectionStat = {
  code: string;
  skill: Skill;
  part: number;
  /** Exams in the range that asked this part. */
  exams: number;
  /** Most frequent first. */
  questions: Cluster[];
};

export type Insights = {
  examCount: number;
  partCount: number;
  distinctQuestions: number;
  repeatedQuestions: number;
  sections: SectionStat[];
  keywords: Array<{ word: string; count: number; skill: Skill }>;
  confidence: "low" | "medium" | "high";
  rangeDays: number | null;
};

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

function toItems(entries: ExamEntry[]): Item[] {
  const items: Item[] = [];
  entries.forEach((e) => {
    const time = e.date ? startOfDay(e.date) : null;
    e.sections.forEach((s) => {
      // Speaking part 1 lists several small topics ("Hometown, Paper, Apartment") — treat each as its own question.
      const pieces = s.skill === "S" && s.part === 1 ? s.text.split(/[,;/\n]|\band\b/i) : [s.text];
      pieces
        .map((p) => p.replace(/[.\s]+$/g, "").trim())
        .filter((p) => p.length > 1)
        .forEach((text) => {
          const tokens = new Set(tokenize(text));
          if (tokens.size) items.push({ skill: s.skill, code: s.code, text, tokens, entryKey: e.key, time });
        });
    });
  });
  return items;
}

/** Groups identical / near-identical questions (items must already belong to one part). */
function groupSimilar(list: Item[]) {
  const groups: Array<{ tokens: Set<string>; items: Item[] }> = [];
  list.forEach((item) => {
    const hit = groups.find((g) => similar(g.tokens, item.tokens));
    if (hit) {
      hit.items.push(item);
      if (item.tokens.size > hit.tokens.size) hit.tokens = item.tokens;
    } else {
      groups.push({ tokens: item.tokens, items: [item] });
    }
  });
  return groups;
}

export function buildInsights(entries: ExamEntry[], now: Date = new Date()): Insights {
  const today = startOfDay(now);
  const times = entries.filter((e) => e.date).map((e) => startOfDay(e.date as Date));
  const rangeDays = times.length ? Math.round((Math.max(...times) - Math.min(...times)) / DAY) + 1 : null;
  const tau = Math.min(60, Math.max(7, (rangeDays ?? 21) / 3)); // recency half-life-ish, in days

  const weightOf = (e: ExamEntry) => (e.date ? Math.exp(-Math.max(0, (today - startOfDay(e.date)) / DAY) / tau) : 0.5);
  const examWeight = new Map(entries.map((e) => [e.key, weightOf(e)]));

  const items = toItems(entries).sort((a, b) => (a.time ?? 0) - (b.time ?? 0));

  /* ---- one block per part: its questions and how often each came up ---- */
  const codes = Array.from(new Set(entries.flatMap((e) => e.sections.map((s) => s.code)))).sort(
    (a, b) => SKILLS.indexOf(a[0] as Skill) - SKILLS.indexOf(b[0] as Skill) || Number(a.slice(1)) - Number(b.slice(1))
  );

  const byHot = (a: Cluster, b: Cluster) => b.count - a.count || (b.lastSeen ?? 0) - (a.lastSeen ?? 0);

  const sections: SectionStat[] = codes.map((code) => {
    const skill = code[0] as Skill;
    const examsWithCode = entries.filter((e) => e.sections.some((s) => s.code === code));
    const denom = examsWithCode.reduce((n, e) => n + (examWeight.get(e.key) ?? 0), 0);

    const questions: Cluster[] = groupSimilar(items.filter((i) => i.code === code))
      .map((g, i) => {
        const examKeys = Array.from(new Set(g.items.map((x) => x.entryKey)));
        const dates = Array.from(new Set(g.items.map((x) => x.time).filter((t): t is number => t !== null))).sort((a, b) => a - b);
        const num = examKeys.reduce((n, k) => n + (examWeight.get(k) ?? 0), 0);
        const last = dates.length ? dates[dates.length - 1] : null;
        let avgGapDays: number | null = null;
        let nextExpected: number | null = null;
        let due: Cluster["due"] = null;
        if (dates.length >= 2 && last !== null) {
          avgGapDays = Math.max(1, Math.round((last - dates[0]) / DAY / (dates.length - 1)));
          nextExpected = last + avgGapDays * DAY;
          due = nextExpected < today ? "overdue" : nextExpected - today <= 14 * DAY ? "soon" : "later";
        }
        return {
          id: `${code}-${i}`,
          skill,
          text: g.items[g.items.length - 1].text,
          codes: [code],
          count: examKeys.length,
          firstSeen: dates[0] ?? null,
          lastSeen: last,
          // Smoothed with one pseudo-exam so a single sighting never looks certain.
          probability: Math.min(0.95, num / (denom + 1)),
          avgGapDays,
          nextExpected,
          due,
        };
      })
      .sort(byHot);

    return { code, skill, part: Number(code.slice(1)), exams: examsWithCode.length, questions };
  });

  /* ---- keywords ---- */
  const freq = new Map<string, { count: number; bySkill: Record<Skill, number>; raws: Map<string, number> }>();
  items.forEach((it) => {
    const seen = new Set<string>();
    words(it.text).forEach(({ stem: w, raw }) => {
      if (PROMPT_WORDS.has(w) || w.length < 4 || seen.has(w)) return;
      seen.add(w);
      const f = freq.get(w) ?? { count: 0, bySkill: { L: 0, R: 0, W: 0, S: 0 }, raws: new Map<string, number>() };
      f.count++;
      f.bySkill[it.skill]++;
      f.raws.set(raw, (f.raws.get(raw) ?? 0) + 1);
      freq.set(w, f);
    });
  });
  const keywords = Array.from(freq.entries())
    .map(([stemmed, f]) => ({
      // Show the form people actually wrote ("service", not "servic").
      word: Array.from(f.raws.entries()).sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0]?.[0] ?? stemmed,
      count: f.count,
      skill: SKILLS.reduce((best, s) => (f.bySkill[s] > f.bySkill[best] ? s : best), "L" as Skill),
    }))
    .filter((k) => k.count >= 2)
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
    .slice(0, 18);

  const all = sections.flatMap((s) => s.questions);
  return {
    examCount: entries.length,
    partCount: entries.reduce((n, e) => n + e.sections.length, 0),
    distinctQuestions: all.length,
    repeatedQuestions: all.filter((q) => q.count >= 2).length,
    sections,
    keywords,
    confidence: entries.length < 4 ? "low" : entries.length < 10 ? "medium" : "high",
    rangeDays,
  };
}
