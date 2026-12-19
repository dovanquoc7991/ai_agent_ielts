import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useRoute } from "wouter";
import { navigate } from "wouter/use-browser-location";
import {
  ArrowLeft,
  BookX,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Heart,
  Lightbulb,
  Play,
  Square,
} from "lucide-react";
import { Chip, DemoDataBanner, EmptyState, ErrorState, HighlightedSentence, LevelBadge, SpeakButton, TypeBadge, useSpeech } from "@/assets/components/vocabulary/shared";
import {
  LIBRARY_ROOT_KEY,
  LIBRARY_SEARCH_STORAGE_KEY,
  errorStatus,
  libraryDetailKey,
  retryUnlessNotFound,
  useExampleFavoriteMutation,
  useVocabStateMutation,
} from "@/assets/components/vocabulary/student/useStudentVocab";
import { getFriendlyApiErrorMessage } from "@/assets/lib/queryClient";
import { libraryApi } from "@/assets/lib/vocabulary/api";
import type { VocabExample, VocabularyDetail } from "@/assets/lib/vocabulary/types";
import "../../css/VocabularyLibrary.css";

const libraryHref = () => {
  try {
    const s = sessionStorage.getItem(LIBRARY_SEARCH_STORAGE_KEY) ?? "";
    return s.startsWith("?") ? `/vocabulary${s}` : "/vocabulary";
  } catch {
    return "/vocabulary";
  }
};

const exampleKey = (e: VocabExample, i: number) => (e.id !== undefined ? `id-${e.id}` : `i-${i}`);

export default function VocabularyDetailPage() {
  const [, params] = useRoute<{ id: string }>("/vocabulary/:id");
  const id = Number(params?.id);
  const validId = Number.isInteger(id) && id > 0;
  const qc = useQueryClient();
  const backHref = useMemo(libraryHref, []);

  const query = useQuery({
    queryKey: libraryDetailKey(id),
    queryFn: () => libraryApi.get(id),
    enabled: validId,
    retry: retryUnlessNotFound,
  });

  const notFound = !validId || (query.isError && errorStatus(query.error) === 404);

  return (
    <div className="vc-scope vl-page vd-page">
      <div className="vl-container">
        <DemoDataBanner onReset={() => qc.invalidateQueries({ queryKey: LIBRARY_ROOT_KEY })} />

        <Link href={backHref} className="vd-back">
          <ArrowLeft size={16} aria-hidden="true" /> Back to library
        </Link>

        {notFound ? (
          <EmptyState
            icon={<BookX size={22} />}
            title="Vocabulary not found"
            action={<Link href={backHref} className="vl-btn vl-btn--primary">Back to library</Link>}
          >
            This word may have been removed or is not published yet.
          </EmptyState>
        ) : query.isError ? (
          <ErrorState message={getFriendlyApiErrorMessage(query.error, "Could not load this word.")} onRetry={() => query.refetch()} />
        ) : !query.data ? (
          <DetailSkeleton />
        ) : (
          <DetailContent key={query.data.id} item={query.data} />
        )}
      </div>
    </div>
  );
}

function DetailContent({ item }: { item: VocabularyDetail }) {
  const speech = useSpeech();
  const stateMutation = useVocabStateMutation();
  const exampleFav = useExampleFavoriteMutation(item.id);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});

  const learned = Boolean(item.is_learned);
  const favorite = Boolean(item.is_favorite);
  const examples = item.examples ?? [];
  const allShown = examples.length > 0 && examples.every((e, i) => revealed[exampleKey(e, i)]);

  useEffect(() => {
    document.querySelector(".main-content")?.scrollTo({ top: 0 });
  }, [item.id]);

  const toggleAll = () => {
    const next = !allShown;
    setRevealed(Object.fromEntries(examples.map((e, i) => [exampleKey(e, i), next])));
  };

  const toggleLearned = () => stateMutation.mutate({ id: item.id, patch: { is_learned: !learned } });
  const toggleFavorite = () => stateMutation.mutate({ id: item.id, patch: { is_favorite: !favorite } });
  const go = (target: number | null | undefined) => { if (target) navigate(`/vocabulary/${target}`); };

  type RelatedGroup = { title: string; items: string[]; tone: "default" | "ok" | "warn" | "muted" };
  const related = ([
    { title: "Synonyms", items: item.synonyms ?? [], tone: "default" },
    { title: "Antonyms", items: item.antonyms ?? [], tone: "warn" },
    { title: "Collocations", items: item.collocations ?? [], tone: "ok" },
    { title: "Related phrases", items: item.related_phrases ?? [], tone: "muted" },
  ] satisfies RelatedGroup[]).filter((g) => g.items.length > 0);

  const actions = (variant: "aside" | "bar") => (
    <div className={`vd-actions vd-actions--${variant}`} role="group" aria-label="Learning actions">
      <button type="button" className={`vd-act vd-act--learn ${learned ? "is-on" : ""}`} aria-pressed={learned} onClick={toggleLearned}
        aria-label={learned ? "Learned. Click to mark as not learned" : "Mark as learned"}>
        <Check size={17} aria-hidden="true" />
        <span>{learned ? "Learned ✓" : "Mark as Learned"}</span>
      </button>
      <button type="button" className={`vd-act vd-act--fav ${favorite ? "is-on" : ""}`} aria-pressed={favorite} onClick={toggleFavorite}
        aria-label={favorite ? "Remove from favourites" : "Add to favourites"}>
        <Heart size={17} fill={favorite ? "currentColor" : "none"} aria-hidden="true" />
        <span>{favorite ? "Remove from Favourites" : "Add to Favourites"}</span>
      </button>
      <div className="vd-nav">
        <button type="button" className="vd-act vd-act--nav" disabled={!item.prev_id} onClick={() => go(item.prev_id)} aria-label="Previous word">
          <ChevronLeft size={17} aria-hidden="true" /> <span>Previous</span>
        </button>
        <button type="button" className="vd-act vd-act--nav" disabled={!item.next_id} onClick={() => go(item.next_id)} aria-label="Next word">
          <span>Next</span> <ChevronRight size={17} aria-hidden="true" />
        </button>
      </div>
    </div>
  );

  return (
    <>
      <div className="vd-layout">
        <div className="vd-main">
          <section className="vd-card vd-word" aria-labelledby="vd-term">
            <div className="vd-word__badges">
              <LevelBadge level={item.level} />
              <TypeBadge type={item.type} />
              {item.topic && <Chip>{item.topic}</Chip>}
              {learned && <Chip tone="ok"><Check size={12} aria-hidden="true" /> Learned</Chip>}
            </div>
            <div className="vd-word__head">
              <h1 id="vd-term" className="vd-word__term">{item.term}</h1>
              <SpeakButton text={item.term} speechKey="term" speech={speech} label={`Pronounce ${item.term}`} />
            </div>
            <p className="vd-word__meta">
              {item.ipa && <span className="vl-card__ipa">{item.ipa}</span>}
              {item.part_of_speech && <span className="vl-card__pos">{item.part_of_speech}</span>}
            </p>

            <dl className="vd-defs">
              {item.definition_en && (
                <div className="vd-def">
                  <dt>Definition</dt>
                  <dd>{item.definition_en}</dd>
                </div>
              )}
              {item.meaning_vi && (
                <div className="vd-def vd-def--vi">
                  <dt>Vietnamese meaning</dt>
                  <dd lang="vi">{item.meaning_vi}</dd>
                </div>
              )}
            </dl>

            {item.usage_note && (
              <aside className="vd-note">
                <Lightbulb size={18} aria-hidden="true" />
                <div>
                  <p className="vd-note__title">IELTS usage note</p>
                  <p className="vd-note__text">{item.usage_note}</p>
                </div>
              </aside>
            )}
          </section>

          <section className="vd-card" aria-labelledby="vd-examples-title">
            <div className="vd-section-head">
              <h2 id="vd-examples-title" className="vd-section-title">
                Example sentences <span className="vd-count">{examples.length}</span>
              </h2>
              {examples.length > 0 && (
                <button type="button" className="vl-btn vl-btn--ghost" aria-pressed={allShown} onClick={toggleAll}>
                  {allShown ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                  {allShown ? "Hide all translations" : "Show all translations"}
                </button>
              )}
            </div>

            {examples.length === 0 ? (
              <p className="vd-muted">No example sentences yet.</p>
            ) : (
              <ol className="vd-examples">
                {examples.map((ex, i) => {
                  const key = exampleKey(ex, i);
                  const shown = Boolean(revealed[key]);
                  const playing = speech.speakingKey === `ex-${key}`;
                  const fav = Boolean(ex.is_favorite);
                  return (
                    <li key={key} className="vd-example">
                      <span className="vd-example__num" aria-hidden="true">{i + 1}</span>
                      <div className="vd-example__body">
                        <p className="vd-example__sentence">
                          <HighlightedSentence sentence={ex.sentence} term={item.term} highlight={ex.highlight} />
                        </p>
                        {shown && <p className="vd-example__vi" lang="vi" id={`vd-tr-${key}`}>{ex.translation_vi || "—"}</p>}
                        <div className="vd-example__tools">
                          <button type="button" className={`vd-tool ${playing ? "is-on" : ""}`} onClick={() => speech.speak(ex.sentence, `ex-${key}`)}
                            disabled={!speech.supported} aria-pressed={playing} aria-label={playing ? `Stop reading example ${i + 1}` : `Read example ${i + 1} aloud`}>
                            {playing ? <Square size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
                            <span>{playing ? "Stop" : "Listen"}</span>
                          </button>
                          <button type="button" className={`vd-tool ${shown ? "is-on" : ""}`} aria-pressed={shown} aria-controls={shown ? `vd-tr-${key}` : undefined}
                            onClick={() => setRevealed((r) => ({ ...r, [key]: !shown }))}
                            aria-label={shown ? `Hide translation of example ${i + 1}` : `Show translation of example ${i + 1}`}>
                            {shown ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
                            <span>{shown ? "Hide translation" : "Translation"}</span>
                          </button>
                          {ex.id !== undefined && (
                            <button type="button" className={`vl-icon-btn vl-fav vd-tool--fav ${fav ? "is-on" : ""}`} aria-pressed={fav}
                              onClick={() => exampleFav.mutate({ exampleId: ex.id as number, isFavorite: !fav })}
                              aria-label={fav ? `Remove example ${i + 1} from favourites` : `Add example ${i + 1} to favourites`}
                              title={fav ? "Remove from favourites" : "Favourite this example"}>
                              <Heart size={16} fill={fav ? "currentColor" : "none"} />
                            </button>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>

        <div className="vd-side">
          {actions("aside")}
          {related.length > 0 && (
            <section className="vd-card" aria-labelledby="vd-related-title">
              <h2 id="vd-related-title" className="vd-section-title">Related vocabulary</h2>
              {related.map((g) => (
                <div key={g.title} className="vd-related">
                  <h3 className="vd-related__title">{g.title}</h3>
                  <ul className="vd-chips">
                    {g.items.map((t) => <li key={t}><Chip tone={g.tone}>{t}</Chip></li>)}
                  </ul>
                </div>
              ))}
            </section>
          )}
        </div>
      </div>
      {actions("bar")}
    </>
  );
}

function DetailSkeleton() {
  return (
    <div className="vd-layout" aria-busy="true" aria-label="Loading word">
      <div className="vd-main">
        <div className="vd-card">
          <div className="vl-sk" style={{ width: 140, height: 22 }} />
          <div className="vl-sk" style={{ width: "50%", height: 40, marginTop: 16 }} />
          <div className="vl-sk" style={{ width: "30%", height: 16, marginTop: 12 }} />
          <div className="vl-sk" style={{ width: "100%", height: 64, marginTop: 20 }} />
          <div className="vl-sk" style={{ width: "100%", height: 64, marginTop: 12 }} />
        </div>
        <div className="vd-card">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="vl-sk" style={{ width: "100%", height: 56, marginTop: i ? 12 : 0 }} />
          ))}
        </div>
      </div>
      <div className="vd-side">
        <div className="vd-card"><div className="vl-sk" style={{ width: "100%", height: 150 }} /></div>
      </div>
    </div>
  );
}
