import React, { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { useQueries } from "@tanstack/react-query";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent } from "@/assets/ui/card";
import { Badge } from "@/assets/ui/badge";
import { Button } from "@/assets/ui/button";
import { FaSearch, FaTimes, FaLock, FaRedo, FaPlay, FaFilter, FaEye, FaClipboardList, FaCheckCircle, FaRegClock, FaChartLine, FaStar, FaBolt, FaHourglassHalf, FaArrowDown, FaChevronRight, FaBookOpen, FaHeadphones, FaQuestionCircle, FaDotCircle, FaCheckSquare, FaPen, FaTable, FaArrowsAlt, FaColumns } from "react-icons/fa";
import { Part } from "@/assets/types/data-type";
import { api } from "@/assets/lib/api";
import { usePartListByType } from "@/assets/hooks/use-user";
import { useRoute, useSearch } from "wouter";
import { navigate } from "wouter/use-browser-location";
import PasswordModal from "../components/PasswordModal";
import { useResultHistory } from "../lib/useResultHistory";
import "../css/Practice.css";
import { FilterSelect } from "../components/FilterSelect";
import PreTestDialog from "../components/PreTestDialog";
import SpeakingList from "./SpeakingList";
import WritingList from "./WritingList";
import StudentReport from "./StudentReport";
import FullTestList from "./FullTestList";
import SmallSpinner from "../components/SmallSpinner";
import { QuestionType } from "../utils/helpers";
import { useDeleteResultAttempt } from "@/assets/hooks/use-user";
import ConfirmDialog from "../components/ConfirmDialog";
import { getFriendlyApiErrorMessage } from "../lib/queryClient";

type TestDataItem = {
    id: number;
    examID?: number;
    partID: number;
    section: string;
    part: number;
    title: string;
    questions: number;
    duration: number;
    locked?: boolean;
    password?: string;
    isBasic?: boolean;
    backgroundImageURL?: string;
    type?: string[];
};

const readingPartOptions = [
    { value: 1, label: "Part 1" },
    { value: 2, label: "Part 2" },
    { value: 3, label: "Part 3" },
];

const listeningPartOptions = [
    { value: 1, label: "Part 1" },
    { value: 2, label: "Part 2" },
    { value: 3, label: "Part 3" },
    { value: 4, label: "Part 4" },
];

const sortOptions = [
    { value: "", label: "Default" },
    { value: "title-asc", label: "Title A-Z" },
    { value: "title-desc", label: "Title Z-A" },
];

const testTypeOptions = [
    { value: "normal", label: "Normal - Academic" },
    { value: "basic", label: "Basic - General Training" },
    { value: "all", label: "All" },
];

export const QUESTION_TYPE_MAPPING: Record<string, string> = {
    TFNG: 'True / False / Not Given',
    YNNG: 'Yes / No / Not Given',

    MCQ: 'Multiple Choice (one answer)',
    MULTI: 'Multiple Choice (multiple answers)',

    // FILL: 'Fill in the Blanks',
    FILL_BLANKS: 'Fill in the Blanks',

    MATCH_TABLE: 'Table Completion',
    DRAG_DROP: 'Matching',
    MATCHING_HEADER: 'Matching Headings',
};

const QUESTION_TYPE_VISUALS: Record<string, { icon: React.ComponentType<{ className?: string }>; accentClass: string }> = {
    TFNG: { icon: FaQuestionCircle, accentClass: "bg-sky-100 text-sky-600" },
    YNNG: { icon: FaCheckCircle, accentClass: "bg-emerald-100 text-emerald-600" },
    MCQ: { icon: FaDotCircle, accentClass: "bg-violet-100 text-violet-600" },
    MULTI: { icon: FaCheckSquare, accentClass: "bg-emerald-100 text-emerald-600" },
    FILL_BLANKS: { icon: FaPen, accentClass: "bg-amber-100 text-amber-700" },
    MATCH_TABLE: { icon: FaTable, accentClass: "bg-orange-100 text-orange-600" },
    DRAG_DROP: { icon: FaArrowsAlt, accentClass: "bg-rose-100 text-rose-600" },
    MATCHING_HEADER: { icon: FaColumns, accentClass: "bg-indigo-100 text-indigo-600" },
};


// ✅ Helper hook đọc query params
function useQuery() {
    const search = useSearch();
    return useMemo(() => new URLSearchParams(search), [search]);
}

const SHOW_PART_TREND = false;

function appendPartsToTestData(parts: Part[], testData: TestDataItem[], type: string) {
    // console.log("rPartList " + JSON.stringify(parts));
    // console.log("lPartList " + JSON.stringify(testData));
    let nextId = testData.length > 0 ? Math.max(...testData.map((item) => item.id)) + 1 : 1;

    parts.forEach((part) => {
            testData.push({
            id: nextId++,
            examID: part.exam_id || 0,
            partID: part.id,
            section: type,
            part: part.part_number,
            title: part.title,
            questions: part.questions_count ?? (part as any).questions ?? 40,
            duration: Number(part.time),
            locked: part.locked,
            password: part.password,
            isBasic: !!part.isBasic,
            backgroundImageURL: part.backgroundImageURL || "",
            type: part.type,
        });
    });
}

const LazyImage: React.FC<{
    src: string;
    alt: string;
    className?: string;
    fallbackSrc?: string;
    onLoad?: (loadedSrc: string) => void;
    eager?: boolean;
}> = ({ src, alt, className = "", fallbackSrc, onLoad, eager = false }) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const [isNearViewport, setIsNearViewport] = useState(false);
    const [isLoaded, setIsLoaded] = useState(false);
    const [hasError, setHasError] = useState(false);
    const [currentSrc, setCurrentSrc] = useState(src);

    useEffect(() => {
        setCurrentSrc(src);
        setIsLoaded(false);
        setHasError(false);
    }, [src]);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;

        if (eager) {
            setIsNearViewport(true);
            return;
        }

        if (!("IntersectionObserver" in window)) {
            setIsNearViewport(true);
            return;
        }

        const observer = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting) {
                setIsNearViewport(true);
                observer.disconnect();
            }
        }, { rootMargin: "200px 0px" });

        observer.observe(container);
        return () => observer.disconnect();
    }, []);

    return (
        <div ref={containerRef} className="relative h-full w-full bg-slate-200/70">
            {!isLoaded && <div className="absolute inset-0 animate-pulse bg-slate-200/70" />}
            {isNearViewport && !hasError && (
                <img
                    src={currentSrc}
                    alt={alt}
                    className={`${className} transition-opacity duration-300 ${isLoaded ? "opacity-100" : "opacity-0"}`}
                    loading="lazy"
                    decoding="async"
                    onLoad={() => {
                        setIsLoaded(true);
                        onLoad?.(currentSrc);
                    }}
                    onError={() => {
                        if (fallbackSrc && currentSrc !== fallbackSrc) {
                            setCurrentSrc(fallbackSrc);
                            setIsLoaded(false);
                            return;
                        }
                        setHasError(true);
                    }}
                />
            )}
            {hasError && (
                <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-center text-[11px] font-medium text-slate-500">
                    Image unavailable
                </div>
            )}
        </div>
    );
};

const TestListItem: React.FC<{
    test: TestDataItem;
    onStart: (test: TestDataItem) => void;
    resultSummary: { correctCount: number; total: number } | null;
    isSummaryLoading: boolean;
    isFocused?: boolean;
}> = ({ test, onStart, resultSummary, isSummaryLoading, isFocused }) => {
    const [isHistoryOpen, setIsHistoryOpen] = useState(false);
    const [confirmDeleteAttemptId, setConfirmDeleteAttemptId] = useState<number | null>(null);
    const { data: attempts, isLoading: isHistoryLoading } = useResultHistory(test.partID, {
        enabled: isHistoryOpen && !test.locked,
    });
    const deleteAttemptMutation = useDeleteResultAttempt();
    const attemptsList = attempts || [];
    const totalAttempts = attemptsList.length;
    const bestAttempt = attemptsList.reduce((best: any, current: any) => {
        if (!best) return current;
        const bestRate = best.total ? best.correctCount / best.total : 0;
        const currentRate = current.total ? current.correctCount / current.total : 0;
        return currentRate > bestRate ? current : best;
    }, null as any);
    const latestAttempt = attemptsList.reduce((latest: any, current: any) => {
        if (!current?.createdAt) return latest;
        if (!latest?.createdAt) return current;
        return new Date(current.createdAt) > new Date(latest.createdAt) ? current : latest;
    }, null as any);
    const reviewUrlForAttempt = (attemptId?: number) => {
        const base = `/practice/${test.section}/part${test.part}/${test.partID}?review=1`;
        return attemptId ? `${base}&attempt=${attemptId}` : base;
    };

    const questionTypeItems = Array.from(new Set(test.type || []))
        .map((type) => {
            const label = QUESTION_TYPE_MAPPING[type] || type.replace(/[_-]/g, " ");
            const visual = QUESTION_TYPE_VISUALS[type] || {
                icon: FaClipboardList,
                accentClass: "bg-slate-100 text-slate-600",
            };

            return { type, label, ...visual };
        });
    const questionTypeCount = questionTypeItems.length;
    const isListening = test.section.toLowerCase() === "listening";
    const hasAttempted = !!resultSummary;
    const totalQuestions = test.questions || 40;
    const correctCount = resultSummary?.correctCount ?? 0;
    const answeredTotal = resultSummary?.total ?? totalQuestions;
    const progressPercent = Math.max(
        0,
        Math.min(Math.round((correctCount / Math.max(answeredTotal, 1)) * 100), 100)
    );
    const fallbackBackgroundImage = isListening
        ? "https://huy-nguyen-ielts.com/public/uploads/images/1785428325_listening.jpg"
        : "https://huy-nguyen-ielts.com/public/uploads/images/1785428339_reading.jpg";
    const resolvedBackgroundImage = test.backgroundImageURL?.trim() || fallbackBackgroundImage;
    const hasBackgroundImage = !!resolvedBackgroundImage;
    const [isBackgroundReady, setIsBackgroundReady] = useState(false);
    const [backgroundSrc, setBackgroundSrc] = useState(resolvedBackgroundImage);

    const HeroIcon = isListening ? FaHeadphones : FaBookOpen;
    const heroGradient = isListening
        ? "from-amber-100 via-yellow-50 to-orange-100"
        : "from-sky-100 via-blue-50 to-cyan-100";
    const heroWave = isListening ? "rgba(226, 156, 53, 0.45)" : "rgba(79, 124, 255, 0.42)";
    const heroAccent = isListening ? "#e58f00" : "#2f6fed";
    const cardToneClass = isListening
        ? "border-[#e8e2d7] bg-[linear-gradient(180deg,#ffffff_0%,#fdfbf7_100%)]"
        : "border-[#dce7f2] bg-[linear-gradient(180deg,#ffffff_0%,#f7faff_100%)]";
    const statusBadgeClass = test.locked
        ? "bg-slate-100 text-slate-500"
        : hasAttempted
            ? "bg-[#d9f8e6] text-[#19764b]"
            : "bg-[#e7f7ef] text-[#2b8a57]";
    const buttonClass = hasAttempted
        ? (isListening
            ? "bg-gradient-to-r from-[#3f7bd8] to-[#5690ea] text-white shadow-[0_6px_14px_rgba(63,123,216,0.22)] hover:from-[#3265b5] hover:to-[#4a7fe0]"
            : "bg-gradient-to-r from-[#19b75a] to-[#26c56b] text-white shadow-[0_6px_14px_rgba(31,160,86,0.22)] hover:from-[#15a84f] hover:to-[#1db95f]")
            : (isListening
            ? "border border-[#3f7bd8]/25 bg-[#eef4ff] text-[#356fd0] shadow-[0_6px_14px_rgba(63,123,216,0.10)] hover:border-[#3f7bd8]/40 hover:bg-[#e7f0ff]"
                : "border border-[#1fb05a]/25 bg-[#effaf3] text-[#1e8a4b] shadow-[0_6px_14px_rgba(31,176,90,0.10)] hover:border-[#1fb05a]/40 hover:bg-[#e7f8ec]");

    const loadingCard = (
            <div className={`min-h-[372px] overflow-hidden rounded-[20px] border border-slate-200 bg-white/80 p-3 shadow-sm`}>
                <div className="relative h-[155px] overflow-hidden rounded-[18px] bg-slate-200">
                    <LazyImage
                        src={resolvedBackgroundImage}
                        fallbackSrc={fallbackBackgroundImage}
                        alt={test.title}
                        className="absolute inset-0 h-full w-full object-cover opacity-0"
                        onLoad={(loadedSrc) => {
                            setBackgroundSrc(loadedSrc);
                            setIsBackgroundReady(true);
                        }}
                    />
                </div>
                <div className="mt-5 space-y-3 px-1 animate-pulse">
                    <div className="h-3 w-28 rounded-full bg-slate-200" />
                    <div className="h-5 w-4/5 rounded-full bg-slate-200" />
                    <div className="h-4 w-2/5 rounded-full bg-slate-200" />
                </div>
            </div>
        );

    if (hasBackgroundImage && !isBackgroundReady) return loadingCard;

    return (
        <>
            <Card
                data-test-id={test.partID}
                className={`practice-test-card group flex h-full min-h-[372px] flex-col overflow-hidden rounded-[20px] border shadow-[0_10px_24px_rgba(15,23,42,0.08)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_18px_38px_rgba(15,23,42,0.12)] ${cardToneClass} ${isFocused ? "practice-test-card-focused" : ""}`}
            >
                <div className="relative p-3 pb-0">
                    <div className={`relative h-[155px] overflow-hidden rounded-[18px] ${hasBackgroundImage ? "bg-slate-100" : `bg-gradient-to-br ${heroGradient}`}`}>
                        {hasBackgroundImage ? (
                            <img
                                src={backgroundSrc}
                                alt={test.title}
                                className="absolute inset-0 h-full w-full object-cover"
                        loading="lazy"
                        fetchPriority="low"
                                decoding="async"
                            />
                        ) : (
                            <>
                                <div className="absolute inset-0 bg-gradient-to-r from-white/72 via-white/14 to-transparent" />
                                <div className="absolute inset-0 bg-gradient-to-t from-black/8 via-transparent to-transparent" />
                                <div
                                    className="absolute inset-x-3 top-1/2 h-8 -translate-y-1/2 rounded-full opacity-55"
                                    style={{
                                        backgroundImage: `linear-gradient(90deg, transparent 0%, ${heroWave} 10%, transparent 18%, ${heroWave} 28%, transparent 36%, ${heroWave} 47%, transparent 56%, ${heroWave} 68%, transparent 78%, ${heroWave} 88%, transparent 100%)`,
                                        filter: "blur(0.2px)",
                                    }}
                                />
                                <div className="absolute inset-0 bg-[radial-gradient(circle_at_12%_18%,rgba(255,255,255,0.55),transparent_10%),radial-gradient(circle_at_34%_28%,rgba(255,255,255,0.45),transparent_7%),radial-gradient(circle_at_83%_24%,rgba(255,255,255,0.35),transparent_9%),radial-gradient(circle_at_74%_78%,rgba(255,255,255,0.28),transparent_11%)]" />
                            </>
                        )}
                        {!hasBackgroundImage && (
                            <>
                                <div className="absolute inset-0 bg-gradient-to-r from-white/72 via-white/12 to-transparent" />
                                <div className="absolute inset-0 bg-gradient-to-t from-black/12 via-transparent to-transparent" />
                            </>
                        )}
                        <div className="absolute right-2 top-2">
                            <span className={`inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold shadow-sm backdrop-blur ${statusBadgeClass}`}>
                                {test.locked ? "Locked" : hasAttempted ? "Attempted" : "Available"}
                            </span>
                        </div>
                        <div className="absolute inset-0 flex items-center justify-center">
                            {hasBackgroundImage ? (
                                <div className="h-16 w-16 rounded-full bg-transparent" />
                            ) : (
                                <HeroIcon
                                    className="drop-shadow-[0_8px_20px_rgba(0,0,0,0.12)]"
                                    size={isListening ? 76 : 72}
                                    color={heroAccent}
                                />
                            )}
                        </div>
                    </div>
                </div>

                <CardContent className="flex flex-1 flex-col px-4 pb-3 pt-2.5">
                    <div className="flex-1 space-y-2">
                        <div className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                            {test.section} • Part {test.part}
                        </div>
                        <h3 className="line-clamp-1 text-[16px] font-black leading-tight tracking-[-0.04em] text-slate-900">
                            {test.title}
                        </h3>

                        <div className="flex items-center gap-3 text-[11px] text-slate-500">
                            <span className="inline-flex items-center gap-1.5">
                                <span className="h-1.5 w-1.5 rounded-full border border-slate-300 bg-white" />
                                {questionTypeCount || 0} Types
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                                <span className="h-1.5 w-1.5 rounded-full border border-slate-300 bg-white" />
                                {totalQuestions} Questions
                            </span>
                        </div>

                        <div className="flex flex-wrap gap-2">
                            {questionTypeItems.length ? (
                                questionTypeItems.map(({ type, label, icon: Icon, accentClass }) => (
                                    <div
                                        key={type}
                                        className="practice-question-type-badge inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/75 px-2.5 py-1 text-[11px] leading-4 text-slate-600 shadow-sm backdrop-blur-[1px]"
                                        title={label}
                                    >
                                        <span className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${accentClass}`}>
                                            <Icon className="h-2.5 w-2.5" />
                                        </span>
                                        <span className="max-w-[10rem] line-clamp-1">{label}</span>
                                    </div>
                                ))
                            ) : (
                                <div className="text-[11px] text-slate-500">Single part practice</div>
                            )}
                        </div>
                    </div>

                    <div className="mt-auto flex items-end justify-end pt-4">
                        <div className="mr-auto min-w-0 space-y-1.5">
                            <div className="flex items-center gap-2">
                                <span className="text-[14px] font-black leading-none text-slate-900">
                                    {test.locked ? "--" : `${correctCount}/${answeredTotal || totalQuestions}`}
                                </span>
                                <span className={`text-[11px] font-bold leading-none ${isListening ? "text-sky-500" : "text-emerald-500"}`}>
                                    {test.locked ? "--" : `${progressPercent}%`}
                                </span>
                                {!test.locked && resultSummary && (
                                    <button
                                        type="button"
                                        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-700"
                                        title="View attempt history"
                                        onClick={() => setIsHistoryOpen(true)}
                                    >
                                        <FaEye size={12} />
                                    </button>
                                )}
                            </div>

                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                                <div
                                    className={`h-full rounded-full ${isListening ? "bg-[#3f7bd8]" : "bg-[#1fb05a]"}`}
                                    style={{ width: `${test.locked ? 0 : progressPercent}%` }}
                                />
                            </div>

                        </div>

                        <button
                            type="button"
                            onClick={() => onStart(test)}
                            className={`inline-flex min-w-[100px] items-center justify-center gap-2 whitespace-nowrap rounded-[10px] px-3.5 py-1.5 text-[12px] font-semibold transition-all hover:-translate-y-0.5 ${buttonClass}`}
                        >
                            <span>{test.locked ? "Unlock" : hasAttempted ? "Continue" : "Start"}</span>
                            {test.locked ? (
                                <FaLock className="text-[11px]" />
                            ) : hasAttempted ? (
                                <FaChevronRight className="text-[11px]" />
                            ) : (
                                <FaPlay className="text-[11px]" />
                            )}
                        </button>
                    </div>
                </CardContent>
            </Card>

            {isHistoryOpen && createPortal(
                <div className="practice-history-overlay" role="dialog" aria-modal="true" aria-labelledby="attempt-history-title">
                    <div className="practice-history-modal">
                        <div className="practice-history-header">
                            <div className="space-y-1">
                                <div className="practice-history-eyebrow"><FaClipboardList /> Progress overview</div>
                                <h3 id="attempt-history-title">Attempt History</h3>
                                <p>{test.title}</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsHistoryOpen(false)}
                                className="practice-history-close"
                                title="Close"
                                aria-label="Close attempt history"
                            >
                                <FaTimes />
                            </button>
                        </div>

                        <div className="practice-history-stats">
                            <div className="practice-history-stat">
                                    <div className="practice-history-stat-label">Total Attempts</div>
                                    <div className="practice-history-stat-value">{totalAttempts}</div>
                                </div>
                                <div className="practice-history-stat">
                                    <div className="practice-history-stat-label">Best Score</div>
                                    <div className="practice-history-stat-value">
                                        {bestAttempt ? `${bestAttempt.correctCount}/${bestAttempt.total}` : "--"}
                                    </div>
                                </div>
                                <div className="practice-history-stat practice-history-stat-latest">
                                    <div className="practice-history-stat-label">Latest Attempt</div>
                                    <div className="practice-history-stat-value practice-history-stat-date">
                                        {latestAttempt?.createdAt ? new Date(latestAttempt.createdAt).toLocaleString() : "--"}
                                    </div>
                                </div>
                            </div>

                        <div className="practice-history-content">
                            {isHistoryLoading ? (
                                <div className="practice-history-empty flex items-center gap-2 text-gray-400 text-sm">
                                    <SmallSpinner />
                                    <span>Loading attempts...</span>
                                </div>
                            ) : !attempts || attempts.length === 0 ? (
                                <div className="practice-history-empty">No attempts found.</div>
                            ) : (
                                <div className="practice-history-list">
                                    {attempts.map((a, idx) => (
                                        <div
                                            key={a.id}
                                            className="practice-history-item"
                                        >
                                            <div className="min-w-0 space-y-1">
                                                <div className="practice-history-item-top flex flex-wrap items-center gap-2">
                                                    <span className="practice-history-attempt-label">Attempt #{attempts.length - idx}</span>
                                                    <span className="practice-history-score">
                                                        {a.correctCount}/{a.total}
                                                    </span>
                                                    <span className="practice-history-percent">
                                                        {a.total ? `${Math.round((a.correctCount / a.total) * 100)}%` : "0%"}
                                                    </span>
                                                </div>
                                                <div className="practice-history-date">
                                                    {a.createdAt ? new Date(a.createdAt).toLocaleString() : "Unknown time"}
                                                </div>
                                            </div>
                                            <div className="practice-history-actions">
                                                <Button
                                                    size="sm"
                                                    className="practice-history-view"
                                                    onClick={() => {
                                                        setIsHistoryOpen(false);
                                                        navigate(reviewUrlForAttempt(a.id));
                                                    }}
                                                >
                                                    View
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    className="practice-history-delete"
                                                    onClick={() => {
                                                        setConfirmDeleteAttemptId(a.id);
                                                        setIsHistoryOpen(false);
                                                    }}
                                                    disabled={deleteAttemptMutation.isPending}
                                                >
                                                    Delete
                                                </Button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div className="practice-history-footer">
                            <Button
                                variant="outline"
                                className="practice-history-secondary"
                                onClick={() => setIsHistoryOpen(false)}
                            >
                                Close
                            </Button>
                            <Button
                                className="practice-history-primary"
                                onClick={() => {
                                    setIsHistoryOpen(false);
                                    navigate(reviewUrlForAttempt());
                                }}
                                disabled={!latestAttempt || !!test.locked}
                                title="Open review (latest attempt)"
                            >
                                View Latest
                            </Button>
                        </div>
                    </div>
                </div>,
                document.body
            )}

            <ConfirmDialog
                open={confirmDeleteAttemptId !== null}
                title="Delete this attempt?"
                message="This will remove the selected attempt from your history. This action cannot be undone."
                confirmText={deleteAttemptMutation.isPending ? "Deleting..." : "Delete"}
                cancelText="Cancel"
                onConfirm={() => {
                    if (!confirmDeleteAttemptId) return;
                    const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
                    deleteAttemptMutation.mutate(
                        { attemptId: confirmDeleteAttemptId, sectionID: test.partID, token },
                        {
                            onSettled: () => {
                                setConfirmDeleteAttemptId(null);
                                setIsHistoryOpen(true);
                            },
                        }
                    );
                }}
                onCancel={() => {
                    setConfirmDeleteAttemptId(null);
                    setIsHistoryOpen(true);
                }}
            />
        </>
    );
};

const FilterDialog = ({
    open,
    onClose,
    selectedTypes,
    onApply
}: {
    open: boolean;
    onClose: () => void;
    selectedTypes: string[];
    onApply: (types: string[]) => void;
}) => {
    const [tempSelected, setTempSelected] = useState<string[]>(selectedTypes);

    if (!open) return null;

    const groupedTypes = Object.entries(QUESTION_TYPE_MAPPING).reduce(
        (acc, [key, label]) => {
            if (!acc[label]) acc[label] = [];
            acc[label].push(key);
            return acc;
        },
        {} as Record<string, string[]>
    );

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-sm p-3 sm:p-6">
            <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-blue-100 flex flex-col max-h-[85vh] overflow-hidden">

                {/* Header */}
                <div className="px-6 py-4 bg-gradient-to-r from-blue-600 via-blue-500 to-cyan-500 text-white flex items-center justify-between">
                    <div className="space-y-1">
                        <h3 className="text-lg font-semibold tracking-tight">
                            Filter Question Types
                        </h3>
                        <p className="text-xs text-white/85">
                            Select one or more question types to display
                        </p>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 rounded-md hover:bg-white/15 text-white"
                        title="Close"
                    >
                        <FaTimes />
                    </button>
                </div>

                {/* Body */}
                <div className="px-6 py-4 overflow-y-auto">
                    <div className="grid grid-cols-1 gap-2">
                        {Object.entries(groupedTypes).map(([label, keys]) => {
                            const isChecked = keys.some(k => tempSelected.includes(k));

                            return (
                                <label
                                    key={label}
                                    className={`
                                        flex items-center gap-3 px-4 py-3 rounded-xl border cursor-pointer
                                        transition-all
                                        ${isChecked
                                            ? 'border-blue-400 bg-blue-50 shadow-sm'
                                            : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'}
                                    `}
                                >
                                    <input
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={() => {
                                            setTempSelected(prev =>
                                                isChecked
                                                    ? prev.filter(k => !keys.includes(k))
                                                    : [...prev, ...keys]
                                            );
                                        }}
                                        className="h-4 w-4 text-blue-600 rounded focus:ring-blue-500"
                                    />
                                    <span className="text-sm font-semibold text-gray-800">
                                        {label}
                                    </span>
                                </label>
                            );
                        })}
                    </div>
                </div>

                {/* Footer */}
                <div className="px-6 py-4 border-t flex items-center gap-2 bg-slate-50">
                    <Button
                        variant="ghost"
                        onClick={() => setTempSelected([])}
                        className="
                            text-red-600
                            border border-red-200
                            hover:bg-red-50
                        "
                    >
                        Clear all
                    </Button>

                    <div className="ml-auto flex gap-2">
                        <Button
                            variant="ghost"
                            onClick={onClose}
                            className="
                                border border-gray-300
                                text-gray-700
                                hover:bg-gray-100
                            "
                        >
                            Cancel
                        </Button>

                        <Button
                            onClick={() => {
                                onApply(tempSelected);
                                onClose();
                            }}
                            className="shadow-sm bg-blue-600 hover:bg-blue-700 text-white"
                        >
                            Apply
                        </Button>
                    </div>
                </div>

            </div>
        </div>
    );
};

const MobilePracticeFilterDialog = ({
    open,
    onClose,
    showTestTypeFilter,
    testType,
    selectedPart,
    partOptions,
    sort,
    filterCount,
    onTestTypeChange,
    onPartChange,
    onSortChange,
    onOpenQuestionFilters,
    onReset,
}: {
    open: boolean;
    onClose: () => void;
    showTestTypeFilter: boolean;
    testType: "normal" | "basic" | "all";
    selectedPart: number;
    partOptions: { value: number; label: string }[];
    sort: string;
    filterCount: number;
    onTestTypeChange: (type: "normal" | "basic" | "all") => void;
    onPartChange: (part: number) => void;
    onSortChange: (sort: string) => void;
    onOpenQuestionFilters: () => void;
    onReset: () => void;
}) => {
    if (!open) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm p-3 sm:items-center sm:p-6">
            <div className="w-full max-w-lg max-h-[88vh] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
                <div className="flex items-center justify-between border-b border-slate-200 px-4 py-4">
                    <div>
                        <h3 className="text-base font-semibold text-slate-900">Filter tests</h3>
                        <p className="text-xs text-slate-500">Tune the list before you start</p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition hover:bg-slate-100"
                        title="Close"
                    >
                        <FaTimes size={14} />
                    </button>
                </div>

                <div className="max-h-[calc(88vh-72px)] overflow-y-auto px-4 py-4">
                    <div className="mt-4 grid gap-4">
                        {showTestTypeFilter && (
                            <div>
                                <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                                    Test Type
                                </label>
                                <select
                                    className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm shadow-sm outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                                    value={testType}
                                    onChange={(e) => onTestTypeChange(e.target.value as "normal" | "basic" | "all")}
                                >
                                    {testTypeOptions.map((option) => (
                                        <option key={option.value} value={option.value}>
                                            {option.label}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}

                        <div>
                            <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                                Part
                            </label>
                            <select
                                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm shadow-sm outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                                value={selectedPart}
                                onChange={(e) => onPartChange(Number(e.target.value))}
                            >
                                {partOptions.map((option) => (
                                    <option key={option.value} value={option.value}>
                                        {option.label}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                                Sort
                            </label>
                            <select
                                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm shadow-sm outline-none transition focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                                value={sort}
                                onChange={(e) => onSortChange(e.target.value)}
                            >
                                {sortOptions.map((option) => (
                                    <option key={option.value} value={option.value}>
                                        {option.label}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <Button
                            type="button"
                            variant="outline"
                            className="h-11 rounded-xl border-slate-200 bg-white text-slate-700 shadow-sm"
                            onClick={onOpenQuestionFilters}
                        >
                            <FaFilter className="mr-2 text-slate-500" />
                            Question filters {filterCount > 0 ? `(${filterCount})` : ""}
                        </Button>
                    </div>

                    <div className="mt-4 flex gap-2 border-t border-slate-200 pt-4">
                        <Button
                            type="button"
                            variant="ghost"
                            className="h-11 flex-1 rounded-xl border border-slate-200 text-slate-700"
                            onClick={onReset}
                        >
                            Reset
                        </Button>
                        <Button
                            type="button"
                            className="h-11 flex-1 rounded-xl bg-blue-600 text-white shadow-sm hover:bg-blue-700"
                            onClick={onClose}
                        >
                            Done
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default function Practice() {
    const [, params] = useRoute("/practice/:section");
    const selectedSection = params?.section || "Reading";
    const isReadingSection = selectedSection.toLowerCase() === "reading";

    const query = useQuery();
    const initialPart = Number(query.get("part")) || 1;
    const initialTestType = (query.get("type") as "all" | "normal" | "basic") || "all";
    const readingTestType = query.get("type") === "basic" ? "basic" : "normal";
    const focusTestId = Number(query.get("focusTest")) || 0;

    const [selectedPart, setSelectedPart] = useState(initialPart);

    const [testType, setTestType] = useState<"normal" | "basic" | "all">(initialTestType);
    const effectiveTestType = isReadingSection ? readingTestType : testType;
    const [searchInput, setSearchInput] = useState("");
    const [searchQuery, setSearchQuery] = useState("");
    const [sort, setSort] = useState("");
    const [completionFilter, setCompletionFilter] = useState<"all" | "done" | "undone">("all");
    const testPerPage = 50;

    const filterTypes = useMemo(() => {
        const filterParam = query.get("filter");
        return filterParam ? filterParam.split(",") : [];
    }, [query]);
    const [showFilterDialog, setShowFilterDialog] = useState(false);
    const [showMobileFilterDialog, setShowMobileFilterDialog] = useState(false);

    const [testsPerPage, setTestsPerPage] = useState(testPerPage);
    const [visibleCount, setVisibleCount] = useState(testPerPage);
    const loadMoreRef = useRef<HTMLDivElement | null>(null);
    const [focusedTestId, setFocusedTestId] = useState<number | null>(null);
    const handledFocusTestIdRef = useRef<number | null>(null);

    useEffect(() => {
        const calculateTestsPerPage = () => {
            setTestsPerPage(testPerPage);
        };

        calculateTestsPerPage();
        window.addEventListener("resize", calculateTestsPerPage);
        return () => window.removeEventListener("resize", calculateTestsPerPage);
    }, []);

    const {
        data: rPartList,
        isLoading: isReadingPartLoading,
        isFetching: isReadingPartFetching,
        error: readingPartError,
        refetch: refetchReadingParts,
    } = usePartListByType("Reading", {
        lite: true,
        enabled: selectedSection.toLowerCase() === "reading",
    });
    const {
        data: lPartList,
        isLoading: isListeningPartLoading,
        isFetching: isListeningPartFetching,
        error: listeningPartError,
        refetch: refetchListeningParts,
    } = usePartListByType("Listening", {
        lite: true,
        enabled: selectedSection.toLowerCase() === "listening",
    });

    const rPartArray = useMemo(
        () => (Array.isArray(rPartList?.sections) ? rPartList.sections : []),
        [rPartList?.sections]
    );
    const lPartArray = useMemo(
        () => (Array.isArray(lPartList?.sections) ? lPartList.sections : []),
        [lPartList?.sections]
    );
    const partLoadError = selectedSection.toLowerCase() === "reading" ? readingPartError : listeningPartError;
    const partLoadErrorMessage = partLoadError
        ? getFriendlyApiErrorMessage(
              partLoadError,
              "Can't connect to the server right now. Please check your internet connection and try again."
          )
        : "";


    const [showPwModal, setShowPwModal] = useState(false);
    const [pwError, setPwError] = useState("");
    const [pendingTest, setPendingTest] = useState<TestDataItem | null>(null);
    const [showPreTestModal, setShowPreTestModal] = useState(false);
    const [preTestTarget, setPreTestTarget] = useState<TestDataItem | null>(null);

    const handleStartTest = (test: TestDataItem) => {
        // console.log("handleStartTest", test);
        if (test.locked) {
            setPendingTest(test);
            setShowPwModal(true);
        } else {
            setPreTestTarget(test);
            setShowPreTestModal(true);
        }
    };

    let testData: TestDataItem[] = [];
    appendPartsToTestData(rPartArray, testData, "Reading");
    appendPartsToTestData(lPartArray, testData, "Listening");

    const selectedPartTestIds = useMemo(
        () =>
            testData
                .filter(
                    (test) =>
                        test.section.toLowerCase() === selectedSection.toLowerCase() &&
                        (selectedPart === 0 || test.part === selectedPart)
                )
                .map((test) => test.partID),
        [selectedSection, selectedPart, rPartArray, lPartArray]
    );

    const [sectionResultSummary, setSectionResultSummary] = useState<
        Record<number, { correctCount: number; total: number }>
    >({});
    const [isSectionResultSummaryLoading, setIsSectionResultSummaryLoading] = useState(false);

    useEffect(() => {
        let cancelled = false;

        if (selectedPartTestIds.length === 0) {
            setSectionResultSummary({});
            setIsSectionResultSummaryLoading(false);
            return;
        }

        setIsSectionResultSummaryLoading(true);

        api.getSectionResultsSummary(selectedPartTestIds)
            .then((response) => {
                if (cancelled) return;

                const items = Array.isArray(response?.sections) ? response.sections : [];
                const nextSummary: Record<number, { correctCount: number; total: number }> = {};

                for (const item of items) {
                    const sectionId = Number((item as any)?.section_id);
                    if (!Number.isFinite(sectionId) || sectionId <= 0) continue;

                    nextSummary[sectionId] = {
                        correctCount: Number((item as any)?.correctCount) || 0,
                        total: Number((item as any)?.total) || 0,
                    };
                }

                setSectionResultSummary(nextSummary);
            })
            .catch(() => {
                if (cancelled) return;
                setSectionResultSummary({});
            })
            .finally(() => {
                if (cancelled) return;
                setIsSectionResultSummaryLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [selectedPartTestIds]);

    const selectedPartResultHistoryQueries = useQueries({
        // Khối thống kê theo part đang bị tắt (`false && selectedPartSummary`), nên không gọi N request lịch sử.
        // Bật lại SHOW_PART_TREND khi hiện lại khối đó.
        queries: (SHOW_PART_TREND ? selectedPartTestIds : []).map((sectionId) => ({
            queryKey: ["resultHistory", sectionId],
            queryFn: async () => {
                const data = await api.getResultHistory(sectionId);
                return Array.isArray(data)
                    ? (data as Array<{
                          id: number;
                          correctCount: number;
                          total: number;
                          createdAt?: string | null;
                      }>)
                    : [];
            },
            enabled: !!sectionId,
        })),
    });

    const isSelectedPartHistoryLoading = selectedPartResultHistoryQueries.some((query) => query.isLoading);

    const filteredTests = testData.filter(
        (test) =>
            test.section.toLowerCase() === selectedSection.toLowerCase() &&
            // Nếu selectedPart là 0 (Full Test), hiển thị tất cả các part. Ngược lại, lọc theo part đã chọn.
            (selectedPart === 0 || test.part === selectedPart) &&
            test.title.toLowerCase().includes(searchQuery.toLowerCase()) &&
            (effectiveTestType === "all" ||
                (effectiveTestType === "basic" && test.isBasic) ||
                (effectiveTestType === "normal" && !test.isBasic)) &&
            (filterTypes.length === 0 || (test.type && test.type.some(t => filterTypes.includes(t)))) &&
            (completionFilter === "all"
                ? true
                : completionFilter === "done"
                    ? !!sectionResultSummary[test.partID]
                    : !sectionResultSummary[test.partID])
    );

    const sortedTests = [...filteredTests].sort((a, b) => {
        switch (sort) {
            case "title-asc":
                return a.title.localeCompare(b.title, undefined, { numeric: true });
            case "title-desc":
                return b.title.localeCompare(a.title, undefined, { numeric: true });
            case "questions-asc":
                return a.questions - b.questions;
            case "questions-desc":
                return b.questions - a.questions;
            case "duration-asc":
                return a.duration - b.duration;
            case "duration-desc":
                return b.duration - a.duration;
            default:
                return 0;
        }
    });

    const isCurrentSectionPartLoading =
        selectedSection.toLowerCase() === "reading"
            ? isReadingPartLoading || isReadingPartFetching
            : isListeningPartLoading || isListeningPartFetching;

    // Chỉ chặn danh sách chờ summary khi bộ lọc Done/Undone cần đến nó; còn lại card tự hiện trạng thái loading.
    const isSectionDataLoading =
        isCurrentSectionPartLoading || (completionFilter !== "all" && isSectionResultSummaryLoading);

    const shouldShowEmptyState = !isSectionDataLoading && !partLoadError && sortedTests.length === 0;

    const visibleTests = sortedTests.slice(0, visibleCount);
    const hasMoreTests = visibleCount < sortedTests.length;

    useEffect(() => {
        if (!focusTestId || isSectionDataLoading) return;
        if (handledFocusTestIdRef.current === focusTestId) return;

        const targetIndex = sortedTests.findIndex((test) => test.partID === focusTestId);
        if (targetIndex < 0) return;

        if (targetIndex >= visibleCount) {
            setVisibleCount(Math.ceil((targetIndex + 1) / testsPerPage) * testsPerPage);
            return;
        }

        handledFocusTestIdRef.current = focusTestId;
        setFocusedTestId(focusTestId);

        const frame = requestAnimationFrame(() => {
            const target = document.querySelector(`[data-test-id="${focusTestId}"]`);
            target?.scrollIntoView({ behavior: "smooth", block: "center" });
        });
        const timeout = window.setTimeout(() => setFocusedTestId(null), 2600);

        return () => {
            cancelAnimationFrame(frame);
            window.clearTimeout(timeout);
        };
    }, [focusTestId, isSectionDataLoading, sortedTests, testsPerPage, visibleCount]);

    useEffect(() => {
        if (!focusTestId) return;

        const clearFocus = () => setFocusedTestId(null);
        window.addEventListener("wheel", clearFocus, { passive: true });
        window.addEventListener("touchstart", clearFocus, { passive: true });

        return () => {
            window.removeEventListener("wheel", clearFocus);
            window.removeEventListener("touchstart", clearFocus);
        };
    }, [focusTestId]);

    useEffect(() => {
        setVisibleCount(testPerPage);
    }, [selectedSection, selectedPart, searchQuery, sort, testType, completionFilter]);

    useEffect(() => {
        const target = loadMoreRef.current;
        if (!target || !hasMoreTests) return;

        const observer = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting) setVisibleCount((count) => count + testsPerPage);
        }, { rootMargin: "400px 0px" });
        observer.observe(target);
        return () => observer.disconnect();
    }, [hasMoreTests, testsPerPage]);

    const partOptions =
        selectedSection.toLowerCase() === "reading"
            ? readingPartOptions
            : listeningPartOptions;

    useEffect(() => {
        if (!partOptions.length) return;

        const isValidPart = partOptions.some((option) => option.value === selectedPart);
        if (isValidPart) return;

        const fallbackPart = partOptions[0].value;
        setSelectedPart(fallbackPart);

        const currentParams = new URLSearchParams(window.location.search);
        currentParams.set("part", String(fallbackPart));
        navigate(`/practice/${selectedSection}?${currentParams.toString()}`, { replace: true });
    }, [partOptions, selectedPart, selectedSection]);

    const selectedPartSummary = useMemo(() => {
        if (selectedPart === 0) return null;

        const matchingTests = testData.filter(
            (test) =>
                test.section.toLowerCase() === selectedSection.toLowerCase() &&
                test.part === selectedPart
        );

        if (matchingTests.length === 0) return null;

        const done = matchingTests.reduce((count, test) => {
            return count + (sectionResultSummary[test.partID] ? 1 : 0);
        }, 0);

        return {
            partNumber: selectedPart,
            total: matchingTests.length,
            done,
            remaining: Math.max(matchingTests.length - done, 0),
        };
    }, [testData, selectedSection, selectedPart, sectionResultSummary]);

    type SelectedPartTrendPoint = {
        attempt: string;
        title: string;
        score: number;
        correctCount: number;
        total: number;
        createdAt: string;
        isLatest: boolean;
    };

    const selectedPartScoreTrend = useMemo<SelectedPartTrendPoint[]>(() => {
        const matchingTests = testData.filter(
            (test) =>
                test.section.toLowerCase() === selectedSection.toLowerCase() &&
                test.part === selectedPart
        );

        const attemptPoints = matchingTests.flatMap((test, index) => {
            const attempts = (selectedPartResultHistoryQueries[index]?.data ?? []) as Array<{
                id: number;
                correctCount: number;
                total: number;
                createdAt?: string | null;
            }>;

            return attempts
                .filter((attempt) => attempt?.createdAt && Number(attempt.total) > 0)
                .map((attempt) => {
                    const total = Number(attempt.total) || 0;
                    const correctCount = Number(attempt.correctCount) || 0;
                    const score = total > 0 ? Math.round((correctCount / total) * 100) : 0;

                    return {
                        createdAt: attempt.createdAt as string,
                        title: test.title,
                        score,
                        correctCount,
                        total,
                    };
                });
        });

        const sortedAttempts = [...attemptPoints].sort(
            (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );

        return sortedAttempts.map((item, index, arr) => ({
            attempt: `#${index + 1}`,
            title: item.title,
            score: item.score,
            correctCount: item.correctCount,
            total: item.total,
            createdAt: item.createdAt,
            isLatest: index === arr.length - 1,
        }));
    }, [selectedPartResultHistoryQueries, selectedPart, selectedSection, testData]);

    const selectedPartScoreSeries = useMemo(() => {
        if (!selectedPartSummary) return [];

        return selectedPartScoreTrend.map((point) => point.score);
    }, [selectedPartScoreTrend, selectedPartSummary]);

    const selectedPartAverageScore = useMemo(() => {
        if (selectedPartScoreSeries.length === 0) return null;

        const total = selectedPartScoreSeries.reduce((sum, value) => sum + value, 0);
        return total / selectedPartScoreSeries.length;
    }, [selectedPartScoreSeries]);

    const selectedPartScoreStats = useMemo(() => {
        if (selectedPartScoreSeries.length === 0) return null;

        const latest = selectedPartScoreSeries[selectedPartScoreSeries.length - 1];
        const best = Math.max(...selectedPartScoreSeries);
        const lowest = Math.min(...selectedPartScoreSeries);
        const average = selectedPartAverageScore ?? 0;

        return {
            count: selectedPartScoreSeries.length,
            latest,
            best,
            lowest,
            average,
        };
    }, [selectedPartAverageScore, selectedPartScoreSeries]);

    if (selectedSection.toLowerCase() === "writing") {
        return <WritingList />;
    } else if (selectedSection.toLowerCase() === "speaking") {
        return <SpeakingList />;
    } else if (selectedSection.toLowerCase() === "reports") {
        return <StudentReport />;
    } else if (selectedSection.toLowerCase() === "full-test") {
        return <FullTestList />;
    }

    // ✅ Hàm thay đổi Part (set state + update URL)
    const handleChangePart = (value: number) => {
        setSelectedPart(value);
        const currentParams = new URLSearchParams(window.location.search);
        currentParams.set("part", String(value));
        navigate(`/practice/${selectedSection}?${currentParams.toString()}`, { replace: true });
    };

    // ✅ Hàm thay đổi loại Test (set state + update URL)
    const handleChangeTestType = (type: "all" | "normal" | "basic") => {
        setTestType(type);
        const currentParams = new URLSearchParams(window.location.search);
        if (type !== 'all') {
            currentParams.set("type", type);
        } else {
            currentParams.delete("type");
        }
        navigate(`/practice/${selectedSection}?${currentParams.toString()}`, { replace: true });
    };

    const handleApplyFilter = (types: string[]) => {
        const currentParams = new URLSearchParams(window.location.search);
        if (types.length > 0) {
            currentParams.set("filter", types.join(","));
        } else {
            currentParams.delete("filter");
        }
        navigate(`/practice/${selectedSection}?${currentParams.toString()}`, { replace: true });
    };

    return (
        <div className="p-1 space-y-1">
            <PasswordModal
                open={showPwModal}
                onClose={() => {
                    setShowPwModal(false);
                    setPwError("");
                    setPendingTest(null);
                }}
                error={pwError}
                onSubmit={(pw) => {
                    if (pendingTest && pw === (pendingTest.password || "123456")) {
                        setShowPwModal(false);
                        setPwError("");
                        setPreTestTarget(pendingTest);
                        setShowPreTestModal(true);
                    } else {
                        setPwError("Incorrect password!");
                    }
                }}
            />
            <PreTestDialog
                open={showPreTestModal}
                onClose={() => {
                    setShowPreTestModal(false);
                    setPreTestTarget(null);
                }}
                onConfirm={(customTime?: number) => {
                    if (preTestTarget) {
                        const timeQuery = customTime && customTime > 0
                            ? `?time=${encodeURIComponent(String(customTime))}`
                            : "";
                        navigate(`/practice/${preTestTarget.section}/part${preTestTarget.part}/${preTestTarget.partID}${timeQuery}`);
                    }
                    setShowPreTestModal(false);
                    setPreTestTarget(null);
                }}
                testTitle={preTestTarget?.title || ""}
                section={preTestTarget?.section || ""}
                part={preTestTarget?.part || 0}
                time={preTestTarget?.duration || 0}
                questionCount={preTestTarget?.questions}
                testId={preTestTarget?.partID}
                allowCustomTime={
                    preTestTarget?.section === "Reading" &&
                    !!preTestTarget?.part &&
                    preTestTarget?.part > 0
                }

            />
            {showFilterDialog && <FilterDialog
                open={showFilterDialog}
                onClose={() => setShowFilterDialog(false)}
                selectedTypes={filterTypes}
                onApply={handleApplyFilter}
            />}
            {showMobileFilterDialog && (
                <MobilePracticeFilterDialog
                    open={showMobileFilterDialog}
                    onClose={() => setShowMobileFilterDialog(false)}
                    showTestTypeFilter={!isReadingSection}
                    testType={testType}
                    selectedPart={selectedPart}
                    partOptions={partOptions}
                    sort={sort}
                    filterCount={filterTypes.length}
                    onTestTypeChange={handleChangeTestType}
                    onPartChange={handleChangePart}
                    onSortChange={setSort}
                    onOpenQuestionFilters={() => {
                        setShowMobileFilterDialog(false);
                        setShowFilterDialog(true);
                    }}
                    onReset={() => {
                        if (!isReadingSection) {
                            handleChangeTestType("all");
                        }
                        handleChangePart(initialPart);
                        setSearchInput("");
                        setSearchQuery("");
                        setSort("");
                        setShowMobileFilterDialog(false);
                    }}
                />
            )}
            <Card className="practice-page-surface">
                <CardContent>
                    <div className="mx-auto w-full max-w-[1320px]">
                    {/* Filter section */}
                    <div className="practice-mobile-search pt-4 mb-4 md:hidden">
                        <div className="mb-3">
                            <div className="relative">
                                <input
                                    type="text"
                                    className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 pr-10 text-sm shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
                                    placeholder="Search by title..."
                                    value={searchInput}
                                    onChange={(e) => setSearchInput(e.target.value)}
                                />
                                {searchInput && (
                                    <button
                                        type="button"
                                        className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100"
                                        onClick={() => {
                                            setSearchInput("");
                                            setSearchQuery("");
                                        }}
                                        title="Clear search"
                                    >
                                        <FaTimes size={10} />
                                    </button>
                                )}
                            </div>
                        </div>

                        <Button
                            type="button"
                            className={`h-11 w-full rounded-xl border ${
                                filterTypes.length > 0
                                    ? "border-blue-300 bg-blue-50 text-blue-700"
                                    : "border-slate-200 bg-white text-slate-700"
                            } shadow-sm`}
                            onClick={() => setShowMobileFilterDialog(true)}
                        >
                            <FaFilter className={`mr-2 ${filterTypes.length > 0 ? "text-blue-600" : "text-slate-500"}`} />
                            Filter
                            {filterTypes.length > 0 && (
                                <span className="ml-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-600 px-1.5 text-[11px] font-semibold text-white">
                                    {filterTypes.length}
                                </span>
                            )}
                        </Button>
                    </div>

                    {/* Temporarily hide the current-part summary; keep the markup and data logic for later re-enabling. */}
                    {false && selectedPartSummary ? (
                        <div className="practice-summary-card mt-4 rounded-2xl border border-blue-200 bg-white/95 p-4 shadow-sm">
                            <div className="practice-summary-header flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <div className="practice-summary-kicker text-xs font-semibold uppercase tracking-wide text-slate-500">
                                        Current part
                                    </div>
                                    <div className="practice-summary-title mt-1 text-xl font-black text-sky-950">
                                        Part {selectedPartSummary.partNumber}
                                    </div>
                                </div>
                                <Badge variant="outline" className="practice-summary-badge border-blue-200 bg-blue-50 text-blue-700">
                                    {selectedPartSummary.total} tests
                                </Badge>
                            </div>

                            {/* // chart */}
                            {/* <div className="practice-summary-insights mt-3"> */}
                                {/* <div className="practice-summary-insights-left">
                                    <div className="practice-summary-stat-grid">
                                        <div className="practice-summary-stat">
                                            <div className="practice-summary-stat-top">
                                                <div className="practice-summary-stat-icon practice-summary-stat-icon-attempts">
                                                    <FaRedo />
                                                </div>
                                                <span className="practice-summary-stat-label practice-summary-stat-label-attempts">Attempts</span>
                                            </div>
                                            <span className="practice-summary-stat-value">
                                                {selectedPartScoreStats?.count ?? 0}
                                            </span>
                                        </div>
                                        <div className="practice-summary-stat">
                                            <div className="practice-summary-stat-top">
                                                <div className="practice-summary-stat-icon practice-summary-stat-icon-latest">
                                                    <FaBolt />
                                                </div>
                                                <span className="practice-summary-stat-label">Latest</span>
                                            </div>
                                            <span className="practice-summary-stat-value">
                                                {selectedPartScoreStats ? `${selectedPartScoreStats.latest}%` : "-"}
                                            </span>
                                        </div>
                                        <div className="practice-summary-stat">
                                            <div className="practice-summary-stat-top">
                                                <div className="practice-summary-stat-icon practice-summary-stat-icon-best">
                                                    <FaStar />
                                                </div>
                                                <span className="practice-summary-stat-label">Best</span>
                                            </div>
                                            <span className="practice-summary-stat-value">
                                                {selectedPartScoreStats ? `${selectedPartScoreStats.best}%` : "-"}
                                            </span>
                                        </div>
                                        <div className="practice-summary-stat">
                                            <div className="practice-summary-stat-top">
                                        <div className="practice-summary-stat-icon practice-summary-stat-icon-low">
                                                    <FaArrowDown />
                                                </div>
                                                <span className="practice-summary-stat-label">Low</span>
                                            </div>
                                            <span className="practice-summary-stat-value">
                                                {selectedPartScoreStats ? `${selectedPartScoreStats.lowest}%` : "-"}
                                            </span>
                                        </div>
                                    </div>
                                </div> */}

                                {/* <div className="practice-summary-insights-right">
                                    <div className="practice-summary-chart-toprow">
                                        <div className="practice-summary-chart-caption practice-summary-chart-caption-inline">
                                            Recent attempt trend
                                        </div>
                                        {selectedPartAverageScore !== null && (
                                            <div className="practice-summary-chart-averageTag">
                                                <span>AVG</span>
                                                <strong>{selectedPartAverageScore.toFixed(0)}%</strong>
                                            </div>
                                        )}
                                    </div>
                                    <div className="practice-summary-chart-spark" aria-hidden="true">
                                        {isSelectedPartHistoryLoading ? (
                                            <div className="practice-summary-chart-empty">
                                                <span
                                                    className="mb-2 inline-flex h-9 w-9 items-center justify-center rounded-full border border-blue-200 bg-blue-50"
                                                    aria-hidden="true"
                                                >
                                                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
                                                </span>
                                                <span className="practice-summary-chart-empty-dots">
                                                    <span className="inline-flex gap-1">
                                                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-blue-500 [animation-delay:-0.3s]" />
                                                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-blue-500 [animation-delay:-0.15s]" />
                                                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-blue-500" />
                                                    </span>
                                                </span>
                                                <span className="practice-summary-chart-empty-text">Loading attempts</span>
                                            </div>
                                        ) : selectedPartScoreTrend.length > 0 ? (
                                            <div className="practice-summary-chart-frame">
                                                <ResponsiveContainer width="100%" height="100%">
                                                    <LineChart
                                                        data={selectedPartScoreTrend}
                                                        margin={{ top: 10, right: 12, left: 0, bottom: 6 }}
                                                    >
                                                        <defs>
                                                            <linearGradient id="practice-score-line" x1="0%" y1="0%" x2="100%" y2="0%">
                                                                <stop offset="0%" stopColor="#86efac" />
                                                                <stop offset="100%" stopColor="#84cc16" />
                                                            </linearGradient>
                                                            <linearGradient id="practice-score-area" x1="0%" y1="0%" x2="0%" y2="1">
                                                                <stop offset="0%" stopColor="#84cc16" stopOpacity="0.25" />
                                                                <stop offset="100%" stopColor="#84cc16" stopOpacity="0.02" />
                                                            </linearGradient>
                                                        </defs>
                                                        <CartesianGrid strokeDasharray="4 8" stroke="#e2e8f0" vertical={false} />
                                                        <XAxis
                                                            dataKey="attempt"
                                                            tickLine={false}
                                                            axisLine={false}
                                                            tick={false}
                                                            interval="preserveStartEnd"
                                                        />
                                                <YAxis
                                                    domain={[0, 100]}
                                                    tickLine={false}
                                                    axisLine={false}
                                                    tick={{ fill: "#64748b", fontSize: 11 }}
                                                    tickFormatter={(value) => `${value}%`}
                                                    width={34}
                                                />
                                                        {selectedPartAverageScore !== null && (
                                                            <>
                                                                <ReferenceLine
                                                                    y={selectedPartAverageScore}
                                                                    stroke="#fcd34d"
                                                                    strokeWidth={5}
                                                                    opacity={0.18}
                                                                />
                                                                <ReferenceLine
                                                                    y={selectedPartAverageScore}
                                                                    stroke="#f59e0b"
                                                                    strokeDasharray="6 6"
                                                                    strokeWidth={1.6}
                                                                />
                                                            </>
                                                        )}
                                                        <Tooltip
                                                            cursor={{
                                                                stroke: "#84cc16",
                                                                strokeWidth: 1,
                                                                strokeDasharray: "6 8",
                                                            }}
                                                            content={({ active, payload }) => {
                                                                if (!active || !payload?.length) return null;
                                                                const point = payload[0]?.payload as
                                                                    | SelectedPartTrendPoint
                                                                    | undefined;

                                                                if (!point) return null;

                                                                return (
                                                                    <div className="rounded-xl border border-slate-100 bg-white px-2.5 py-1.5 shadow-md">
                                                                        <p className="text-[9px] uppercase tracking-[0.16em] text-slate-400">
                                                                            {point.attempt}
                                                                        </p>
                                                                        <p className="mt-0.5 max-w-[11rem] truncate text-[12px] font-semibold text-slate-900">
                                                                            {point.title}
                                                                        </p>
                                                                        <p className="mt-0.5 text-[11px] text-slate-500">
                                                                            Time: {point.createdAt ? new Date(point.createdAt).toLocaleString() : "--"}
                                                                        </p>
                                                                        <p className="mt-0.5 text-[11px] text-slate-500">
                                                                            Score: {point.score}% ({point.correctCount}/{point.total})
                                                                        </p>
                                                                    </div>
                                                                );
                                                            }}
                                                        />
                                                        <Line
                                                            type="monotone"
                                                            dataKey="score"
                                                            name="Average score"
                                                            stroke="url(#practice-score-line)"
                                                            strokeWidth={1.45}
                                                            fill="url(#practice-score-area)"
                                                            dot={{ r: 3.2, fill: "#ffffff", stroke: "#84cc16", strokeWidth: 1.5 }}
                                                            activeDot={{ r: 5.4, fill: "#22c55e", stroke: "#ffffff", strokeWidth: 1.8 }}
                                                        />
                                                    </LineChart>
                                                </ResponsiveContainer>
                                            </div>
                                        ) : (
                                            <div className="practice-summary-chart-empty">
                                                <span className="practice-summary-chart-empty-dots">.....</span>
                                                <span className="practice-summary-chart-empty-text">No data to show</span>
                                            </div>
                                        )}
                                    </div>
                                </div> */}
                            {/* </div> */}

                            <div className="practice-summary-grid mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                                <div className="practice-summary-metric practice-summary-metric-total rounded-xl bg-slate-50 px-3 py-2">
                                    <div className="practice-summary-metric-head">
                                        <div className="practice-summary-metric-icon practice-summary-metric-icon-total">
                                            <FaClipboardList />
                                        </div>
                                        <div className="practice-summary-label text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                            Total
                                        </div>
                                    </div>
                                    <div className="practice-summary-value mt-1 text-lg font-black text-slate-700">
                                        {selectedPartSummary.total}
                                    </div>
                                </div>
                                <div className="practice-summary-metric practice-summary-metric-done rounded-xl bg-emerald-50 px-3 py-2">
                                    <div className="practice-summary-metric-head">
                                        <div className="practice-summary-metric-icon practice-summary-metric-icon-done">
                                            <FaCheckCircle />
                                        </div>
                                        <div className="practice-summary-label text-[11px] font-semibold uppercase tracking-wide text-emerald-600">
                                            Done
                                        </div>
                                    </div>
                                    <div className="practice-summary-value mt-1 text-lg font-black text-emerald-700">
                                        {selectedPartSummary.done}
                                    </div>
                                </div>
                                <div className="practice-summary-metric practice-summary-metric-notdone rounded-xl bg-amber-50 px-3 py-2">
                                    <div className="practice-summary-metric-head">
                                        <div className="practice-summary-metric-icon practice-summary-metric-icon-notdone">
                                            <FaHourglassHalf />
                                        </div>
                                        <div className="practice-summary-label text-[11px] font-semibold uppercase tracking-wide text-amber-600">
                                            Not done
                                        </div>
                                    </div>
                                    <div className="practice-summary-value mt-1 text-lg font-black text-amber-700">
                                        {selectedPartSummary.remaining}
                                    </div>
                                </div>
                            </div>
                        </div>
                    ) : null} 

                    <div className="practice-filter-shell practice-filter-shell-compact hidden flex-col md:flex gap-4 mb-6 border-t pt-4 mt-4">
                        <div className="practice-filter-searchRow">
                            <div className="practice-filter-searchField">
                                <label className="practice-filter-label">
                                    Search by Title
                                </label>
                                <div className="practice-filter-searchInputWrap">
                                    <input
                                        type="text"
                                        className="practice-filter-control practice-filter-input"
                                        placeholder="Enter test title..."
                                        value={searchInput}
                                        onChange={(e) => setSearchInput(e.target.value)}
                                    />
                                    {searchInput && (
                                        <button
                                            type="button"
                                            className="practice-filter-clear"
                                            style={{ width: 22, height: 22 }}
                                            onClick={() => {
                                                setSearchInput("");
                                                setSearchQuery("");
                                            }}
                                            title="Clear search"
                                        >
                                            <FaTimes size={12} />
                                        </button>
                                    )}
                                </div>
                            </div>
                            <div className="practice-filter-actions">
                                <Button
                                    type="button"
                                    className="practice-filter-searchBtn"
                                    onClick={() => setSearchQuery(searchInput.trim())}
                                >
                                    <FaSearch className="mr-2" />
                                    Search
                                </Button>
                                <Button
                                    type="button"
                                    className={`practice-filter-dialogBtn ${filterTypes.length > 0 ? "practice-filter-dialogBtn-active" : ""}`}
                                    onClick={() => setShowFilterDialog(true)}
                                >
                                    <FaFilter />
                                    <span>Filter</span>
                                    {filterTypes.length > 0 && (
                                        <span className="practice-filter-badge">{filterTypes.length}</span>
                                    )}
                                </Button>
                            </div>
                        </div>

                        <div className="practice-filter-row">
                            {!isReadingSection && (
                                <div className="practice-filter-field">
                                    <label className="practice-filter-label">Test Type</label>
                                    <FilterSelect
                                        ariaLabel="Test type"
                                        value={testType}
                                        onChange={(value) => handleChangeTestType(value as "normal" | "basic" | "all")}
                                        options={testTypeOptions}
                                    />
                                </div>
                            )}

                            <div className="practice-filter-field">
                                <label className="practice-filter-label">Status</label>
                                <FilterSelect
                                    ariaLabel="Status"
                                    value={completionFilter}
                                    onChange={(value) => setCompletionFilter(value as "all" | "done" | "undone")}
                                    options={[
                                        { value: "all", label: "All Status" },
                                        { value: "done", label: "Completed" },
                                        { value: "undone", label: "Not Completed" },
                                    ]}
                                />
                            </div>

                            <div className="practice-filter-field">
                                <label className="practice-filter-label">Part</label>
                                <FilterSelect
                                    ariaLabel="Part"
                                    value={selectedPart}
                                    onChange={(value) => handleChangePart(Number(value))}
                                    options={partOptions}
                                />
                            </div>

                            <div className="practice-filter-field">
                                <label className="practice-filter-label">Sort</label>
                                <FilterSelect
                                    ariaLabel="Sort"
                                    value={sort}
                                    onChange={setSort}
                                    options={sortOptions}
                                />
                            </div>
                        </div>
                    </div>

                    {sort && (
                        <div className="mb-4 hidden items-center space-x-2 md:flex">
                            <span className="text-sm text-gray-700">
                                Sorting by: <b>{sortOptions.find((opt) => opt.value === sort)?.label}</b>
                            </span>
                            <button
                                type="button"
                                className="p-1 rounded-full bg-white border border-gray-300 hover:bg-gray-100 text-gray-500 flex items-center justify-center"
                                style={{ width: 22, height: 22 }}
                                onClick={() => setSort("")}
                                title="Clear sort"
                            >
                                <FaTimes size={12} />
                            </button>
                        </div>
                    )}

                    {/* Cards */}
                    <div>
                        {partLoadError ? (
                            <div className="practice-error-box mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                                <div className="font-semibold">Can't load practice data.</div>
                                <div className="mt-1">{partLoadErrorMessage}</div>
                                <button
                                    type="button"
                                    className="mt-3 rounded-full border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                                    onClick={() => {
                                        void (selectedSection.toLowerCase() === "reading"
                                            ? refetchReadingParts()
                                            : refetchListeningParts());
                                    }}
                                >
                                    Retry
                                </button>
                            </div>
                        ) : null}

                        {isSectionDataLoading ? (
                            <div className="practice-test-card-grid grid gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-3">
                                {Array.from({ length: 6 }).map((_, index) => (
                                    <div
                                        key={index}
                                        className="rounded-[28px] border border-slate-200 bg-white/90 p-5 shadow-sm"
                                    >
                                        <div className="space-y-3">
                                            <div className="flex items-center justify-between gap-3">
                                                <div className="h-4 w-24 animate-pulse rounded-full bg-slate-200" />
                                                <div className="h-6 w-20 animate-pulse rounded-full bg-slate-200" />
                                            </div>
                                            <div className="h-6 w-3/4 animate-pulse rounded-full bg-slate-200" />
                                            <div className="space-y-2 pt-3">
                                                <div className="h-3 w-full animate-pulse rounded-full bg-slate-200" />
                                                <div className="h-3 w-5/6 animate-pulse rounded-full bg-slate-200" />
                                                <div className="h-3 w-2/3 animate-pulse rounded-full bg-slate-200" />
                                            </div>
                                            <div className="mt-6 flex items-center justify-between">
                                                <div className="h-4 w-24 animate-pulse rounded-full bg-slate-200" />
                                                <div className="h-11 w-28 animate-pulse rounded-full bg-slate-200" />
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : shouldShowEmptyState ? (
                            <div className="text-secondary text-center py-8">
                                No tests available for this section and part.
                            </div>
                        ) : (
                            <>
                            <div className="practice-test-card-grid grid gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-3">
                                    {visibleTests.map((test) => (
                                        <TestListItem
                                            key={test.id}
                                            test={test}
                                            onStart={handleStartTest}
                                            resultSummary={sectionResultSummary[test.partID] ?? null}
                                            isSummaryLoading={isSectionResultSummaryLoading}
                                            isFocused={focusedTestId === test.partID}
                                        />
                                    ))}
                                </div>

                                {hasMoreTests && (
                                    <div ref={loadMoreRef} className="flex justify-center py-6 text-xs text-slate-500">
                                        Loading more tests…
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
