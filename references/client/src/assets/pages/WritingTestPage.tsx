import React, { useEffect, useRef, useState } from 'react';
import '../css/testLayout.css';
import ConfirmDialog from '../components/ConfirmDialog';
import PassagePanel from '../components/PassagePanel';
import { FaArrowsAltH, FaBars, FaHome, FaLightbulb, FaSpinner } from 'react-icons/fa';
import { me } from '../hooks/use-user';
import OptionsModal from '../components/OptionsModal';
import { capitalizeFirstLetter, separateLettersAndNumbers } from '../utils/helpers';
import { sanitizeContent } from '../lib/utils';
import ExamSystemFooter from '../components/ExamSystemFooter';



export interface MatchTableColumn {
  key: string;
  label: string;
}

export interface WritingTest {
  id: string;
  title: string;
  time: number;
  passage: string[];
  sampleAnswer?: string;
}

export interface GradingResult {
  score: number;
  feedback: string;
  criteria: {
    task_achievement: number;
    coherence_cohesion: number;
    lexical_resource: number;
    grammatical_range_accuracy: number;
  };
  suggestions: string[];
}

export interface WritingTestPageProps {
  skill: string;
  part: string;
  id: string;
}

const WritingTestPage: React.FC<WritingTestPageProps> = ({ skill, part, id }) => {
  const [isOptionsOpen, setIsOptionsOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [score, setScore] = useState(0);
  const [leftWidth, setLeftWidth] = useState<number>(() => {
    if (typeof window !== "undefined") {
      return Math.floor(window.innerWidth / 2);
    }
    return 700;
  });
  const [isResizing, setIsResizing] = useState(false);
  const [showSampleAnswer, setShowSampleAnswer] = useState(false);
  const [testData, setTestData] = useState<WritingTest | null>({
    id: "",
    title: "",
    time: 0,
    passage: [],
    sampleAnswer: "",
  });
  const [userAnswer, setUserAnswer] = useState("");
  const [gradingResult, setGradingResult] = useState<GradingResult | null>(null);
  const [isGrading, setIsGrading] = useState(false);

  const [isConfirmOpen, setIsConfirmOpen] = useState(false);

  const currentUserInfo = me();


  useEffect(() => {
    const fetchData = async () => {
      try {
        // L?y token t? session/local storage n?u c?n
        const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
        // S? d?ng apiRequest t? queryClient
        const { apiRequest } = await import("@/assets/lib/queryClient");
        const data = await apiRequest("GET", `/api/section/${id}`, undefined, token);
        // console.log(data);
        if (data && data.id) {
          // Parse passage n?u l� string
          let passage = data.examContent;
          // if (typeof passage === 'string') {
          //   try {
          //     passage = JSON.parse(passage);
          //   } catch {
          //     passage = [passage];
          //   }
          // }
          passage = [passage];
          setTestData({
            id: data.id,
            title: data.title,
            time: typeof data.time === "string" ? Number(data.time) : data.time,
            passage: passage,
            sampleAnswer: data.sampleAnswer || "",
          });
        } else {
          // console.log("else");
          setTestData({
            id: data.id,
            title: data.title,
            time: typeof data.time === "string" ? Number(data.time) : data.time,
            passage: [],
            sampleAnswer: data.sampleAnswer || "",
          });
        }
      } catch (error) {
        setTestData(null);
      }
    };
    fetchData();
  }, []);

  useEffect(() => {
    if (isResizing) {
      document.body.classList.add('resizing');
    } else {
      document.body.classList.remove('resizing');
    }
  }, [isResizing]);


  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) return;
      const mainContainer = document.getElementById('main-container');
      if (!mainContainer) return;
      const rect = mainContainer.getBoundingClientRect();
      const newWidth = e.clientX - rect.left;
      if (newWidth >= 300 && newWidth <= rect.width - 300) {
        setLeftWidth(newWidth);
      }
    };

    const handleMouseUp = () => setIsResizing(false);

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing]);



  return (
    <div className="writing-app">
      {/* ===== HEADER CH�NH (THANH TR�N C�NG) ===== */}
      <nav className="top-menu-simple">
        <div className="menu-content">
          <div className="left-section">
            <div className="test-info">
              <h2>{testData?.title}</h2>
              <div className="user-info">
                <span>Test taker ID: {currentUserInfo?.data?.firstName} {currentUserInfo?.data?.lastName}</span>
              </div>


            </div>
          </div>

          <div className="right-section">
            <button
                className="answer-toggle-btn"
                onClick={() => setShowSampleAnswer((current) => !current)}
                title={showSampleAnswer ? "Hide sample answer" : "Show sample answer"}
                aria-pressed={showSampleAnswer}
              >
                <FaLightbulb className={`answer-lightbulb${showSampleAnswer ? ' is-on' : ''}`} aria-hidden="true" />
                Answers or ideas
              </button>
            <button className="icon-btn" onClick={() => setIsOptionsOpen(true)}>
              <FaBars />
            </button>
          </div>
        </div>
      </nav>

      {/* ===== HEADER C?A PH?N THI (PART 2) ===== */}
      <div className="page-content">
        <header className="header-section">
          <div className="header-block" style={{ backgroundColor: '#F1F2EC' }}>
            <div className="header-title">Part {capitalizeFirstLetter(separateLettersAndNumbers(part))}</div>
            <div className="header-desc">You should spend about {capitalizeFirstLetter(separateLettersAndNumbers(part)) === '1' ? 20 : 60} minutes on this task. Write at least 150 words.</div>
          </div>
        </header>
      </div>


      <main id="main-container" className="main-container">
        {/* <PassagePanel passage={testData?.passage!!} width={leftWidth} /> */}
        <div
          className="tinymce-content left-panel" // Th�m class left-panel d? d?ng b? style
          style={{ width: `${leftWidth}px`, overflowY: 'auto', padding: '1rem' }} // S? d?ng style cho width
          dangerouslySetInnerHTML={{
            __html: sanitizeContent(testData?.passage[0] || "") || "No content available",
          }}
        />
        <div id="resize-bar" className="resize-bar" onMouseDown={() => setIsResizing(true)}>
          <div className="resize-bar-left"></div>
          <div className="resize-bar-right"></div>
          <span className="resize-icon"><FaArrowsAltH /></span>
        </div>
        <section id="right-panel" className="right-panel">
          {isGrading && (
            <div className="flex flex-col items-center justify-center p-8 mb-4 bg-gray-50 rounded-lg border border-gray-200">
              <FaSpinner className="animate-spin text-blue-600 text-3xl mb-3" />
              <span className="text-gray-600 font-medium">AI is grading your essay...</span>
            </div>
          )}

          <div
            style={{
              position: 'relative',
              flex: 1,
              height: '100%',
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                height: 'calc(100% - 42px)',
                minHeight: 0,
                overflow: 'visible',
                visibility: showSampleAnswer ? 'hidden' : 'visible',
                pointerEvents: showSampleAnswer ? 'none' : 'auto',
              }}
            >
              <textarea
                style={{
                  flex: 1,
                  width: '100%',
                  padding: '15px',
                  fontSize: '1rem',
                  border: '1px solid black',
                  borderRadius: '8px',
                  resize: 'none',
                  outline: 'none',
                  minHeight: submitted ? '300px' : 0
                }}
                value={userAnswer}
                onChange={(e) => setUserAnswer(e.target.value)}
                placeholder="Type your answer here..."
                readOnly={submitted}
              />
              <div
                aria-live="polite"
                style={{ flexShrink: 0, marginTop: '8px', padding: '8px 2px 0', borderTop: '1px solid #D9E2F0', textAlign: 'right', fontSize: '0.875rem', fontWeight: 600, color: '#667085' }}
              >
                Word Count: {userAnswer.trim() === '' ? 0 : userAnswer.trim().split(/\s+/).length}
              </div>
            </div>

            {showSampleAnswer && testData?.sampleAnswer ? (
              <div
                className="mb-6 p-6 bg-amber-50 rounded-xl shadow-sm border border-amber-200"
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  height: '100%',
                  overflow: 'hidden',
                  zIndex: 2,
                }}
              >
                <div className="flex items-center justify-between mb-4" style={{ flex: '0 0 auto' }}>
                  <div>
                    <h3 className="text-lg font-bold text-amber-900">Sample Answer</h3>
                    <p className="text-sm text-amber-700">Reference answer for this writing task</p>
                  </div>
                </div>
                <div
                  className="tinymce-content flex-1 overflow-y-auto rounded-lg bg-white p-4 border border-amber-100"
                  style={{ minHeight: 0, height: '100%' }}
                  dangerouslySetInnerHTML={{
                    __html: sanitizeContent(testData.sampleAnswer) || "No sample answer available",
                  }}
                />
              </div>
            ) : null}
          </div>

          {!isGrading && gradingResult && (
            <div className="mb-6 p-6 bg-white rounded-xl shadow-sm border border-gray-200">
              <div className="flex items-center justify-between mb-6 border-b pb-4">
                <div>
                  <h3 className="text-lg font-bold text-gray-800">AI Assessment</h3>
                  <p className="text-sm text-gray-500">Based on IELTS criteria</p>
                </div>
                <div className="flex flex-col items-end">
                  <span className="text-xs text-gray-500 uppercase tracking-wider font-semibold">Band Score</span>
                  <span className="text-4xl font-extrabold text-blue-600">{gradingResult.score}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
                {gradingResult.criteria && Object.entries(gradingResult.criteria).map(([key, value]) => (
                  <div key={key} className="bg-gray-50 p-3 rounded-lg border border-gray-100 text-center">
                    <div className="text-[10px] text-gray-500 uppercase mb-1 font-bold tracking-wide">{key.replace(/_/g, ' ')}</div>
                    <div className="font-bold text-gray-800 text-lg">{value}</div>
                  </div>
                ))}
              </div>

              <div className="space-y-5">
                <div>
                  <h4 className="font-bold text-gray-800 mb-2 flex items-center gap-2">
                    <span>??</span> General Feedback
                  </h4>
                  <p className="text-gray-700 text-sm leading-relaxed bg-blue-50 p-4 rounded-lg border border-blue-100">
                    {gradingResult.feedback}
                  </p>
                </div>

                {gradingResult.suggestions && gradingResult.suggestions.length > 0 && (
                  <div>
                    <h4 className="font-bold text-gray-800 mb-2 flex items-center gap-2">
                      <span>??</span> Suggestions
                    </h4>
                    <ul className="space-y-2">
                      {gradingResult.suggestions.map((suggestion, idx) => (
                        <li key={idx} className="flex items-start gap-2 text-sm text-gray-600 bg-green-50 p-2 rounded border border-green-100">
                          <span className="mt-1.5 w-1.5 h-1.5 bg-green-500 rounded-full flex-shrink-0" />
                          <span>{suggestion}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )}

        </section>
      </main>

      <ExamSystemFooter onExit={() => setIsConfirmOpen(true)} />
      <OptionsModal
        isOpen={isOptionsOpen}
        onClose={() => setIsOptionsOpen(false)}
      />
      <ConfirmDialog
        open={isConfirmOpen}
        title="Exit writing test?"
        message="Are you sure you want to leave this writing test?"
        confirmText="Exit"
        cancelText="Stay"
        onConfirm={() => {
          setIsConfirmOpen(false);
          window.history.back();
        }}
        onCancel={() => setIsConfirmOpen(false)} />


    </div>
  );
};

export default WritingTestPage;
