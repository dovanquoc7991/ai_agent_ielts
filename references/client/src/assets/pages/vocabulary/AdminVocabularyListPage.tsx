import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { navigate } from "wouter/use-browser-location";
import { BookOpen, ChevronLeft, ChevronRight, Eye, Languages, PenLine, Plus, Search, Sparkles, Trash2, X } from "lucide-react";
import { adminVocabApi } from "@/assets/lib/vocabulary/api";
import {
  TYPE_LABEL,
  VOCAB_LEVELS,
  VOCAB_TYPES,
  toInput,
  type AdminVocabFilters,
  type Vocabulary,
  type VocabularyDetail,
} from "@/assets/lib/vocabulary/types";
import { FilterSelect } from "@/assets/components/FilterSelect";
import ConfirmDialog from "@/assets/components/ConfirmDialog";
import { useToast } from "@/assets/hooks/use-toast";
import { DemoDataBanner, EmptyState, ErrorState, LevelBadge, TypeBadge, formatDate } from "@/assets/components/vocabulary/shared";
import { VocabularyPreviewDialog } from "@/assets/components/vocabulary/admin/VocabularyPreview";
import "../../css/AdminVocabulary.css";

const PER_PAGE = 10;
const LIST_KEY = "admin-vocabularies";

const readFilters = (): AdminVocabFilters => {
  const p = new URLSearchParams(window.location.search);
  return {
    search: p.get("search") ?? "",
    type: (p.get("type") as AdminVocabFilters["type"]) ?? "",
    level: (p.get("level") as AdminVocabFilters["level"]) ?? "",
    status: (p.get("status") as AdminVocabFilters["status"]) ?? "",
    creation_mode: (p.get("creation_mode") as AdminVocabFilters["creation_mode"]) ?? "",
    page: Number(p.get("page")) || 1,
  };
};

const writeFilters = (f: AdminVocabFilters) => {
  const p = new URLSearchParams();
  Object.entries(f).forEach(([k, v]) => {
    if (v && !(k === "page" && v === 1)) p.set(k, String(v));
  });
  const qs = p.toString();
  window.history.replaceState(null, "", `/admin/vocabulary${qs ? `?${qs}` : ""}`);
};

function StatusToggle({ row, onToggle, busy }: { row: Vocabulary; onToggle: () => void; busy: boolean }) {
  const published = row.status === "published";
  return (
    <button
      type="button"
      className={`av-status av-status--${row.status}`}
      onClick={onToggle}
      disabled={busy}
      title={published ? "Click to unpublish" : "Click to publish"}
      aria-label={`${published ? "Published" : "Draft"}. ${published ? "Unpublish" : "Publish"} ${row.term}`}
    >
      {published ? "Published" : "Draft"}
    </button>
  );
}

function ModeLabel({ mode }: { mode: Vocabulary["creation_mode"] }) {
  return mode === "ai" ? (
    <span className="av-mode av-mode--ai"><Sparkles size={13} /> AI</span>
  ) : (
    <span className="av-mode"><PenLine size={13} /> Manual</span>
  );
}

export default function AdminVocabularyListPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [filters, setFilters] = useState<AdminVocabFilters>(readFilters);
  const [searchInput, setSearchInput] = useState(filters.search ?? "");
  const [toDelete, setToDelete] = useState<Vocabulary | null>(null);
  const [preview, setPreview] = useState<VocabularyDetail | null>(null);

  // debounce search
  useEffect(() => {
    const t = window.setTimeout(() => {
      setFilters((f) => (f.search === searchInput ? f : { ...f, search: searchInput, page: 1 }));
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  useEffect(() => writeFilters(filters), [filters]);

  const queryKey = [LIST_KEY, filters];
  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey,
    queryFn: () => adminVocabApi.list({ ...filters, per_page: PER_PAGE }),
    placeholderData: keepPreviousData,
  });

  // Overall counters (independent of filters).
  const { data: totals } = useQuery({
    queryKey: [LIST_KEY, "totals"],
    queryFn: async () => {
      const [all, published, ai] = await Promise.all([
        adminVocabApi.list({ per_page: 1 }),
        adminVocabApi.list({ per_page: 1, status: "published" }),
        adminVocabApi.list({ per_page: 1, creation_mode: "ai" }),
      ]);
      return { all: all.total, published: published.total, drafts: all.total - published.total, ai: ai.total };
    },
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: [LIST_KEY] });

  const statusMutation = useMutation({
    mutationFn: (row: Vocabulary) => adminVocabApi.setStatus(row.id, row.status === "published" ? "draft" : "published"),
    onSuccess: (v: VocabularyDetail) => {
      toast({ title: v.status === "published" ? "Published" : "Moved to drafts", description: `"${v.term}" is now ${v.status}.` });
      invalidate();
    },
    onError: (e: Error) => toast({ title: "Could not change status", description: e.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (row: Vocabulary) => adminVocabApi.remove(row.id),
    onSuccess: (_, row) => {
      toast({ title: "Vocabulary deleted", description: `"${row.term}" and its examples were removed.` });
      setToDelete(null);
      invalidate();
    },
    onError: (e: Error) => toast({ title: "Delete failed", description: e.message, variant: "destructive" }),
  });

  const openPreview = async (row: Vocabulary) => {
    try {
      setPreview(await adminVocabApi.get(row.id));
    } catch (e) {
      toast({ title: "Could not load preview", description: (e as Error).message, variant: "destructive" });
    }
  };

  const setFilter = <K extends keyof AdminVocabFilters>(key: K, value: AdminVocabFilters[K]) =>
    setFilters((f) => ({ ...f, [key]: value, page: 1 }));

  const hasFilters = !!(filters.search || filters.type || filters.level || filters.status || filters.creation_mode);
  const clearFilters = () => {
    setSearchInput("");
    setFilters({ page: 1 });
  };

  const rows = data?.data ?? [];
  const typeOptions = useMemo(() => [{ value: "", label: "All types" }, ...VOCAB_TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] }))], []);
  const levelOptions = useMemo(() => [{ value: "", label: "All levels" }, ...VOCAB_LEVELS.map((l) => ({ value: l, label: l }))], []);

  const renderActions = (row: Vocabulary) => (
    <div className="av-actions">
      <button type="button" className="av-icon-btn" onClick={() => openPreview(row)} title="Preview as student" aria-label={`Preview ${row.term}`}>
        <Eye size={16} />
      </button>
      <button type="button" className="av-icon-btn" onClick={() => navigate(`/admin/vocabulary/${row.id}/edit`)} title="Edit" aria-label={`Edit ${row.term}`}>
        <PenLine size={16} />
      </button>
      <button type="button" className="av-icon-btn av-icon-btn--danger" onClick={() => setToDelete(row)} title="Delete" aria-label={`Delete ${row.term}`}>
        <Trash2 size={16} />
      </button>
    </div>
  );

  return (
    <div className="av-page vc-scope">
      <DemoDataBanner onReset={invalidate} />

      <header className="av-hero">
        <div>
          <p className="av-hero__eyebrow">Admin · Vocabulary</p>
          <h1 className="av-hero__title">Vocabulary bank</h1>
          <p className="av-hero__sub">Create words and phrases with example sentences, by hand or with AI, then publish them to the students' library.</p>
        </div>
        <div className="av-hero__actions">
          <button type="button" className="av-btn" onClick={() => navigate("/admin/vocabulary/new")}>
            <Plus size={16} /> Add manually
          </button>
          <button type="button" className="av-btn av-btn--ai" onClick={() => navigate("/admin/vocabulary/new?mode=ai")}>
            <Sparkles size={16} /> Create with AI
          </button>
        </div>
      </header>

      <div className="av-stats">
        {[
          ["Total", totals?.all],
          ["Published", totals?.published],
          ["Drafts", totals?.drafts],
          ["AI-created", totals?.ai],
        ].map(([label, value]) => (
          <div className="av-stat" key={label as string}>
            <div className="av-stat__label">{label}</div>
            <div className="av-stat__value">{value ?? "–"}</div>
          </div>
        ))}
      </div>

      <section className="av-panel">
        <div className="av-filters">
          <label className="av-field av-search-field">
            <span className="av-field__label">Search</span>
            <span className="av-search">
              <Search size={16} />
              <input
                className="av-input"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Word, phrase or Vietnamese meaning…"
                aria-label="Search vocabulary"
              />
            </span>
          </label>
          <div className="av-field">
            <span className="av-field__label">Type</span>
            <FilterSelect ariaLabel="Filter by type" value={filters.type ?? ""} onChange={(v) => setFilter("type", v as AdminVocabFilters["type"])} options={typeOptions} />
          </div>
          <div className="av-field">
            <span className="av-field__label">Level</span>
            <FilterSelect ariaLabel="Filter by level" value={filters.level ?? ""} onChange={(v) => setFilter("level", v as AdminVocabFilters["level"])} options={levelOptions} />
          </div>
          <div className="av-field">
            <span className="av-field__label">Status</span>
            <FilterSelect
              ariaLabel="Filter by status"
              value={filters.status ?? ""}
              onChange={(v) => setFilter("status", v as AdminVocabFilters["status"])}
              options={[{ value: "", label: "All statuses" }, { value: "published", label: "Published" }, { value: "draft", label: "Draft" }]}
            />
          </div>
          <div className="av-field">
            <span className="av-field__label">Created by</span>
            <FilterSelect
              ariaLabel="Filter by creation mode"
              value={filters.creation_mode ?? ""}
              onChange={(v) => setFilter("creation_mode", v as AdminVocabFilters["creation_mode"])}
              options={[{ value: "", label: "Manual & AI" }, { value: "manual", label: "Manual" }, { value: "ai", label: "AI" }]}
            />
          </div>
          <button type="button" className="av-btn av-btn--ghost" onClick={clearFilters} disabled={!hasFilters}>
            <X size={15} /> Clear
          </button>
        </div>

        {isError ? (
          <div style={{ padding: 14 }}>
            <ErrorState message={(error as Error)?.message || "Could not load vocabulary."} onRetry={() => refetch()} />
          </div>
        ) : isLoading ? (
          <div style={{ display: "grid", gap: 14, padding: 18 }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="av-skel" style={{ width: `${90 - (i % 3) * 15}%` }} />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<Languages size={26} />}
            title={hasFilters ? "No vocabulary matches these filters" : "No vocabulary yet"}
            action={
              hasFilters ? (
                <button type="button" className="av-btn" onClick={clearFilters}>Clear filters</button>
              ) : (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
                  <button type="button" className="av-btn" onClick={() => navigate("/admin/vocabulary/new")}><Plus size={15} /> Add manually</button>
                  <button type="button" className="av-btn av-btn--ai" onClick={() => navigate("/admin/vocabulary/new?mode=ai")}><Sparkles size={15} /> Create with AI</button>
                </div>
              )
            }
          >
            {hasFilters ? "Try another keyword or clear the filters." : "Start your bank by adding a word manually or letting AI draft it for you."}
          </EmptyState>
        ) : (
          <>
            <div className="av-table-wrap" style={{ opacity: isFetching ? 0.65 : 1, transition: "opacity 150ms" }}>
              <table className="av-table">
                <thead>
                  <tr>
                    <th>Word / Phrase</th>
                    <th>Type</th>
                    <th>Part of speech</th>
                    <th>Level</th>
                    <th>Examples</th>
                    <th>Mode</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <div className="av-term">
                          <span className="av-term__word">{row.term}</span>
                          {row.meaning_vi && <span className="av-term__vi">{row.meaning_vi}</span>}
                        </div>
                      </td>
                      <td><TypeBadge type={row.type} /></td>
                      <td style={{ color: "#4d5f7a", fontStyle: row.part_of_speech ? "italic" : undefined }}>{row.part_of_speech || "—"}</td>
                      <td><LevelBadge level={row.level} /></td>
                      <td><span className="av-count">{row.examples_count}</span></td>
                      <td><ModeLabel mode={row.creation_mode} /></td>
                      <td>
                        <StatusToggle row={row} busy={statusMutation.isPending && statusMutation.variables?.id === row.id} onToggle={() => statusMutation.mutate(row)} />
                      </td>
                      <td style={{ color: "#8797ae", whiteSpace: "nowrap" }}>{formatDate(row.created_at)}</td>
                      <td>{renderActions(row)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="av-cards">
              {rows.map((row) => (
                <div className="av-mcard" key={row.id}>
                  <div className="av-mcard__top">
                    <div className="av-term">
                      <span className="av-term__word">{row.term}</span>
                      {row.meaning_vi && <span className="av-term__vi">{row.meaning_vi}</span>}
                    </div>
                    <StatusToggle row={row} busy={statusMutation.isPending && statusMutation.variables?.id === row.id} onToggle={() => statusMutation.mutate(row)} />
                  </div>
                  <div className="av-mcard__meta">
                    <TypeBadge type={row.type} />
                    <LevelBadge level={row.level} />
                    {row.part_of_speech && <i>{row.part_of_speech}</i>}
                    <span><BookOpen size={12} style={{ display: "inline", marginRight: 3 }} />{row.examples_count} examples</span>
                    <ModeLabel mode={row.creation_mode} />
                    <span>{formatDate(row.created_at)}</span>
                  </div>
                  {renderActions(row)}
                </div>
              ))}
            </div>

            {data && (
              <div className="av-pagination">
                <span>
                  {(data.current_page - 1) * data.per_page + 1}–{Math.min(data.current_page * data.per_page, data.total)} of {data.total}
                </span>
                <div className="av-pagination__pages">
                  <button type="button" className="av-btn av-btn--sm" disabled={data.current_page <= 1} onClick={() => setFilters((f) => ({ ...f, page: (f.page ?? 1) - 1 }))}>
                    <ChevronLeft size={15} /> Prev
                  </button>
                  <span style={{ alignSelf: "center", fontWeight: 700 }}>{data.current_page} / {data.last_page}</span>
                  <button type="button" className="av-btn av-btn--sm" disabled={data.current_page >= data.last_page} onClick={() => setFilters((f) => ({ ...f, page: (f.page ?? 1) + 1 }))}>
                    Next <ChevronRight size={15} />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <ConfirmDialog
        open={!!toDelete}
        title={`Delete "${toDelete?.term ?? ""}"?`}
        message={`This permanently removes the vocabulary and its ${toDelete?.examples_count ?? 0} example sentence(s). Students will no longer see it.`}
        confirmText={deleteMutation.isPending ? "Deleting…" : "Delete"}
        cancelText="Cancel"
        onConfirm={() => toDelete && !deleteMutation.isPending && deleteMutation.mutate(toDelete)}
        onCancel={() => setToDelete(null)}
      />

      <VocabularyPreviewDialog open={!!preview} data={preview ? toInput(preview) : null} onClose={() => setPreview(null)} />
    </div>
  );
}
