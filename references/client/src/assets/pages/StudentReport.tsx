import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/assets/lib/api";
import "../css/StudentReport.css";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/assets/ui/select";
import { Dialog, DialogContent } from "@/assets/ui/dialog";
import { Maximize2, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { filterEntries, formatDMY, parseReviewPosts } from "@/assets/lib/reviewExport/parseReviews";
import { ALL_SECTION_CODES, describeSections } from "../components/ReviewSectionPicker";
import ReviewFilterDialog, { DEFAULT_REVIEW_FILTER, isDefaultReviewFilter, type ReviewFilterValue } from "../components/ReviewFilterDialog";
import ReviewPartsPreview, { type PreviewView } from "../components/ReviewPartsPreview";

const fromInputDate = (s: string) => {
  if (!s) return null;
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};

interface Post {
  id: number;
  title: string;
  description?: string | null;
  content: string;
  type: "rl" | "ws" | "reading" | "listening" | "writing" | "speaking";
  created_at: string;
  updated_at: string;
  audio_url: string;
}

type ChildCard = {
  title: string;
  image: string;
  content: string;
};

const sortOptions = [
  { value: "az", label: "A to Z" },
  { value: "za", label: "Z to A" },
  { value: "newest", label: "Newest First" },
  { value: "oldest", label: "Oldest First" },
];

const childThemes = [
  { bg: "rgba(15, 23, 42, 0.08)" },  // Slate
  { bg: "rgba(30, 58, 138, 0.16)" },  // Navy
  { bg: "rgba(16, 118, 103, 0.16)" }, // Emerald
  { bg: "rgba(14, 165, 233, 0.16)" },  // Sky
];

function formatDate(dateString: string) {
  return new Date(dateString).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function normalizePostType(type: Post["type"]) {
  const lower = type.toLowerCase();
  if (lower === "reading" || lower === "listening" || lower === "writing" || lower === "speaking") {
    return lower as Post["type"];
  }
  if (lower === "rl") return "reading" as const;
  if (lower === "ws") return "writing" as const;
  return "reading" as const;
}

function getTypeLabel(type: Post["type"]) {
  const normalized = normalizePostType(type);
  if (normalized === "reading") return "Reading";
  if (normalized === "listening") return "Listening";
  if (normalized === "writing") return "Writing";
  return "Speaking";
}

function getOverviewTheme(type: Post["type"]) {
  const lower = type.toLowerCase();

  if (lower === "reading" || lower === "rl") return "navy";
  if (lower === "listening") return "sky";
  if (lower === "writing" || lower === "ws") return "emerald";
  if (lower === "speaking") return "slate";

  return "navy";
}

function parseChildCards(content: string, fallbackTitle: string): ChildCard[] {
  if (!content) return [];

  try {
    const doc = new DOMParser().parseFromString(content, "text/html");
    const cards = Array.from(doc.querySelectorAll('[data-post-card="true"]')).map((article) => {
      const title =
        article.querySelector("h3")?.textContent?.trim() || fallbackTitle || "Untitled card";
      const image = article.querySelector("img")?.getAttribute("src") || "";
      const contentNode = article.querySelector(".post-card-content");
      const paragraphTexts = Array.from(contentNode?.querySelectorAll("p") ?? []).map(
        (p) => p.textContent?.trim() || ""
      );
      const contentText =
        paragraphTexts.length > 0 ? paragraphTexts.join("\n") : contentNode?.textContent || "";

      return {
        title,
        image,
        content: contentText.trim(),
      };
    });

    if (cards.length > 0) return cards;

    const fallbackText = doc.body.textContent?.trim() || "";
    if (!fallbackText) return [];

    return [
      {
        title: fallbackTitle || "Untitled card",
        image: "",
        content: fallbackText,
      },
    ];
  } catch {
    return [];
  }
}

function getSearchableText(post: Post) {
  const childCards = parseChildCards(post.content, post.title);

  return [
    post.title || "",
    post.description || "",
    ...childCards.flatMap((card) => [card.title, card.content]),
  ]
    .filter(Boolean)
    .join(" ");
}

function OverviewCard({
  item,
  onOpen,
}: {
  item: Post;
  onOpen: (post: Post) => void;
}) {
  const theme = getOverviewTheme(item.type);
  const previewCard = parseChildCards(item.content, item.title)[0];
  const previewTitle = previewCard?.title || item.title;
  const previewContent = (previewCard?.content || item.description || "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 10)
    .join(" ");
  const previewImage = previewCard?.image || "";

  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      className={`student-report-overview-card student-report-overview-card--light ${theme}`}
    >
      <div className="student-report-overview-card__panel student-report-overview-card__panel--compact">
        <div className="student-report-overview-card__header student-report-overview-card__header--compact">
          <h3 className="student-report-overview-card__title">{previewTitle}</h3>
        </div>

        <div className="student-report-overview-card__thumb student-report-overview-card__thumb--compact">
          {previewImage ? (
            <img src={previewImage} alt={previewTitle} className="student-report-overview-card__thumb-img" />
          ) : (
            <div className="student-report-overview-card__thumb-fallback" />
          )}
        </div>

        <div className="student-report-overview-card__copy student-report-overview-card__copy--compact">
          <p className="student-report-overview-card__excerpt">
            {previewContent || "Click to view the full review content."}
          </p>
        </div>
      </div>

      <div className="student-report-overview-card__footer" />
    </button>
  );
}

function ChildCardPanel({
  card,
  index,
  active = true,
  onAdvance,
  onClose,
}: {
  card: ChildCard;
  index: number;
  active?: boolean;
  onAdvance?: () => void;
  onClose?: () => void;
}) {
  const theme = childThemes[index % childThemes.length];
  const [isImageZoomed, setIsImageZoomed] = useState(false);

  React.useEffect(() => {
    if (!isImageZoomed) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsImageZoomed(false);
    };

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [isImageZoomed]);

  return (
    <article 
      className={`student-report-stack-card relative isolate flex w-full flex-col overflow-hidden rounded-[10px] bg-white transition-all duration-500 ${
        active ? "h-full" : "h-auto"
      }`}
      style={{ ["--_bg-clr" as string]: theme.bg }}
    >
      <div 
        className={`flex items-center justify-between transition-colors duration-300 ${
          active
            ? "px-3 py-2 sm:px-4 md:px-5 md:py-3 lg:px-6"
            : "px-3 py-1.5 sm:px-4 md:px-5 md:py-2 lg:px-6"
        }`}
        style={{ backgroundColor: theme.bg, borderRadius: '10px 10px 0 0' }}
      >
        <h3 className={`font-medium text-slate-900 ${active ? "text-base sm:text-lg md:text-xl lg:text-[22px]" : "text-sm sm:text-base md:text-lg lg:text-xl"}`}>
          {card.title}
        </h3>

        {active ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose?.();
            }}
            className="student-report-close-button flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black/10 text-slate-900 transition duration-300 hover:bg-black/20 hover:rotate-90 sm:h-8 sm:w-8"
            aria-label="Close report"
          >
            <X className="h-4 w-4 sm:h-5 sm:w-5 transition-transform duration-300" />
          </button>
        ) : (
          <div className="h-7 w-7 sm:h-8 sm:w-8" />
        )}
      </div>

      <div className={`grid flex-1 min-h-0 grid-cols-1 gap-3 p-3 transition-opacity duration-300 sm:gap-5 sm:p-5 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-5 lg:p-5 xl:grid-cols-[minmax(360px,0.9fr)_minmax(0,1.1fr)] xl:gap-6 xl:p-6 2xl:grid-cols-[minmax(400px,0.88fr)_minmax(0,1.12fr)] 2xl:gap-8 2xl:p-8 ${active ? 'opacity-100' : 'invisible h-0 overflow-hidden opacity-0 p-0'}`}>
        <div className="student-report-book-page student-report-book-page--left flex min-h-[160px] items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white p-3 shadow-sm self-stretch sm:min-h-[180px] md:min-h-[220px] lg:min-h-[0] lg:min-w-[0] lg:h-full xl:min-h-[280px] 2xl:min-h-[300px]">
          {card.image ? (
            <button
              type="button"
              onClick={() => setIsImageZoomed(true)}
              className="group relative flex h-full w-full cursor-zoom-in items-center justify-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              aria-label={`View full image: ${card.title}`}
            >
              <img
                src={card.image}
                alt={card.title}
                className="block max-h-full max-w-full h-auto w-auto object-contain transition duration-300 group-hover:scale-[1.02]"
              />
              <span className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-slate-900/70 p-2 text-white opacity-0 shadow-lg transition-opacity duration-300 group-hover:opacity-100">
                <Maximize2 className="h-4 w-4" />
              </span>
            </button>
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-slate-200">No image</div>
          )}
        </div>

        <div className="student-report-book-page student-report-book-page--right flex min-h-[180px] h-full flex-col justify-start overflow-y-auto rounded-2xl bg-slate-50/80 px-4 py-4 pr-3 md:min-h-[220px] lg:min-h-[0] lg:min-w-[0] lg:h-full xl:min-h-0 lg:px-5 lg:py-5 lg:pr-4">
          <div className="whitespace-pre-wrap text-[13px] leading-6 text-slate-800 sm:text-[14px] md:text-[15px] lg:text-[15px] lg:leading-7 xl:text-[16px] xl:leading-7 2xl:text-[17px] 2xl:leading-8">
            {card.content ? card.content : <span className="text-slate-500">No content available.</span>}
          </div>
        </div>
      </div>

      {isImageZoomed && card.image && typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[100000] flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-md sm:p-8"
            role="dialog"
            aria-modal="true"
            aria-label={`Full image: ${card.title}`}
            onClick={() => setIsImageZoomed(false)}
          >
            <button
              type="button"
              style={{ pointerEvents: "auto" }}
              onPointerDown={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setIsImageZoomed(false);
              }}
              onMouseDown={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setIsImageZoomed(false);
              }}
              onClick={(event) => {
                event.stopPropagation();
                setIsImageZoomed(false);
              }}
              className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-white/30 bg-white/15 text-white shadow-lg transition hover:rotate-90 hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
              aria-label="Close full image"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={card.image}
              alt={card.title}
              className="max-h-[92vh] max-w-[94vw] cursor-zoom-out rounded-xl object-contain shadow-[0_24px_80px_rgba(0,0,0,0.5)]"
              onClick={(event) => event.stopPropagation()}
            />
          </div>,
          document.body,
        )}

      <style dangerouslySetInnerHTML={{ __html: `
        .student-report-stack-card::before, .student-report-stack-card::after {
          content: "";
          position: absolute;
          border-radius: inherit;
          z-index: -1;
        }
        .student-report-stack-card::before {
          inset: -20px;
          background-image: radial-gradient(var(--_bg-clr) 1px, transparent 0px);
          background-repeat: repeat;
          background-size: 5px 5px;
          background-position: center;
          border-radius: calc(10px + 20px);
        }
        .student-report-stack-card::after {
          background-color: white;
          inset: 0;
        }
      `}} />
    </article>
  );
}

function PostDetail({
  post,
  onClose,
}: {
  post: Post;
  onClose: () => void;
}) {
  const childCards = useMemo(
    () => parseChildCards(post.content, post.title),
    [post.content, post.title]
  );
  const stackedCards = childCards.slice(0, 3);
  const [deckOrder, setDeckOrder] = useState<number[]>(() => stackedCards.map((_, i) => i));
  const [isAnimating, setIsAnimating] = useState(false);
  const animationTimerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    setDeckOrder(stackedCards.map((_, i) => i));
    setIsAnimating(false);
  }, [post.id, stackedCards.length]);

  React.useEffect(() => {
    return () => {
      if (animationTimerRef.current !== null) {
        window.clearTimeout(animationTimerRef.current);
      }
    };
  }, []);

  const advanceCard = React.useCallback(() => {
    if (isAnimating || stackedCards.length <= 1) return;

    setIsAnimating(true);
    
    animationTimerRef.current = window.setTimeout(() => {
      setDeckOrder(prev => [...prev.slice(1), prev[0]]);
      setIsAnimating(false);
      animationTimerRef.current = null;
    }, 300);
  }, [isAnimating, stackedCards.length]);

  const deckCards = useMemo(() => {
    return deckOrder.map((sourceIndex, depth) => ({
      card: stackedCards[sourceIndex],
      sourceIndex,
      depth
    }));
  }, [deckOrder, stackedCards]);

  return (
    <div className="student-report-detail relative min-h-screen overflow-hidden">
      <div className="absolute inset-0">
        <div className="absolute left-[-200px] top-[-120px] h-[500px] w-[500px] rounded-full bg-sky-500/10 blur-3xl" />
        <div className="absolute right-[-200px] bottom-[-120px] h-[500px] w-[500px] rounded-full bg-emerald-500/10 blur-3xl" />
      </div>

      <div
        className="absolute inset-0 opacity-40"
        style={{
          backgroundImage: "radial-gradient(rgba(59, 130, 246, 0.22) 1.2px, transparent 1.2px)",
          backgroundSize: "10px 10px",
        }}
      />

      <div className="relative flex min-h-screen items-start justify-center overflow-hidden px-3 py-4 sm:px-4 md:p-6 lg:pt-10 xl:pt-12">
        <div
          className="student-report-stack-shell relative grid h-[520px] w-full max-w-[calc(100vw-0.5rem)] overflow-hidden rounded-[24px] border border-sky-200/80 bg-white/55 shadow-[0_24px_70px_rgba(30,86,132,0.22)] backdrop-blur-sm sm:h-[580px] sm:max-w-[44rem] md:h-[640px] md:max-w-[58rem] lg:h-[calc(100vh-4.75rem)] lg:max-h-[58rem] lg:max-w-[76rem] xl:h-[calc(100vh-5.25rem)] xl:max-h-[62rem] 2xl:h-[calc(100vh-6rem)] 2xl:max-h-[66rem]"
          style={{
            gridTemplateAreas: '"stack"',
            perspective: "1800px",
            transformStyle: "preserve-3d",
          }}
        >
          {deckCards.length > 0 ? (
            <>
              {deckCards.map(({ card, sourceIndex, depth }) => {
                // Scale steps: card 1 = 1, card 2 = 0.75, card 3 = 0.5
                const scale = 1 - (depth * 0.25);
                const opacity = 1 - (depth * 0.3);

                return (
                  <div
                    key={`${post.id}-${sourceIndex}`}
                    className="absolute inset-0 w-full origin-top transition-all duration-500"
                    style={{
                      gridArea: 'stack',
                      transform: `translateY(calc(var(--stack-offset-step, 96px) * -${depth})) scale(${scale})`,
                      opacity: depth > 2 ? 0 : opacity,
                      zIndex: 10 - depth,
                      pointerEvents: depth === 0 ? 'auto' : 'none',
                    }}
                  >
                    <ChildCardPanel
                      card={card}
                      index={sourceIndex}
                      active={depth === 0}
                      onAdvance={depth === 0 ? advanceCard : undefined}
                      onClose={depth === 0 ? onClose : undefined}
                    />
                  </div>
                );
              })}
            </>
          ) : (
            <div className="rounded-[10px] bg-white p-6 text-slate-600 shadow-xl">
              No card content available.
            </div>
          )}
        </div>
      </div>

    </div>
  );
}

export default function StudentReport() {
  const [search, setSearch] = useState("");
  const [sortType, setSortType] = useState<string>("newest");
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  const [filter, setFilter] = useState<ReviewFilterValue>(DEFAULT_REVIEW_FILTER);
  const [filterOpen, setFilterOpen] = useState(false);
  const [partsOpen, setPartsOpen] = useState(false);
  const [partsView, setPartsView] = useState<PreviewView>("table");
  const { from, to, codes } = filter;

  const { data: posts = [], isLoading } = useQuery<Post[]>({
    queryKey: ["posts"],
    queryFn: async () => {
      const { apiRequest } = await import("@/assets/lib/queryClient");
      const token = sessionStorage.getItem("auth_token") || localStorage.getItem("auth_token");
      return apiRequest("GET", api.getPosts(), undefined, token);
    },
  });

  // Exam entries parsed from the review cards ("28.11.2026 BC" + L1/R2/W1/S2 lines).
  const entries = useMemo(() => parseReviewPosts(posts), [posts]);
  const fromDate = fromInputDate(from);
  const toDate = fromInputDate(to);
  const rangeInvalid = !!(fromDate && toDate && fromDate > toDate);
  const sectionFilterOn = codes.size !== ALL_SECTION_CODES.length;
  const advancedOn = !!(from || to) || sectionFilterOn;

  const matchedEntries = useMemo(
    () => (rangeInvalid ? [] : filterEntries(entries, { from: fromDate, to: toDate, codes, includeOtherParts: true })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries, from, to, codes, rangeInvalid]
  );

  // Date / section filters keep the reviews that contain at least one matching exam item.
  const filteredBySkill = useMemo(() => {
    if (!advancedOn) return posts;
    const ids = new Set(matchedEntries.map((e) => e.postId));
    return posts.filter((post) => ids.has(post.id));
  }, [posts, matchedEntries, advancedOn]);

  const resetFilters = () => {
    setSearch("");
    setFilter(DEFAULT_REVIEW_FILTER());
  };
  const activeFilterCount = (from || to ? 1 : 0) + (sectionFilterOn ? 1 : 0);
  const isDefaultFilter = isDefaultReviewFilter(filter);

  const filteredItems = useMemo(
    () => {
      const query = search.trim().toLowerCase();

      if (!query) return filteredBySkill;

      return filteredBySkill.filter((item) =>
        getSearchableText(item).toLowerCase().includes(query)
      );
    },
    [filteredBySkill, search]
  );

  // Reviews matching only the keyword: the filter dialog previews date/section matches inside this set.
  const keywordPosts = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return posts;
    return posts.filter((item) => getSearchableText(item).toLowerCase().includes(query));
  }, [posts, search]);

  const previewEntries = useMemo(() => parseReviewPosts(keywordPosts), [keywordPosts]);
  const previewMatches = useMemo(
    () => (rangeInvalid ? [] : filterEntries(previewEntries, { from: fromDate, to: toDate, codes, includeOtherParts: true })),
    [previewEntries, from, to, codes, rangeInvalid]
  );
  const previewPartCount = previewMatches.reduce((n, entry) => n + entry.sections.length, 0);
  const previewRangeLabel = fromDate || toDate ? `${fromDate ? formatDMY(fromDate) : "…"} – ${toDate ? formatDMY(toDate) : "…"}` : "All dates";

  const sortedItems = useMemo(() => {
    const arr = [...filteredItems];
    if (sortType === "az") arr.sort((a, b) => a.title.localeCompare(b.title));
    else if (sortType === "za") arr.sort((a, b) => b.title.localeCompare(a.title));
    else if (sortType === "newest")
      arr.sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
    else if (sortType === "oldest")
      arr.sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );
    return arr;
  }, [filteredItems, sortType]);

  const exportItemCount = matchedEntries
    .filter((e) => sortedItems.some((p) => p.id === e.postId))
    .reduce((n, e) => n + e.sections.length, 0);

  return (
    <div className="student-report-page relative min-h-screen overflow-hidden bg-[radial-gradient(circle_at_top_left,rgba(14,165,233,0.08),transparent_30%),radial-gradient(circle_at_top_right,rgba(16,185,129,0.08),transparent_28%),radial-gradient(circle_at_bottom_left,rgba(99,102,241,0.06),transparent_24%),linear-gradient(180deg,#fcfdff_0%,#f6fbff_100%)] p-6 md:p-8">
      <div className="pointer-events-none absolute -left-24 top-24 h-72 w-72 rounded-full bg-sky-300/15 blur-3xl" />
      <div className="pointer-events-none absolute -right-24 top-40 h-80 w-80 rounded-full bg-emerald-300/15 blur-3xl" />
      <div className="pointer-events-none absolute left-[10%] top-[18%] h-40 w-40 rounded-full border border-sky-200/40 opacity-40" />
      <div className="pointer-events-none absolute right-[10%] bottom-[14%] h-52 w-52 rounded-full border border-violet-200/40 opacity-40" />

      <div className="relative z-10 mx-auto max-w-7xl">
          <div className="student-report-filter-shell mb-7 rounded-[24px] border p-4 shadow-[0_18px_50px_rgba(15,23,42,0.08)] sm:p-5">
          <div className="student-report-filter-content">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-700/80">Reviews</p>
              <h1 className="mt-1 text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">Review library</h1>
              <p className="mt-1 text-sm text-slate-600">Recent IELTS exam questions</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(!isDefaultFilter || search) && (
                <button
                  type="button"
                  onClick={resetFilters}
                  title="Back to the last 7 days, all sections"
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
                >
                  <RotateCcw size={14} /> Reset
                </button>
              )}
              <button
                type="button"
                onClick={() => setFilterOpen(true)}
                aria-haspopup="dialog"
                className={`relative inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition ${activeFilterCount ? "border-sky-300 bg-sky-50 text-sky-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
              >
                <SlidersHorizontal size={16} /> Filter
                {activeFilterCount > 0 && (
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-sky-600 px-1.5 text-[11px] font-bold text-white">{activeFilterCount}</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setPartsOpen(true)}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <Maximize2 size={16} /> Review explorer
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">{previewPartCount}</span>
              </button>
            </div>
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-600">Keyword</label>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by card title or content..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 outline-none transition focus:border-slate-400 focus:ring-2 focus:ring-slate-200"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-600">Sort</label>
              <Select value={sortType} onValueChange={setSortType}>
                <SelectTrigger className="h-10 w-full rounded-xl border-slate-200 bg-slate-50 text-sm text-slate-900">
                  <SelectValue placeholder="Sort type" />
                </SelectTrigger>
                <SelectContent>
                  {sortOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {advancedOn && !isLoading && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              {(fromDate || toDate) && (
                <span className="rounded-full bg-sky-50 px-2.5 py-1 font-semibold text-sky-700 ring-1 ring-sky-100">
                  {fromDate ? formatDMY(fromDate) : "…"} – {toDate ? formatDMY(toDate) : "…"}
                </span>
              )}
              {sectionFilterOn && (
                <span className="rounded-full bg-violet-50 px-2.5 py-1 font-semibold text-violet-700 ring-1 ring-violet-100">
                  {describeSections(codes) || "No sections"}
                </span>
              )}
              <span className="text-slate-500">{sortedItems.length} review(s) · {exportItemCount} question(s)</span>
            </div>
          )}
          </div>
        </div>

        <div className="grid grid-cols-1 justify-center justify-items-center gap-5 sm:grid-cols-[repeat(auto-fit,minmax(260px,1fr))] lg:grid-cols-3">
          {isLoading
            ? Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-[168px] animate-pulse rounded-[24px] border border-white/10 bg-white/5 md:h-[164px]"
                />
              ))
            : sortedItems.length > 0
            ? sortedItems.map((item, index) => (
                <OverviewCard key={item.id} item={item} onOpen={setSelectedPost} />
              ))
            : (
                <div className="col-span-full rounded-[28px] border border-dashed border-slate-300 bg-white py-20 text-center text-slate-500">
                  <h2 className="text-xl font-semibold text-slate-700">No reviews found</h2>
                  <p className="mt-2">
                    {isDefaultFilter ? "No exams in the last 7 days. Use Filter to choose a wider date range." : "Try another filter or keyword."}
                  </p>
                </div>
              )}
        </div>
      </div>

      <ReviewFilterDialog open={filterOpen} value={filter} onApply={setFilter} onClose={() => setFilterOpen(false)} />

      <Dialog open={partsOpen} onOpenChange={setPartsOpen}>
        <DialogContent className="left-0 top-0 h-screen w-screen max-w-none translate-x-0 translate-y-0 border-0 bg-white p-0 shadow-none [&>button]:hidden">
          <div className="flex h-full min-h-0 flex-col">
            <div className="flex h-8 items-center justify-between border-b border-slate-100 bg-gradient-to-r from-sky-50 via-white to-violet-50 px-3">
              <h2 className="text-sm font-black tracking-tight text-slate-800">Review explorer</h2>
              <button type="button" onClick={() => setPartsOpen(false)} className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700" aria-label="Close review explorer">
                <X size={20} />
              </button>
            </div>
            <div className="min-h-0 flex-1 px-3 py-1.5 sm:px-4">
              <ReviewPartsPreview
                entries={previewMatches}
                title=""
                view={partsView}
                onViewChange={setPartsView}
                className="h-full"
                emptyTitle="No parts match"
                emptyHint="Try a wider date range or select more sections."
                exportMeta={{ rangeLabel: previewRangeLabel, sectionsLabel: describeSections(codes), fileBase: `ielts-reviews_${from || "all"}_${to || "all"}` }}
              />
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!selectedPost} onOpenChange={(open) => !open && setSelectedPost(null)}>
        <DialogContent className="student-report-post-dialog left-0 top-0 h-screen w-screen max-w-none translate-x-0 translate-y-0 border-0 bg-transparent p-0 shadow-none [&>button]:hidden">
          <div className="flex h-full flex-col overflow-y-auto">
            {selectedPost && <PostDetail post={selectedPost} onClose={() => setSelectedPost(null)} />}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
