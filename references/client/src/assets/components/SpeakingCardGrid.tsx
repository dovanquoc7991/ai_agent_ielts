import React, { useMemo, useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Mic2, Search, Shuffle, SortAsc, Star } from "lucide-react";
import { Input } from "@/assets/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/assets/ui/select";
import "../css/SpeakingCardGrid.css";
import "../css/ListPagesTheme.css";

const PAGE_SIZE = 18;
const MAX_QUESTIONS_SHOWN = 3;
// Ảnh mặc định khi test chưa có ảnh riêng (hoặc ảnh riêng bị lỗi)
const DEFAULT_IMAGE_URL =
  "https://huy-nguyen-ielts.com/public/uploads/images/background_default_speaking.png";

type Option = { value: string | number; label: string };

type SpeakingCardGridProps = {
  title: string;
  subtitle: string;
  items: any[];
  isLoading: boolean;
  search: string;
  onSearchChange: (value: string) => void;
  sortType: string;
  onSortChange: (value: string) => void;
  sortOptions: Option[];
  selectedPart: number;
  onPartChange: (value: number) => void;
  partOptions: Option[];
  onStart: (item: any) => void;
};

// Tách tiêu đề dạng "[P1-02] Chocolate" / "P1-02: Chocolate" thành mã + tên.
const parseTitle = (rawTitle: string) => {
  const title = String(rawTitle ?? "").trim();
  const match = title.match(/^\s*(\[[^\]]+\]|P\d+\s*-\s*\d+)\s*:?\s*(.*)$/i);
  const code = match?.[1]?.replace(/^\[|\]$/g, "").trim();
  return { code, name: match?.[2] || title };
};

// Lấy danh sách câu hỏi từ examContent (HTML) — chỉ lấy text nên an toàn.
const extractQuestions = (html?: string | null): string[] => {
  if (!html || typeof window === "undefined") return [];
  const withBreaks = String(html).replace(/<\/(p|li|div|h[1-6])>|<br\s*\/?>/gi, "\n");
  const doc = new DOMParser().parseFromString(withBreaks, "text/html");
  return (doc.body.textContent || "")
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
};

const SpeakingCard = React.memo(function SpeakingCard({
  item,
  index,
  defaultImageUrl,
  onStart,
}: {
  item: any;
  index: number;
  defaultImageUrl: string;
  onStart: (item: any) => void;
}) {
  const { code, name } = useMemo(() => parseTitle(item.title), [item.title]);
  const questions = useMemo(() => extractQuestions(item.examContent), [item.examContent]);
  const customImage = String(item.backgroundImageURL ?? "").trim();
  const [imageSrc, setImageSrc] = useState(customImage || defaultImageUrl);
  const [imageFailed, setImageFailed] = useState(false);
  const hasSampleAnswer = typeof item.sampleAnswer === "string" && item.sampleAnswer.trim() !== "";
  const shown = questions.slice(0, MAX_QUESTIONS_SHOWN);
  const hiddenCount = questions.length - shown.length;

  useEffect(() => {
    if (!customImage && defaultImageUrl) {
      setImageSrc(defaultImageUrl);
      setImageFailed(false);
    }
  }, [customImage, defaultImageUrl]);

  const handleImageError = () => {
    if (imageSrc !== defaultImageUrl) setImageSrc(defaultImageUrl);
    else setImageFailed(true);
  };

  return (
    <button
      type="button"
      className="sp-card sp-card--enter"
      // Hiệu ứng xuất hiện lần lượt theo vị trí trong mỗi đợt tải
      style={{ "--sp-delay": `${(index % PAGE_SIZE) * 45}ms` } as React.CSSProperties}
      onClick={() => onStart(item)}
      aria-label={`Start ${item.title}`}
    >
      <div className="sp-card__media">
        {!imageFailed ? (
          <img
            src={imageSrc}
            alt=""
            loading="lazy"
            decoding="async"
            onError={handleImageError}
          />
        ) : (
          <div className="sp-card__placeholder" aria-hidden="true">
            <Mic2 size={36} />
          </div>
        )}
      </div>

      <div className="sp-card__body">
        <div className="sp-card__head">
          <div className="sp-card__heading">
            {code && <span className="sp-card__code">{code}</span>}
            <h3 className="sp-card__title" title={name}>
              {name}
              {hasSampleAnswer && (
                <Star
                  size={14}
                  fill="currentColor"
                  strokeWidth={0}
                  className="sp-card__star"
                  aria-label="Sample answer available"
                />
              )}
            </h3>
          </div>
        </div>

        {shown.length > 0 ? (
          <ul className="sp-card__questions">
            {shown.map((question, i) => (
              <li key={i} title={question}>
                {question}
              </li>
            ))}
            {hiddenCount > 0 && <li className="sp-card__more">+{hiddenCount} more</li>}
          </ul>
        ) : (
          <p className="sp-card__empty">No questions available</p>
        )}
      </div>
    </button>
  );
});

export default function SpeakingCardGrid({
  title,
  subtitle,
  items,
  isLoading,
  search,
  onSearchChange,
  sortType,
  onSortChange,
  sortOptions,
  selectedPart,
  onPartChange,
  partOptions,
  onStart,
}: SpeakingCardGridProps) {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [search, sortType, selectedPart]);

  const visibleItems = useMemo(() => items.slice(0, visibleCount), [items, visibleCount]);
  const hasMore = visibleCount < items.length;
  const { data: defaultImageData } = useQuery<{ value?: string }>({
    queryKey: ["speaking-default-image"],
    queryFn: async () => {
      const response = await fetch("/api/settings/speaking-default-image");
      if (!response.ok) throw new Error("Failed to load Speaking default image");
      return response.json();
    },
    staleTime: 60_000,
  });
  const defaultImageUrl = defaultImageData?.value?.trim() || DEFAULT_IMAGE_URL;

  // Tự tải thêm khi cuộn gần cuối danh sách.
  useEffect(() => {
    const target = sentinelRef.current;
    if (!target || !hasMore) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setVisibleCount((count) => count + PAGE_SIZE);
      },
      { rootMargin: "500px 0px" }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, visibleCount]);

  return (
    <div className="sp-page">
      <header className="sp-toolbar">
        <div className="sp-toolbar__title">
          <h2>
            {title}
            {!isLoading && <span className="sp-toolbar__count">{items.length}</span>}
          </h2>
          <p>{subtitle}</p>
        </div>

        <div className="sp-toolbar__controls">
          <div className="sp-toolbar__search">
            <Search size={16} className="sp-toolbar__search-icon" />
            <Input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search tests..."
              className="sp-toolbar__input"
            />
          </div>

          <Select value={String(selectedPart)} onValueChange={(v) => onPartChange(Number(v))}>
            <SelectTrigger className="sp-toolbar__trigger" aria-label="Part">
              <SelectValue placeholder="Part" />
            </SelectTrigger>
            <SelectContent>
              {partOptions.map((opt) => (
                <SelectItem key={opt.value} value={String(opt.value)}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={sortType} onValueChange={onSortChange}>
            <SelectTrigger className="sp-toolbar__trigger" aria-label="Sort by">
              <div className="flex items-center">
                <SortAsc size={15} className="mr-2 opacity-60" />
                <SelectValue placeholder="Sort by" />
              </div>
            </SelectTrigger>
            <SelectContent>
              {sortOptions.map((opt) => (
                <SelectItem key={opt.value} value={String(opt.value)}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <button
            type="button"
            className="sp-toolbar__random"
            disabled={items.length === 0}
            onClick={() => onStart(items[Math.floor(Math.random() * items.length)])}
          >
            <Shuffle size={15} />
            Random
          </button>
        </div>
      </header>

      {isLoading ? (
        <div className="sp-grid">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="sp-card sp-card--skeleton" aria-hidden="true">
              <div className="sp-card__media" />
              <div className="sp-card__body">
                <div className="sp-skeleton-line" style={{ width: "50%", height: 16 }} />
                <div className="sp-skeleton-line" style={{ width: "88%" }} />
                <div className="sp-skeleton-line" style={{ width: "72%" }} />
                <div className="sp-skeleton-line" style={{ width: "80%" }} />
              </div>
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="sp-empty">
          <div className="sp-empty__icon">
            <Mic2 size={28} />
          </div>
          <p className="sp-empty__title">No tests found</p>
          <p className="sp-empty__desc">
            {search ? "Try a different search term" : "No tests available for this part"}
          </p>
        </div>
      ) : (
        <>
          <div className="sp-grid">
            {visibleItems.map((item, index) => (
              <SpeakingCard key={item.id} item={item} index={index} defaultImageUrl={defaultImageUrl} onStart={onStart} />
            ))}
          </div>

          {hasMore ? (
            <div ref={sentinelRef} className="sp-loading" aria-live="polite">
              <span className="sp-loading__dot" />
              <span className="sp-loading__dot" />
              <span className="sp-loading__dot" />
            </div>
          ) : (
            items.length > PAGE_SIZE && (
              <p className="sp-end">You've seen all {items.length} tests</p>
            )
          )}
        </>
      )}
    </div>
  );
}
