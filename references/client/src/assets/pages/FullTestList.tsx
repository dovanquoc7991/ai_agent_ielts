// --- FULL UPDATED & IMPROVED UI FILE (OPTIMIZED IMAGE DISPLAY) ---
import React, { useState, useMemo, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader } from "@/assets/ui/card";
import { Button } from "@/assets/ui/button";
import {
    FaSearch,
    FaTimes,
    FaPlay,
    FaHistory,
    FaImage,
    FaChevronRight,
} from "react-icons/fa";
import { api } from "../lib/api";
import { Skeleton } from "@components/ui/skeleton";
import { Input } from "@/assets/ui/input";
import { navigate } from "wouter/use-browser-location";
import { useLatestFullTestResult } from "../lib/useLatestFullTestResult";
import FullTestStartDialog from "../components/FullTestStartDialog";
import { MdMenuBook, MdHeadphones } from "react-icons/md";
import { formatDate } from "../lib/utils";
import "../css/FullTestList.css";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/assets/ui/select";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogFooter,
    DialogTitle,
} from "@components/ui/dialog";

interface FullTestPart {
    id: number;
    title: string;
}

interface FullTestItem {
    id: number;
    title: string;
    backgroundImageURL?: string;
    duration?: number;
    questions?: number;
    questions_count?: number;
    created_at: string;
    parts?: FullTestPart[];
}

interface FullTestAttempt {
    id: number;
    full_test_id: number;
    score: number;
    created_at: string;
    updated_at?: string;
    correctCount?: number;
    total?: number;
}


/* --------------------------------------------------------------
   COMPONENT: Latest Result Badge
---------------------------------------------------------------- */
const LatestResultDisplay: React.FC<{ testId: number }> = ({ testId }) => {
    const { data: latestResult, isLoading } = useLatestFullTestResult(testId);

    if (isLoading) {
        return <Skeleton animated={false} className="h-4 w-28 rounded bg-slate-200/80" />;
    }

    if (!latestResult) {
        return (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-slate-50 border border-slate-200 text-slate-500 rounded-lg text-[11px] font-semibold tracking-wide uppercase">
                <FaHistory size={12} className="text-slate-400" />
                No attempt yet
            </div>
        );
    }

    if (typeof latestResult.score !== "number") {
        return (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-slate-50 border border-slate-200 text-slate-500 rounded-lg text-[11px] font-semibold tracking-wide uppercase">
                <FaHistory size={12} className="text-slate-400" />
                No attempt yet
            </div>
        );
    }

    return (
        <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-600 rounded-lg text-[11px] font-semibold tracking-wide">
            <FaHistory size={12} className="text-emerald-500" />
            Latest: {latestResult.score}/9.0
        </div>
    );
};


/* --------------------------------------------------------------
   COMPONENT: Test Thumbnail (Admin-like)
---------------------------------------------------------------- */
const TestImage: React.FC<{
    imageUrl?: string;
    testTitle: string;
    className?: string;
    overlayTitle?: boolean;
}> = ({ imageUrl, testTitle, className = "", overlayTitle = false }) => {
    const [imageError, setImageError] = useState(false);

    if (!imageUrl || imageError) {
        return (
            <div
                className={`bg-gradient-to-br from-blue-100 to-blue-200 rounded-lg flex items-center justify-center ${className}`}
            >
                <div className="text-center text-blue-600">
                    <FaImage size={22} className="mx-auto mb-1" />
                    <span className="text-[10px] font-medium">
                        {testTitle.substring(0, 18)}...
                    </span>
                </div>
            </div>
        );
    }

    return (
        <div className={`relative overflow-hidden rounded-lg ${className}`}>
            <LazyImage
                src={imageUrl}
                alt={testTitle}
                className="h-full w-full object-cover object-center"
                onError={() => setImageError(true)}
            />
            {overlayTitle && (
              <>
                  <div className="absolute inset-0 bg-gradient-to-r from-[#4a68d6]/55 via-[#7d79e4]/20 to-[#ef7bc9]/20" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent" />
                    <div className="absolute left-0 top-0 p-3 sm:p-4">
                      <div className="max-w-[90%] sm:max-w-[82%]">
                          <div className="line-clamp-2 break-normal whitespace-normal hyphens-none text-[13px] font-black uppercase leading-[1.02] tracking-[0.01em] text-white drop-shadow-[0_3px_12px_rgba(0,0,0,0.45)] sm:text-[22px] sm:tracking-[0.04em]">
                              {testTitle.toUpperCase()}
                          </div>
                      </div>
                  </div>
              </>
            )}
        </div>
    );
};

const LazyImage: React.FC<{
    src: string;
    alt: string;
    className?: string;
    onError?: () => void;
    onLoad?: () => void;
}> = ({ src, alt, className = "", onError, onLoad }) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const [isNearViewport, setIsNearViewport] = useState(false);
    const [isLoaded, setIsLoaded] = useState(false);
    const [hasError, setHasError] = useState(false);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;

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
                    src={src}
                    alt={alt}
                    className={`${className} transition-opacity duration-300 ${isLoaded ? "opacity-100" : "opacity-0"}`}
                    loading="lazy"
                    decoding="async"
                    onLoad={() => {
                        setIsLoaded(true);
                        onLoad?.();
                    }}
                    onError={() => {
                        setHasError(true);
                        onError?.();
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

/* --------------------------------------------------------------
   LIST ITEM (Compact)
---------------------------------------------------------------- */
const TestListItem: React.FC<{
    test: FullTestItem;
    index: number;
    type: "Reading" | "Listening";
}> = ({ test, index, type }) => {
    const [showPreTest, setShowPreTest] = useState(false);
    const totalQuestions = test.questions_count ?? test.questions ?? 40;

    const handleConfirmStart = (customTime?: number) => {
        setShowPreTest(false);
        if (type === "Reading") {
            const timeQuery = customTime && customTime > 0
                ? `?time=${encodeURIComponent(String(customTime))}`
                : "";
            navigate(`/practice/Reading/full-test/${test.id}${timeQuery}`);
        } else {
            const timeQuery = customTime && customTime > 0
                ? `?time=${encodeURIComponent(String(customTime))}`
                : "";
            navigate(`/practice/Listening/full-test/${test.id}${timeQuery}`);
        }
    };

    return (
        <>
            <div className="grid grid-cols-12 gap-3 items-center p-3 border border-slate-200 rounded-xl bg-white hover:bg-slate-50 hover:shadow-md transition-all duration-200 group">
                {/* INDEX */}
                <div className="col-span-1">
                    <div className="w-7 h-7 bg-slate-100 text-slate-700 rounded-full flex items-center justify-center font-semibold text-xs">
                        {index + 1}
                    </div>
                </div>

                {/* TITLE + INFO */}
                <div className="col-span-6 min-w-0">
                    <div className="relative group/title w-fit max-w-full">
                        <div className="font-semibold text-slate-700 text-sm tracking-tight truncate max-w-full">
                            {test.title}
                        </div>

                        {/* Tooltip */}
                        <span
                            className="
                            absolute left-0 top-full mt-1 
                            hidden group-hover/title:block 
                            whitespace-normal break-words 
                            bg-slate-900 text-white text-xs 
                            px-2 py-1 rounded shadow-lg z-20
                            w-max max-w-xs
                        "
                        >
                            {test.title}
                        </span>
                    </div>

                    <div className="flex items-center gap-3 mt-1 text-[11px] text-slate-500">
                        <div className="flex items-center gap-1">
                            <FaPlay size={10} className="text-emerald-500" />
                            <span>{totalQuestions} ques</span>
                        </div>
                    </div>
                </div>

                {/* RESULT */}
                <div className="col-span-3">
                    <LatestResultDisplay testId={test.id} />
                </div>

                {/* START BUTTON */}
                <div className="col-span-2 flex justify-end">
                    <Button
                        onClick={() => setShowPreTest(true)}
                        className="
                        w-28 h-9
                        rounded-lg 
                        flex items-center justify-center gap-2
                        bg-slate-800 hover:bg-slate-700 
                        text-white text-xs font-medium
                        shadow-sm hover:shadow
                        transition-all
                    "
                    >
                        <FaPlay size={10} />
                        Start
                    </Button>
                </div>
            </div>
            <FullTestStartDialog
                open={showPreTest}
                onClose={() => setShowPreTest(false)}
                onStart={(selectedDuration) => handleConfirmStart(selectedDuration)}
                testName={`IELTS on Computer ${type}`}
                testType={type.toLowerCase() as "reading" | "listening"}
                duration={test.duration ?? (type === "Reading" ? 60 : 40)}
                status="Not completed"
                testInfoLabel={test.title}
            />
        </>
    );
};


/* --------------------------------------------------------------
   GRID CARD (Optimized image display)
---------------------------------------------------------------- */
const TestCardItem: React.FC<{
    test: FullTestItem;
    type: "Reading" | "Listening";
}> = ({ test, type }) => {
    const [showPreTest, setShowPreTest] = useState(false);
    const totalQuestions = test.questions_count ?? test.questions ?? 40;

    const handleConfirmStart = (customTime?: number) => {
        setShowPreTest(false);
        const timeQuery = customTime && customTime > 0
            ? `?time=${encodeURIComponent(String(customTime))}`
            : "";
        navigate(`/practice/${type}/full-test/${test.id}${timeQuery}`);
    };

    return (
        <>
            <Card className="hover:shadow-lg transition-all duration-300 h-full flex flex-col border border-gray-200">
                <CardHeader className="p-0 pb-2 relative">
                    <TestImage
                        imageUrl={test.backgroundImageURL}
                        testTitle={test.title}
                        className="w-full h-52 sm:h-60 rounded-t-lg"
                        overlayTitle
                    />
                    <div className="absolute top-2 right-2 bg-white/90 backdrop-blur-sm px-2 py-1 rounded text-xs font-medium shadow-sm text-slate-600">
                        {formatDate(test.created_at)}
                    </div>
                </CardHeader>

                <CardContent className="relative flex flex-col flex-grow overflow-hidden p-4">
                    {type === "Reading" ? (
                        <>
                            <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-b-xl">
                                <div className="full-test-grid-card-decoration absolute inset-0 bg-[radial-gradient(circle_at_0%_0%,rgba(255,255,255,0.82),transparent_36%),linear-gradient(135deg,#eef8ff_0%,#dbeffc_38%,#cfe9f3_100%)]" />
                                <div className="absolute inset-y-0 right-0 w-2/3 bg-[radial-gradient(circle_at_72%_36%,rgba(255,255,255,0.7),transparent_0_42%),radial-gradient(circle_at_78%_52%,rgba(255,255,255,0.4),transparent_0_34%),radial-gradient(circle_at_84%_68%,rgba(255,255,255,0.28),transparent_0_28%)] opacity-60" />
                                <div className="absolute right-4 top-4 text-[42px] leading-none text-slate-500/45 select-none">
                                    ≋
                                </div>
                            </div>

                            <div className="relative z-10 flex flex-col flex-grow">
                                <div className="mb-3">
                                    <LatestResultDisplay testId={test.id} />
                                </div>

                                <div className="space-y-1 max-h-40 overflow-y-auto pr-2 mb-4 flex-grow">
                                    {[...(test.parts || [])]
                                        .sort((a, b) => a.title.localeCompare(b.title))
                                        .map((part, idx) => (
                                            <div
                                                key={part.id}
                                                className="flex items-center gap-2 p-2 rounded-lg bg-white/55 backdrop-blur-[1px] border border-white/50 hover:bg-white/70 transition-colors shadow-sm"
                                            >
                                                <div className="w-5 h-5 bg-white/80 text-blue-700 rounded-full flex items-center justify-center text-[10px] font-bold shadow-sm">
                                                    {idx + 1}
                                                </div>
                                                <span
                                                    className="text-xs text-slate-700 flex-1 line-clamp-1"
                                                    title={part.title}
                                                >
                                                    {part.title}
                                                </span>
                                            </div>
                                        ))}
                                </div>

                                <Button
                                    onClick={() => setShowPreTest(true)}
                                    className="w-full h-9 bg-slate-900/85 hover:bg-slate-900 text-white text-xs font-medium shadow-md backdrop-blur-sm"
                                >
                                    <FaPlay size={12} className="mr-2" />
                                    Start Test
                                </Button>
                            </div>
                        </>
                    ) : (
                        <>
                            <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-b-xl">
                                <div className="full-test-grid-card-decoration absolute inset-0 bg-[radial-gradient(circle_at_0%_0%,rgba(255,251,245,0.92),transparent_34%),linear-gradient(135deg,#fff8f0_0%,#fef0d7_44%,#f8d9a8_100%)]" />
                                <div className="absolute inset-y-0 right-0 w-2/3 bg-[radial-gradient(circle_at_74%_40%,rgba(255,255,255,0.75),transparent_0_38%),radial-gradient(circle_at_80%_56%,rgba(255,255,255,0.42),transparent_0_30%),radial-gradient(circle_at_86%_72%,rgba(255,255,255,0.22),transparent_0_24%)] opacity-60" />
                                <div className="absolute right-4 top-4 text-[44px] leading-none text-amber-700/35 select-none">
                                    ≋
                                </div>
                            </div>

                            <div className="relative z-10 flex flex-col flex-grow">
                                <div className="mb-3">
                                    <LatestResultDisplay testId={test.id} />
                                </div>

                                <div className="space-y-1 max-h-40 overflow-y-auto pr-2 mb-4 flex-grow">
                                    {[...(test.parts || [])]
                                        .sort((a, b) => a.title.localeCompare(b.title))
                                        .map((part, idx) => (
                                            <div
                                                key={part.id}
                                                className="flex items-center gap-2 p-2 rounded-lg bg-white/60 backdrop-blur-[1px] border border-white/60 hover:bg-white/75 transition-colors shadow-sm"
                                            >
                                                <div className="w-5 h-5 bg-white/85 text-amber-700 rounded-full flex items-center justify-center text-[10px] font-bold shadow-sm">
                                                    {idx + 1}
                                                </div>
                                                <span
                                                    className="text-xs text-slate-700 flex-1 line-clamp-1"
                                                    title={part.title}
                                                >
                                                    {part.title}
                                                </span>
                                            </div>
                                        ))}
                                </div>

                                <Button
                                    onClick={() => setShowPreTest(true)}
                                    className="w-full h-9 bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium shadow-md backdrop-blur-sm"
                                >
                                    <FaPlay size={12} className="mr-2" />
                                    Start Test
                                </Button>
                            </div>
                        </>
                    )}
                </CardContent>
            </Card>
            <FullTestStartDialog
                open={showPreTest}
                onClose={() => setShowPreTest(false)}
                onStart={(selectedDuration) => handleConfirmStart(selectedDuration)}
                testName={`IELTS on Computer ${type}`}
                testType={type.toLowerCase() as "reading" | "listening"}
                duration={test.duration ?? (type === "Reading" ? 60 : 40)}
                status="Not completed"
                testInfoLabel={test.title}
            />
        </>
    );
};

const TestGridCardItem: React.FC<{
    test: FullTestItem;
    type: "Reading" | "Listening";
}> = ({ test, type }) => {
    const [showPreTest, setShowPreTest] = useState(false);
    const { data: latestResult } = useLatestFullTestResult(test.id);
    const hasAttempted = typeof latestResult?.score === "number";
    const totalQuestions = test.questions_count ?? test.questions ?? 40;
    const ieltsScore = latestResult?.score;
    const displayScore = typeof ieltsScore === "number" ? ieltsScore : 0;
    const progressPercent = Math.max(0, Math.min(Math.round((displayScore / 9) * 100), 100));
    const testNumberMatch = test.title.match(/(\d+)(?!.*\d)/);
    const displayNumber = testNumberMatch ? testNumberMatch[1] : String(test.id);
    const resolvedImageUrl = test.backgroundImageURL?.trim() || "";
    const [isImageReady, setIsImageReady] = useState(!resolvedImageUrl);
    const cardToneClass =
        type === "Reading"
            ? "border-[#d9e7f8] bg-[linear-gradient(180deg,#ffffff_0%,#f8fbff_100%)]"
            : "border-[#e3dfd5] bg-[linear-gradient(180deg,#ffffff_0%,#fffaf8_100%)]";

    const handleConfirmStart = (customTime?: number) => {
        setShowPreTest(false);
        const timeQuery = customTime && customTime > 0
            ? `?time=${encodeURIComponent(String(customTime))}`
            : "";
        navigate(`/practice/${type}/full-test/${test.id}${timeQuery}`);
    };

    if (resolvedImageUrl && !isImageReady) {
        return (
            <div className="min-h-[430px] overflow-hidden rounded-[20px] border border-slate-200 bg-white/80 p-3 shadow-sm">
                <div className="relative h-[230px] overflow-hidden rounded-[18px] bg-slate-200">
                    <LazyImage
                        src={resolvedImageUrl}
                        alt={test.title}
                        className="absolute inset-0 h-full w-full object-cover opacity-0"
                        onLoad={() => setIsImageReady(true)}
                    />
                </div>
                <div className="mt-5 space-y-3 animate-pulse">
                    <div className="h-4 w-28 rounded-full bg-slate-200" />
                    <div className="h-6 w-4/5 rounded-full bg-slate-200" />
                    <div className="h-4 w-2/5 rounded-full bg-slate-200" />
                    <div className="mt-8 h-10 w-full rounded-xl bg-slate-200" />
                </div>
            </div>
        );
    }

    return (
        <>
            <Card className={`full-test-grid-card group flex flex-col overflow-hidden rounded-[20px] border shadow-[0_10px_24px_rgba(15,23,42,0.08)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_18px_38px_rgba(15,23,42,0.12)] ${cardToneClass}`}>
                <div className="relative p-3 pb-0">
                    <div className="relative h-[230px] overflow-hidden rounded-[18px]">
                        {resolvedImageUrl ? (
                            <img
                                src={resolvedImageUrl}
                                alt={test.title}
                                className="h-full w-full object-cover object-center"
                                loading="lazy"
                                fetchPriority="low"
                                decoding="async"
                            />
                        ) : (
                            <div
                                className={`flex h-full w-full items-center justify-center ${
                                    type === "Reading"
                                        ? "bg-gradient-to-br from-sky-100 via-blue-50 to-cyan-100"
                                        : "bg-gradient-to-br from-amber-100 via-yellow-50 to-orange-100"
                                }`}
                            >
                                <div className="text-center text-slate-500">
                                    <FaImage className="mx-auto mb-1 text-slate-400" size={22} />
                                    <span className="text-[11px] font-medium">No image</span>
                                </div>
                            </div>
                        )}

                        <div className="absolute inset-0 bg-gradient-to-r from-white/72 via-white/14 to-transparent" />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/8 via-transparent to-transparent" />
                        <div className="absolute left-2 top-2">
                            <div className={`flex h-9 w-9 items-center justify-center rounded-full text-[12px] font-bold text-white shadow-[0_4px_10px_rgba(0,0,0,0.18)] ${
                                type === "Reading" ? "bg-[#4f7cff]" : "bg-[#3f7bd8]"
                            }`}>
                                {displayNumber}
                            </div>
                        </div>
                        <div className="absolute right-2 top-2">
                            <span className={`inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold shadow-sm backdrop-blur ${
                                hasAttempted ? "bg-[#d9f8e6] text-[#19764b]" : "bg-[#e7f7ef] text-[#2b8a57]"
                            }`}>
                                {hasAttempted ? "Attempted" : "Available"}
                            </span>
                        </div>
                    </div>
                </div>

                <CardContent className="full-test-grid-card-content flex flex-col px-4 pb-3 pt-2.5">
                    <div className="space-y-2.5">
                        <h3 className="line-clamp-1 text-[16px] font-black leading-tight tracking-[-0.04em] text-slate-900">
                            {test.title}
                        </h3>

                    </div>

                    <div className="mt-2 flex items-end justify-end pt-2">
                        <div className="mr-auto min-w-0 space-y-1.5">
                            <div className="flex items-center gap-2">
                                <span className="text-[14px] font-black leading-none text-slate-900">
                                    {displayScore}/9.0
                                </span>
                                <span className={`text-[11px] font-bold leading-none ${
                                    type === "Reading" ? "text-emerald-500" : "text-sky-500"
                                }`}>
                                    {progressPercent}%
                                </span>
                            </div>

                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                                <div
                                    className={`h-full rounded-full ${
                                        type === "Reading" ? "bg-[#1fb05a]" : "bg-[#3f7bd8]"
                                    }`}
                                    style={{ width: `${progressPercent}%` }}
                                />
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={() => setShowPreTest(true)}
                            className={`inline-flex min-w-[100px] items-center justify-center gap-2 whitespace-nowrap rounded-[10px] px-3.5 py-1.5 text-[12px] font-semibold transition-all hover:-translate-y-0.5 ${
                                hasAttempted
                                    ? (type === "Reading"
                                        ? "bg-gradient-to-r from-[#19b75a] to-[#26c56b] text-white shadow-[0_6px_14px_rgba(31,160,86,0.22)] hover:from-[#15a84f] hover:to-[#1db95f]"
                                        : "bg-gradient-to-r from-[#3f7bd8] to-[#5690ea] text-white shadow-[0_6px_14px_rgba(63,123,216,0.22)] hover:from-[#3265b5] hover:to-[#4a7fe0]")
                                    : (type === "Reading"
                                        ? "border border-[#1fb05a]/25 bg-[#effaf3] text-[#1e8a4b] shadow-[0_6px_14px_rgba(31,176,90,0.10)] hover:border-[#1fb05a]/40 hover:bg-[#e7f8ec]"
                                        : "border border-[#3f7bd8]/25 bg-[#eef4ff] text-[#356fd0] shadow-[0_6px_14px_rgba(63,123,216,0.10)] hover:border-[#3f7bd8]/40 hover:bg-[#e7f0ff]")
                            }`}
                        >
                            <span>{hasAttempted ? "Continue" : "Start"}</span>
                            <FaChevronRight className="text-[11px]" />
                        </button>
                    </div>

                </CardContent>
            </Card>

            <FullTestStartDialog
                open={showPreTest}
                onClose={() => setShowPreTest(false)}
                onStart={(selectedDuration) => handleConfirmStart(selectedDuration)}
                testName={`IELTS on Computer ${type}`}
                testType={type.toLowerCase() as "reading" | "listening"}
                duration={test.duration ?? (type === "Reading" ? 60 : 40)}
                status="Not completed"
                testInfoLabel={test.title}
            />

        </>
    );
};


/* --------------------------------------------------------------
   SKELETON LOADERS (Compact)
---------------------------------------------------------------- */
const ListItemSkeleton = () => (
    <div className="grid grid-cols-12 gap-3 items-center p-3 border rounded-lg bg-white">
        <div className="col-span-1">
            <Skeleton animated={false} className="w-7 h-7 rounded-full bg-slate-200/80" />
        </div>
        <div className="col-span-6">
            <Skeleton animated={false} className="h-4 w-3/4 mb-2 bg-slate-200/80" />
            <Skeleton animated={false} className="h-3 w-1/2 bg-slate-200/80" />
        </div>
        <div className="col-span-3">
            <Skeleton animated={false} className="h-8 w-28 rounded-lg bg-slate-200/80" />
        </div>
        <div className="col-span-2">
            <Skeleton animated={false} className="h-9 w-28 rounded-lg bg-slate-200/80" />
        </div>
    </div>
);

const GridItemSkeleton = () => (
    <Card className="border border-gray-200">
        <Skeleton animated={false} className="w-full h-44 sm:h-52 md:h-56 lg:h-60 rounded-t-lg bg-slate-200/80" />
        <CardContent className="p-3 sm:p-4">
            <Skeleton animated={false} className="h-5 w-3/4 mb-2 bg-slate-200/80" />
            <Skeleton animated={false} className="h-4 w-24 mb-2 bg-slate-200/80" />
            <Skeleton animated={false} className="h-16 w-full mb-2 bg-slate-200/80" />
            <Skeleton animated={false} className="h-8 sm:h-9 w-full rounded-lg bg-slate-200/80" />
        </CardContent>
    </Card>
);

const responsiveGridClass =
    "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-3 sm:gap-4";


/* --------------------------------------------------------------
   MAIN PAGE (Optimized for all screens)
---------------------------------------------------------------- */
export default function FullTestList() {
    const storedType = typeof window !== "undefined"
        ? (window.localStorage.getItem("full-test-list-selected-type") as "Reading" | "Listening" | null)
        : null;
    const storedSort = typeof window !== "undefined"
        ? (window.localStorage.getItem("full-test-list-sort-order") as "newest" | "oldest" | null)
        : null;
    const { data: readingData, isLoading: isLoadingReading } =
        useQuery<{ full_tests: FullTestItem[] }>({
            queryKey: ["full-reading-tests"],
            queryFn: async () => {
                const { apiRequest } = await import("@/assets/lib/queryClient");
                return apiRequest("GET", api.getFullReadingTests());
            }
        });

    const { data: listeningData, isLoading: isLoadingListening } =
        useQuery<{ full_tests: FullTestItem[] }>({
            queryKey: ["full-listening-tests"],
            queryFn: async () => {
                const { apiRequest } = await import("@/assets/lib/queryClient");
                return apiRequest("GET", api.getFullListeningTests());
            }
    });

    const [search, setSearch] = useState("");
    const [selectedType, setSelectedType] = useState<"Reading" | "Listening">(storedType === "Listening" ? "Listening" : "Reading");
    const [sortOrder, setSortOrder] = useState<"newest" | "oldest">(storedSort === "oldest" ? "oldest" : "newest");
    const [viewMode, setViewMode] = useState<"list" | "grid">("grid");
    const [visibleCount, setVisibleCount] = useState(20);
    const loadMoreRef = useRef<HTMLDivElement | null>(null);
    const isLoading = isLoadingReading || isLoadingListening;

    const currentTestData =
        selectedType === "Reading"
            ? readingData?.full_tests
            : listeningData?.full_tests;

    const filteredTests = useMemo(() => {
        if (!currentTestData) return [];
        return currentTestData.filter((test) =>
            test.title.toLowerCase().includes(search.toLowerCase())
        );
    }, [currentTestData, search]);

    const sortedTests = useMemo(() => {
        const tests = [...filteredTests];
        tests.sort((a, b) => {
            const aTime = new Date(a.created_at).getTime();
            const bTime = new Date(b.created_at).getTime();
            return sortOrder === "newest" ? bTime - aTime : aTime - bTime;
        });
        return tests;
    }, [filteredTests, sortOrder]);

    const visibleTests = sortedTests.slice(0, visibleCount);
    const hasMoreTests = visibleCount < sortedTests.length;

    useEffect(() => setVisibleCount(20), [selectedType, search, sortOrder]);

    useEffect(() => {
        const target = loadMoreRef.current;
        if (!target || !hasMoreTests) return;

        const observer = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting) setVisibleCount((count) => count + 20);
        }, { rootMargin: "400px 0px" });
        observer.observe(target);
        return () => observer.disconnect();
    }, [hasMoreTests]);

    useEffect(() => {
        window.localStorage.setItem("full-test-list-selected-type", selectedType);
    }, [selectedType]);

    useEffect(() => {
        window.localStorage.setItem("full-test-list-sort-order", sortOrder);
    }, [sortOrder]);

    return (
        <div className="full-test-list-page relative min-h-screen overflow-hidden bg-[radial-gradient(circle_at_top_left,rgba(74,104,214,0.08),transparent_32%),radial-gradient(circle_at_top_right,rgba(239,123,201,0.08),transparent_28%),radial-gradient(circle_at_bottom_left,rgba(16,185,129,0.05),transparent_24%),linear-gradient(180deg,#fcfdff_0%,#f7fbff_100%)]">
            <div className="pointer-events-none absolute -left-20 top-24 h-72 w-72 rounded-full bg-blue-300/15 blur-3xl" />
            <div className="pointer-events-none absolute -right-24 top-40 h-80 w-80 rounded-full bg-pink-300/15 blur-3xl" />
            <div className="pointer-events-none absolute left-[8%] top-[20%] h-40 w-40 rounded-full border border-sky-200/40 opacity-40" />
            <div className="pointer-events-none absolute right-[10%] bottom-[16%] h-52 w-52 rounded-full border border-violet-200/40 opacity-40" />
            <div className="relative z-10 w-full px-3 py-3 sm:px-4 sm:py-4">
            <Card className="full-test-list-shell flex min-h-[calc(100vh-1.5rem)] w-full flex-col overflow-hidden rounded-xl border border-gray-200 bg-white/90 shadow-lg backdrop-blur-sm">
                {/* Header */}
                <CardHeader className="full-test-list-header pb-4 bg-gradient-to-r from-slate-50 to-slate-100 border-b">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        {/* Type Selector and View Toggle */}
                        <div className="flex items-center justify-between w-full md:w-auto">
                            <div className="inline-flex items-center rounded-xl border-2 border-white bg-white/80 backdrop-blur-sm p-1 shadow">
                                <button
                                    onClick={() => setSelectedType("Reading")}
                                    className={`
                                        flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-xs font-semibold transition-all duration-200
                                        ${selectedType === "Reading"
                                            ? "bg-gradient-to-r from-green-500 to-green-600 text-white shadow"
                                            : "text-slate-600 hover:bg-slate-100"}
                                    `}
                                >
                                    <MdMenuBook size={14} />
                                    <span className="hidden sm:inline">Reading</span>
                                    <span className="sm:hidden">R</span>
                                </button>

                                <div className="mx-1 h-4 w-px bg-gray-300" />

                                <button
                                    onClick={() => setSelectedType("Listening")}
                                    className={`
                                        flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-xs font-semibold transition-all duration-200
                                        ${selectedType === "Listening"
                                            ? "bg-gradient-to-r from-blue-500 to-blue-600 text-white shadow"
                                            : "text-slate-600 hover:bg-slate-100"}
                                    `}
                                >
                                    <MdHeadphones size={14} />
                                    <span className="hidden sm:inline">Listening</span>
                                    <span className="sm:hidden">L</span>
                                </button>
                            </div>

                        </div>

                        <div className="flex items-center gap-3">
                            <Select value={sortOrder} onValueChange={(value) => setSortOrder(value as "newest" | "oldest")}>
                                <SelectTrigger className="h-11 w-[150px] rounded-xl border-slate-200 bg-white/90 text-slate-700 shadow-sm">
                                    <SelectValue placeholder="Sort tests" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="newest">Newest First</SelectItem>
                                    <SelectItem value="oldest">Oldest First</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                </CardHeader>

                {/* CONTENT */}
                <CardContent className="flex flex-1 min-h-0 flex-col space-y-4 p-3 sm:p-4">
                    <div className="mx-auto flex w-full max-w-[1320px] flex-1 min-h-0 flex-col space-y-4">
                    {/* Search Bar */}
                    <div className="full-test-list-search p-3 sm:p-4 rounded-lg border">
                        <div className="relative max-w-xl">
                            <div className="relative">
                                <FaSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm" />
                                <Input
                                    placeholder="Search tests..."
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    className="pl-9 pr-9 py-2 text-sm rounded-lg border focus:border-blue-400 transition-all"
                                />
                                {search && (
                                    <button
                                        onClick={() => setSearch("")}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                                    >
                                        <FaTimes size={12} />
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Results count */}
                    {!isLoading && sortedTests.length > 0 && (
                        <div className="text-xs text-slate-600 font-medium ml-1">
                            📚 {sortedTests.length} test{sortedTests.length > 1 ? 's' : ''} found
                        </div>
                    )}

                    <div className="flex-1 min-h-0">
                    {/* TEST LIST OR GRID */}
                    {isLoading ? (
                        viewMode === "list" ? (
                            <div className="space-y-3">
                                {[...Array(5)].map((_, i) => (
                                    <ListItemSkeleton key={i} />
                                ))}
                            </div>
                    ) : (
                        <div className={responsiveGridClass}>
                            {[...Array(6)].map((_, i) => (
                                <GridItemSkeleton key={i} />
                            ))}
                        </div>
                        )
                    ) : visibleTests.length === 0 ? (
                        <div className="text-center py-8 sm:py-10">
                            <div className="text-3xl sm:text-4xl mb-2">🔍</div>
                            <h3 className="text-base sm:text-lg font-semibold text-slate-700 mb-1">No Tests Found</h3>
                            <p className="text-xs sm:text-sm text-slate-500">Try adjusting your search</p>
                            {search && (
                                <Button
                                    onClick={() => setSearch("")}
                                    variant="outline"
                                    size="sm"
                                    className="mt-3"
                                >
                                    Clear Search
                                </Button>
                            )}
                        </div>
                    ) : viewMode === "list" ? (
                        <>
                            {/* Header for list view */}
                            <div className="hidden sm:grid grid-cols-12 gap-3 text-xs font-semibold text-slate-600 bg-slate-100 p-2 rounded-lg border">
                                <div className="col-span-1 text-center">#</div>
                                <div className="col-span-6">Test Information</div>
                                <div className="col-span-3">Recent Result</div>
                                <div className="col-span-2 text-center">Action</div>
                            </div>

                            <div className="space-y-3">
                                {visibleTests.map((test, idx) => (
                                    <TestListItem
                                        key={test.id}
                                        test={test}
                                        index={idx}
                                        type={selectedType}
                                    />
                                ))}
                            </div>
                        </>
                    ) : (
                        <div className={responsiveGridClass}>
                            {visibleTests.map((test) => (
                                <TestGridCardItem
                                    key={test.id}
                                    test={test}
                                    type={selectedType}
                                />
                            ))}
                        </div>
                    )}
                    {hasMoreTests && (
                        <div ref={loadMoreRef} className="flex justify-center py-6 text-xs text-slate-500">
                            Loading more tests…
                        </div>
                    )}
                    </div>
                    </div>
                </CardContent>
            </Card>
            </div>
        </div>
    );
}
