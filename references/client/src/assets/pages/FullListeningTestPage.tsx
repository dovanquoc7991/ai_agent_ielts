import React, { useState, useEffect, useRef, useMemo } from 'react';
import '../css/testLayout.css';
import { useRoute } from 'wouter';
import BaseListeningTestPage, { ListeningTest } from './BaseListeningTestPage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSaveFullTestResult } from '../hooks/use-user';
import { useToast } from '../hooks/use-toast';
import ConfirmDialog from '../components/ConfirmDialog';
import { me } from '../hooks/use-user';
import { FaCheck, FaClipboardCheck, FaAward, FaHome, FaBars, FaPlay, FaRegQuestionCircle, FaPalette } from 'react-icons/fa';
import { FaEllipsisVertical, FaRegPenToSquare } from 'react-icons/fa6';
import OptionsModal from '../components/OptionsModal';
import { api } from '../lib/api';
import QuestionNavButtons from '../components/QuestionNavButtons';
import TestResultDialog from '../components/TestResultDialog';
import { calculateIELTSBand } from '../utils/helpers';
import { getQuestionsAnsweredWeight, getQuestionsTotalWeight, isFillBlankAnswerCorrect } from '../lib/utils';
import ExamLoading from '../components/ExamLoading';
import ExamSystemFooter from '../components/ExamSystemFooter';
import AudioPlayer from '../components/AudioPlayer';
import Timer from '../components/Timer';
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '../components/ui/tooltip';
import ToolbarTooltipButton from '../components/ToolbarTooltipButton';
import { cn } from '../lib/utils';
import NotesSidebar from '../components/NotesSidebar';
import ExplanationSidebar from '../components/ExplanationSidebar';
import type { NotesSidebarItem } from '../components/NotesSidebar';
import type { Note } from '../../types';

interface TestPart {
  id: string;
  exam_id: number;
  title: string;
  time: number;
  part_number: number;
  questions_count: number;
  questions?: any[];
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
    };
  }

  const matchingPart = startQuestion
    ? parts.find((part) => part.questions?.some((question) => question.number === startQuestion))
    : undefined;

  if (matchingPart) {
    return {
      partLabel: `Part ${matchingPart.part_number}`,
      partOrder: matchingPart.part_number,
    };
  }

  const fallbackPartOrder = sourceOrder && sourceOrder > 0 ? sourceOrder : 0;
  return {
    partLabel: fallbackPartOrder > 0 ? `Part ${fallbackPartOrder}` : "Part",
    partOrder: fallbackPartOrder,
  };
};

const ANNOTATION_COLOR_KEY = 'full-listening-annotation-color';
const ANNOTATION_DEFAULT_COLOR = '#7D4A5A';
const ANNOTATION_COLORS = [
  { label: 'Default', value: '#7D4A5A' },
  { label: 'Blue', value: '#1d4ed8' },
  { label: 'Green', value: '#0f766e' },
  { label: 'Orange', value: '#b45309' },
  { label: 'Purple', value: '#7c3aed' },
  { label: 'Slate', value: '#334155' },
];

const FullListeningTestPage: React.FC = () => {
  const [, params] = useRoute("/practice/Listening/full-test/:id");
  const examId = params?.id;

  const [testParts, setTestParts] = useState<TestPart[]>([]);
  const [isOptionsOpen, setIsOptionsOpen] = useState(false);
  const [progressBars, setProgressBars] = useState<Record<number, React.ReactNode>>({});
  const [activePartIndex, setActivePartIndex] = useState(0);
  const [highlightedQ, setHighlightedQ] = useState<number | string | null>(1);
  const [listeningTestData, setListeningTestData] = useState<ListeningTest[]>([]);
  const [annotationColor, setAnnotationColor] = useState(ANNOTATION_DEFAULT_COLOR);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [replayActiveByPart, setReplayActiveByPart] = useState<boolean[]>([]);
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
  const partContainerRefs = React.useRef<(HTMLDivElement | null)[]>([]);
  const pendingScrollTargetRef = React.useRef<number | string | null>(null);
  const pendingScrollAttemptsRef = React.useRef(0);
  const explainToggleHandlersRef = React.useRef<Array<(() => void) | null>>([]);
  const replayToggleHandlersRef = React.useRef<Array<(() => void) | null>>([]);
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const savedColor = localStorage.getItem(ANNOTATION_COLOR_KEY);
    if (savedColor) {
      setAnnotationColor(savedColor);
    }
  }, []);

  useEffect(() => {
    setReplayActiveByPart((prev) => (prev.length === testParts.length ? prev : Array(testParts.length).fill(false)));
    setExplainActiveByPart((prev) => (prev.length === testParts.length ? prev : Array(testParts.length).fill(false)));
  }, [testParts.length]);

  const toggleReplayForActivePart = () => {
    setReplayActiveByPart((prev) => {
      const next = [...prev];
      next[activePartIndex] = !next[activePartIndex];
      if (next[activePartIndex]) {
        setExplainActiveByPart((current) => {
          const updated = [...current];
          updated[activePartIndex] = false;
          return updated;
        });
      }
      return next;
    });
    replayToggleHandlersRef.current[activePartIndex]?.();
  };

  const toggleExplainForActivePart = () => {
    setExplainActiveByPart((prev) => {
      const next = [...prev];
      next[activePartIndex] = !next[activePartIndex];
      if (next[activePartIndex]) {
        setReplayActiveByPart((current) => {
          const updated = [...current];
          updated[activePartIndex] = false;
          return updated;
        });
      }
      return next;
    });
    explainToggleHandlersRef.current[activePartIndex]?.();
  };

  useEffect(() => {
    localStorage.setItem(ANNOTATION_COLOR_KEY, annotationColor);
  }, [annotationColor]);

  useEffect(() => {
    const handleNotesChange = (event: Event) => {
      const detail = (event as CustomEvent<{
        sourceKey: string;
        sourceLabel?: string;
        sourceOrder?: number;
        notes: Note[];
        activeNoteId: string | null;
        updateNoteContent: (noteId: string, content: string) => void;
        deleteNote: (noteId: string) => void;
        activateNote: (noteId: string) => void;
      }>).detail;

      if (!detail) return;

      setNotesApiMap((prev) => ({
        ...prev,
        [detail.sourceKey]: {
          notes: detail.notes,
          activeNoteId: detail.activeNoteId,
          sourceLabel: detail.sourceLabel,
          sourceOrder: detail.sourceOrder,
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

    const handleNotesOpen = () => setShowNotesPanel(true);

    window.addEventListener("reading-notes-change", handleNotesChange as EventListener);
    window.addEventListener("reading-notes-open", handleNotesOpen as EventListener);
    return () => {
      window.removeEventListener("reading-notes-change", handleNotesChange as EventListener);
      window.removeEventListener("reading-notes-open", handleNotesOpen as EventListener);
    };
  }, []);

  const notesPanelItems = useMemo<NotesSidebarItem[]>(() => {
    return Object.entries(notesApiMap)
      .flatMap(([sourceKey, api]) => {
        const partMeta = getPartMetaFromSource(api.sourceLabel, api.sourceOrder, testParts);

        return api.notes.map((note) => ({
          ...note,
          sourceKey,
          noteKey: `${sourceKey}:${note.id}`,
          sourceLabel: api.sourceLabel,
          sourceOrder: api.sourceOrder ?? 0,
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

  const getPartIndexForNote = (noteKey: string) => {
    const note = notesPanelItems.find((item) => item.noteKey === noteKey);
    if (!note) return -1;

    const byPartNumber = testParts.findIndex((part) => part.part_number === (note.partOrder ?? 0));
    if (byPartNumber !== -1) return byPartNumber;

    return testParts.findIndex((part) => note.sourceKey.includes(part.id));
  };

  useEffect(() => {
    const qs = testParts[activePartIndex]?.questions;
    if (qs && qs.length) setHighlightedQ(qs[0].number ?? 1);
    else setHighlightedQ(1);
  }, [activePartIndex, testParts]);

  const scrollQuestionIntoView = (targetQuestionNumber: number | string) => {
    const questionNumber = String(targetQuestionNumber).split('-')[0];
    const targetPartIndex = testParts.findIndex(part =>
      part.questions?.some(q => q.number === Number(questionNumber))
    );
    const partContainer = partContainerRefs.current[targetPartIndex !== -1 ? targetPartIndex : activePartIndex];
    const element = partContainer?.querySelector(`[data-question-number="${questionNumber}"]`) as HTMLElement | null
      ?? document.querySelector(`[data-question-number="${questionNumber}"]`) as HTMLElement | null;

    if (!element) return false;

    requestAnimationFrame(() => {
      element.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    return true;
  };

  const [totalTime, setTotalTime] = useState(60 * 60);
  const [timeLeft, setTimeLeft] = useState(totalTime);
  const [submitted, setSubmitted] = useState(false);
  const [allAnswers, setAllAnswers] = useState<Record<number, Record<string, string | string[] | Record<string, string>>>>({});
  const [resultTestParts, setResultTestParts] = useState<TestPart[]>([]);
  const [openDialog, setOpenDialog] = useState(false);
  const [showResultDialog, setShowResultDialog] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const hasSubmittedRef = React.useRef(false);

  const { toast } = useToast();
  const currentUserInfo = me();
  const saveFullTestResultMutation = useSaveFullTestResult();

  // 1. Lấy queryClient instance
  const queryClient = useQueryClient();

  const { data: fullTestData, isLoading, error } = useQuery<{ title: string, parts: TestPart[] }>({
    queryKey: ['full-listening-test', examId],
    queryFn: async () => {
      if (!examId) return { parts: [] };
      const { apiRequest } = await import("@/assets/lib/queryClient");
      return apiRequest("GET", api.getPartsOfFullTest(Number(examId)));
    },
    enabled: !!examId,
  });

  useEffect(() => {
    if (fullTestData?.parts && fullTestData.parts.length > 0) {
      const parts = fullTestData.parts;
      setTestParts(parts);
      const urlTime = typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('time')
        : null;
      const customMinutes = urlTime && !isNaN(Number(urlTime)) ? Number(urlTime) : null;
      const totalDuration = customMinutes && customMinutes > 0 ? customMinutes : 40;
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
          const allListeningTestData = results.map((data): ListeningTest | null => {
            if (!data || !data.id) return null;
            let passage = data.passage;
            if (typeof passage === 'string') {
              try { passage = JSON.parse(passage); } catch { passage = [passage]; }
            }
            return {
              id: data.id,
              title: data.title,
              time: typeof data.time === "string" ? Number(data.time) : data.time,
              passage,
              groups: data.groups || [],
              audio_url: data.audio_url || '',
              explanation: data.explanation || '',
            };
          }).filter((item): item is ListeningTest => item !== null);
          setListeningTestData(allListeningTestData);
          const updatedParts = parts.map((part, index) => {
            const partData = allListeningTestData[index];
            if (partData) {
              const questions = partData.groups.flatMap(g => g.questions);
              return { ...part, questions };
            }
            return part;
          });
          setTestParts(updatedParts);
        } catch (error) {
          setListeningTestData([]);
        }
      };
      fetchAllPartsData();
    }
  }, [fullTestData]);

  const allQuestionsAcrossParts = testParts.flatMap(part => part.questions || []);
  const activeListeningPart = listeningTestData[activePartIndex];

  const handleNavigationChange = (newQuestionNumber: number | string) => {
    const targetPartIndex = testParts.findIndex(part =>
      part.questions?.some(q => q.number === Number(String(newQuestionNumber).split('-')[0]))
    );
    if (targetPartIndex !== -1 && targetPartIndex !== activePartIndex) setActivePartIndex(targetPartIndex);
    pendingScrollTargetRef.current = newQuestionNumber;
    pendingScrollAttemptsRef.current = 0;
    setHighlightedQ(newQuestionNumber);
    window.setTimeout(() => {
      if (pendingScrollTargetRef.current === newQuestionNumber) {
        scrollQuestionIntoView(newQuestionNumber);
      }
    }, 0);
  };

  const isBlockingDialogOpen = openDialog || showResultDialog || showExitConfirm;

  useEffect(() => {
    if (isBlockingDialogOpen) {
      setShowNotesPanel(false);
    }
  }, [isBlockingDialogOpen]);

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
  }, [activePartIndex, highlightedQ, listeningTestData]);
  const handleAnswersChange = (partNumber: number, newAnswers: Record<string, string | string[] | Record<string, string>>) => {
    setAllAnswers(prev => ({
      ...prev,
      [partNumber]: newAnswers
    }));
  };

  const handleSubmit = async () => {
    if (hasSubmittedRef.current) return;
    hasSubmittedRef.current = true;

    const updatedTestParts = testParts.map(part => {
      const answers = allAnswers[part.part_number] || {};
      const partData = listeningTestData.find(data => data.id === part.id);
      const questions = partData ? partData.groups.flatMap(g => g.questions) : [];
      let score = 0;
      questions.forEach(q => {
        const key = q.number;
        if (q.type === 'MULTI') {
          const correct = Array.isArray(q.answers) ? q.answers.map(a => a).sort() : [];
          const userAns = Array.isArray(answers[key]) ? (answers[key] as string[]).map(a => a).sort() : [];
          correct.forEach(opt => { if (userAns.includes(opt)) score++; });
        }
        else if (q.type === 'FILL_BLANKS') {
          let userAns = answers[key];
          if (typeof userAns === 'object' && userAns !== null && !Array.isArray(userAns)) userAns = Object.values(userAns)[0] ?? '';
          else if (Array.isArray(userAns)) userAns = userAns[0] ?? '';
          if (typeof userAns === 'string') userAns = userAns.trim();
          else userAns = '';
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
      return { ...part, score: score, total: total };
    });
    setTestParts(updatedTestParts);
    setResultTestParts(updatedTestParts);
    setSubmitted(true);
    setOpenDialog(false);
    setShowResultDialog(true);

    const totalScore = updatedTestParts.reduce((sum, part) => sum + (part.score || 0), 0);
    const ieltsScore = calculateIELTSBand(totalScore, "Listening");

    try {
      const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
      await saveFullTestResultMutation.mutateAsync({
        fullTestId: Number(examId),
        score: ieltsScore,
        token,
      });

      // 2. Vô hiệu hóa query để cập nhật kết quả trên trang danh sách
      // Key này phải khớp với key trong hook `useLatestFullTestResult`
      queryClient.invalidateQueries({ queryKey: ['latest-full-test-result', Number(examId)] });

      // toast({
      //     title: "Success",
      //     description: "Your full test result has been saved.",
      // });
    } catch (e) {
      console.error("Failed to save full test result", e);
      toast({ title: "Error", description: "Could not save your test result.", variant: "destructive", duration: 3000 });
    }
  };

  if (isLoading) return <ExamLoading />;

  if (error) return <div className="p-8 text-center text-red-500">Error: {error.message}</div>;
  if (testParts.length === 0) return <div className="p-8 text-center">No test parts available.</div>;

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

    const answered = getQuestionsAnsweredWeight(questions, answers as Record<string, unknown>);

    return { answered, total };
  };

  return (
    <div
      className={cn(`full-test-container listening-full-test bg-gray-50 h-screen overflow-hidden ${isBlockingDialogOpen ? 'is-dialog-open' : ''}`, (showNotesPanel || explainActiveByPart[activePartIndex] || replayActiveByPart[activePartIndex]) && "full-test-container--notes-open")}
      style={
        {
          '--annotation-color': annotationColor,
          '--annotation-text-color': '#ffffff',
        } as React.CSSProperties
      }
    >
      <nav className="top-menu-simple sticky top-0 z-20">
        <div className="menu-content">
          <div className="left-section">
            <div className="test-info">
              <h2>{fullTestData?.title || 'Full Listening Test'}</h2>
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
          {activeListeningPart?.audio_url && (
            <div className="header-audio-slot">
              <AudioPlayer
                ref={audioRef}
                key={activeListeningPart.id}
                audioSrc={activeListeningPart.audio_url}
                autoPlay={activePartIndex === 0}
                onTimeUpdate={setAudioCurrentTime}
              />
            </div>
          )}
          <div className="mobile-toolbar-slot">
            <button
              type="button"
              className={cn("mobile-action-btn mobile-action-primary", replayActiveByPart[activePartIndex] && "mobile-action-primary-active")}
              onClick={toggleReplayForActivePart}
              disabled={!replayToggleHandlersRef.current[activePartIndex]}
            >
              <FaPlay />
              <span>Replay</span>
            </button>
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
                      {ANNOTATION_COLORS.map((color) => {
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
              tooltip="Replay sentence"
              className={cn("icon-btn toolbar-primary-btn", replayActiveByPart[activePartIndex] && "toolbar-primary-btn-active")}
              type="button"
              aria-label="Replay sentence"
              onClick={toggleReplayForActivePart}
              disabled={!replayToggleHandlersRef.current[activePartIndex]}
            >
              <FaPlay />
              <span>Replay sentence</span>
            </ToolbarTooltipButton>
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
                      {ANNOTATION_COLORS.map((color) => {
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
      <div className="full-test-body p-0 md:p-0" style={{ paddingBottom: 'var(--exam-bottom-overlap, 0px)', boxSizing: 'border-box', display: 'flex', minHeight: 0, alignItems: 'stretch', position: 'relative' }}>
        <div style={{ flex: '1 1 auto', minWidth: 0, display: 'flex', flexDirection: 'row', minHeight: 0, alignItems: 'stretch', height: '100%' }}>
          <div style={{ flex: '1 1 auto', minWidth: 0, display: 'flex', flexDirection: 'column', minHeight: 0, height: '100%' }}>
        {listeningTestData.length > 0 && testParts.map((part, index) => (
          <div
            key={part.id}
            ref={(el) => {
              partContainerRefs.current[index] = el;
            }}
            style={{
              display: activePartIndex === index ? 'flex' : 'none',
              flexDirection: 'column',
              flex: '1 1 auto',
              minHeight: 0,
            }}
          >
            {listeningTestData[index] && (
              <BaseListeningTestPage
                skill="Listening"
                part={`part${part.part_number}`}
                id={part.id}
                listeningTestData={listeningTestData[index]}
                showAudio={false}
                audioRef={audioRef}
                currentTime={audioCurrentTime}
                submitted={submitted}
                highlightedQ={highlightedQ}
                onHighlightedQChange={(q) => setHighlightedQ(q)}
                answers={allAnswers[part.part_number] || {}}
                onAnswersChange={(newAnswers) => handleAnswersChange(part.part_number, newAnswers)}
                idPrefix={`part${part.part_number}`}
                progressVariant="inline"
                onExplainToggleReady={(toggle) => {
                  explainToggleHandlersRef.current[index] = toggle;
                }}
                renderExplanationInSidebar
                renderReplayInSidebar
                onReplayToggleReady={(toggle) => {
                  replayToggleHandlersRef.current[index] = toggle;
                }}
                onReplayClose={() => {
                  setReplayActiveByPart((prev) =>
                    prev.map((active, partIndex) => partIndex === index ? false : active)
                  );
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
            content={listeningTestData[activePartIndex]?.explanation || 'Không có lời giải cho phần này.'}
            onClose={toggleExplainForActivePart}
          />
          ) : <NotesSidebar
            title="Full Listening Notes"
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
                type="button"
                className="exam-system-footer__submit"
                onClick={() => setShowResultDialog(true)}
                aria-label="View result"
                title="View Result"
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
        message="If you exit now, your current full listening test progress will be lost. Do you really want to leave this test?"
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
      <TestResultDialog
        open={showResultDialog}
        onOpenChange={setShowResultDialog}
        testParts={resultTestParts.length > 0 ? resultTestParts : testParts}
        testType='Listening'
      />
    </div>
  );
};

export default FullListeningTestPage;
