// Data layer for the Vocabulary module.
//
// LIVE mode  : talks to the Laravel API (server/routes/vocabulary.php) through apiRequest.
// DEMO mode  : when the server does not have the vocabulary API yet (404 / unreachable),
//              everything is served from mockStore (this browser's localStorage) and the
//              UI shows a "Demo data" banner. The decision is made once per tab.
// AI         : always tries the real endpoint; if it is unavailable (no key, 404, 503…)
//              it falls back to mockAi and marks the result `isMock: true`.
import { API_BASE_URL, TOKEN_KEY, apiRequest } from "@/assets/lib/queryClient";
import { mockStore } from "./mockStore";
import { mockExamples, mockGenerate, mockTranslate } from "./mockAi";
import type {
  AdminVocabFilters,
  AiExampleRequest,
  AiGenerateRequest,
  AiResult,
  AiVocabularyDraft,
  Paginated,
  StudentVocabFilters,
  VocabExample,
  VocabStatus,
  Vocabulary,
  VocabularyDetail,
  VocabularyInput,
} from "./types";

export type DataMode = "live" | "demo";

const MODE_KEY = "vocab-data-mode";
let modePromise: Promise<DataMode> | null = null;

const authHeaders = (): Record<string, string> => {
  const token = sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);
  return { Accept: "application/json", "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
};

/** Quiet request: no global error toast. Throws Error & { status } on failure. */
async function quiet<T>(method: string, url: string, body?: unknown, timeoutMs = 120000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(API_BASE_URL + url, {
      method,
      headers: authHeaders(),
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    let json: any = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    if (!res.ok) {
      throw Object.assign(new Error(json?.message || `Request failed (${res.status})`), { status: res.status });
    }
    return json as T;
  } finally {
    window.clearTimeout(timer);
  }
}

/** Decide once whether the server has the vocabulary API. */
export function getDataMode(): Promise<DataMode> {
  if (modePromise) return modePromise;
  const cached = sessionStorage.getItem(MODE_KEY) as DataMode | null;
  if (cached === "live" || cached === "demo") return (modePromise = Promise.resolve(cached));

  modePromise = quiet("GET", "/api/vocabularies/topics", undefined, 15000)
    .then(() => "live" as const)
    .catch((err: Error & { status?: number }) => {
      // 401/403/5xx mean the route exists; 404 / network error mean "not deployed".
      if (err.status && err.status !== 404) return "live" as const;
      return "demo" as const;
    })
    .then((mode) => {
      try { sessionStorage.setItem(MODE_KEY, mode); } catch { /* ignore */ }
      return mode;
    });
  return modePromise;
}

const qs = (params: Record<string, unknown>) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  });
  const s = p.toString();
  return s ? `?${s}` : "";
};

const live = async () => (await getDataMode()) === "live";

/* ===================== Admin ===================== */
export const adminVocabApi = {
  async list(filters: AdminVocabFilters): Promise<Paginated<Vocabulary>> {
    if (!(await live())) return mockStore.adminList(filters);
    return apiRequest("GET", `/api/admin/vocabularies${qs(filters)}`);
  },
  async get(id: number): Promise<VocabularyDetail> {
    if (!(await live())) return mockStore.adminGet(id);
    return apiRequest("GET", `/api/admin/vocabularies/${id}`);
  },
  async create(input: VocabularyInput): Promise<VocabularyDetail> {
    if (!(await live())) return mockStore.create(input);
    return apiRequest("POST", "/api/admin/vocabularies", input);
  },
  async update(id: number, input: VocabularyInput): Promise<VocabularyDetail> {
    if (!(await live())) return mockStore.update(id, input);
    return apiRequest("PUT", `/api/admin/vocabularies/${id}`, input);
  },
  async remove(id: number): Promise<void> {
    if (!(await live())) return mockStore.remove(id);
    await apiRequest("DELETE", `/api/admin/vocabularies/${id}`);
  },
  async setStatus(id: number, status: VocabStatus): Promise<VocabularyDetail> {
    if (!(await live())) return mockStore.setStatus(id, status);
    return apiRequest("PATCH", `/api/admin/vocabularies/${id}/status`, { status });
  },
};

/* ===================== Student ===================== */
export const libraryApi = {
  async list(filters: StudentVocabFilters): Promise<Paginated<Vocabulary>> {
    if (!(await live())) return mockStore.libraryList(filters);
    return apiRequest("GET", `/api/vocabularies${qs(filters)}`);
  },
  async topics(): Promise<string[]> {
    if (!(await live())) return mockStore.libraryTopics();
    return apiRequest("GET", "/api/vocabularies/topics");
  },
  async get(id: number): Promise<VocabularyDetail> {
    if (!(await live())) return mockStore.libraryGet(id);
    return apiRequest("GET", `/api/vocabularies/${id}`);
  },
  async setState(id: number, patch: { is_learned?: boolean; is_favorite?: boolean }) {
    if (!(await live())) return mockStore.setState(id, patch);
    return apiRequest("PUT", `/api/vocabularies/${id}/state`, patch) as Promise<{ is_learned: boolean; is_favorite: boolean }>;
  },
  async setExampleFavorite(exampleId: number, isFavorite: boolean) {
    if (!(await live())) return mockStore.setExampleFavorite(exampleId, isFavorite);
    return apiRequest("PUT", `/api/vocabularies/examples/${exampleId}/favorite`, { is_favorite: isFavorite }) as Promise<{ is_favorite: boolean }>;
  },
};

/* ===================== AI (admin) ===================== */
const DEMO_NOTICE = "AI service is not available, so demo content was generated locally. Review and replace it before publishing.";

async function withAiFallback<T>(real: () => Promise<T>, mock: () => Promise<T>): Promise<AiResult<T>> {
  if (await live()) {
    try {
      return { data: await real(), isMock: false };
    } catch (err) {
      const status = (err as { status?: number }).status;
      // Validation errors are real problems with the request: surface them.
      if (status === 422) throw err;
      return { data: await mock(), isMock: true, notice: `${DEMO_NOTICE} (${(err as Error).message})` };
    }
  }
  return { data: await mock(), isMock: true, notice: DEMO_NOTICE };
}

type DraftExample = Pick<VocabExample, "sentence" | "translation_vi" | "highlight">;

export const vocabAiApi = {
  generate(req: AiGenerateRequest): Promise<AiResult<AiVocabularyDraft>> {
    return withAiFallback(
      async () => (await quiet<{ vocabulary: AiVocabularyDraft }>("POST", "/api/admin/vocabularies/ai/generate", req)).vocabulary,
      () => mockGenerate(req)
    );
  },
  examples(req: AiExampleRequest): Promise<AiResult<DraftExample[]>> {
    return withAiFallback(
      async () => (await quiet<{ examples: DraftExample[] }>("POST", "/api/admin/vocabularies/ai/example", req)).examples,
      () => mockExamples(req)
    );
  },
  translate(term: string, sentences: string[]): Promise<AiResult<string[]>> {
    return withAiFallback(
      async () => (await quiet<{ translations: string[] }>("POST", "/api/admin/vocabularies/ai/translate", { term, sentences })).translations,
      () => mockTranslate(sentences)
    );
  },
};

/** Demo-mode helper for the banner's "reset" button. */
export const resetDemoData = () => mockStore.reset();
