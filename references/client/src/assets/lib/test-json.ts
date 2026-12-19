import { api } from "./api";

export const TEST_JSON_FORMAT = "ielts-single-test";
export const TEST_JSON_VERSION = 1;

export type JsonTestType = "Reading" | "Listening";

export interface ExportedTest {
  format: typeof TEST_JSON_FORMAT;
  version: number;
  type: JsonTestType;
  title: string;
  part_number: number;
  time: number | string;
  explanation: string;
  /** Reading: passage text. Listening: audio script. */
  passage: string;
  /** Listening only. */
  audio_url?: string;
  isBasic: boolean;
  backgroundImageURL: string;
  groups: any[];
}

const SINGLE_ANSWER_TYPES = new Set([
  "TFNG",
  "YNNG",
  "MCQ",
  "MATCH_TABLE",
  "DRAG_DROP",
  "MATCHING_HEADER",
  "DROPDOWN",
]);

/** API detail stores `answers[]`; the editor/create payload uses `answer`. Same mapping as the edit pages. */
function toEditorGroups(groups: any[]): any[] {
  return (groups ?? []).map((group) => ({
    ...group,
    questions: (group.questions ?? []).map((q: any) => {
      const { answers, ...rest } = q;
      const list = Array.isArray(answers) ? answers : Array.isArray(q.answer) ? q.answer : [];
      const answer = SINGLE_ANSWER_TYPES.has(group.type)
        ? (Array.isArray(answers) ? answers[0] ?? "" : q.answer ?? "")
        : list;
      return { ...rest, answer };
    }),
  }));
}

function toPassageString(passage: unknown): string {
  if (Array.isArray(passage)) return passage.join("\n\n");
  return typeof passage === "string" ? passage : "";
}

export async function fetchExportedTest(sectionId: number | string, type: JsonTestType): Promise<ExportedTest> {
  const detail: any =
    type === "Reading"
      ? await api.getReadingPartDetail(sectionId)
      : await api.getListeningPartDetail(sectionId);

  const exported: ExportedTest = {
    format: TEST_JSON_FORMAT,
    version: TEST_JSON_VERSION,
    type,
    title: detail.title ?? "",
    part_number: Number(detail.part_number) || 1,
    time: detail.time ?? 20,
    explanation: detail.explanation ?? "",
    passage: toPassageString(detail.passage),
    isBasic: !!detail.isBasic,
    backgroundImageURL: detail.backgroundImageURL ?? "",
    groups: toEditorGroups(detail.groups),
  };
  if (type === "Listening") exported.audio_url = detail.audio_url ?? "";
  return exported;
}

export function downloadJson(data: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function safeFileName(name: string) {
  return (name || "test").replace(/[\\/:*?"<>|]+/g, "_").trim().slice(0, 80) || "test";
}

/** Accepts a single exported test, an array, or `{ tests: [...] }`. Throws on invalid input. */
export function parseImportedTests(text: string): ExportedTest[] {
  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("File is not valid JSON");
  }
  const list: any[] = Array.isArray(raw) ? raw : Array.isArray(raw?.tests) ? raw.tests : [raw];
  if (list.length === 0) throw new Error("No tests found in file");

  return list.map((item, i) => {
    const label = `Test #${i + 1}`;
    if (!item || typeof item !== "object") throw new Error(`${label}: invalid entry`);
    if (item.format !== TEST_JSON_FORMAT) throw new Error(`${label}: unrecognized format`);
    if (item.type !== "Reading" && item.type !== "Listening") {
      throw new Error(`${label}: type must be Reading or Listening`);
    }
    if (!String(item.title ?? "").trim()) throw new Error(`${label}: missing title`);
    if (!Array.isArray(item.groups)) throw new Error(`${label}: missing groups`);
    const part = Number(item.part_number);
    if (!Number.isInteger(part) || part < 1 || part > 4) throw new Error(`${label}: invalid part_number`);
    return { ...item, part_number: part } as ExportedTest;
  });
}

export async function importTest(t: ExportedTest) {
  const common = {
    title: t.title,
    time: String(t.time ?? 20),
    part_number: t.part_number,
    passage: t.passage ?? "",
    groups: t.groups,
    locked: false,
    password: "",
    isBasic: !!t.isBasic,
    explanation: t.explanation ?? "",
    backgroundImageURL: t.backgroundImageURL ?? "",
  };

  if (t.type === "Reading") {
    return api.createReadingTest({ description: t.title, reading: [{ ...common, time: Number(t.time) || 20 }] });
  }
  return api.createListeningTest({
    description: t.title,
    test_type: "single_part",
    listening: [{ ...common, audio_url: t.audio_url ?? "" }],
  });
}
