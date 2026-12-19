import React, { useCallback, useEffect, useState } from "react";
import parse from "html-react-parser";
import type { Question } from "../pages/ReadingTestPage";
import { sanitizeContent } from "../lib/utils";
import { useHighlighter } from "../hooks/useHighlight";
import SelectionToolbar from "./SelectionToolbar";
import ActionToolbar from "./ActionToolbar";
import NoteEditor from "./NoteEditor";
import { Note } from "../../types";
import TranslationPopup from "./TranslationPopup";
import AddFlashcardDialog from "./ui/flashcards/AddFlashcardDialog";
import { useFlashcard } from "../hooks/useFlashcard";
import { FaCheck, FaCheckCircle, FaEye, FaEyeSlash, FaTimesCircle } from "react-icons/fa";

interface MatchingHeaderQuestionProps {
  questions: Question[];
  userAnswers: Record<string, string>;
  onChange: (qNum: string, value: string | null) => void;
  submitted: boolean;
  highlightedQ?: string | number | null;
}

const MatchingHeaderQuestion: React.FC<MatchingHeaderQuestionProps> = ({
  questions,
  userAnswers,
  onChange,
  submitted,
  highlightedQ,
}) => {
  interface AnswerStatusItem {
    userAnswer: string | null;
    isCorrect: boolean;
    correctAnswer: string;
  }

  type AnswerStatus = Record<string, AnswerStatusItem>;

  const [answerStatus, setAnswerStatus] = useState<AnswerStatus>({});
  const [showAnswers, setShowAnswers] = useState(false);
  const [expandedAnswers, setExpandedAnswers] = useState<Record<string, boolean>>({});
  // Highlight/note logic cho toàn bộ group Matching Header
  const notesKey = `${questions[0]?.number ?? "matching-header"}-matching-header-notes`;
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
    const saved = localStorage.getItem(notesKey);
    if (saved) {
      try {
        setInitialNotes(JSON.parse(saved));
      } catch {
        setInitialNotes([]);
      }
    }
  }, [notesKey]);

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

  const calculateAnswerStatus = useCallback(() => {
    const status: AnswerStatus = {};

    questions.forEach((question) => {
      const qNum = question.number.toString();
      const correctAnswer =
        question.answers && question.answers.length > 0 ? question.answers[0] : "";
      const userAnswer = userAnswers[qNum] || null;
      const isCorrect =
        userAnswer && correctAnswer
          ? userAnswer.toLowerCase().trim() === correctAnswer.toLowerCase().trim()
          : false;

      status[qNum] = { userAnswer, isCorrect, correctAnswer };
    });

    setAnswerStatus(status);
  }, [questions, userAnswers]);

  const getCorrectAnswer = useCallback(
    (qNum: string): string => {
      const question = questions.find((q) => q.number.toString() === qNum);
      return question?.answers && question.answers.length > 0 ? question.answers[0] : "";
    },
    [questions]
  );

  const isAnswerCorrect = useCallback(
    (qNum: string): boolean | null => {
      if (!showAnswers) return null;
      const status = answerStatus[qNum];
      return status ? status.isCorrect : null;
    },
    [showAnswers, answerStatus]
  );

  const toggleShowCorrectAnswer = useCallback((qNum: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedAnswers((prev) => ({
      ...prev,
      [qNum]: !prev[qNum],
    }));
  }, []);

  useEffect(() => {
    if (submitted) {
      setShowAnswers(true);
      calculateAnswerStatus();
    } else {
      setShowAnswers(false);
      setAnswerStatus({});
      setExpandedAnswers({});
    }
  }, [submitted, calculateAnswerStatus]);

  const handleDeleteNote = () => {
    if (activeNote) actions.deleteNote(activeNote.id);
  };

  return (
    <div className="matching-header-questions-container" ref={panelRef}>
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

      {questions.map((q) => {
        const qNum = String(q.number);
        const value = userAnswers[qNum] || "";
        const correctAnswer = getCorrectAnswer(qNum);
        const isCorrect = isAnswerCorrect(qNum);
        const showCorrect = expandedAnswers[qNum] || false;
        return (
          <div key={qNum} className="matching-header-question-item">
            <div
              className={
                "dragdrop-blank-matching-header" +
                (!value ? " dragdrop-blank-empty" : "") +
                (highlightedQ == qNum ? " dragdrop-blank-highlight" : "")
              }
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (submitted) return;
                const dropped = e.dataTransfer.getData("text/plain");
                if (dropped) onChange(qNum, dropped);
              }}
            >
              {value ? (
                <span className="dragdrop-filled">
                  {showAnswers && isCorrect !== null && (

                    <>
                      {isCorrect
                        ? <FaCheckCircle color="#43a047" size={22} title="Correct" />
                        : <FaTimesCircle color="#e53935" size={22} title="Incorrect" />
                      }
                    </>
                  )}

                  <span className="dragdrop-answer-text">{value}</span>

                  {showAnswers && isCorrect === false && correctAnswer && (
                    <span
                      className={`dragdrop-view-answer ${showCorrect ? "active" : ""}`}
                      onClick={(e) => toggleShowCorrectAnswer(qNum, e)}
                      title={showCorrect ? "Hide correct answer" : "Show correct answer"}
                    >
                      {showCorrect ? <FaEyeSlash /> : <FaEye />}
                    </span>
                  )}

                  {showCorrect && correctAnswer && (
                    <span
                      className="dragdrop-correct-answer-popup"
                      title={`Correct answer: ${correctAnswer}`}
                    >
                      <span className="dragdrop-correct-answer-icon">
                        <FaCheck />
                      </span>
                      <span className="dragdrop-correct-answer-text">{correctAnswer}</span>
                    </span>
                  )}
                  {!submitted && (
                    <button
                      className="dragdrop-remove"
                      onClick={() => onChange(qNum, null)}
                      type="button"
                    >
                      ×
                    </button>
                  )}
                </span>
              ) : showAnswers ? (
                <span className="dragdrop-filled">
                  <span className="dragdrop-placeholder">Your answer</span>
                  {correctAnswer && (
                    <>
                      <span
                        className={`dragdrop-view-answer ${showCorrect ? "active" : ""}`}
                        onClick={(e) => toggleShowCorrectAnswer(qNum, e)}
                        title={showCorrect ? "Hide correct answer" : "Show correct answer"}
                      >
                        {showCorrect ? <FaEyeSlash /> : <FaEye />}
                      </span>
                      {showCorrect && (
                        <span
                          className="dragdrop-correct-answer-popup"
                          title={`Correct answer: ${correctAnswer}`}
                        >
                          <span className="dragdrop-correct-answer-icon">
                            <FaCheck />
                          </span>
                          <span className="dragdrop-correct-answer-text">{correctAnswer}</span>
                        </span>
                      )}
                    </>
                  )}
                </span>
              ) : (
                <span className="dragdrop-placeholder">Your answer</span>
              )}
            </div>
            <div className="question-text">
              <strong className={highlightedQ == qNum ? "qnum-highlight" : "qnum-normal"}>
                {qNum}.
              </strong>
              <div className="tinymce-content">
                {parse(sanitizeContent(q.question))}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default MatchingHeaderQuestion;
