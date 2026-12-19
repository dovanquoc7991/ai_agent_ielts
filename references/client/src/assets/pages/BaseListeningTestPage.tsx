import React, { useEffect, useMemo, useRef, useState } from 'react';
import '../css/testLayout.css';
import '../css/ListeningTestPage.css';
import QuestionNavButtons from '../components/QuestionNavButtons';
import QuestionList from '../components/QuestionList';
import ProgressBar from '../components/ProgressBar';
import ResultTable from '../components/ResultTable';
import OptionsModal from '../components/OptionsModal';
import ExplanationModal from '../components/ExplanationModal';
import ReplaySidebar from '../components/ReplaySidebar';
import AudioPlayer from '../components/AudioPlayer';
import ExamPartHeader from '../components/ExamPartHeader';
import { capitalizeFirstLetter, separateLettersAndNumbers, capitalizeEachWord, getMultiRange, QuestionType } from '../utils/helpers';
import { isFillBlankAnswerCorrect } from '../lib/utils';
import ExamLoading from '../components/ExamLoading';
import { FaArrowsAltH } from 'react-icons/fa';
import AudioScriptPlayer, { ScriptSegment } from '../components/AudioScriptPlayer';
import { scrollElementWithinContainer } from '../utils/scroll';

export interface ListeningQuestion {
  number: number;
  question: string;
  answers?: string[];
  options?: string[];
  type?: QuestionType;
}

export interface ListeningGroup {
  paragraph?: string;
  choices?: string[];
  type: QuestionType;
  instruction: string;
  questions: ListeningQuestion[];
  answers?: Record<string, string>;
}

export interface ListeningTest {
  id: string;
  title: string;
  time: number;
  passage: string[];
  groups: ListeningGroup[];
  audio_url?: string;
  explanation?: string;
}

export interface BaseListeningTestPageProps {
  skill: string;
  part: string;
  id: string;
  listeningTestData: ListeningTest | undefined;
  idPrefix: string;
  submitted: boolean;
  highlightedQ: number | string | null;
  answers: Record<string, string | string[] | Record<string, string>>;
  onAnswersChange: (answers: Record<string, string | string[] | Record<string, string>>) => void;
  onQuestionsLoad?: (questions: ListeningQuestion[]) => void;
  onHighlightedQChange?: (q: number | string) => void;
  onExplainToggleReady?: ((toggle: (() => void) | null) => void) | undefined;
  onReplayToggleReady?: ((toggle: (() => void) | null) => void) | undefined;
  onReplayClose?: () => void;
  renderFooter?: (progressBar: React.ReactNode, setHighlightedQ: (q: number | string) => void) => React.ReactNode;
  progressVariant?: "squares" | "inline";
  showAudio?: boolean;
  showScriptMode?: boolean;
  renderExplanationInSidebar?: boolean;
  renderReplayInSidebar?: boolean;
  audioRef?: React.RefObject<HTMLAudioElement>;
  currentTime?: number;
}

const BaseListeningTestPage: React.FC<BaseListeningTestPageProps> = ({
  skill,
  part,
  id,
  idPrefix,
  submitted,
  highlightedQ: parentHighlightedQ,
  answers,
  onAnswersChange,
  onQuestionsLoad,
  onHighlightedQChange,
  onExplainToggleReady,
  onReplayToggleReady,
  onReplayClose,
  renderFooter,
  listeningTestData,
  progressVariant = "squares",
  showAudio = true,
  showScriptMode = false,
  renderExplanationInSidebar = false,
  renderReplayInSidebar = false,
  audioRef,
  currentTime,
}) => {
  const [isOptionsOpen, setIsOptionsOpen] = useState(false);
  const [leftWidth, setLeftWidth] = useState<number>(() => {
    if (typeof window !== "undefined") return Math.floor(window.innerWidth / 2);
    return 300;
  });
  const [isResizing, setIsResizing] = useState(false);
  const [testData, setTestData] = useState<ListeningTest | null>(listeningTestData || null);
  const shouldScrollToHighlightedQRef = useRef(false);

  const [highlightedQ, setHighlightedQ] = useState<number | string | null>(parentHighlightedQ || 1);
  useEffect(() => { setHighlightedQ(parentHighlightedQ); }, [parentHighlightedQ]);

  const scrollQuestionIntoView = (targetQuestionNumber: number | string) => {
    const questionNumber = String(targetQuestionNumber).split('-')[0];
    const element =
      questionRefs.current[questionNumber] ??
      questionRefs.current[Number(questionNumber)] ??
      mainContainerRef.current?.querySelector(`[data-question-number="${questionNumber}"]`) as HTMLElement | null;

    if (!element) return false;

    requestAnimationFrame(() => {
      scrollElementWithinContainer(element, { behavior: 'smooth', offset: 96 });
    });
    return true;
  };

  const updateHighlightedQ = (q: number | string, shouldScroll = false) => {
    shouldScrollToHighlightedQRef.current = shouldScroll;
    setHighlightedQ(q);
    onHighlightedQChange?.(q);
  };
  const navigateToHighlightedQ = (q: number | string) => updateHighlightedQ(q, true);

  const questionRefs = useRef<{ [key: string]: HTMLDivElement | null }>({});
  const mainContainerRef = useRef<HTMLElement | null>(null);

  const allQuestions = testData?.groups.flatMap(g => g.questions) || [];

  const [showExplanation, setShowExplanation] = useState(false);
  const [explanationContent, setExplanationContent] = useState('');
  const [loadingExplanation, setLoadingExplanation] = useState(false);
  const [isScriptMode, setIsScriptMode] = useState(showScriptMode);

  useEffect(() => {
    setIsScriptMode(showScriptMode);
  }, [showScriptMode]);

  const scriptData = useMemo<ScriptSegment[]>(() => {
    if (!testData?.passage) return [];
    const rawText = Array.isArray(testData.passage) ? testData.passage.join('\n') : String(testData.passage);
    const regex = /\((\d{1,2}):(\d{2})\)/g;
    const segments: ScriptSegment[] = [];
    const matches: RegExpExecArray[] = [];
    let match: RegExpExecArray | null;

    while ((match = regex.exec(rawText)) !== null) {
      matches.push(match);
    }

    for (let i = 0; i < matches.length; i += 1) {
      const current = matches[i];
      const minutes = parseInt(current[1], 10);
      const seconds = parseInt(current[2], 10);
      const start = minutes * 60 + seconds;
      const textStart = current.index + current[0].length;
      const textEnd = i < matches.length - 1 ? matches[i + 1].index : rawText.length;
      const text = rawText.substring(textStart, textEnd).trim();

      if (text) {
        segments.push({
          start,
          text: text.replace(/\s+/g, " ").trim(),
        });
      }
    }

    return segments;
  }, [testData?.passage]);

  const toggleExplanation = () => {
    if (!showExplanation) {
      window.dispatchEvent(new CustomEvent("reading-explanation-open"));
    }
    if (showExplanation) {
      setShowExplanation(false);
      return;
    }
    setIsScriptMode(false);
    setLoadingExplanation(true);
    setShowExplanation(true);
    setExplanationContent(testData?.explanation || 'Không có lời giải cho phần này.');
    setLoadingExplanation(false);
  };

  const toggleScriptMode = () => {
    setShowExplanation(false);
    setIsScriptMode((prev) => !prev);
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

  useEffect(() => {
    onReplayToggleReady?.(toggleScriptMode);
    return () => onReplayToggleReady?.(null);
  }, [onReplayToggleReady, toggleScriptMode]);

  useEffect(() => {
    document.body.classList.toggle('resizing', isResizing);
  }, [isResizing]);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (!isResizing) return;
      const mainContainer = mainContainerRef.current;
      if (!mainContainer) return;

      const rect = mainContainer.getBoundingClientRect();
      const newWidth = e.clientX - rect.left;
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

  useEffect(() => {
    if (highlightedQ && shouldScrollToHighlightedQRef.current) {
      let cancelled = false;
      let attempts = 0;
      let timer: number | undefined;

      const tryScroll = () => {
        if (cancelled) return;
        if (scrollQuestionIntoView(highlightedQ)) {
          shouldScrollToHighlightedQRef.current = false;
          return;
        }

        if (attempts >= 12) {
          shouldScrollToHighlightedQRef.current = false;
          return;
        }

        attempts += 1;
        timer = window.setTimeout(tryScroll, 40);
      };

      tryScroll();

      return () => {
        cancelled = true;
        if (timer !== undefined) window.clearTimeout(timer);
      };
    }
    shouldScrollToHighlightedQRef.current = false;
  }, [highlightedQ]);

  const handleChange = (q: string, value: string) => {
    const newAnswers = { ...answers, [q]: value };
    onAnswersChange(newAnswers);
    const highlightedValue = /^\d+$/.test(q) ? Number(q) : q;
    updateHighlightedQ(highlightedValue);
  };

  const getMultiSquareColor = (q: ListeningQuestion, idx: number) => {
    const key = `${q.number}`;
    const userAns = Array.isArray(answers[key]) ? answers[key] : [];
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

  const getSquareColor = (i: number | string): string => {
    let q: ListeningQuestion | undefined;
    if (typeof i === "string" && i.includes("-")) {
      const [qNum] = i.split("-");
      q = allQuestions.find(q => q.number === Number(qNum));
    } else {
      q = allQuestions.find(q => q.number === Number(i));
    }
    if (!q) return '#BDBDBD';
    const group = testData?.groups.find(g => g.questions.some(qq => qq.number === q?.number));
    const type = group?.type;
    const key = `${q.number}`;
    if (!submitted) {
      if (type === 'MULTI') {
        const requiredCount = Array.isArray(q.answers) ? q.answers.length : 1;
        return Array.isArray(answers[key]) && answers[key].length === requiredCount ? '#4CAF50' : '#BDBDBD';
      }
      return answers[key] ? '#8BC34A' : '#BDBDBD';
    }
    if (type === 'MULTI') {
      const correct = Array.isArray(q.answers) ? q.answers.map(a => a).sort() : [];
      const userAns = Array.isArray(answers[key]) ? (answers[key] as string[]).map(a => a).sort() : [];
      if (userAns.length === correct.length && userAns.every((v, i) => v === correct[i])) return '#8BC34A';
      return userAns.length > 0 ? '#F44336' : '#BDBDBD';
    } else if (type === 'FILL_BLANKS') {
      let userAns = answers[key];
      if (typeof userAns === 'object' && userAns !== null && !Array.isArray(userAns)) userAns = Object.values(userAns)[0] ?? '';
      else if (Array.isArray(userAns)) userAns = userAns[0] ?? '';
      if (typeof userAns === 'string') userAns = userAns.trim();
      else userAns = '';
      const correctAnswers: string[] = Array.isArray(q.answers)
        ? q.answers.map(a => (typeof a === "string" ? a.trim() : ""))
        : [];
      if (isFillBlankAnswerCorrect(userAns, correctAnswers)) return '#8BC34A';
      return userAns ? '#F44336' : '#BDBDBD';
    } else {
      const correct = Array.isArray(q.answers) ? q.answers[0] : '';
      const userAns = typeof answers[key] === 'string' ? (answers[key] as string).trim() : '';
      if (userAns && userAns === correct) return '#8BC34A';
      return userAns ? '#F44336' : '#BDBDBD';
    }
  };

  const handleSetRef = (q: ListeningQuestion, el: HTMLDivElement | null) => {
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
        correct.forEach(opt => { if (userAns.includes(opt)) sc++; });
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

  const transcriptView = (
    <>
      <section id={`${idPrefix}-right-panel`} className="listening-split-left" style={{ width: `${leftWidth}px`, minWidth: 0 }}>
        <QuestionList
          questions={allQuestions}
          groups={testData.groups}
          answers={answers}
          submitted={submitted}
          highlightedQ={highlightedQ}
          setAnswers={(value) => {
            if (typeof value === 'function') {
              onAnswersChange(value(answers));
            } else {
              onAnswersChange(value);
            }
          }}
          handleChange={handleChange}
          setHighlightedQ={navigateToHighlightedQ}
          setRef={handleSetRef}
        />
        <ResultTable
          allQuestions={allQuestions}
          answers={answers}
          score={score}
          submitted={submitted}
          onExplainClick={toggleExplanation}
        />
      </section>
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
      <div className="listening-split-right transcript-panel" style={{ flex: 1, minWidth: 0 }}>
        <div className="transcript-header">
          <div className="transcript-header-left">
            <div className="transcript-title">Transcript</div>
          </div>
          <div className="transcript-meta">
            {scriptData.length ? `${scriptData.length} lines` : 'No lines'}
          </div>
        </div>
        {testData?.audio_url ? (
          <AudioScriptPlayer
            audioUrl={testData.audio_url}
            script={scriptData}
            height="calc(100% - 72px)"
            className="h-full transcript-body"
            showAudio={false}
            currentTime={currentTime}
            onSeek={(time) => {
              const audio = audioRef?.current;
              if (!audio) return;
              audio.currentTime = time;
              audio.play().catch(() => {});
            }}
          />
        ) : (
          <div style={{ padding: 16, color: '#666' }}>No transcript available.</div>
        )}
      </div>
    </>
  );

  return (
    <div className="listening-app">
      {showAudio && (
        <div className="audio">
          {testData?.audio_url && <AudioPlayer audioSrc={testData.audio_url} autoPlay={part === 'part1'} />}
        </div>
      )}

      <ExamPartHeader
        title={capitalizeFirstLetter(separateLettersAndNumbers(part))}
        description={`Listen and answer questions ${firstQuestionNumber}-${lastQuestionNumber}.`}
      />
      <main id={`${idPrefix}-main-container`} ref={mainContainerRef} className="listening-main-container">
        {isScriptMode && !renderReplayInSidebar ? transcriptView : showExplanation && !renderExplanationInSidebar ? (
          <>
            <section id={`${idPrefix}-right-panel`} className="listening-split-left" style={{ width: `${leftWidth}px`, minWidth: 0 }}>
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
                setHighlightedQ={navigateToHighlightedQ}
                setRef={handleSetRef}
              />
              <ResultTable
                allQuestions={allQuestions}
                answers={answers}
                score={score}
                submitted={submitted}
                onExplainClick={() => {
                  setLoadingExplanation(true);
                  setShowExplanation(true);
                  setExplanationContent(testData?.explanation || 'Không có lời giải cho phần này.');
                  setLoadingExplanation(false);
                }}
              />
            </section>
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
            <div className="listening-split-right transcript-panel" style={{ flex: 1, minWidth: 0 }}>
              <ExplanationModal
                open={showExplanation}
                onClose={() => setShowExplanation(false)}
                content={loadingExplanation ? "Đang tải..." : explanationContent}
                title={`Explanation`}
              />
            </div>
          </>
        ) : (
          <section id={`${idPrefix}-right-panel`} className="listening-right-panel">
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
              setHighlightedQ={navigateToHighlightedQ}
              setRef={handleSetRef}
            />
            <ResultTable
              allQuestions={allQuestions}
              answers={answers}
              score={score}
              submitted={submitted}
              onExplainClick={() => {
                setLoadingExplanation(true);
                setShowExplanation(true);
                setExplanationContent(testData?.explanation || 'Không có lời giải cho phần này.');
                setLoadingExplanation(false);
              }}
            />
          </section>
        )}
      </main>
      {isScriptMode && renderReplayInSidebar && (
        <div className="notes-panel-shell" style={{ top: 0, right: 0, bottom: 0, width: 300, flex: '0 0 300px' }}>
          <ReplaySidebar
            audioUrl={testData?.audio_url}
            script={scriptData}
            currentTime={currentTime}
            onSeek={(time) => {
              const audio = audioRef?.current;
              if (!audio) return;
              audio.currentTime = time;
              audio.play().catch(() => {});
            }}
            onClose={() => {
              setIsScriptMode(false);
              onReplayClose?.();
            }}
          />
        </div>
      )}
      {renderFooter ? renderFooter(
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
          {testData && !showExplanation && !isScriptMode && (
            <QuestionNavButtons
              current={highlightedQ}
              questions={allQuestions}
              onChange={navigateToHighlightedQ}
            />
          )}
          <div className="part-label">{capitalizeEachWord(separateLettersAndNumbers(part))}</div>
          <ProgressBar
            groups={testData.groups}
            getMultiRange={getMultiRange}
            getMultiSquareColor={getMultiSquareColor}
            getSquareColor={getSquareColor}
            setHighlightedQ={navigateToHighlightedQ}
            current={highlightedQ}
            variant={progressVariant}
          />
        </footer>
      )}
      <OptionsModal
        isOpen={isOptionsOpen}
        onClose={() => setIsOptionsOpen(false)}
      />
    </div>
  );
};

export default BaseListeningTestPage;
