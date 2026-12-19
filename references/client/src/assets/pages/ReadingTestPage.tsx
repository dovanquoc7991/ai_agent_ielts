import React, { useEffect, useMemo, useRef, useState } from 'react';
import '../css/testLayout.css';
import QuestionNavButtons from '../components/QuestionNavButtons';
import ConfirmDialog from '../components/ConfirmDialog';
import PassagePanel from '../components/PassagePanel';
import QuestionList from '../components/QuestionList';
import ProgressBar from '../components/ProgressBar';
import Timer from '../components/Timer';
import ExamSystemFooter from '../components/ExamSystemFooter';
import ResultTable from '../components/ResultTable';
import { FaArrowsAltH, FaBars, FaBell, FaClipboardCheck, FaHome, FaRegQuestionCircle, FaPalette, FaTimes } from 'react-icons/fa';
import { FaRegPenToSquare } from 'react-icons/fa6';
import { FaEllipsisVertical } from 'react-icons/fa6';
import { me, useSaveResult } from '../hooks/use-user';
import OptionsModal from '../components/OptionsModal';
import ExplanationModal from '../components/ExplanationModal';
import ExplanationSidebar from '../components/ExplanationSidebar';
import SinglePartResultDialog from '../components/SinglePartResultDialog';
import NotesSidebar from '../components/NotesSidebar';
import { capitalizeFirstLetter, separateLettersAndNumbers, capitalizeEachWord, getMultiRange, QuestionType } from '../utils/helpers';
import ExamLoading from '../components/ExamLoading';
import { cn, isFillBlankAnswerCorrect } from '../lib/utils';
import { useResultHistory } from '../lib/useResultHistory';
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '../components/ui/tooltip';
import ToolbarTooltipButton from '../components/ToolbarTooltipButton';
import type { Note } from '../../types';
import type { NotesSidebarItem } from '../components/NotesSidebar';

export interface Question {
  number: number;
  question: string;
  answers?: string[];
  options?: string[];
  type?: QuestionType; // Thêm type vào Question
}

export interface MatchTableColumn {
  key: string;
  label: string;
}

export interface Group {
  paragraph?: string;
  imgContent?: string;
  choices?: string[];
  type: QuestionType;
  instruction: string;
  questions: Question[];
  answers?: Record<string, string>; // Đáp án cho MATCH_TABLE
}

export interface ReadingTest {
  id: string;
  title: string;
  time: number;
  passage: string[];
  groups: Group[];
  explanation?: string;
}

export interface ReadingTestPageProps {
  skill: string;
  part: string;
  id: string;
  previewData?: ReadingTest;
  previewMode?: boolean;
  onPreviewClose?: () => void;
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



const ReadingTestPage: React.FC<ReadingTestPageProps> = ({ skill, part, id, previewData, previewMode = false, onPreviewClose }) => {
  const isReviewMode =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('review') === '1';
  const [isOptionsOpen, setIsOptionsOpen] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number>(16 * 60);
  const saveResultMutation = useSaveResult();
  const [answers, setAnswers] = useState<Record<string, string | string[] | Record<string, string>>>({});
  const [submitted, setSubmitted] = useState(isReviewMode);
  const [score, setScore] = useState(0);
  const [leftWidth, setLeftWidth] = useState<number>(() => {
    if (typeof window !== "undefined") {
      return Math.floor(window.innerWidth / 2);
    }
    return 300;
  });
  const [isResizing, setIsResizing] = useState(false);
  const [testData, setTestData] = useState<ReadingTest | null>(previewData ?? null);
  const shouldScrollToHighlightedQRef = useRef(false);
  const [shouldScrollMatchingHeaderBlank, setShouldScrollMatchingHeaderBlank] = useState(false);

  const [highlightedQ, setHighlightedQ] = useState<number | string | null>(1);
  const [showResultDialog, setShowResultDialog] = useState(false);
  const questionRefs = useRef<{ [key: string]: HTMLDivElement | null }>({});
  const updateHighlightedQ = (q: number | string, shouldScroll = false) => {
    shouldScrollToHighlightedQRef.current = shouldScroll;
    setShouldScrollMatchingHeaderBlank(shouldScroll);
    setHighlightedQ(q);
  };
  const scrollElementWithinPanel = (target: HTMLElement) => {
    const scrollContainer = target.closest('.left-panel, .right-panel') as HTMLElement | null;
    if (!scrollContainer) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    const containerRect = scrollContainer.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const nextTop = scrollContainer.scrollTop + (targetRect.top - containerRect.top) - 16;

    scrollContainer.scrollTo({
      top: Math.max(0, nextTop),
      behavior: 'smooth',
    });
  };
  const scrollMatchingHeaderBlankIntoView = (q: number | string) => {
    const questionNumber = Number(String(q).split('-')[0]);
    if (!testData?.groups.some(group =>
      group.type === 'MATCHING_HEADER' &&
      group.questions.some(question => question.number === questionNumber)
    )) {
      return;
    }

    requestAnimationFrame(() => {
      const target = document.querySelector(
        `#left-panel [data-question-number="${questionNumber}"]`
      ) as HTMLElement | null;

      if (target) scrollElementWithinPanel(target);
    });
  };
  const navigateToHighlightedQ = (q: number | string) => {
    const questionNumber = Number(String(q).split('-')[0]);
    const isMatchingHeader = !!testData?.groups.some(group =>
      group.type === 'MATCHING_HEADER' &&
      group.questions.some(question => question.number === questionNumber)
    );

    if (isMatchingHeader) {
      shouldScrollToHighlightedQRef.current = false;
      setShouldScrollMatchingHeaderBlank(true);
      setHighlightedQ(q);
      scrollMatchingHeaderBlankIntoView(q);
      return;
    }

    updateHighlightedQ(q, true);
  };

  const [openDialog, setOpenDialog] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [annotationColor, setAnnotationColor] = useState('#7D4A5A');
  const annotationColorKey = 'reading-annotation-color';
  const [showNotesPanel, setShowNotesPanel] = useState(false);
  useEffect(() => {
    if (showNotesPanel) window.dispatchEvent(new CustomEvent("reading-notes-open"));
  }, [showNotesPanel]);
  useEffect(() => {
    const closeNotesWhenExplanationOpens = () => setShowNotesPanel(false);
    window.addEventListener("reading-explanation-open", closeNotesWhenExplanationOpens);
    const closeExplanationWhenNotesOpen = () => setShowExplanation(false);
    window.addEventListener("reading-notes-open", closeExplanationWhenNotesOpen);
    return () => {
      window.removeEventListener("reading-explanation-open", closeNotesWhenExplanationOpens);
      window.removeEventListener("reading-notes-open", closeExplanationWhenNotesOpen);
    };
  }, []);
  const [notesApiMap, setNotesApiMap] = useState<Record<string, NotesApiEntry>>({});
  const [activeNoteKey, setActiveNoteKey] = useState<string | null>(null);
  const notesPanelWidth = 300;

  // Lấy tất cả câu hỏi từ các group
  const allQuestions = testData?.groups.flatMap(g => g.questions) || [];

  // --- NEW: Logic for Matching Header ---
  const matchingHeaderGroup = testData?.groups.find(g => g.type === 'MATCHING_HEADER');
  const usedMatchingHeaders = matchingHeaderGroup
    ? Object.values(answers).filter(ans => typeof ans === 'string' && matchingHeaderGroup.choices?.includes(ans))
    : [];
  const availableMatchingHeaders = matchingHeaderGroup?.choices?.filter(c => !usedMatchingHeaders.includes(c));
  const handleMatchingHeaderChange = (blankNum: string, value: string | null) => {
    setAnswers(prev => {
      if (value === null) {
        const newAnswers = { ...prev };
        delete newAnswers[blankNum];
        return newAnswers;
      }
      return { ...prev, [blankNum]: value };
    });
  };
  // --- END NEW ---

  const currentUserInfo = me();
  const { data: resultHistory, isLoading: isResultHistoryLoading } = useResultHistory(Number(id), { enabled: isReviewMode });
  const attempts = resultHistory ?? [];
  const [selectedAttemptId, setSelectedAttemptId] = useState<number | null>(null);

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
        return api.notes.map((note) => ({
          ...note,
          sourceKey,
          noteKey: `${sourceKey}:${note.id}`,
          sourceLabel: api.sourceLabel,
          sourceOrder: api.sourceOrder ?? 0,
        }));
      })
      .sort((a, b) => {
        const orderDiff = (a.sourceOrder ?? 0) - (b.sourceOrder ?? 0);
        if (orderDiff !== 0) return orderDiff;
        return a.noteKey.localeCompare(b.noteKey);
      });
  }, [notesApiMap]);

  useEffect(() => {
    if (!isReviewMode) return;
    if (!attempts.length) return;

    const params = new URLSearchParams(window.location.search);
    const attemptParam = params.get('attempt');
    const initialAttemptId = attemptParam ? Number(attemptParam) : attempts[0].id;
    const initialAttempt = attempts.find(a => a.id === initialAttemptId) ?? attempts[0];

    setSelectedAttemptId(initialAttempt.id);
    setAnswers((initialAttempt.answers ?? {}) as any);
    setScore(Number(initialAttempt.correctCount ?? 0));
    setSubmitted(true);
  }, [isReviewMode, attempts]);

  useEffect(() => {
    if (!isReviewMode) return;
    if (!selectedAttemptId) return;

    const selectedAttempt = attempts.find(a => a.id === selectedAttemptId);
    if (!selectedAttempt) return;

    setAnswers((selectedAttempt.answers ?? {}) as any);
    setScore(Number(selectedAttempt.correctCount ?? 0));
    setSubmitted(true);
  }, [isReviewMode, selectedAttemptId, attempts]);

  const [showExplanation, setShowExplanation] = useState(false);
  const [explanationContent, setExplanationContent] = useState('');
  const [loadingExplanation, setLoadingExplanation] = useState(false);

    const handleSubmit = async () => {
    if (previewMode) return;
    let sc = 0;
    // console.log("Before loop");
    // console.log("allQuestions:", allQuestions);
    allQuestions.forEach(q => {
      // console.log("Inside loop");
      const key = q.number;
      if (q.type === 'MULTI') {
        const correct = Array.isArray(q.answers) ? q.answers.map(a => a).sort() : [];
        const userAns = Array.isArray(answers[key]) ? (answers[key] as string[]).map(a => a).sort() : [];
        correct.forEach(opt => {
          if (userAns.includes(opt)) sc++;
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

        if (isFillBlankAnswerCorrect(userAns, correctAnswers)) sc++;
      }
      else {
        const correct = Array.isArray(q.answers) ? q.answers[0] : '';
        const userAns = typeof answers[key] === 'string' ? (answers[key] as string).trim() : '';
        if (userAns && userAns === correct) sc++;
      }
    });
    // console.log("After loop");
    // console.log("sc:", sc)
    setScore(sc);
    setSubmitted(true);
    setShowResultDialog(true);

    // Gửi kết quả lên server
    try {
      const totalQuestions = allQuestions.reduce((sum, q) => {
        if (q.type === 'MULTI' && Array.isArray(q.answers)) {
          return sum + q.answers.length;
        }
        return sum + 1;
      }, 0);
      const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
      saveResultMutation.mutate({
        sectionID: Number(testData?.id),
        correctCount: sc,
        total: totalQuestions,
        answers,
        token,
      });
    } catch (e) {
      // Xử lý lỗi nếu cần
      console.error("Lưu kết quả thất bại", e);
    }
  };


  useEffect(() => {
    if (previewData) {
      setTestData(previewData);
      setHighlightedQ(previewData.groups[0]?.questions[0]?.number || 1);
      return;
    }

    const fetchData = async () => {
      try {
        // Lấy token từ session/local storage nếu cần
        const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
        // Sử dụng apiRequest từ queryClient
        const { apiRequest } = await import("@/assets/lib/queryClient");
        const data = await apiRequest("GET", `/api/section/${id}`, undefined, token);
        if (data && data.id) {
          // Parse passage nếu là string
          let passage = data.passage;
          if (typeof passage === 'string') {
            try {
              passage = JSON.parse(passage);
            } catch {
              passage = [passage];
            }
          }
          setTestData({
            id: data.id,
            title: data.title,
            time: typeof data.time === "string" ? Number(data.time) : data.time,
            passage,
            groups: data.groups || [],
            explanation: data.explanation || '',
          });
          setHighlightedQ(data.groups[0].questions[0]?.number || 1);
        } else {
          setTestData(null);
        }
      } catch (error) {
        setTestData(null);
      }
    };
    fetchData();
  }, [id, previewData]);

  useEffect(() => {
    const savedColor = localStorage.getItem(annotationColorKey);
    if (savedColor) setAnnotationColor(savedColor);
  }, []);

  useEffect(() => {
    localStorage.setItem(annotationColorKey, annotationColor);
  }, [annotationColor]);

  useEffect(() => {
    if (isResizing) {
      document.body.classList.add('resizing');
    } else {
      document.body.classList.remove('resizing');
    }
  }, [isResizing]);

  useEffect(() => {
    if (!testData) return;
    const urlTime = typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("time")
      : null;

    const customMinutes = urlTime && !isNaN(Number(urlTime)) ? Number(urlTime) : null;
    const minutes = customMinutes && customMinutes > 0
      ? customMinutes
      : (typeof testData.time === "string" ? Number(testData.time) : testData.time);

    if (!isNaN(minutes) && minutes > 0) {
      setTimeLeft(minutes * 60);
    }
  }, [testData?.time, id]);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (!isResizing) return;
      const mainContainer = document.getElementById('main-container');
      if (!mainContainer) return;
      const rect = mainContainer.getBoundingClientRect();
      const clientX = e.clientX;
      const newWidth = clientX - rect.left;
      const minPanelWidth = rect.width < 768 ? 40 : 300;
      if (newWidth >= minPanelWidth && newWidth <= rect.width - minPanelWidth) {
        setLeftWidth(newWidth);
      }
    };

    const handlePointerUp = () => setIsResizing(false);

    document.addEventListener('pointermove', handlePointerMove);
    document.addEventListener('pointerup', handlePointerUp);
    document.addEventListener('pointercancel', handlePointerUp);

    return () => {
      document.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerup', handlePointerUp);
      document.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [isResizing]);

  // Scroll đến đúng câu hỏi hoặc blank khi highlightedQ thay đổi
  useEffect(() => {
    if (highlightedQ && shouldScrollToHighlightedQRef.current) {
      // Tìm câu hỏi và group tương ứng
      const questionNumber = Number(String(highlightedQ).split('-')[0]);
      const group = testData?.groups.find(g =>
        g.questions.some(q => q.number === questionNumber)
      );
      const scrollQuestionNumber =
        group?.type === 'DRAG_DROP'
          ? group.questions[0]?.number ?? questionNumber
          : questionNumber;

      // Chỉ scroll ở đây nếu không phải là loại câu hỏi đã có logic scroll riêng
      // Ví dụ: FILL_BLANKS đã tự scroll bên trong component của nó
      if (group && group.type !== 'FILL_BLANKS') {
        const targetRef = questionRefs.current[scrollQuestionNumber];
        if (targetRef) {
          scrollElementWithinPanel(targetRef);
        }
      }
    }
    shouldScrollToHighlightedQRef.current = false;
    if (shouldScrollMatchingHeaderBlank) {
      const timer = window.setTimeout(() => setShouldScrollMatchingHeaderBlank(false), 0);
      return () => window.clearTimeout(timer);
    }
  }, [highlightedQ]);
  const handleChange = (q: string, value: string) => {
    setAnswers(prev => ({ ...prev, [q]: value }));
    const highlightedValue = /^\d+$/.test(q) ? Number(q) : q;
    updateHighlightedQ(highlightedValue);
  };

  // MULTI status color
  const getMultiSquareColor = (q: Question, idx: number) => {
    const key = `${q.number}`;
    const userAns = Array.isArray(answers[key]) ? (answers[key] as string[]) : [];
    const requiredCount = Array.isArray(q.answers) ? q.answers.length : 1;
    if (!submitted) {
      return userAns.length === requiredCount ? '#4CAF50' : '#BDBDBD';
    }
    const correct = Array.isArray(q.answers) ? q.answers.map(a => a).sort() : [];
    if (userAns.length === correct.length && userAns.slice().sort().every((v, i) => v === correct[i])) {
      return '#8BC34A';
    }
    return userAns.length > 0 ? '#F44336' : '#BDBDBD';
  };

  // Status color cho từng loại, hỗ trợ cả FILL_BLANKS
  const getSquareColor = (i: number | string): string => {
    let q: Question | undefined;
    let blankNum: string | undefined;
    if (typeof i === "string" && i.includes("-")) {
      const [qNum, bNum] = i.split("-");
      q = allQuestions.find(q => q.number === Number(qNum));
      blankNum = bNum;
    } else {
      q = allQuestions.find(q => q.number === Number(i));
    }
    if (!q) return '#BDBDBD';

    // Lấy group chứa câu hỏi này để lấy type
    const group = testData?.groups.find(g => g.questions.some(qq => qq.number === q?.number));
    const type = group?.type;
    const key = `${q.number}`;
    if (!submitted) {
      if (type === 'MULTI') {
        const requiredCount = Array.isArray(q.answers) ? q.answers.length : 1;
        return Array.isArray(answers[key]) && answers[key].length === requiredCount ? '#4CAF50' : '#BDBDBD';
      }
      return answers[key] ? '#4CAF50' : '#BDBDBD';
    }

    if (type === 'MULTI') {
      const correct = Array.isArray(q.answers) ? q.answers.map(a => a).sort() : [];
      const userAns = Array.isArray(answers[key]) ? (answers[key] as string[]).map(a => a).sort() : [];
      if (userAns.length === correct.length && userAns.every((v, i) => v === correct[i])) return '#8BC34A';
      return userAns.length > 0 ? '#F44336' : '#BDBDBD';
    } else if (type === 'FILL_BLANKS') {
      let userAns = answers[key];
      let isCorrect = false;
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

      isCorrect = isFillBlankAnswerCorrect(userAns, correctAnswers);
      if (isCorrect) return '#8BC34A';
      return userAns ? '#F44336' : '#BDBDBD';
    }
    else {
      const correct = Array.isArray(q.answers) ? q.answers[0] : '';
      const userAns = typeof answers[key] === 'string' ? (answers[key] as string).trim() : '';
      if (userAns && userAns === correct) return '#8BC34A';
      return userAns ? '#F44336' : '#BDBDBD';
    }
  };




  // Map ref cho từng blank của FILL_BLANKS
  const handleSetRef = (q: Question, el: HTMLDivElement | null) => {
    questionRefs.current[q.number] = el;
    if (q.type === 'MULTI' && Array.isArray(q.answers)) {
      for (let i = 0; i < q.answers.length; i++) {
        questionRefs.current[q.number + i] = el;
      }
    }
  };

  if (!testData) return <ExamLoading />;
  if (isReviewMode && isResultHistoryLoading) return <ExamLoading />;

  const firstQuestionNumber = allQuestions.length > 0 ? allQuestions[0].number : 1;
  const lastQuestionNumber = (() => {
    if (allQuestions.length === 0) return 1;
    const lastQ = allQuestions[allQuestions.length - 1];
    if (lastQ.type === 'MULTI' && Array.isArray(lastQ.answers)) {
      return lastQ.number + lastQ.answers.length - 1;
    }
    return lastQ.number;
  })();

  async function handleExplainClick() {
    window.dispatchEvent(new CustomEvent("reading-explanation-open"));
    setLoadingExplanation(true);
    setShowExplanation(true);
    try {
      console.log("testData?.explanation:", testData?.explanation);
      setExplanationContent(testData?.explanation || 'Không có lời giải cho phần này.');
    } catch (e) {
      setExplanationContent('Không thể tải lời giải. Vui lòng thử lại.');
    }
    setLoadingExplanation(false);
  }

  const getSinglePartProgress = () => {
    const getGroupType = (q: Question) =>
      testData?.groups.find(g => g.questions.some(qq => qq.number === q.number))?.type;

    const total = allQuestions.reduce((sum, q) => {
      const type = q.type || getGroupType(q);
      if (type === 'MULTI' && Array.isArray(q.answers)) {
        return sum + q.answers.length;
      }
      return sum + 1;
    }, 0);

    let answered = 0;
    allQuestions.forEach(q => {
      const type = q.type || getGroupType(q);
      const key = String(q.number);
      const ans = answers[key];
      if (type === 'MULTI') {
        const requiredCount = Array.isArray(q.answers) ? q.answers.length : 1;
        if (Array.isArray(ans) && ans.length > 0) answered += Math.min(ans.length, requiredCount);
        return;
      }
      if (type === 'FILL_BLANKS') {
        if (typeof ans === 'string' && ans.trim() !== '') answered++;
        else if (Array.isArray(ans) && ans[0] && String(ans[0]).trim() !== '') answered++;
        else if (ans && typeof ans === 'object') {
          const firstVal = Object.values(ans)[0];
          if (firstVal && String(firstVal).trim() !== '') answered++;
        }
        return;
      }
      if (type === 'MATCHING_HEADER' || type === 'DRAG_DROP') {
        if (typeof ans === 'string' && ans.trim() !== '') answered++;
        return;
      }
      if (typeof ans === 'string') {
        if (ans.trim() !== '') answered++;
        return;
      }
      if (Array.isArray(ans)) {
        if (ans.length > 0) answered++;
        return;
      }
      if (ans && typeof ans === 'object') {
        if (Object.values(ans).some(v => String(v).trim() !== '')) answered++;
      }
    });

    return { answered, total };
  };

  const { answered: partAnswered, total: partTotal } = getSinglePartProgress();
  const isPartComplete = partTotal > 0 && partAnswered === partTotal;

  return (
    <div
      className={cn("reading-app", (showNotesPanel || showExplanation) && "reading-app--notes-open")}
      style={
        {
          '--annotation-color': annotationColor,
          '--annotation-text-color': '#ffffff',
        } as React.CSSProperties
      }
    >
      {/* ===== HEADER CHÍNH (THANH TRÊN CÙNG) ===== */}
      <nav className="top-menu-simple">
        <div className="menu-content">
          <div className="left-section">
            <div className="test-info">
              <h2>{testData.title}</h2>
              <div className="user-info">
                <span>Test taker ID: {currentUserInfo?.data?.firstName} {currentUserInfo?.data?.lastName}</span>
                <Timer
                  timeLeft={timeLeft}
                  submitted={submitted || previewMode}
                  onTimeout={handleSubmit}
                  setTimeLeft={setTimeLeft}
                />
                {isReviewMode && (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ opacity: 0.8 }}>Attempts:</span>
                    <select
                      value={selectedAttemptId ?? ''}
                      onChange={(e) => setSelectedAttemptId(Number(e.target.value))}
                      disabled={!attempts.length}
                      style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid #ccc' }}
                    >
                      {!attempts.length ? (
                        <option value="">No attempts</option>
                      ) : (
                        attempts.map((a, idx) => {
                          const timeLabel = a.createdAt ? new Date(a.createdAt).toLocaleString() : `Attempt ${idx + 1}`;
                          return (
                            <option key={a.id} value={a.id}>
                              {`#${attempts.length - idx} • ${timeLabel} • ${a.correctCount}/${a.total}`}
                            </option>
                          );
                        })
                      )}
                    </select>
                  </div>
                )}
              </div>

            </div>
          </div>

          <div className="mobile-toolbar-slot">
            <button
              type="button"
              className={cn("mobile-action-btn mobile-action-secondary", showExplanation && "mobile-action-secondary-active")}
              onClick={() => {
                if (!showExplanation) {
                  handleExplainClick();
                } else {
                  setShowExplanation(false);
                }
              }}
            >
              <FaRegQuestionCircle />
              <span>See explanations</span>
            </button>
            {previewMode ? (
              <button
                type="button"
                className="mobile-action-btn mobile-action-secondary"
                onClick={onPreviewClose}
                aria-label="Close preview"
              >
                <FaTimes />
                <span>Close</span>
              </button>
            ) : (
              <>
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
              </>
            )}
          </div>

          <div className="right-section">
            <ToolbarTooltipButton
              tooltip="See explanations"
              className={cn("icon-btn toolbar-secondary-btn", showExplanation && "toolbar-secondary-btn-active")}
              onClick={() => {
                if (!showExplanation) {
                  handleExplainClick();
                } else {
                  setShowExplanation(false);
                }
              }}
            >
              <FaRegQuestionCircle />
              <span>See explanations</span>
            </ToolbarTooltipButton>
            {previewMode ? (
              <button
                type="button"
                className="icon-btn toolbar-utility-btn"
                onClick={onPreviewClose}
                aria-label="Close preview"
                title="Close preview"
              >
                <FaTimes />
              </button>
            ) : <>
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
              <PopoverContent align="end" sideOffset={8} className="w-72 p-3">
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
              onClick={() => setShowNotesPanel((value) => !value)}
              aria-label="Notes"
            >
              <FaRegPenToSquare style={{ fontSize: 19 }} />
            </ToolbarTooltipButton>
            <span className="toolbar-divider" aria-hidden="true" />
            <ToolbarTooltipButton tooltip="Menu" className="icon-btn toolbar-utility-btn" onClick={() => setIsOptionsOpen(true)}>
              <FaBars />
            </ToolbarTooltipButton>
            </>}
          </div>
        </div>
      </nav>

      {/* ===== HEADER CỦA PHẦN THI (PART 2) ===== */}
      <div className="page-content">
        <header className="header-section">
          <div className="header-block">
            <div className="header-title">{capitalizeFirstLetter(separateLettersAndNumbers(part))}</div>
            <div className="header-desc">Read the text and answer questions {firstQuestionNumber}–{lastQuestionNumber}.</div>
          </div>
        </header>
      </div>

      <main id="main-container" className='main-container'>
        <div style={{ width: `${leftWidth}px`, minWidth: 0, height: '100%', position: 'relative' }}>
          <div style={{ height: '100%', display: 'block' }}>
            <PassagePanel
              passage={testData.passage}
              width={leftWidth}
              notesSourceLabel={capitalizeFirstLetter(separateLettersAndNumbers(part))}
              notesSourceOrder={0}
              onOpenNotesPanel={() => setShowNotesPanel(true)}
              matchingHeaderGroup={matchingHeaderGroup ? {
                choices: matchingHeaderGroup.choices || [],
                questions: matchingHeaderGroup.questions || [],
                userAnswers: answers as Record<string, string>,
                onChange: handleMatchingHeaderChange,
                submitted: submitted,
                highlightedQ: highlightedQ,
                shouldScrollHighlightedBlank: shouldScrollMatchingHeaderBlank
              } : null}
            />
          </div>
          {false && showExplanation && (
            <div style={{ position: 'absolute', inset: 0, overflowY: 'auto' }}>
              <ExplanationModal
                open={showExplanation}
                onClose={() => setShowExplanation(false)}
                content={loadingExplanation ? "Đang tải..." : explanationContent}
                title={`Explanation`}
              />
            </div>
          )}
        </div>

        <div
          id="resize-bar"
          className="resize-bar"
          onPointerDown={(e) => {
            e.preventDefault();
            setIsResizing(true);
          }}
        >
          <div className="resize-bar-left"></div>
          <div className="resize-bar-right"></div>
          <span className="resize-icon"><FaArrowsAltH /></span>
        </div>

        <section id="right-panel" className="right-panel">
          {/* Explanation is rendered in the same right-side slot as Notes. */}
          {false && showExplanation ? (
            <ExplanationModal
              open={showExplanation}
              onClose={() => setShowExplanation(false)}
              content={loadingExplanation ? "Đang tải..." : explanationContent}
              title="Explanation"
            />
          ) : <>
          <QuestionList
            questions={allQuestions}
            groups={testData.groups}
            answers={answers}
            submitted={submitted}
            highlightedQ={highlightedQ}
            setAnswers={setAnswers}
            handleChange={handleChange}
            setHighlightedQ={updateHighlightedQ}
            setRef={handleSetRef}
            // Props mới cho Matching Header
            availableMatchingHeaders={availableMatchingHeaders}
          />
          <ResultTable
            allQuestions={allQuestions}
            answers={answers}
            score={score}
            submitted={submitted}
            onExplainClick={handleExplainClick}
          />
          </>}
        </section>

        {(showNotesPanel || showExplanation) && (
          <div
            className="notes-panel-shell"
            style={{
              top: 0,
              right: 0,
              bottom: 0,
              width: notesPanelWidth,
              flex: `0 0 ${notesPanelWidth}px`,
            }}
          >
            {showExplanation ? (
              <ExplanationSidebar
                content={loadingExplanation ? "Đang tải..." : explanationContent}
                onClose={() => setShowExplanation(false)}
              />
            ) : <NotesSidebar
              title={capitalizeFirstLetter(separateLettersAndNumbers(part))}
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
                notesApiMap[note.sourceKey]?.activateNote(note.id);
              }}
            />}
          </div>
        )}

      </main>

      {!showResultDialog && (
        <footer className="bottom-status">
          {testData && (
            <QuestionNavButtons
              current={highlightedQ}
              questions={allQuestions}
              onChange={navigateToHighlightedQ}
            />
          )}
          <div className={`part-label ${isPartComplete ? 'complete' : 'incomplete'}`}>
            {capitalizeEachWord(separateLettersAndNumbers(part))}
          </div>
          <ProgressBar
            groups={testData.groups}
            getMultiRange={getMultiRange}
            getMultiSquareColor={getMultiSquareColor}
            getSquareColor={getSquareColor}
            setHighlightedQ={navigateToHighlightedQ}
            current={highlightedQ}
            variant="inline"
          />
        </footer>
      )}
      {!showResultDialog && !previewMode && (
        <ExamSystemFooter
          onExit={() => setShowExitConfirm(true)}
          rightAction={
            !submitted ? (
              <button
                type="button"
                className="exam-system-footer__submit"
                onClick={() => setOpenDialog(true)}
                aria-label="Submit test"
              >
                <FaClipboardCheck />
                <span>Submit</span>
              </button>
            ) : null
          }
        />
      )}
      <OptionsModal
        isOpen={isOptionsOpen}
        onClose={() => setIsOptionsOpen(false)}
      />
      <ConfirmDialog
        open={openDialog}
        onConfirm={() => {
          setOpenDialog(false);
          handleSubmit();
        }}
        onCancel={() => setOpenDialog(false)} message={''} />

      <ConfirmDialog
        open={showExitConfirm}
        title="Exit test?"
        message="If you exit now, your current reading test progress will be lost. Do you really want to leave this test?"
        confirmText="Exit"
        cancelText="Continue"
        onConfirm={() => {
          setShowExitConfirm(false);
          if (previewMode) onPreviewClose?.();
          else window.history.back();
        }}
        onCancel={() => setShowExitConfirm(false)}
      />

      {/* Dialog kết quả */}
      <SinglePartResultDialog
        open={showResultDialog}
        onOpenChange={setShowResultDialog}
        score={score}
        total={allQuestions.reduce((sum, q) => (q.type === 'MULTI' && Array.isArray(q.answers) ? sum + q.answers.length : sum + 1), 0)}
        partNumber={Number(part.replace('part', '') || 0)}
      />
    </div>
  );
};

export default ReadingTestPage;
