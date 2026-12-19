import React, { useMemo, useState, useEffect, useRef } from 'react';
import { useRoute } from 'wouter';
import BaseReadingTestPage, { ReadingTest } from './BaseReadingTestPage';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useSaveFullTestResult, useSaveResult } from '../hooks/use-user';
import { useToast } from '../hooks/use-toast';
import Timer from '../components/Timer';
import ConfirmDialog from '../components/ConfirmDialog';
import { me } from '../hooks/use-user';
import { FaHome, FaBars, FaAward, FaClipboardCheck, FaCheck, FaRegQuestionCircle, FaPalette } from 'react-icons/fa';
import { FaEllipsisVertical, FaRegPenToSquare } from 'react-icons/fa6';
import OptionsModal from '../components/OptionsModal';
import { api } from '../lib/api';
import { Question } from './BaseReadingTestPage'; // Giữ lại nếu cần
import QuestionNavButtons from '../components/QuestionNavButtons';
import TestResultDialog from '../components/TestResultDialog';
import { calculateIELTSBand } from '../utils/helpers';
import { getQuestionsAnsweredWeight, getQuestionsTotalWeight, isFillBlankAnswerCorrect } from '../lib/utils';
import ExamLoading from '../components/ExamLoading';
import ExamSystemFooter from '../components/ExamSystemFooter';
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '../components/ui/tooltip';
import ToolbarTooltipButton from '../components/ToolbarTooltipButton';
import { cn } from '../lib/utils';
import NotesSidebar from '../components/NotesSidebar';
import ExplanationSidebar from '../components/ExplanationSidebar';
import type { NotesSidebarItem } from '../components/NotesSidebar';
import type { Note } from '../../types';
import { scrollElementWithinContainer } from '../utils/scroll';


// Cấu trúc dữ liệu cho một phần thi (part)
interface TestPart {
    id: string;
    exam_id: number;
    title: string;
    time: number;
    part_number: number;
    questions_count: number;
    // Thêm trường để lưu câu hỏi và điểm sau khi fetch
    questions?: Question[];
    score: number;
  total: number;
}

type NotesApiEntry = {
  notes: Note[];
  activeNoteId?: string | null;
  sourceLabel?: string;
  sourceOrder?: number;
  updateNoteContent: (noteId: string, content: string) => void;
  deleteNote: (noteId: string) => void;
  activateNote: (noteId: string) => void;
};

const getPartMetaFromSource = (
  sourceLabel: string | undefined,
  sourceOrder: number | undefined,
  parts: TestPart[]
) => {
  const normalizedLabel = sourceLabel?.trim() || "";
  const partLabelMatch = normalizedLabel.match(/^Part\s+(\d+)/i);
  const questionRangeMatch = normalizedLabel.match(/(\d+)(?:\s*[–-]\s*(\d+))?/);
  const startQuestion = questionRangeMatch ? Number(questionRangeMatch[1]) : null;

  if (partLabelMatch) {
    const partNumber = Number(partLabelMatch[1]);
    return {
      partLabel: `Part ${partNumber}`,
      partOrder: partNumber,
      noteOrder: 0,
    };
  }

  const matchingPart = startQuestion
    ? parts.find((part) => part.questions?.some((question) => question.number === startQuestion))
    : undefined;

  if (matchingPart) {
    return {
      partLabel: `Part ${matchingPart.part_number}`,
      partOrder: matchingPart.part_number,
      noteOrder: startQuestion ?? 0,
    };
  }

  const fallbackPartOrder = sourceOrder && sourceOrder > 0 ? sourceOrder : 0;
  return {
    partLabel: fallbackPartOrder > 0 ? `Part ${fallbackPartOrder}` : "Part",
    partOrder: fallbackPartOrder,
    noteOrder: startQuestion ?? fallbackPartOrder,
  };
};

const getPartMetaFromSourceKey = (
  sourceKey: string,
  parts: TestPart[],
  sourceLabel?: string,
  sourceOrder?: number
) => {
  const preservedMeta = getPartMetaFromSource(sourceLabel, sourceOrder, parts);
  if (preservedMeta.partLabel !== "Part" || preservedMeta.partOrder > 0) {
    return preservedMeta;
  }

  const passageMatch = sourceKey.match(/^full-reading-(.+)-passage-notes$/);
  if (!passageMatch) return preservedMeta;

  const partId = passageMatch[1];
  const matchingPart = parts.find((part) => part.id === partId);
  if (!matchingPart) return preservedMeta;

  return {
    partLabel: `Part ${matchingPart.part_number}`,
    partOrder: matchingPart.part_number,
    noteOrder: matchingPart.part_number,
  };
};

const FullReadingTestPage: React.FC = () => {
    const [, params] = useRoute("/practice/Reading/full-test/:id");
    const examId = params?.id;

    const [testParts, setTestParts] = useState<TestPart[]>([]);
    const [isOptionsOpen, setIsOptionsOpen] = useState(false);
    const [progressBars, setProgressBars] = useState<Record<number, React.ReactNode>>({});
    const [activePartIndex, setActivePartIndex] = useState(0); // State để theo dõi tab đang hoạt động
    const [highlightedQ, setHighlightedQ] = useState<number | string | null>(1); // Khởi tạo là 1 hoặc null
    const [readingTestData, setReadingTestData] = useState<ReadingTest[]>([]);
    const [annotationColor, setAnnotationColor] = useState('#7D4A5A');
    const [explainActiveByPart, setExplainActiveByPart] = useState<boolean[]>([]);
    const [showNotesPanel, setShowNotesPanel] = useState(false);
    useEffect(() => {
      if (showNotesPanel) window.dispatchEvent(new CustomEvent("reading-notes-open"));
    }, [showNotesPanel]);
    useEffect(() => {
      const closeNotesWhenExplanationOpens = () => setShowNotesPanel(false);
      const closeExplanationWhenNotesOpen = () => {
        setExplainActiveByPart((prev) => prev.map(() => false));
      };
      window.addEventListener("reading-explanation-open", closeNotesWhenExplanationOpens);
      window.addEventListener("reading-notes-open", closeExplanationWhenNotesOpen);
      return () => {
        window.removeEventListener("reading-explanation-open", closeNotesWhenExplanationOpens);
        window.removeEventListener("reading-notes-open", closeExplanationWhenNotesOpen);
      };
    }, []);
    const [notesApiMap, setNotesApiMap] = useState<Record<string, NotesApiEntry>>({});
    const [activeNoteKey, setActiveNoteKey] = useState<string | null>(null);
    const notesPanelWidth = 300;
    const annotationColorKey = 'reading-annotation-color';
    const saveFullTestResultMutation = useSaveFullTestResult();
    const pendingScrollTargetRef = useRef<number | string | null>(null);
    const pendingScrollAttemptsRef = useRef(0);
    const partContainerRefs = useRef<(HTMLDivElement | null)[]>([]);
    const explainToggleHandlersRef = useRef<Array<(() => void) | null>>([]);

    const handleNotesApiChange = (detail: NotesApiEntry & { sourceKey: string }) => {
        const partMeta = getPartMetaFromSourceKey(
            detail.sourceKey,
            testParts,
            detail.sourceLabel,
            detail.sourceOrder,
        );

        setNotesApiMap((prev) => ({
            ...prev,
            [detail.sourceKey]: {
                notes: detail.notes,
                activeNoteId: detail.activeNoteId,
                sourceLabel: detail.sourceLabel ?? prev[detail.sourceKey]?.sourceLabel ?? partMeta.partLabel,
                sourceOrder: detail.sourceOrder ?? prev[detail.sourceKey]?.sourceOrder ?? partMeta.partOrder,
                updateNoteContent: detail.updateNoteContent,
                deleteNote: detail.deleteNote,
                activateNote: detail.activateNote,
            },
        }));

        if (detail.activeNoteId) {
            setActiveNoteKey(`${detail.sourceKey}:${detail.activeNoteId}`);
            setShowNotesPanel(true);
        } else {
            setActiveNoteKey((prev) => (prev?.startsWith(`${detail.sourceKey}:`) ? null : prev));
        }
    };

    const notesPanelItems = useMemo<NotesSidebarItem[]>(() => {
        return Object.entries(notesApiMap)
            .flatMap(([sourceKey, api]) => {
                const partMeta = getPartMetaFromSource(api.sourceLabel, api.sourceOrder, testParts);

                return api.notes.map((note) => ({
                    ...note,
                    sourceKey,
                    noteKey: `${sourceKey}:${note.id}`,
                    sourceLabel: api.sourceLabel,
                    sourceOrder: note.id === api.activeNoteId ? (partMeta.noteOrder ?? 0) : (partMeta.noteOrder ?? 0),
                    partLabel: partMeta.partLabel,
                    partOrder: partMeta.partOrder,
                }));
            })
            .sort((a, b) => {
                const partDiff = (a.partOrder ?? 0) - (b.partOrder ?? 0);
                if (partDiff !== 0) return partDiff;

                const orderDiff = (a.sourceOrder ?? 0) - (b.sourceOrder ?? 0);
                if (orderDiff !== 0) return orderDiff;

                const labelDiff = (a.sourceLabel || "").localeCompare(b.sourceLabel || "");
                if (labelDiff !== 0) return labelDiff;

        return a.noteKey.localeCompare(b.noteKey);
      });
    }, [notesApiMap, testParts]);

    const scrollElementWithinPanel = (target: HTMLElement) => {
        scrollElementWithinContainer(target, { behavior: 'smooth', offset: 96 });
    };

    const getPartIndexForNote = (noteKey: string) => {
        const note = notesPanelItems.find((item) => item.noteKey === noteKey);
        if (!note) return -1;

        const byPartNumber = testParts.findIndex((part) => part.part_number === (note.partOrder ?? 0));
        if (byPartNumber !== -1) return byPartNumber;

        return testParts.findIndex((part) => note.sourceKey.includes(part.id));
    };

    const scrollQuestionIntoView = (targetQuestionNumber: number | string) => {
        const questionNumber = String(targetQuestionNumber).split('-')[0];
        const targetPartIndex = testParts.findIndex(part =>
            part.questions?.some(q => q.number === Number(questionNumber))
        );
        const targetGroups = readingTestData[targetPartIndex]?.groups || [];
        const isMatchingHeader = targetGroups.some(group =>
            group.type === 'MATCHING_HEADER' &&
            group.questions.some(q => q.number === Number(questionNumber))
        );
        const partContainer = partContainerRefs.current[targetPartIndex !== -1 ? targetPartIndex : activePartIndex];
        const selector = isMatchingHeader
          ? `#left-panel [data-question-number="${questionNumber}"]`
          : `[data-question-number="${questionNumber}"]`;
        const element = partContainer?.querySelector(selector) as HTMLElement | null
          ?? document.querySelector(selector) as HTMLElement | null;

        if (!element) return false;

        requestAnimationFrame(() => {
            scrollElementWithinPanel(element);
        });
        return true;
    };
    // 1. Lấy queryClient instance
    const queryClient = useQueryClient();
    // Khi chuyển part, đặt lại highlightedQ về câu đầu của part mới (nếu đã load questions)
    useEffect(() => {
        const qs = testParts[activePartIndex]?.questions;
        if (qs && qs.length) {
            setHighlightedQ(qs[0].number ?? 1);
        } else {
            // Nếu chưa có questions, tạm set về 1 hoặc số câu hỏi bắt đầu của part đó
            setHighlightedQ(1);
        }
    }, [activePartIndex, testParts]);

    // State chung cho toàn bộ bài thi
    const [totalTime, setTotalTime] = useState(60 * 60); // Mặc định 60 phút, sẽ được cập nhật từ API
    const [timeLeft, setTimeLeft] = useState(totalTime);
    const [submitted, setSubmitted] = useState(false);
    // State để lưu câu trả lời cho tất cả các phần, key là part_number
    const [allAnswers, setAllAnswers] = useState<Record<number, Record<string, string | string[] | Record<string, string>>>>({});
    const [resultTestParts, setResultTestParts] = useState<TestPart[]>([]);
    const [openDialog, setOpenDialog] = useState(false);
    const [showResultDialog, setShowResultDialog] = useState(false);
    const [showExitConfirm, setShowExitConfirm] = useState(false);
    const hasSubmittedRef = useRef(false);

    useEffect(() => {
        if (openDialog || showResultDialog || showExitConfirm) {
            setShowNotesPanel(false);
        }
    }, [openDialog, showResultDialog, showExitConfirm]);

    const { toast } = useToast();
    const currentUserInfo = me();

    // Fetch danh sách các part của full test từ API
    const { data: fullTestData, isLoading, error } = useQuery<{ title: string, parts: TestPart[] }>({
        queryKey: ['full-reading-test', examId],
        queryFn: async () => {
            if (!examId) return { parts: [] };
            const { apiRequest } = await import("@/assets/lib/queryClient");
            return apiRequest("GET", api.getPartsOfFullTest(Number(examId)));
        },
        enabled: !!examId, // Chỉ chạy query khi có examId
    });

    // console.log("Full Test Data:", fullTestData);

    // Cập nhật state khi có dữ liệu từ API
    useEffect(() => {
        if (fullTestData?.parts && fullTestData.parts.length > 0) {
            const parts = fullTestData.parts;
            setTestParts(parts);
            const urlTime = typeof window !== 'undefined'
                ? new URLSearchParams(window.location.search).get('time')
                : null;
            const customMinutes = urlTime && !isNaN(Number(urlTime)) ? Number(urlTime) : null;
            const totalDuration = customMinutes && customMinutes > 0 ? customMinutes : 60;
            setTotalTime(totalDuration * 60);
            setTimeLeft(totalDuration * 60);

            const fetchAllPartsData = async () => {
                try {
                    const { apiRequest } = await import("@/assets/lib/queryClient");
                    const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');

                    const promises = parts.map(part =>
                        apiRequest("GET", `/api/section/${part.id}`, undefined, token)
                    );

                    const results = await Promise.all(promises);

                    const allReadingTestData = results.map((data): ReadingTest | null => {
                        if (!data || !data.id) return null;

                        let passage = data.passage;
                        if (typeof passage === 'string') {
                            try {
                                passage = JSON.parse(passage);
                            } catch {
                                passage = [passage];
                            }
                        }
                        return {
                            id: data.id,
                            title: data.title,
                            time: typeof data.time === "string" ? Number(data.time) : data.time,
                            passage,
                            groups: data.groups || [],
                            explanation: data.explanation || '',
                        };
                    }).filter((item): item is ReadingTest => item !== null);

                    setReadingTestData(allReadingTestData);

                    // Cập nhật testParts với danh sách câu hỏi đã fetch được
                    const updatedParts = parts.map((part, index) => {
                        const partData = allReadingTestData[index];
                        if (partData) {
                            const questions = partData.groups.flatMap(g => g.questions);
                            return { ...part, questions };
                        }
                        return part;
                    });
                    setTestParts(updatedParts);
                } catch (error) {
                    console.error("Failed to fetch part details:", error);
                    setReadingTestData([]); // Xử lý lỗi bằng cách đặt thành mảng rỗng
                }
            };

            fetchAllPartsData();
        }
    }, [fullTestData]);

    useEffect(() => {
        const savedColor = localStorage.getItem(annotationColorKey);
        if (savedColor) setAnnotationColor(savedColor);
    }, []);

    useEffect(() => {
        localStorage.setItem(annotationColorKey, annotationColor);
    }, [annotationColor]);

    useEffect(() => {
        setExplainActiveByPart((prev) => (prev.length === testParts.length ? prev : Array(testParts.length).fill(false)));
    }, [testParts.length]);

    // Tạo một danh sách phẳng chứa tất cả câu hỏi từ tất cả các part
    const allQuestionsAcrossParts = testParts.flatMap(part => part.questions || []);

    // Hàm xử lý điều hướng câu hỏi, có khả năng chuyển part
    const handleNavigationChange = (newQuestionNumber: number | string) => {
        // Tìm part chứa câu hỏi mới
        const targetPartIndex = testParts.findIndex(part =>
            part.questions?.some(q => q.number === Number(String(newQuestionNumber).split('-')[0]))
        );

        if (targetPartIndex !== -1 && targetPartIndex !== activePartIndex) {
            // Nếu câu hỏi mới thuộc một part khác, chuyển part
            setActivePartIndex(targetPartIndex);
        }
        // Luôn cập nhật câu hỏi được highlight
        pendingScrollTargetRef.current = newQuestionNumber;
        pendingScrollAttemptsRef.current = 0;
        setHighlightedQ(newQuestionNumber);
        window.setTimeout(() => {
            if (pendingScrollTargetRef.current === newQuestionNumber) {
                scrollQuestionIntoView(newQuestionNumber);
            }
        }, 0);
    };

    const toggleExplainForActivePart = () => {
        setExplainActiveByPart((prev) => {
            const next = [...prev];
            next[activePartIndex] = !next[activePartIndex];
            return next;
        });
        explainToggleHandlersRef.current[activePartIndex]?.();
    };

    useEffect(() => {
        if (pendingScrollTargetRef.current === null) return;

        let cancelled = false;
        let timer: number | undefined;

        const tryScroll = () => {
            if (cancelled || pendingScrollTargetRef.current === null) return;

            const target = pendingScrollTargetRef.current;
            if (scrollQuestionIntoView(target)) {
                pendingScrollTargetRef.current = null;
                pendingScrollAttemptsRef.current = 0;
                return;
            }

            if (pendingScrollAttemptsRef.current >= 12) {
                pendingScrollTargetRef.current = null;
                pendingScrollAttemptsRef.current = 0;
                return;
            }

            pendingScrollAttemptsRef.current += 1;
            timer = window.setTimeout(tryScroll, 40);
        };

        tryScroll();

        return () => {
          cancelled = true;
          if (timer !== undefined) window.clearTimeout(timer);
        };
    }, [activePartIndex, highlightedQ, readingTestData]);
    const handleAnswersChange = (partNumber: number, newAnswers: Record<string, string | string[] | Record<string, string>>) => {
        setAllAnswers(prev => ({
            ...prev,
            [partNumber]: newAnswers
        }));
    };

    const handleSubmit = async () => {
        if (hasSubmittedRef.current) return;
        hasSubmittedRef.current = true;
        // Tính điểm cho từng phần
        const updatedTestParts = testParts.map(part => {
            const answers = allAnswers[part.part_number] || {};
            // Tìm đúng dữ liệu câu hỏi cho part hiện tại bằng ID
            // Điều này an toàn hơn là dựa vào index
            const partData = readingTestData.find(data => data.id === part.id);
            const questions = partData ? partData.groups.flatMap(g => g.questions) : [];

            let score = 0;
            questions.forEach(q => {
                const key = q.number;
                if (q.type === 'MULTI') {
                    const correct = Array.isArray(q.answers) ? q.answers.map(a => a).sort() : [];
                    const userAns = Array.isArray(answers[key]) ? (answers[key] as string[]).map(a => a).sort() : [];
                    correct.forEach(opt => {
                        if (userAns.includes(opt)) score++;
                    });
                }
                else if (q.type === 'FILL_BLANKS') {
                    let userAns = answers[key];
                    if (typeof userAns === 'object' && userAns !== null && !Array.isArray(userAns)) {
                        userAns = Object.values(userAns)[0] ?? '';
                    } else if (Array.isArray(userAns)) {
                        userAns = userAns[0] ?? '';
                    }
                    if (typeof userAns === 'string') {
                        userAns = userAns.trim();
                    } else {
                        userAns = '';
                    }

                    const correctAnswers: string[] = Array.isArray(q.answers)
                        ? q.answers.map(a => (typeof a === "string" ? a.trim() : ""))
                        : [];

                    if (isFillBlankAnswerCorrect(userAns, correctAnswers)) score++;
                }
                else {
                    const correct = Array.isArray(q.answers) ? q.answers[0] : '';
                    const userAns = typeof answers[key] === 'string' ? (answers[key] as string).trim() : '';
                    if (userAns && userAns === correct) score++;
                }
            });

            const total = getQuestionsTotalWeight(questions);
            console.log(`Part ${part} Score: ${score}/${total}`)

            return { ...part, score: score, total: total };
        });

        setTestParts(updatedTestParts);
        setResultTestParts(updatedTestParts);
        setSubmitted(true);
        setOpenDialog(false);
        setShowResultDialog(true); // Hiển thị dialog kết quả

        // Logic gửi kết quả tổng hợp lên server
        const totalScore = updatedTestParts.reduce((sum, part) => sum + (part.score || 0), 0);
        const ieltsScore = calculateIELTSBand(totalScore, "Reading");

        try {
            const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
            await saveFullTestResultMutation.mutateAsync({
                fullTestId: Number(examId),
                score: ieltsScore,
                token,
            });
            queryClient.invalidateQueries({ queryKey: ['latest-full-test-result', Number(examId)] });

        } catch (e) {
            console.error("Failed to save full test result", e);
            toast({ title: "Error", description: "Could not save your test result.", variant: "destructive", duration: 3000 });
        }

    };


    if (isLoading) return <ExamLoading />;
    if (error) return <div className="p-8 text-center text-red-500">Error: {error.message}</div>;
    if (!submitted && !showResultDialog && testParts.length === 0) return <div className="p-8 text-center">No test parts available.</div>;

    const getPartProgress = (part: TestPart) => {
        const questions = part.questions || [];
        const total = questions.length > 0
            ? getQuestionsTotalWeight(questions)
            : (part.questions_count || 0);
        const answers = allAnswers[part.part_number] || {};

        if (questions.length === 0) {
            const answeredFallback = Object.keys(answers).length;
            return {
                answered: Math.min(answeredFallback, total || answeredFallback),
                total: total || answeredFallback,
            };
        }

        const answered = getQuestionsAnsweredWeight(questions, answers);

        return { answered, total };
    };

    return (
        <div
            className={cn("full-test-container bg-gray-50 h-screen overflow-hidden", (showNotesPanel || explainActiveByPart[activePartIndex]) && "full-test-container--notes-open")}
            style={
                {
                    '--annotation-color': annotationColor,
                    '--annotation-text-color': '#ffffff',
                } as React.CSSProperties
            }
        >
            {/* Header chung cho cả bài thi */}
            <nav className="top-menu-simple sticky top-0 z-20">
                <div className="menu-content">
                    <div className="left-section">
                        <div className="test-info">
                            {/* Lấy title từ part đầu tiên làm title chung */}
                            <h2>{fullTestData?.title || 'Full Test'}</h2>
                            <div className="user-info">
                                <span>Test taker ID: {currentUserInfo?.data?.firstName} {currentUserInfo?.data?.lastName}</span>
                                <Timer
                                    timeLeft={timeLeft}
                                    submitted={submitted}
                                    onTimeout={handleSubmit}
                                    setTimeLeft={setTimeLeft}
                                />
                            </div>
                        </div>
                    </div>
          <div className="mobile-toolbar-slot">
            <button
              type="button"
              className={cn("mobile-action-btn mobile-action-secondary", explainActiveByPart[activePartIndex] && "mobile-action-secondary-active")}
              onClick={toggleExplainForActivePart}
              disabled={!explainToggleHandlersRef.current[activePartIndex]}
            >
                            <FaRegQuestionCircle />
                            <span>Explanation</span>
                        </button>
                        <button
                          type="button"
                          className={cn("mobile-action-btn mobile-action-secondary", showNotesPanel && "mobile-action-secondary-active")}
                          onClick={() => setShowNotesPanel((value) => !value)}
                        >
                          <FaRegPenToSquare />
                          <span>Notes</span>
                        </button>
                        <Popover>
                            <PopoverTrigger asChild>
                                <button
                                    className="icon-btn mobile-menu-btn"
                                    type="button"
                                    aria-label="Open menu"
                                    title="Open menu"
                                >
                                    <FaEllipsisVertical />
                                </button>
                            </PopoverTrigger>
                            <PopoverContent align="end" sideOffset={8} className="mobile-toolbar-menu w-72 p-3">
                                <div className="space-y-3">
                                    <div className="mobile-menu-section-title">Edit</div>
                                    <div className="mobile-menu-card">
                                        <div className="mobile-menu-section-title">Annotation color</div>
                                        <div className="mt-2 mobile-color-grid">
                                            {[
                                                { label: 'Default', value: '#7D4A5A' },
                                                { label: 'Blue', value: '#1d4ed8' },
                                                { label: 'Green', value: '#0f766e' },
                                                { label: 'Orange', value: '#b45309' },
                                                { label: 'Purple', value: '#7c3aed' },
                                                { label: 'Slate', value: '#334155' },
                                            ].map((color) => {
                                                const isActive = annotationColor.toLowerCase() === color.value.toLowerCase();
                                                return (
                                                    <button
                                                        key={color.value}
                                                        type="button"
                                                        className={`mobile-color-item ${isActive ? 'is-active' : ''}`}
                                                        onClick={() => setAnnotationColor(color.value)}
                                                        aria-pressed={isActive}
                                                    >
                                                        <span
                                                            className="mobile-color-dot"
                                                            style={{ backgroundColor: color.value }}
                                                        />
                                                        <span>{color.label}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        className="mobile-menu-action"
                                        onClick={() => setIsOptionsOpen(true)}
                                    >
                                        <FaBars />
                                        <span>Settings</span>
                                    </button>
                                </div>
                            </PopoverContent>
                        </Popover>
                    </div>
          <div className="right-section">
            <ToolbarTooltipButton
              tooltip="See explanations"
              className={cn("icon-btn toolbar-secondary-btn", explainActiveByPart[activePartIndex] && "toolbar-secondary-btn-active")}
              type="button"
              aria-label="See explanations"
              onClick={toggleExplainForActivePart}
              disabled={!explainToggleHandlersRef.current[activePartIndex]}
            >
                            <FaRegQuestionCircle />
                            <span>See explanations</span>
                        </ToolbarTooltipButton>
                        <Popover>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <PopoverTrigger asChild>
                                <button
                                  className="icon-btn toolbar-utility-btn"
                                  type="button"
                                  aria-label="Edit annotation color"
                                >
                                  <FaPalette />
                                </button>
                              </PopoverTrigger>
                            </TooltipTrigger>
                            <TooltipContent side="bottom">Edit annotation color</TooltipContent>
                          </Tooltip>
                          <PopoverContent align="end" sideOffset={8} className="w-72 p-3" style={{ zIndex: 100010 }}>
                            <div className="space-y-3">
                              <div className="mobile-menu-section-title">Edit</div>
                              <div className="mobile-menu-card">
                                <div className="mobile-menu-section-title">Annotation color</div>
                                <div className="mt-2 mobile-color-grid">
                                  {[
                                    { label: 'Default', value: '#7D4A5A' },
                                    { label: 'Blue', value: '#1d4ed8' },
                                    { label: 'Green', value: '#0f766e' },
                                    { label: 'Orange', value: '#b45309' },
                                    { label: 'Purple', value: '#7c3aed' },
                                    { label: 'Slate', value: '#334155' },
                                  ].map((color) => {
                                    const isActive = annotationColor.toLowerCase() === color.value.toLowerCase();
                                    return (
                                      <button
                                        key={color.value}
                                        type="button"
                                        className={`mobile-color-item ${isActive ? 'is-active' : ''}`}
                                        onClick={() => setAnnotationColor(color.value)}
                                        aria-pressed={isActive}
                                      >
                                        <span
                                          className="mobile-color-dot"
                                          style={{ backgroundColor: color.value }}
                                        />
                                        <span>{color.label}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>
                          </PopoverContent>
                        </Popover>
                        <ToolbarTooltipButton
                          tooltip="Notes"
                          className={cn("icon-btn toolbar-secondary-btn toolbar-secondary-btn--icon-only", showNotesPanel && "toolbar-secondary-btn-active")}
                          type="button"
                          aria-label="Notes"
                          onClick={() => setShowNotesPanel((value) => !value)}
                        >
                          <FaRegPenToSquare style={{ fontSize: 19 }} />
                        </ToolbarTooltipButton>
                        <span className="toolbar-divider" aria-hidden="true" />
                        <ToolbarTooltipButton tooltip="Menu" className="icon-btn toolbar-utility-btn" onClick={() => setIsOptionsOpen(true)}>
                          <FaBars />
                        </ToolbarTooltipButton>
                    </div>
                </div>
            </nav>

            <div className="full-test-body p-0 md:p-0" style={{ paddingBottom: 'var(--exam-bottom-overlap, 0px)', boxSizing: 'border-box', display: 'flex', minHeight: 0, alignItems: 'stretch', position: 'relative' }}> {/* Add padding to avoid content being hidden by the fixed footer stack */}
                <div style={{ flex: '1 1 auto', minWidth: 0, display: 'flex', flexDirection: 'row', minHeight: 0, alignItems: 'stretch', height: '100%' }}>
                <div style={{ flex: '1 1 auto', minWidth: 0, display: 'flex', flexDirection: 'column', minHeight: 0, height: '100%' }}>
                {/* Tab Content */}
                {readingTestData.length > 0 && testParts.map((part, index) => (
                    <div
                        key={part.id}
                        ref={(el) => {
                            partContainerRefs.current[index] = el;
                        }}
                        // Sử dụng CSS để ẩn/hiện thay vì unmount component
                        style={{
                            display: activePartIndex === index ? 'flex' : 'none',
                            flexDirection: 'column',
                            flex: '1 1 auto',
                            minHeight: 0,
                    }}
                >
                        {/* Chỉ render BaseReadingTestPage khi có dữ liệu */}
                        {readingTestData[index] && (
                                <BaseReadingTestPage
                                    skill="Reading"
                                    part={`part${part.part_number}`}
                                    id={part.id}
                                    readingTestData={readingTestData[index]}
                                    notesKey={`full-reading-${part.id}-passage-notes`}
                                    notesSourceOrder={part.part_number}
                                    submitted={submitted}
                                    highlightedQ={highlightedQ}
                                    onHighlightedQChange={(q) => setHighlightedQ(q)}
                                    showNotesPanel={false}
                                    renderExplanationInSidebar
                                    onOpenNotesPanel={() => setShowNotesPanel(true)}
                                    onNotesApiChange={handleNotesApiChange}
                                    answers={allAnswers[part.part_number] || {}}
                                    onAnswersChange={(newAnswers) => handleAnswersChange(part.part_number, newAnswers)}
                                    idPrefix={`part${part.part_number}`}
                                    progressVariant="inline"
                                    onExplainToggleReady={(toggle) => {
                                        explainToggleHandlersRef.current[index] = toggle;
                                    }}
                                    renderFooter={(progressBar) => {
                                        setTimeout(() => setProgressBars(prev => ({
                                            ...prev,
                                        [index]: progressBar
                                    })), 0);
                                    return null;
                                }}
                            />
                        )}
                    </div>
                ))}
                </div>
                </div>
            </div>

            {(showNotesPanel || explainActiveByPart[activePartIndex]) && (
                <div
                    className="notes-panel-shell"
                    style={{
                      position: 'fixed',
                      top: 0,
                      right: 0,
                      bottom: 0,
                      height: 'auto',
                      flex: `0 0 ${notesPanelWidth}px`,
                      width: notesPanelWidth,
                      minWidth: 260,
                      maxWidth: 360,
                      display: 'flex',
                      zIndex: 100001,
                    }}
                >
                    {explainActiveByPart[activePartIndex] ? (
                    <ExplanationSidebar
                        content={readingTestData[activePartIndex]?.explanation || 'Không có lời giải cho phần này.'}
                        onClose={toggleExplainForActivePart}
                    />
                    ) : <NotesSidebar
                        title="Full Reading Notes"
                        notes={notesPanelItems}
                        activeNoteKey={activeNoteKey}
                        onClosePanel={() => setShowNotesPanel(false)}
                        onChangeNote={(noteKey, content) => {
                            const note = notesPanelItems.find((item) => item.noteKey === noteKey);
                            if (!note) return;
                            notesApiMap[note.sourceKey]?.updateNoteContent(note.id, content);
                        }}
                        onDeleteNote={(noteKey) => {
                            const note = notesPanelItems.find((item) => item.noteKey === noteKey);
                            if (!note) return;
                            notesApiMap[note.sourceKey]?.deleteNote(note.id);
                        }}
                        onActivateNote={(noteKey) => {
                            const note = notesPanelItems.find((item) => item.noteKey === noteKey);
                            if (!note) return;
                            const targetPartIndex = getPartIndexForNote(noteKey);
                            const activate = () => notesApiMap[note.sourceKey]?.activateNote(note.id);

                            if (targetPartIndex !== -1 && targetPartIndex !== activePartIndex) {
                                setActivePartIndex(targetPartIndex);
                                window.setTimeout(activate, 0);
                                return;
                            }

                            activate();
                        }}
                    />}
                </div>
            )}

            {/* Shared Footer */}
      {!showResultDialog && (
        <footer className="bottom-status full-reading-footer">
          <div className="full-reading-footer-parts">
            {testParts.map((part, index) => {
              const { answered, total } = getPartProgress(part);
              const isActive = activePartIndex === index;
              const isComplete = total > 0 && answered === total;
              return (
                <button
                  key={part.id}
                  onClick={() => setActivePartIndex(index)}
                  className={`full-reading-part-slot ${isActive ? 'active' : ''} ${isComplete ? 'complete' : 'incomplete'}`}
                >
                  {isActive ? (
                    <>
                      <span className="part-title">
                        {isComplete && <FaCheck className="part-done-icon" />}
                        Part {part.part_number}
                      </span>
                      <div className="part-progress" style={{ flex: '0 0 auto', minWidth: 0 }}>
                        {progressBars[index]}
                      </div>
                    </>
                  ) : (
                    <>
                      <span className="part-title">
                        {isComplete && <FaCheck className="part-done-icon" />}
                        Part {part.part_number}
                      </span>
                      <span className="part-count">{answered} of {total}</span>
                    </>
                  )}
                </button>
              );
            })}
          </div>

          <div className="full-reading-footer-actions">
            <QuestionNavButtons
              current={highlightedQ}
              questions={allQuestionsAcrossParts}
              onChange={handleNavigationChange}
            />
          </div>
        </footer>
      )}
            {!showResultDialog && (
              <ExamSystemFooter
                  onExit={() => setShowExitConfirm(true)}
                  rightAction={
                      submitted ? (
                          <button
                              onClick={() => setShowResultDialog(true)}
                              className="exam-system-footer__submit"
                              title="View Result"
                              type="button"
                              aria-label="View result"
                          >
                              <FaAward />
                              <span>Result</span>
                          </button>
                      ) : (
                          <button
                              type="button"
                              className="exam-system-footer__submit"
                              onClick={() => setOpenDialog(true)}
                              aria-label="Submit test"
                          >
                              <FaClipboardCheck />
                              <span>Submit</span>
                          </button>
                      )
                  }
              />
            )}

            <ConfirmDialog
                open={openDialog}
                onConfirm={handleSubmit}
                onCancel={() => setOpenDialog(false)}
                message="Are you sure you want to submit the entire test?"
            />
            <ConfirmDialog
                open={showExitConfirm}
                title="Exit test?"
                message="If you exit now, your current full reading test progress will be lost. Do you really want to leave this test?"
                confirmText="Exit"
                cancelText="Continue"
                onConfirm={() => {
                    setShowExitConfirm(false);
                    window.history.back();
                }}
                onCancel={() => setShowExitConfirm(false)}
            />
            <OptionsModal
                isOpen={isOptionsOpen}
                onClose={() => setIsOptionsOpen(false)}
            />

            {/* Sử dụng component TestResultDialog mới */}
            <TestResultDialog
                open={showResultDialog}
                onOpenChange={setShowResultDialog}
                testParts={resultTestParts.length > 0 ? resultTestParts : testParts}
            />
        </div>
    );
};

export default FullReadingTestPage;
