// LOCAL DEMO STORE — used only when the server has no /vocabularies API yet
// (e.g. the frontend points at a production server without this module).
// Data lives in this browser's localStorage and is never sent anywhere.
import type {
  AdminVocabFilters,
  Paginated,
  StudentVocabFilters,
  VocabExample,
  Vocabulary,
  VocabularyDetail,
  VocabularyInput,
} from "./types";

const KEY = "vocab-demo-store-v1";

type StoredState = { learned: boolean; favorite: boolean; favoriteExamples: number[] };
type Store = {
  seq: number;
  exampleSeq: number;
  items: VocabularyDetail[];
  states: Record<number, StoredState>;
};

const now = () => new Date().toISOString();

function seed(): Store {
  const base = (id: number, v: Partial<VocabularyDetail>, examples: Array<[string, string]>): VocabularyDetail => ({
    id,
    term: "",
    type: "word",
    ipa: null,
    part_of_speech: null,
    definition_en: null,
    meaning_vi: null,
    level: null,
    topic: null,
    synonyms: [],
    antonyms: [],
    collocations: [],
    related_phrases: [],
    usage_note: null,
    creation_mode: "manual",
    status: "published",
    published_at: now(),
    created_at: now(),
    updated_at: now(),
    ...v,
    examples: examples.map(([sentence, translation_vi], i) => ({
      id: id * 100 + i,
      sentence,
      translation_vi,
      highlight: null,
      source: v.creation_mode === "ai" ? "ai" : "manual",
      position: i,
    })),
    examples_count: examples.length,
  });

  const items = [
    base(1, {
      term: "sustainable", ipa: "/səˈsteɪnəbl/", part_of_speech: "adjective", level: "B2", topic: "Environment",
      definition_en: "Able to continue over a long period without damaging the environment.",
      meaning_vi: "bền vững", synonyms: ["renewable", "eco-friendly"], antonyms: ["unsustainable"],
      collocations: ["sustainable development", "sustainable energy"], usage_note: "Very common in Writing Task 2 essays about the environment.",
    }, [
      ["Governments should invest in sustainable energy sources.", "Chính phủ nên đầu tư vào các nguồn năng lượng bền vững."],
      ["Tourism must become more sustainable to protect local communities.", "Du lịch cần trở nên bền vững hơn để bảo vệ cộng đồng địa phương."],
    ]),
    base(2, {
      term: "a double-edged sword", type: "idiom", ipa: "/ə ˈdʌbl edʒd sɔːd/", part_of_speech: "phrase", level: "C1", topic: "Technology",
      definition_en: "Something that has both good and bad consequences.", meaning_vi: "con dao hai lưỡi", creation_mode: "ai",
      synonyms: ["mixed blessing"], related_phrases: ["pros and cons"],
    }, [
      ["Social media is a double-edged sword for teenagers.", "Mạng xã hội là con dao hai lưỡi đối với thanh thiếu niên."],
      ["Automation can be a double-edged sword for the labour market.", "Tự động hóa có thể là con dao hai lưỡi đối với thị trường lao động."],
      ["Fame is often a double-edged sword.", "Sự nổi tiếng thường là con dao hai lưỡi."],
    ]),
    base(3, {
      term: "alleviate", ipa: "/əˈliːvieɪt/", part_of_speech: "verb", level: "C1", topic: "Society & Culture",
      definition_en: "To make something bad, such as pain or a problem, less severe.", meaning_vi: "làm giảm bớt, xoa dịu",
      synonyms: ["ease", "relieve", "mitigate"], antonyms: ["aggravate", "worsen"], collocations: ["alleviate poverty", "alleviate congestion"],
    }, [
      ["Building more public transport could alleviate traffic congestion.", "Xây thêm phương tiện công cộng có thể giảm bớt ùn tắc giao thông."],
    ]),
    base(4, {
      term: "make ends meet", type: "phrase", ipa: "/meɪk endz miːt/", part_of_speech: "phrase", level: "B2", topic: "Economy & Business",
      definition_en: "To have just enough money to pay for the things you need.", meaning_vi: "xoay xở đủ sống", status: "draft", published_at: null,
    }, [
      ["Many young families struggle to make ends meet in big cities.", "Nhiều gia đình trẻ chật vật xoay xở đủ sống ở các thành phố lớn."],
    ]),
  ];

  return { seq: items.length, exampleSeq: 1000, items, states: {} };
}

function load(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Store;
  } catch {
    /* ignore */
  }
  const s = seed();
  save(s);
  return s;
}

function save(store: Store) {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    /* storage may be unavailable (private mode) — keep working in memory */
  }
}

const summary = (v: VocabularyDetail): Vocabulary => {
  const { examples, prev_id, next_id, ...rest } = v;
  void prev_id; void next_id;
  return { ...rest, examples_count: examples.length };
};

function paginate<T>(rows: T[], page = 1, perPage = 12): Paginated<T> {
  const last = Math.max(1, Math.ceil(rows.length / perPage));
  const current = Math.min(Math.max(1, page), last);
  return {
    data: rows.slice((current - 1) * perPage, current * perPage),
    current_page: current,
    last_page: last,
    per_page: perPage,
    total: rows.length,
  };
}

const matches = (v: VocabularyDetail, search?: string) =>
  !search || `${v.term} ${v.meaning_vi ?? ""}`.toLowerCase().includes(search.toLowerCase().trim());

const sortByTerm = (a: VocabularyDetail, b: VocabularyDetail) => a.term.localeCompare(b.term);

function normaliseExamples(store: Store, examples: VocabExample[]): VocabExample[] {
  return examples
    .filter((e) => e.sentence.trim())
    .map((e, i) => ({ ...e, id: e.id ?? ++store.exampleSeq, position: i, highlight: e.highlight || null }));
}

function applyInput(store: Store, input: VocabularyInput, existing?: VocabularyDetail): VocabularyDetail {
  const examples = normaliseExamples(store, input.examples);
  const status = input.status;
  return {
    id: existing?.id ?? ++store.seq,
    term: input.term.trim(),
    type: input.type,
    ipa: input.ipa || null,
    part_of_speech: input.part_of_speech || null,
    definition_en: input.definition_en || null,
    meaning_vi: input.meaning_vi || null,
    level: input.level || null,
    topic: input.topic || null,
    synonyms: input.synonyms,
    antonyms: input.antonyms,
    collocations: input.collocations,
    related_phrases: input.related_phrases,
    usage_note: input.usage_note || null,
    creation_mode: input.creation_mode,
    status,
    published_at: status === "published" ? existing?.published_at ?? now() : null,
    created_at: existing?.created_at ?? now(),
    updated_at: now(),
    examples,
    examples_count: examples.length,
  };
}

const notFound = () => Object.assign(new Error("Vocabulary not found."), { status: 404 });

export const mockStore = {
  adminList(f: AdminVocabFilters): Paginated<Vocabulary> {
    const rows = load()
      .items.filter((v) => matches(v, f.search))
      .filter((v) => !f.type || v.type === f.type)
      .filter((v) => !f.level || v.level === f.level)
      .filter((v) => !f.status || v.status === f.status)
      .filter((v) => !f.creation_mode || v.creation_mode === f.creation_mode)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map(summary);
    return paginate(rows, f.page, f.per_page ?? 10);
  },

  adminGet(id: number): VocabularyDetail {
    const v = load().items.find((x) => x.id === id);
    if (!v) throw notFound();
    return v;
  },

  create(input: VocabularyInput): VocabularyDetail {
    const store = load();
    const v = applyInput(store, input);
    store.items.push(v);
    save(store);
    return v;
  },

  update(id: number, input: VocabularyInput): VocabularyDetail {
    const store = load();
    const i = store.items.findIndex((x) => x.id === id);
    if (i < 0) throw notFound();
    store.items[i] = applyInput(store, input, store.items[i]);
    save(store);
    return store.items[i];
  },

  remove(id: number) {
    const store = load();
    store.items = store.items.filter((x) => x.id !== id);
    delete store.states[id];
    save(store);
  },

  setStatus(id: number, status: VocabularyInput["status"]): VocabularyDetail {
    const store = load();
    const v = store.items.find((x) => x.id === id);
    if (!v) throw notFound();
    v.status = status;
    v.published_at = status === "published" ? v.published_at ?? now() : null;
    v.updated_at = now();
    save(store);
    return v;
  },

  /* ---------- student ---------- */
  libraryList(f: StudentVocabFilters): Paginated<Vocabulary> {
    const store = load();
    const rows = store.items
      .filter((v) => v.status === "published")
      .filter((v) => matches(v, f.search))
      .filter((v) => !f.topic || v.topic === f.topic)
      .filter((v) => !f.level || v.level === f.level)
      .filter((v) => !f.type || v.type === f.type)
      .map((v) => {
        const st = store.states[v.id];
        return { ...summary(v), is_learned: !!st?.learned, is_favorite: !!st?.favorite };
      })
      .filter((v) =>
        !f.progress ? true : f.progress === "learned" ? v.is_learned : f.progress === "favorite" ? v.is_favorite : !v.is_learned
      )
      .sort((a, b) => a.term.localeCompare(b.term));
    return paginate(rows, f.page, f.per_page ?? 12);
  },

  libraryTopics(): string[] {
    return Array.from(
      new Set(load().items.filter((v) => v.status === "published" && v.topic).map((v) => v.topic as string))
    ).sort();
  },

  libraryGet(id: number): VocabularyDetail {
    const store = load();
    const published = store.items.filter((v) => v.status === "published").sort(sortByTerm);
    const i = published.findIndex((v) => v.id === id);
    if (i < 0) throw notFound();
    const st = store.states[id];
    const v = published[i];
    return {
      ...v,
      is_learned: !!st?.learned,
      is_favorite: !!st?.favorite,
      examples: v.examples.map((e) => ({ ...e, is_favorite: !!st?.favoriteExamples?.includes(e.id as number) })),
      prev_id: published[i - 1]?.id ?? null,
      next_id: published[i + 1]?.id ?? null,
    };
  },

  setState(id: number, patch: { is_learned?: boolean; is_favorite?: boolean }) {
    const store = load();
    const st = store.states[id] ?? { learned: false, favorite: false, favoriteExamples: [] };
    if (patch.is_learned !== undefined) st.learned = patch.is_learned;
    if (patch.is_favorite !== undefined) st.favorite = patch.is_favorite;
    store.states[id] = st;
    save(store);
    return { is_learned: st.learned, is_favorite: st.favorite };
  },

  setExampleFavorite(exampleId: number, isFavorite: boolean) {
    const store = load();
    const v = store.items.find((x) => x.examples.some((e) => e.id === exampleId));
    if (!v) throw notFound();
    const st = store.states[v.id] ?? { learned: false, favorite: false, favoriteExamples: [] };
    st.favoriteExamples = isFavorite
      ? Array.from(new Set([...(st.favoriteExamples ?? []), exampleId]))
      : (st.favoriteExamples ?? []).filter((x) => x !== exampleId);
    store.states[v.id] = st;
    save(store);
    return { is_favorite: isFavorite };
  },

  reset() {
    save(seed());
  },
};
