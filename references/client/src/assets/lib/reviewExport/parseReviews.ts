// Turns "All Reviews" posts (TinyMCE HTML) into structured exam entries:
//
//   28.11.2026 BC Lancaster        <- exam header: date + optional venue/label
//   L1: The London Relocation...   <- section line: skill letter + part number
//   W1: The graph and pie charts…  <- following lines without a code are appended
//   S2: Describe a time when…
//
// One post can hold several exam headers; each header starts a new entry.

export type Skill = "L" | "R" | "W" | "S";
export const SKILLS: Skill[] = ["L", "R", "W", "S"];
export const SKILL_LABEL: Record<Skill, string> = { L: "Listening", R: "Reading", W: "Writing", S: "Speaking" };
/** Parts offered in the filter (IELTS: Listening 1-4, Reading 1-3, Writing 1-2, Speaking 1-3). */
export const SKILL_PARTS: Record<Skill, number[]> = { L: [1, 2, 3, 4], R: [1, 2, 3], W: [1, 2], S: [1, 2, 3] };

export type ReviewSection = { skill: Skill; part: number; code: string; text: string };

export type ExamEntry = {
  /** Stable key for React lists. */
  key: string;
  postId: number;
  postTitle: string;
  /** Header line as written, e.g. "28.11.2026 BC Lancaster". */
  label: string;
  /** Exam date at local midnight; null when no date could be found anywhere. */
  date: Date | null;
  /** Where the date came from — 'created' means the post's creation date was used as a fallback. */
  dateSource: "content" | "title" | "created" | "none";
  sections: ReviewSection[];
};

export type ReviewPost = { id: number; title: string; content: string; type: string; created_at: string };

/* ---------- HTML → plain lines ---------- */
export function htmlToLines(html: string): string[] {
  if (!html) return [];
  const withBreaks = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr|blockquote|pre)>/gi, "\n")
    .replace(/<(td|th)[^>]*>/gi, " ");
  const doc = new DOMParser().parseFromString(withBreaks, "text/html");
  const text = doc.body.textContent ?? "";
  return text
    .replace(/ /g, " ")
    .split(/\r?\n/)
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean);
}

/* ---------- dates ---------- */
// dd.mm.yyyy | dd/mm/yyyy | dd-mm-yyyy (also 2-digit years) at the start of a line, or yyyy-mm-dd.
const DMY = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})\b/;
const YMD = /^(\d{4})-(\d{1,2})-(\d{1,2})\b/;

function makeDate(y: number, m: number, d: number): Date | null {
  if (y < 100) y += 2000;
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : null;
}

export function parseLeadingDate(line: string): Date | null {
  const s = line.trim();
  const ymd = YMD.exec(s);
  if (ymd) return makeDate(+ymd[1], +ymd[2], +ymd[3]);
  const dmy = DMY.exec(s);
  if (dmy) return makeDate(+dmy[3], +dmy[2], +dmy[1]);
  return null;
}

/** First date found anywhere in a string (used for titles). */
function findDate(text: string): Date | null {
  const m = /(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/.exec(text) ?? null;
  if (m) return makeDate(+m[3], +m[2], +m[1]);
  const iso = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  return iso ? makeDate(+iso[1], +iso[2], +iso[3]) : null;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export const formatDMY = (d: Date) =>
  `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;

/* ---------- sections ---------- */
// "L1: text", "L1 - text", "L1. text", "Listening 1: text", "S1 & S2:"… → skill + part.
const SECTION = /^(listening|reading|writing|speaking|[LRWS])\s*(?:part\s*)?(\d{1,2})\s*[:.\-–)]\s*(.*)$/i;

function parseSection(line: string): ReviewSection | null {
  const m = SECTION.exec(line);
  if (!m) return null;
  const skill = m[1][0].toUpperCase() as Skill;
  const part = Number(m[2]);
  return { skill, part, code: `${skill}${part}`, text: m[3].trim() };
}

/* ---------- main ---------- */
/**
 * Reviews are written as cards: <article data-post-card="true"><h3>title</h3><div class="post-card-content">…</div></article>.
 * Each card is parsed on its own so a card without a date line never merges into the previous card.
 * Content without cards is treated as a single chunk.
 */
function splitIntoChunks(html: string, postTitle: string): Array<{ html: string; title: string }> {
  if (!html || !html.includes("data-post-card")) return [{ html, title: postTitle }];
  const doc = new DOMParser().parseFromString(html, "text/html");
  const cards = Array.from(doc.querySelectorAll?.('[data-post-card="true"]') ?? []);
  if (!cards.length) return [{ html, title: postTitle }];
  return cards.map((card) => ({
    html: card.innerHTML,
    title: card.querySelector("h3")?.textContent?.trim() || postTitle,
  }));
}

export function parseReviewPosts(posts: ReviewPost[]): ExamEntry[] {
  const entries: ExamEntry[] = [];

  posts.forEach((post) => {
    let index = 0;
    splitIntoChunks(post.content, post.title).forEach((chunk) => {
      parseChunk(post, chunk.html, chunk.title, () => index++, entries);
    });
  });

  return entries.filter((e) => e.sections.length > 0);
}

function parseChunk(post: ReviewPost, html: string, chunkTitle: string, nextIndex: () => number, entries: ExamEntry[]) {
    const lines = htmlToLines(html);
    let current: ExamEntry | null = null;
    let lastSection: ReviewSection | null = null;

    const fallbackDate = (): Pick<ExamEntry, "date" | "dateSource"> => {
      const fromTitle = findDate(chunkTitle) ?? findDate(post.title ?? "");
      if (fromTitle) return { date: fromTitle, dateSource: "title" };
      const created = post.created_at ? new Date(post.created_at) : null;
      return created && !Number.isNaN(created.getTime())
        ? { date: startOfDay(created), dateSource: "created" }
        : { date: null, dateSource: "none" };
    };

    const open = (label: string, date: Date | null, dateSource: ExamEntry["dateSource"]) => {
      current = { key: `${post.id}-${nextIndex()}`, postId: post.id, postTitle: post.title, label, date, dateSource, sections: [] };
      entries.push(current);
      lastSection = null;
    };

    lines.forEach((line) => {
      const date = parseLeadingDate(line);
      if (date) {
        open(line, date, "content");
        return;
      }
      const section = parseSection(line);
      if (section) {
        if (!current) {
          const fb = fallbackDate();
          open(chunkTitle || post.title || "Untitled review", fb.date, fb.dateSource);
        }
        (current as unknown as ExamEntry).sections.push(section);
        lastSection = section;
        return;
      }
      // Continuation of the previous section (e.g. a long Writing prompt split over lines).
      if (lastSection) {
        const prev = lastSection as ReviewSection;
        // A sentence split by the editor joins with a space; a finished sentence starts a new line.
        const sep = /[.!?:;]$/.test(prev.text) ? "\n" : " ";
        prev.text = prev.text ? `${prev.text}${sep}${line}` : line;
      }
    });
}

/* ---------- filtering ---------- */
export type ExportFilter = {
  from: Date | null;
  to: Date | null;
  /** Selected part codes, e.g. ["L1","L2","W2"]. */
  codes: Set<string>;
  /** Also include section codes beyond the standard parts (e.g. "S4") when their skill is fully selected. */
  includeOtherParts: boolean;
};

export function filterEntries(entries: ExamEntry[], f: ExportFilter): ExamEntry[] {
  const fullySelected = new Set(SKILLS.filter((s) => SKILL_PARTS[s].every((p) => f.codes.has(`${s}${p}`))));
  const keep = (sec: ReviewSection) =>
    f.codes.has(sec.code) || (f.includeOtherParts && fullySelected.has(sec.skill) && !SKILL_PARTS[sec.skill].includes(sec.part));

  return entries
    .filter((e) => {
      if (!f.from && !f.to) return true;
      if (!e.date) return false;
      if (f.from && e.date < f.from) return false;
      if (f.to && e.date > f.to) return false;
      return true;
    })
    .map((e) => ({ ...e, sections: e.sections.filter(keep) }))
    .filter((e) => e.sections.length > 0)
    .sort((a, b) => (a.date?.getTime() ?? 0) - (b.date?.getTime() ?? 0) || a.label.localeCompare(b.label));
}
