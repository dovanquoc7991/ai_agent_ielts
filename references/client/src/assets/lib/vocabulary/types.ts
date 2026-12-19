// Shared types for the Vocabulary module (admin + student).
// Mirrors the Laravel API in server/routes/vocabulary.php.

export const VOCAB_TYPES = ["word", "phrase", "idiom", "collocation"] as const;
export type VocabType = (typeof VOCAB_TYPES)[number];

export const VOCAB_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type VocabLevel = (typeof VOCAB_LEVELS)[number];

export type VocabStatus = "draft" | "published";
export type CreationMode = "manual" | "ai";
/** Where a piece of content came from; drives the "AI" badges in the editor. */
export type ContentSource = "manual" | "ai";

export const PARTS_OF_SPEECH = [
  "noun",
  "verb",
  "adjective",
  "adverb",
  "phrasal verb",
  "preposition",
  "conjunction",
  "pronoun",
  "interjection",
  "phrase",
] as const;

export const IELTS_TOPICS = [
  "Education",
  "Environment",
  "Technology",
  "Health",
  "Work & Careers",
  "Travel & Tourism",
  "Society & Culture",
  "Crime & Law",
  "Media & Advertising",
  "Economy & Business",
  "Science",
  "Family & Relationships",
  "Urbanisation",
  "Food & Diet",
] as const;

export type VocabExample = {
  /** Server id. Undefined for examples that only exist in the editor. */
  id?: number;
  sentence: string;
  translation_vi: string;
  /** Exact text inside `sentence` to highlight (defaults to the term). */
  highlight?: string | null;
  source: ContentSource;
  position?: number;
  /** Student only. */
  is_favorite?: boolean;
};

export type Vocabulary = {
  id: number;
  term: string;
  type: VocabType;
  ipa: string | null;
  part_of_speech: string | null;
  definition_en: string | null;
  meaning_vi: string | null;
  level: VocabLevel | null;
  topic: string | null;
  synonyms: string[];
  antonyms: string[];
  collocations: string[];
  related_phrases: string[];
  usage_note: string | null;
  creation_mode: CreationMode;
  status: VocabStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  examples_count: number;
  examples?: VocabExample[];
  /** Student only. */
  is_learned?: boolean;
  is_favorite?: boolean;
};

export type VocabularyDetail = Vocabulary & {
  examples: VocabExample[];
  /** Student detail only: neighbours in the published library (ordered by term). */
  prev_id?: number | null;
  next_id?: number | null;
};

/** Body for create / update. Examples without `id` are created, missing ones are deleted. */
export type VocabularyInput = {
  term: string;
  type: VocabType;
  ipa: string;
  part_of_speech: string;
  definition_en: string;
  meaning_vi: string;
  level: VocabLevel | "";
  topic: string;
  synonyms: string[];
  antonyms: string[];
  collocations: string[];
  related_phrases: string[];
  usage_note: string;
  creation_mode: CreationMode;
  status: VocabStatus;
  examples: VocabExample[];
};

export type Paginated<T> = {
  data: T[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
};

export type AdminVocabFilters = {
  search?: string;
  type?: VocabType | "";
  level?: VocabLevel | "";
  status?: VocabStatus | "";
  creation_mode?: CreationMode | "";
  page?: number;
  per_page?: number;
};

export type StudentVocabFilters = {
  search?: string;
  topic?: string;
  level?: VocabLevel | "";
  type?: VocabType | "";
  /** learned | favorite | new */
  progress?: "" | "learned" | "favorite" | "new";
  page?: number;
  per_page?: number;
};

/* ---------- AI ---------- */
export type AiGenerateRequest = {
  term: string;
  examples_count: number;
  level?: VocabLevel | "";
  topic?: string;
  instructions?: string;
};

/** Everything the AI fills in for a term. Examples come back without ids. */
export type AiVocabularyDraft = Omit<
  VocabularyInput,
  "creation_mode" | "status" | "examples"
> & {
  examples: Array<Pick<VocabExample, "sentence" | "translation_vi" | "highlight">>;
};

export type AiExampleRequest = {
  term: string;
  level?: VocabLevel | "";
  topic?: string;
  /** regenerate: brand-new sentence, improve: rewrite `sentence`, more: `count` new ones */
  mode: "regenerate" | "improve" | "more";
  sentence?: string;
  count?: number;
  existing_sentences?: string[];
};

export type AiResult<T> = {
  data: T;
  /** true when the content came from the local demo generator instead of the real AI API. */
  isMock: boolean;
  notice?: string;
};

export const TYPE_LABEL: Record<VocabType, string> = {
  word: "Word",
  phrase: "Phrase",
  idiom: "Idiom",
  collocation: "Collocation",
};

export const emptyVocabularyInput = (): VocabularyInput => ({
  term: "",
  type: "word",
  ipa: "",
  part_of_speech: "",
  definition_en: "",
  meaning_vi: "",
  level: "",
  topic: "",
  synonyms: [],
  antonyms: [],
  collocations: [],
  related_phrases: [],
  usage_note: "",
  creation_mode: "manual",
  status: "draft",
  examples: [{ sentence: "", translation_vi: "", highlight: "", source: "manual" }],
});

export const toInput = (v: VocabularyDetail): VocabularyInput => ({
  term: v.term,
  type: v.type,
  ipa: v.ipa ?? "",
  part_of_speech: v.part_of_speech ?? "",
  definition_en: v.definition_en ?? "",
  meaning_vi: v.meaning_vi ?? "",
  level: v.level ?? "",
  topic: v.topic ?? "",
  synonyms: v.synonyms ?? [],
  antonyms: v.antonyms ?? [],
  collocations: v.collocations ?? [],
  related_phrases: v.related_phrases ?? [],
  usage_note: v.usage_note ?? "",
  creation_mode: v.creation_mode,
  status: v.status,
  examples: (v.examples ?? []).map((e) => ({ ...e })),
});
