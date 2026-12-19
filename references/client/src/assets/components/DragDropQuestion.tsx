import React, { useEffect, useState, useRef, Fragment, useMemo, useCallback } from "react";
import "../css/DragDropQuestion.css";
import type { Question } from "../pages/ReadingTestPage";
import { useHighlighter } from "../hooks/useHighlight";
import SelectionToolbar from "./SelectionToolbar";
import ActionToolbar from "./ActionToolbar";
import NoteEditor from "./NoteEditor";
import { Note } from "../../types";
import TranslationPopup from "./TranslationPopup";
import ZoomableImage from "./ZoomableImage";
import AddFlashcardDialog from "./ui/flashcards/AddFlashcardDialog";
import { useFlashcard } from "../hooks/useFlashcard";
import { FaLightbulb, FaCheckCircle, FaTimesCircle } from "react-icons/fa";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

interface DragDropQuestionProps {
  paragraph?: string;
  choices?: string[];
  questions: Question[];
  userAnswers: Record<string, string>;
  onChange: (blankNum: string, value: string | null) => void;
  submitted: boolean;
  highlightedQ?: string | number | null;
}

interface AnswerStatus {
  [key: string]: {
    userAnswer: string | null;
    isCorrect: boolean;
    correctAnswer: string;
  }
}

const DragDropQuestion: React.FC<DragDropQuestionProps> = ({
  paragraph,
  choices,
  questions,
  userAnswers,
  onChange,
  submitted,
  highlightedQ,
}) => {
  const used = Object.values(userAnswers);
  const usedSet = useMemo(() => new Set(used), [used]);
  const blankRefs = useRef<Record<string, HTMLSpanElement | null>>({});
  const containerRef = useRef<HTMLDivElement | null>(null);
  const resizeBarRef = useRef<HTMLDivElement | null>(null);
  const isResizingRef = useRef(false);
  const [leftRatio, setLeftRatio] = useState<number>(0.55);

  // State để lưu trạng thái đáp án
  const [answerStatus, setAnswerStatus] = useState<AnswerStatus>({});
  const [showAnswers, setShowAnswers] = useState(false);
  const [openAnswerFor, setOpenAnswerFor] = useState<string | null>(null);

  // Highlight / Note logic
  const notesKey = `${questions[0]?.number ?? "dragdrop"}-dragdrop-notes`;
  const [initialNotes, setInitialNotes] = useState<Note[]>([]);

  const {
    isFlashcardOpen,
    setIsFlashcardOpen,
    flashcardWord,
    handleAddFlashcard,
    addFlashcardMutation,
    handleDialogToast
  } = useFlashcard();

  useEffect(() => {
    const savedNotes = localStorage.getItem(notesKey);
    if (savedNotes) {
      try {
        setInitialNotes(JSON.parse(savedNotes));
      } catch {
        setInitialNotes([]);
      }
    }
  }, []);

  const {
    panelRef,
    selectionPopup,
    highlightAction,
    activeNote,
    editingContent,
    setEditingContent,
    translationPopup,
    actions,
  } = useHighlighter(initialNotes, notesKey, undefined, {
    sourceLabel: questions.length > 0 ? `Questions ${questions[0].number}${questions.length > 1 ? `–${questions[questions.length - 1].number}` : ""}` : undefined,
    sourceOrder: questions[0]?.number ?? 0,
  });

  // Resizing logic
  // Xử lý hiển thị đáp án khi submit
  useEffect(() => {
    const onPointerMove = (e: PointerEvent | MouseEvent) => {
      if (!isResizingRef.current || !containerRef.current || !resizeBarRef.current) return;

      const rect = containerRef.current.getBoundingClientRect();
      const barWidth = resizeBarRef.current.getBoundingClientRect().width || 18;
      const minRatio = rect.width < 1200 ? 0.16 : 0.2;
      const maxRatio = rect.width < 1200 ? 0.78 : 0.82;
      const nextRatio = (e.clientX - rect.left) / Math.max(rect.width - barWidth, 1);

      setLeftRatio(Math.min(Math.max(nextRatio, minRatio), maxRatio));
    };

    const onPointerUp = () => {
      isResizingRef.current = false;
      document.body.classList.remove("dragdrop-resizing");
    };

    document.addEventListener("pointermove", onPointerMove as EventListener);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("pointercancel", onPointerUp);
    document.addEventListener("mousemove", onPointerMove as EventListener);
    document.addEventListener("mouseup", onPointerUp);

    return () => {
      document.removeEventListener("pointermove", onPointerMove as EventListener);
      document.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("pointercancel", onPointerUp);
      document.removeEventListener("mousemove", onPointerMove as EventListener);
      document.removeEventListener("mouseup", onPointerUp);
    };
  }, []);

  useEffect(() => {
    if (submitted) {
      setShowAnswers(true);
      setOpenAnswerFor(null);
      calculateAnswerStatus();
    } else {
      setShowAnswers(false);
      setAnswerStatus({});
      setOpenAnswerFor(null);
    }
  }, [submitted]);

  // Tính toán trạng thái đáp án
  const calculateAnswerStatus = useCallback(() => {
    const status: AnswerStatus = {};

    questions.forEach((question) => {
      const blankNum = question.number.toString();

      // Lấy đáp án đúng từ question.answers
      const correctAnswer = question.answers && question.answers.length > 0
        ? question.answers[0]
        : '';

      const userAnswer = userAnswers[blankNum] || null;

      // Kiểm tra đúng/sai
      const isCorrect = userAnswer && correctAnswer
        ? userAnswer.toLowerCase().trim() === correctAnswer.toLowerCase().trim()
        : false;

      status[blankNum] = {
        userAnswer,
        isCorrect,
        correctAnswer,
      };
    });

    setAnswerStatus(status);
  }, [questions, userAnswers]);

  // Lấy đáp án đúng cho một blank
  const getCorrectAnswer = useCallback((blankNum: string): string => {
    const question = questions.find(q => q.number.toString() === blankNum);
    return question?.answers && question.answers.length > 0 ? question.answers[0] : '';
  }, [questions]);

  // Kiểm tra câu trả lời đúng/sai
  const isAnswerCorrect = useCallback((blankNum: string): boolean | null => {
    if (!showAnswers) return null;
    const status = answerStatus[blankNum];
    return status ? status.isCorrect : null;
  }, [showAnswers, answerStatus]);

  // Validate props trong development
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return;
    if (!paragraph) {
      console.warn('DragDropQuestion: paragraph is missing');
    }
    if (!choices?.length) {
      console.warn('DragDropQuestion: choices is empty');
    }
  }, [paragraph, choices]);

  /** Parse HTML and inject drag-drop blanks */
  const parseParagraph = useCallback((htmlString: string) => {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(htmlString, "text/html");
      const nodes: React.ReactNode[] = [];

      const traverse = (node: ChildNode | Node): React.ReactNode => {
        if (node.nodeType === Node.TEXT_NODE) {
          const text = node.textContent || "";
          const parts = text.split(/(\{+\s*\d+\s*\}+)/g);

          return parts.map((part, idx) => {
            const match = part.match(/^\{+\s*(\d+)\s*\}+$/);
            if (match) {
              const num = match[1];
              const value = userAnswers[num] || "";
              const correctAnswer = getCorrectAnswer(num);
              const isCorrect = isAnswerCorrect(num);
              const isAnswerOpen = openAnswerFor === num;
              const shouldShowAnswerButton = showAnswers && !!correctAnswer && isCorrect === false;

              // Xác định className dựa trên trạng thái
              let blankClassName = "dragdrop-blank";
              if (value) {
                blankClassName += " dragdrop-blank-filled";
              }
              if (highlightedQ == num) {
                blankClassName += " dragdrop-blank-highlight";
              }
              if (showAnswers) {
                if (isCorrect === true) {
                  blankClassName += " dragdrop-blank-correct";
                } else if (isCorrect === false) {
                  blankClassName += " dragdrop-blank-incorrect";
                }
              }

              return (
                <span
                  key={`blank-${num}-${idx}`}
                  ref={(el) => (blankRefs.current[num] = el)}
                  className={blankClassName}
                  role="button"
                  aria-label={`Blank ${num}`}
                  aria-describedby={value ? `Filled: ${value}` : 'Empty'}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (submitted) return;
                    const dropped = e.dataTransfer.getData("text/plain");
                    if (dropped) onChange(num, dropped);
                  }}
                >
                  {value ? (
                    <span
                      className="dragdrop-filled"
                      draggable={!submitted}
                      onDragStart={(e) => {
                        if (submitted) {
                          e.preventDefault();
                          return;
                        }
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", value);
                        e.dataTransfer.setData("dragdrop/remove-blank", num);
                      }}
                      onDragEnd={(e) => {
                        if (submitted) return;
                        if (e.dataTransfer.dropEffect === "none") {
                          onChange(num, null);
                        }
                      }}
                    >
                      {/* Icon trạng thái đúng/sai */}
                      {showAnswers && (
                        <span

                        >
                          {isCorrect
                            ? <FaCheckCircle color="#43a047" size={22} title="Correct" />
                            : <FaTimesCircle color="#e53935" size={22} title="Incorrect" />
                          }
                        </span>
                      )}

                      {/* Nội dung câu trả lời */}
                      <span className="dragdrop-answer-text">{value}</span>
                    </span>
                  ) : (
                    <span className="dragdrop-filled">
                      {/* Chỉ hiển thị số, không có chữ "Câu" */}
                      <span className="dragdrop-placeholder">
                        {num}
                      </span>

                      {/* Icon xem đáp án đúng cho ô chưa trả lời */}
                    </span>
                  )}

                  {shouldShowAnswerButton && (
                    <Popover
                      open={isAnswerOpen}
                      onOpenChange={(open) => setOpenAnswerFor(open ? num : null)}
                    >
                      <PopoverTrigger asChild>
                        <button
                          type="button"
                          className={`dragdrop-answer-btn ${isAnswerOpen ? "active" : ""}`}
                          aria-label={isAnswerOpen ? "Hide correct answer" : "Show correct answer"}
                          title={isAnswerOpen ? "Hide correct answer" : "Show correct answer"}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <FaLightbulb size={12} />
                        </button>
                      </PopoverTrigger>
                      <PopoverContent
                        side="top"
                        align="start"
                        sideOffset={8}
                        collisionPadding={10}
                        className="w-auto max-w-[min(340px,calc(100vw-24px))] p-3"
                      >
                        <div className="space-y-2 text-sm">
                          <div className="flex items-center justify-between border-b border-border pb-1.5">
                            <span className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                              Correct answer
                            </span>
                          </div>
                          {value && (
                            <div className="text-xs text-muted-foreground">
                              Your answer: <span className="line-through">{value}</span>
                            </div>
                          )}
                          <div className="break-words font-semibold text-green-700">{correctAnswer}</div>
                        </div>
                      </PopoverContent>
                    </Popover>
                  )}
                </span>
              );
            }
            return part;
          });
        }

        // Check if the node is an image tag
        if (node.nodeName.toLowerCase() === 'img') {
          const el = node as HTMLImageElement;
          return (
            <ZoomableImage src={el.src} alt={el.alt} />
          );
        }

        if (node.nodeType === Node.ELEMENT_NODE) {
          const el = node as HTMLElement;

          // Sao chép tất cả các thuộc tính từ HTML element
          const props: Record<string, any> = {};
          for (const attr of Array.from(el.attributes)) {
            props[attr.name === "class" ? "className" : attr.name] = attr.value;
          }

          // Chuyển đổi chuỗi style thành object
          if (props.style && typeof props.style === "string") {
            props.style = props.style
              .split(";")
              .reduce((acc: Record<string, string>, rule: string) => {
                const [key, value] = rule.split(":");
                if (key && value) {
                  const camelKey = key.trim().replace(/-([a-z])/g, (g) => g[1].toUpperCase());
                  acc[camelKey] = value.trim();
                }
                return acc;
              }, {});
          }

          const children = Array.from(el.childNodes).map((child, i) => (
            <Fragment key={i}>{traverse(child)}</Fragment>
          ));

          return React.createElement(el.tagName.toLowerCase(), props, ...children);
        }

        return null;
      };

      doc.body.childNodes.forEach((node, idx) => {
        const parsed = traverse(node);
        if (Array.isArray(parsed)) {
          nodes.push(...parsed);
        } else if (parsed) {
          nodes.push(<React.Fragment key={idx}>{parsed}</React.Fragment>);
        }
      });

      return nodes;
    } catch (error) {
      console.error("Error parsing paragraph:", error);
      return <div className="dragdrop-error">Error displaying content</div>;
    }
  }, [userAnswers, highlightedQ, showAnswers, openAnswerFor, getCorrectAnswer, isAnswerCorrect, submitted, onChange]);

  // Sử dụng useMemo để tối ưu hiệu suất
  const parsedContent = useMemo(() => {
    return paragraph ? parseParagraph(paragraph) : null;
  }, [paragraph, parseParagraph]);

  const handleDeleteNote = useCallback(() => {
    if (activeNote) actions.deleteNote(activeNote.id);
  }, [activeNote, actions]);

  // Tính toán thống kê kết quả
  const answerStats = useMemo(() => {
    const total = questions.length;
    const correct = Object.values(answerStatus).filter(status => status.isCorrect).length;
    const incorrect = total - correct;
    return { total, correct, incorrect };
  }, [answerStatus, questions.length]);

  return (
    <div className="dragdrop-question">
      <SelectionToolbar
        position={selectionPopup}
        onHighlight={actions.addHighlight}
        onNote={actions.addNote}
        onTranslate={actions.translateSelection}
        showFlashcard={false}
        onAddFlashcard={() => {
          handleAddFlashcard();
          actions.closeNotePopup();
        }}
      />
      <ActionToolbar
        state={highlightAction}
        onDeleteHighlight={actions.deleteHighlight}
        onDeleteAllHighlights={actions.deleteAllHighlights}
      />
      {activeNote && (
        <NoteEditor
          note={activeNote}
          content={editingContent}
          setContent={setEditingContent}
          onSave={actions.saveNoteContent}
          onClose={actions.closeNotePopup}
          onDelete={handleDeleteNote}
        />
      )}
      <TranslationPopup
        visible={translationPopup.visible}
        top={translationPopup.top}
        left={translationPopup.left}
        originalText={translationPopup.originalText}
        translatedText={translationPopup.translatedText}
        position={translationPopup.position}
        onClose={actions.closeTranslationPopup}
      />

      <AddFlashcardDialog
        isOpen={isFlashcardOpen}
        onClose={() => setIsFlashcardOpen(false)}
        onAdd={(data) => addFlashcardMutation.mutate(data)}
        isAdding={addFlashcardMutation.isPending}
        onToast={handleDialogToast}
        initialWord={flashcardWord}
      />


      <div className="dragdrop-scroll-shell">
        <div className="dragdrop-flex-container" ref={containerRef}>
          <div
            ref={panelRef}
            className="dragdrop-paragraph tinymce-content"
            style={{ ["--dragdrop-paragraph-width" as any]: `${leftRatio * 100}%` } as React.CSSProperties}
          >
            {parsedContent}
          </div>

          <div
            ref={resizeBarRef}
            className="dragdrop-resize-bar"
            onPointerDown={(e) => {
              e.preventDefault();
              isResizingRef.current = true;
              document.body.classList.add("dragdrop-resizing");
              (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
            }}
            onMouseDown={(e) => {
              e.preventDefault();
              isResizingRef.current = true;
              document.body.classList.add("dragdrop-resizing");
            }}
            role="separator"
            aria-label="Resize drag and drop columns"
            aria-orientation="vertical"
            tabIndex={0}
          >
            <span className="dragdrop-resize-icon">↔</span>
          </div>

          <div className="dragdrop-choices">
            {choices?.map((choice) => {
              const isUsed = usedSet.has(choice);
              const isHidden = isUsed;

              return (
                <div
                  key={choice}
                  className={`dragdrop-choice ${submitted ? "dragdrop-choice-disabled" : ""}${isHidden ? " dragdrop-choice-hidden" : ""}`}
                  draggable={!submitted && !isUsed}
                  aria-hidden={isHidden}
                  onDragStart={(e) => {
                    if (submitted || isUsed) {
                      e.preventDefault();
                      return;
                    }
                    e.dataTransfer.setData("text/plain", choice);
                  }}
                >
                  {choice}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export default DragDropQuestion;
