// DEMO AI GENERATOR — placeholder content used ONLY when the real AI endpoint is
// unavailable (no API key / server without the vocabulary module). Every result
// produced here is flagged `isMock: true` and shown with a "Demo" badge in the UI.
// It is never presented or saved as a real AI result unless the admin edits & saves it.
import type { AiExampleRequest, AiGenerateRequest, AiVocabularyDraft, VocabExample } from "./types";

const TEMPLATES = [
  (t: string) => `Many experts believe that ${t} plays an important role in modern life.`,
  (t: string) => `In my opinion, ${t} is something every student should understand.`,
  (t: string) => `The article explains why ${t} matters for future generations.`,
  (t: string) => `She used the word "${t}" correctly in her IELTS essay.`,
  (t: string) => `It is difficult to discuss this topic without mentioning ${t}.`,
  (t: string) => `Recent studies show a clear link between ${t} and success.`,
];

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
let cursor = 0;

const makeExample = (term: string): Pick<VocabExample, "sentence" | "translation_vi" | "highlight"> => {
  const sentence = TEMPLATES[cursor++ % TEMPLATES.length](term);
  return { sentence, translation_vi: `[Bản dịch mẫu] ${sentence}`, highlight: term };
};

export async function mockGenerate(req: AiGenerateRequest): Promise<AiVocabularyDraft> {
  await delay(900);
  const term = req.term.trim();
  const isPhrase = term.includes(" ");
  return {
    term,
    type: isPhrase ? "phrase" : "word",
    ipa: "/demo/",
    part_of_speech: isPhrase ? "phrase" : "noun",
    definition_en: `[Demo] A placeholder definition for "${term}". Replace it or connect the AI API.`,
    meaning_vi: `[Demo] nghĩa của "${term}"`,
    level: req.level || "B2",
    topic: req.topic || "",
    synonyms: ["(demo synonym)"],
    antonyms: [],
    collocations: [`use ${term}`],
    related_phrases: [],
    usage_note: req.instructions ? `[Demo] Instructions noted: ${req.instructions}` : "",
    examples: Array.from({ length: Math.max(1, req.examples_count) }, () => makeExample(term)),
  };
}

export async function mockExamples(req: AiExampleRequest) {
  await delay(600);
  if (req.mode === "improve" && req.sentence) {
    const s = req.sentence.trim().replace(/\.$/, "");
    return [{ sentence: `${s}, which is widely discussed today.`, translation_vi: `[Bản dịch mẫu] ${s}`, highlight: req.term }];
  }
  const n = req.mode === "more" ? Math.max(1, req.count ?? 2) : 1;
  return Array.from({ length: n }, () => makeExample(req.term));
}

export async function mockTranslate(sentences: string[]) {
  await delay(500);
  return sentences.map((s) => `[Bản dịch mẫu] ${s}`);
}
