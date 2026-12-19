import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearch } from "wouter";
import { navigate } from "wouter/use-browser-location";
import { BookOpenText, CheckCircle2, ChevronLeft, ChevronRight, Heart, Layers, Search, SearchX, X } from "lucide-react";
import { FilterSelect, type FilterSelectOption } from "@/assets/components/FilterSelect";
import { DemoDataBanner, EmptyState, ErrorState, useSpeech } from "@/assets/components/vocabulary/shared";
import { VocabCard, VocabCardSkeleton } from "@/assets/components/vocabulary/student/VocabCard";
import {
  LIBRARY_LIST_KEY,
  LIBRARY_ROOT_KEY,
  LIBRARY_SEARCH_STORAGE_KEY,
  LIBRARY_TOPICS_KEY,
  useVocabStateMutation,
  type VocabStatePatch,
} from "@/assets/components/vocabulary/student/useStudentVocab";
import { getFriendlyApiErrorMessage } from "@/assets/lib/queryClient";
import { libraryApi } from "@/assets/lib/vocabulary/api";
import {
  TYPE_LABEL,
  VOCAB_LEVELS,
  VOCAB_TYPES,
  type StudentVocabFilters,
  type VocabLevel,
  type VocabType,
} from "@/assets/lib/vocabulary/types";
import "../../css/VocabularyLibrary.css";

const PER_PAGE = 12;
type Progress = NonNullable<StudentVocabFilters["progress"]>;

const LEVEL_OPTIONS: FilterSelectOption[] = [{ value: "", label: "All levels" }, ...VOCAB_LEVELS.map((l) => ({ value: l, label: l }))];
const TYPE_OPTIONS: FilterSelectOption[] = [{ value: "", label: "All types" }, ...VOCAB_TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] }))];
const PROGRESS_OPTIONS: FilterSelectOption[] = [
  { value: "", label: "All progress" },
  { value: "new", label: "New" },
  { value: "learned", label: "Learned" },
  { value: "favorite", label: "Favourites" },
];

const isLevel = (v: string | null): v is VocabLevel => !!v && (VOCAB_LEVELS as readonly string[]).includes(v);
const isType = (v: string | null): v is VocabType => !!v && (VOCAB_TYPES as readonly string[]).includes(v);
const isProgress = (v: string | null): v is Progress => v === "new" || v === "learned" || v === "favorite";

type Filters = Required<Pick<StudentVocabFilters, "search" | "topic" | "level" | "type" | "progress" | "page">>;

function parseFilters(search: string): Filters {
  const p = new URLSearchParams(search);
  const page = Number(p.get("page"));
  return {
    search: p.get("search") ?? "",
    topic: p.get("topic") ?? "",
    level: isLevel(p.get("level")) ? (p.get("level") as VocabLevel) : "",
    type: isType(p.get("type")) ? (p.get("type") as VocabType) : "",
    progress: isProgress(p.get("progress")) ? (p.get("progress") as Progress) : "",
    page: Number.isInteger(page) && page > 1 ? page : 1,
  };
}

function toSearch(f: Filters): string {
  const p = new URLSearchParams();
  if (f.search.trim()) p.set("search", f.search.trim());
  if (f.topic) p.set("topic", f.topic);
  if (f.level) p.set("level", f.level);
  if (f.type) p.set("type", f.type);
  if (f.progress) p.set("progress", f.progress);
  if (f.page > 1) p.set("page", String(f.page));
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** Compact page list: 1 … 4 5 [6] 7 8 … 20 */
function pageWindow(current: number, last: number): Array<number | "gap"> {
  const pages = new Set<number>([1, last, current - 1, current, current + 1]);
  const sorted = Array.from(pages).filter((n) => n >= 1 && n <= last).sort((a, b) => a - b);
  const out: Array<number | "gap"> = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1] > 1) out.push("gap");
    out.push(n);
  });
  return out;
}

export default function VocabularyLibraryPage() {
  const rawSearch = useSearch();
  const filters = useMemo(() => parseFilters(rawSearch), [rawSearch]);
  const qc = useQueryClient();
  const speech = useSpeech();
  const stateMutation = useVocabStateMutation();

  const [searchInput, setSearchInput] = useState(filters.search);

  // Remember the query string so the detail page can link back to the same results.
  useEffect(() => {
    try { sessionStorage.setItem(LIBRARY_SEARCH_STORAGE_KEY, toSearch(filters)); } catch { /* ignore */ }
  }, [filters]);

  // Keep the input in sync when the URL changes from outside (back/forward, clear filters).
  useEffect(() => { setSearchInput(filters.search); }, [filters.search]);

  const updateFilters = (patch: Partial<Filters>, opts: { push?: boolean } = {}) => {
    const next: Filters = { ...filters, page: 1, ...patch };
    navigate(`/vocabulary${toSearch(next)}`, { replace: !opts.push });
  };

  // Debounced search -> URL.
  useEffect(() => {
    if (searchInput.trim() === filters.search.trim()) return;
    const t = window.setTimeout(() => updateFilters({ search: searchInput }), 300);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  const apiFilters: StudentVocabFilters = { ...filters, search: filters.search.trim(), per_page: PER_PAGE };

  const topicsQuery = useQuery({ queryKey: LIBRARY_TOPICS_KEY, queryFn: () => libraryApi.topics(), staleTime: 5 * 60_000 });
  const listQuery = useQuery({
    queryKey: [...LIBRARY_LIST_KEY, apiFilters],
    queryFn: () => libraryApi.list(apiFilters),
    placeholderData: keepPreviousData,
  });

  const topicOptions: FilterSelectOption[] = useMemo(() => {
    const topics = topicsQuery.data ?? [];
    const list = filters.topic && !topics.includes(filters.topic) ? [...topics, filters.topic] : topics;
    return [{ value: "", label: "All topics" }, ...list.map((t) => ({ value: t, label: t }))];
  }, [topicsQuery.data, filters.topic]);

  const page = listQuery.data;
  const items = page?.data ?? [];
  const hasFilters = Boolean(filters.search || filters.topic || filters.level || filters.type || filters.progress);
  const learnedCount = items.filter((v) => v.is_learned).length;
  const favoriteCount = items.filter((v) => v.is_favorite).length;

  const clearFilters = () => {
    setSearchInput("");
    navigate("/vocabulary", { replace: true });
  };

  const goToPage = (n: number) => {
    updateFilters({ page: n }, { push: true });
    document.querySelector(".main-content")?.scrollTo({ top: 0, behavior: "smooth" });
  };

  const onToggle = (id: number, patch: VocabStatePatch) => stateMutation.mutate({ id, patch });

  const showSkeleton = listQuery.isPending;

  return (
    <div className="vc-scope vl-page">
      <div className="vl-container">
        <DemoDataBanner onReset={() => qc.invalidateQueries({ queryKey: LIBRARY_ROOT_KEY })} />

        <header className="vl-hero">
          <div className="vl-hero__text">
            <p className="vl-eyebrow">IELTS Word Bank</p>
            <h1 className="vl-title">
              <span className="vl-title__accent">Vocabulary</span>
            </h1>
            <p className="vl-lead">Học từ vựng theo chủ đề qua ví dụ chuẩn IELTS, kèm phát âm và nghĩa tiếng Việt.</p>
          </div>
          <dl className="vl-stats">
            <div className="vl-stat vl-stat--total">
              <Layers size={18} aria-hidden="true" />
              <dt>Results</dt>
              <dd>{page ? page.total : "–"}</dd>
            </div>
            <div className="vl-stat vl-stat--learned">
              <CheckCircle2 size={18} aria-hidden="true" />
              <dt>Learned</dt>
              <dd>{page ? learnedCount : "–"}</dd>
            </div>
            <div className="vl-stat vl-stat--fav">
              <Heart size={18} aria-hidden="true" />
              <dt>Favourites</dt>
              <dd>{page ? favoriteCount : "–"}</dd>
            </div>
            <p className="vl-stats__hint">Learned and favourites are counted on this page.</p>
          </dl>
        </header>

        <section className="vl-toolbar" aria-label="Search and filters">
          <div className="vl-search">
            <Search size={17} className="vl-search__icon" aria-hidden="true" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search words, meanings…"
              aria-label="Search vocabulary"
              className="vl-search__input"
            />
            {searchInput && (
              <button type="button" className="vl-search__clear" aria-label="Clear search" onClick={() => { setSearchInput(""); updateFilters({ search: "" }); }}>
                <X size={15} />
              </button>
            )}
          </div>
          <div className="vl-filters">
            <FilterSelect value={filters.topic} onChange={(v) => updateFilters({ topic: v })} options={topicOptions} ariaLabel="Filter by IELTS topic" className="vl-filter" />
            <FilterSelect value={filters.level} onChange={(v) => updateFilters({ level: isLevel(v) ? v : "" })} options={LEVEL_OPTIONS} ariaLabel="Filter by level" className="vl-filter" />
            <FilterSelect value={filters.type} onChange={(v) => updateFilters({ type: isType(v) ? v : "" })} options={TYPE_OPTIONS} ariaLabel="Filter by type" className="vl-filter" />
            <FilterSelect value={filters.progress} onChange={(v) => updateFilters({ progress: isProgress(v) ? v : "" })} options={PROGRESS_OPTIONS} ariaLabel="Filter by learning progress" className="vl-filter" />
            {hasFilters && (
              <button type="button" className="vl-clear" onClick={clearFilters}>
                <X size={14} aria-hidden="true" /> Clear filters
              </button>
            )}
          </div>
        </section>

        {listQuery.isError && !page ? (
          <ErrorState message={getFriendlyApiErrorMessage(listQuery.error, "Could not load the vocabulary library.")} onRetry={() => listQuery.refetch()} />
        ) : showSkeleton ? (
          <div className="vl-grid" aria-busy="true" aria-label="Loading vocabulary">
            {Array.from({ length: 8 }, (_, i) => <VocabCardSkeleton key={i} />)}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={hasFilters ? <SearchX size={22} /> : <BookOpenText size={22} />}
            title="No vocabulary found"
            action={hasFilters ? <button type="button" className="vl-btn vl-btn--primary" onClick={clearFilters}>Clear filters</button> : undefined}
          >
            {hasFilters ? "Try a different keyword or remove some filters." : "New words will appear here once they are published."}
          </EmptyState>
        ) : (
          <>
            {listQuery.isError && (
              <ErrorState message={getFriendlyApiErrorMessage(listQuery.error, "Could not refresh the list.")} onRetry={() => listQuery.refetch()} />
            )}
            <div className={`vl-grid ${listQuery.isPlaceholderData ? "is-stale" : ""}`} aria-busy={listQuery.isFetching}>
              {items.map((item) => <VocabCard key={item.id} item={item} speech={speech} onToggle={onToggle} />)}
            </div>

            {page && page.last_page > 1 && (
              <nav className="vl-pagination" aria-label="Pagination">
                <button type="button" className="vl-page-btn" onClick={() => goToPage(page.current_page - 1)} disabled={page.current_page <= 1} aria-label="Previous page">
                  <ChevronLeft size={16} />
                </button>
                {pageWindow(page.current_page, page.last_page).map((n, i) =>
                  n === "gap" ? (
                    <span key={`gap-${i}`} className="vl-page-gap" aria-hidden="true">…</span>
                  ) : (
                    <button
                      key={n}
                      type="button"
                      className={`vl-page-btn ${n === page.current_page ? "is-current" : ""}`}
                      onClick={() => goToPage(n)}
                      aria-label={`Page ${n}`}
                      aria-current={n === page.current_page ? "page" : undefined}
                    >
                      {n}
                    </button>
                  )
                )}
                <button type="button" className="vl-page-btn" onClick={() => goToPage(page.current_page + 1)} disabled={page.current_page >= page.last_page} aria-label="Next page">
                  <ChevronRight size={16} />
                </button>
              </nav>
            )}
          </>
        )}
      </div>
    </div>
  );
}
