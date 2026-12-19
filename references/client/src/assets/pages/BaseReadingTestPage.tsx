import React, { useEffect, useMemo, useRef, useState } from 'react';
import '../css/testLayout.css';
import QuestionNavButtons from '../components/QuestionNavButtons';
import SubmitButton from '../components/SubmitButton';
import PassagePanel from '../components/PassagePanel';
import QuestionList from '../components/QuestionList';
import ProgressBar from '../components/ProgressBar';
import ExamPartHeader from '../components/ExamPartHeader';
import { FaArrowsAltH, FaBars, FaHome } from 'react-icons/fa';
import { FaRegPenToSquare } from 'react-icons/fa6';
import OptionsModal from '../components/OptionsModal';
import ExplanationModal from '../components/ExplanationModal';
import NotesSidebar from '../components/NotesSidebar';
import { capitalizeFirstLetter, separateLettersAndNumbers, capitalizeEachWord, getMultiRange, QuestionType } from '../utils/helpers';
import { isFillBlankAnswerCorrect } from '../lib/utils';
import ResultTable from '../components/ResultTable';
import ExamLoading from '../components/ExamLoading';
import type { Note } from '../../types';
import type { NotesSidebarItem } from '../components/NotesSidebar';
import { scrollElementWithinContainer } from '../utils/scroll';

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
  readingTestData: ReadingTest | undefined;
  idPrefix: string; // Thêm prefix để các ID là duy nhất
  submitted: boolean;
  highlightedQ: number | string | null;
  answers: Record<string, string | string[] | Record<string, string>>;
  onAnswersChange: (answers: Record<string, string | string[] | Record<string, string>>) => void;
  onQuestionsLoad?: (questions: Question[]) => void;
  onHighlightedQChange?: (q: number | string) => void;
  onExplainToggleReady?: ((toggle: (() => void) | null) => void) | undefined;
  renderFooter?: (progressBar: React.ReactNode, setHighlightedQ: (q: number | string) => void) => React.ReactNode;
  progressVariant?: "squares" | "inline";
  showNotesPanel?: boolean;
  renderExplanationInSidebar?: boolean;
  onOpenNotesPanel?: () => void;
  onNotesApiChange?: (api: {
    sourceKey: string;
    notes: Note[];
    activeNoteId?: string | null;
    sourceLabel?: string;
    sourceOrder?: number;
    updateNoteContent: (noteId: string, content: string) => void;
    deleteNote: (noteId: string) => void;
    activateNote: (noteId: string) => void;
  }) => void;
  notesSourceOrder?: number;
  notesKey?: string;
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




const BaseReadingTestPage: React.FC<ReadingTestPageProps> = ({ skill, part, id, idPrefix, submitted, highlightedQ: parentHighlightedQ, answers, onAnswersChange, onQuestionsLoad, onHighlightedQChange, onExplainToggleReady, renderFooter, readingTestData, progressVariant = "squares", showNotesPanel = false, renderExplanationInSidebar = false, onOpenNotesPanel, onNotesApiChange, notesSourceOrder = 0, notesKey }) => {
  const [isOptionsOpen, setIsOptionsOpen] = useState(false);
  const [leftWidth, setLeftWidth] = useState<number>(() => {
    if (typeof window !== "undefined") {
      return Math.floor(window.innerWidth / 2);
    }
    return 300;
  });
  const [isResizing, setIsResizing] = useState(false);
  const [testData, setTestData] = useState<ReadingTest | null>(readingTestData || null);
  const shouldScrollToHighlightedQRef = useRef(false);


  // Use local state for highlightedQ, but sync it with parent's prop if provided
  const [highlightedQ, setHighlightedQ] = useState<number | string | null>(parentHighlightedQ || 1);
  const [shouldScrollMatchingHeaderBlank, setShouldScrollMatchingHeaderBlank] = useState(false);
  useEffect(() => {
    setHighlightedQ(parentHighlightedQ);
  }, [parentHighlightedQ]);

  const updateHighlightedQ = (q: number | string, shouldScroll = false) => {
    shouldScrollToHighlightedQRef.current = shouldScroll;
    setShouldScrollMatchingHeaderBlank(shouldScroll);
    setHighlightedQ(q);
    onHighlightedQChange?.(q);
  };
  const scrollElementWithinPanel = (target: HTMLElement) => {
    scrollElementWithinContainer(target, { behavior: 'smooth', offset: 96 });
  };
  const navigateToHighlightedQ = (q: number | string) => updateHighlightedQ(q, true);

  const questionRefs = useRef<{ [key: string]: HTMLDivElement | null }>({});
  const mainContainerRef = useRef<HTMLElement | null>(null); // Ref cho container chính

  // Lấy tất cả câu hỏi từ các group
  const allQuestions = testData?.groups.flatMap(g => g.questions) || [];

  // --- NEW: Logic for Matching Header ---
  const matchingHeaderGroup = testData?.groups.find(g => g.type === 'MATCHING_HEADER');
  const usedMatchingHeaders = matchingHeaderGroup
    ? Object.values(answers).filter(ans => typeof ans === 'string' && matchingHeaderGroup.choices?.includes(ans))
    : [];
  const availableMatchingHeaders = matchingHeaderGroup?.choices?.filter(c => !usedMatchingHeaders.includes(c));
  const handleMatchingHeaderChange = (blankNum: string, value: string | null) => {
    const newAnswers = { ...answers };
    if (value === null) delete newAnswers[blankNum];
    else newAnswers[blankNum] = value;
    onAnswersChange(newAnswers);
    updateHighlightedQ(blankNum);
  };

  async function handleExplainClick() {
    window.dispatchEvent(new CustomEvent("reading-explanation-open"));
    setLoadingExplanation(true);
    setShowExplanation(true);
    try {
      // console.log("testData?.explanation:", testData?.explanation);
      setExplanationContent(testData?.explanation || 'Không có lời giải cho phần này.');
    } catch (e) {
      setExplanationContent('Không thể tải lời giải. Vui lòng thử lại.');
    }
    setLoadingExplanation(false);
  }

  const toggleExplanation = () => {
    if (showExplanation) {
      setShowExplanation(false);
      return;
    }
    void handleExplainClick();
  };

  useEffect(() => {
    onExplainToggleReady?.(toggleExplanation);
    return () => onExplainToggleReady?.(null);
  }, [onExplainToggleReady, toggleExplanation]);

  useEffect(() => {
    const closeExplanationWhenNotesOpen = () => setShowExplanation(false);
    window.addEventListener("reading-notes-open", closeExplanationWhenNotesOpen);
    return () => window.removeEventListener("reading-notes-open", closeExplanationWhenNotesOpen);
  }, []);
  // --- END NEW ---



  const [showExplanation, setShowExplanation] = useState(false);
  const [explanationContent, setExplanationContent] = useState('');
  const [loadingExplanation, setLoadingExplanation] = useState(false);
  const [notesApiMap, setNotesApiMap] = useState<Record<string, NotesApiEntry>>({});
  const [activeNoteKey, setActiveNoteKey] = useState<string | null>(null);

  useEffect(() => {
    if (isResizing) {
      document.body.classList.add('resizing');
    } else {
      document.body.classList.remove('resizing');
    }
  }, [isResizing]);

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
        onOpenNotesPanel?.();
      } else {
        setActiveNoteKey((prev) => (prev?.startsWith(`${detail.sourceKey}:`) ? null : prev));
      }
    };

    const handleNotesOpen = () => onOpenNotesPanel?.();

    window.addEventListener("reading-notes-change", handleNotesChange as EventListener);
    window.addEventListener("reading-notes-open", handleNotesOpen as EventListener);
    return () => {
      window.removeEventListener("reading-notes-change", handleNotesChange as EventListener);
      window.removeEventListener("reading-notes-open", handleNotesOpen as EventListener);
    };
  }, [onOpenNotesPanel]);

  useEffect(() => {
    if (!onNotesApiChange) return;
    Object.entries(notesApiMap).forEach(([sourceKey, api]) => {
      onNotesApiChange({
        sourceKey,
        notes: api.notes,
        activeNoteId: api.activeNoteId ?? null,
        sourceLabel: api.sourceLabel,
        sourceOrder: api.sourceOrder,
        updateNoteContent: api.updateNoteContent,
        deleteNote: api.deleteNote,
        activateNote: api.activateNote,
      });
    });
  }, [notesApiMap, onNotesApiChange]);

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
    const handlePointerMove = (e: PointerEvent) => {
      if (!isResizing) return;
      const mainContainer = mainContainerRef.current; // Sử dụng ref thay vì getElementById
      if (!mainContainer) return; // Kiểm tra nếu ref đã được gán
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

      // Chỉ scroll ở đây nếu không phải là loại câu hỏi đã có logic scroll riêng
      // Ví dụ: FILL_BLANKS đã tự scroll bên trong component của nó
      if (group && group.type !== 'FILL_BLANKS' && group.type !== 'MATCHING_HEADER') {
        const questionNumber = Number(String(highlightedQ).split('-')[0]);
        const targetElement =
          group.type === 'MATCH_TABLE'
            ? (mainContainerRef.current?.querySelector(`[data-question-number="${questionNumber}"]`) as HTMLElement | null)
            : questionRefs.current[highlightedQ];

        if (targetElement) {
          scrollElementWithinPanel(targetElement);
        }
      }
    }
    shouldScrollToHighlightedQRef.current = false;
    if (shouldScrollMatchingHeaderBlank) {
      const timer = window.setTimeout(() => setShouldScrollMatchingHeaderBlank(false), 0);
      return () => window.clearTimeout(timer);
    }
  }, [highlightedQ, shouldScrollMatchingHeaderBlank]);
  const handleChange = (q: string, value: string) => {
    const newAnswers = { ...answers, [q]: value };
    onAnswersChange(newAnswers);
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

  if (!testData) return <ExamLoading/>;
  const firstQuestionNumber = allQuestions.length > 0 ? allQuestions[0].number : 1;
  const lastQuestionNumber = (() => {
    if (allQuestions.length === 0) return 1;
    const lastQ = allQuestions[allQuestions.length - 1];
    if (lastQ.type === 'MULTI' && Array.isArray(lastQ.answers)) {
      return lastQ.number + lastQ.answers.length - 1;
    }
    return lastQ.number;
  })();

  // Tính điểm khi submitted là true
  const score = (() => {
    if (!submitted) return 0;

    let sc = 0;
    allQuestions.forEach(q => {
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
    return sc;
  })();

  return (
    <div className="reading-app">
      <ExamPartHeader
        title={capitalizeFirstLetter(separateLettersAndNumbers(part))}
        description={`Read the text and answer questions ${firstQuestionNumber}–${lastQuestionNumber}.`}
      />

      <main id={`${idPrefix}-main-container`} ref={mainContainerRef} className="main-container">

        {false && showExplanation ? (
          <div style={{ width: `${leftWidth}px`, overflowY: 'auto' }}>
            <ExplanationModal
              open={showExplanation}
              onClose={() => setShowExplanation(false)}
              content={loadingExplanation ? "Đang tải..." : explanationContent}
              title={`Explanation`}
            />
          </div>
        ) : (
      <PassagePanel
            passage={testData.passage}
            width={leftWidth}
            notesKey={notesKey}
            notesSourceLabel={capitalizeFirstLetter(separateLettersAndNumbers(part))}
            notesSourceOrder={notesSourceOrder}
            onOpenNotesPanel={onOpenNotesPanel}
            onNotesApiChange={(api) => {
              onNotesApiChange?.(api);
            }}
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
        )}

        <div
          id={`${idPrefix}-resize-bar`}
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

        <section id={`${idPrefix}-right-panel`} className="right-panel">
          {showExplanation && !renderExplanationInSidebar ? (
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
            setAnswers={(value) => {
              if (typeof value === 'function') {
                // If it's a function, call it with the current answers to get the new state
                onAnswersChange(value(answers));
              } else {
                // If it's a direct value, just pass it
                onAnswersChange(value);
              }
            }}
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

        {showNotesPanel && (
            <NotesSidebar
            title={capitalizeFirstLetter(separateLettersAndNumbers(part))}
            notes={notesPanelItems}
            activeNoteKey={activeNoteKey}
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
          />
        )}

      </main>

      {renderFooter ? renderFooter( // If it's a FullTest, use the parent's footer
        <ProgressBar
          groups={testData.groups}
          getMultiRange={getMultiRange}
          getMultiSquareColor={getMultiSquareColor}
          getSquareColor={getSquareColor}
          setHighlightedQ={navigateToHighlightedQ}
          current={highlightedQ}
          variant={progressVariant}
        />,
        navigateToHighlightedQ
      ) : (
        <footer className="bottom-status">
          {testData && !showExplanation && (
            <QuestionNavButtons
              current={highlightedQ}
              questions={allQuestions}
              onChange={navigateToHighlightedQ}
            />
          )}
          <div className="part-label">{capitalizeEachWord(separateLettersAndNumbers(part))}</div>
          <ProgressBar groups={testData.groups} getMultiRange={getMultiRange} getMultiSquareColor={getMultiSquareColor} getSquareColor={getSquareColor} setHighlightedQ={navigateToHighlightedQ} current={highlightedQ} variant={progressVariant} />
        </footer>
      )}
      <OptionsModal
        isOpen={isOptionsOpen}
        onClose={() => setIsOptionsOpen(false)}
      />
    </div>
  );
};

export default BaseReadingTestPage;
