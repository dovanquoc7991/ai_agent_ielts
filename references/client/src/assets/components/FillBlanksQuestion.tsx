import React, { useEffect, useRef, useState } from "react";
import parse, {
  domToReact,
  HTMLReactParserOptions,
  Element,
  Text,
} from "html-react-parser";
import { useHighlighter } from "../hooks/useHighlight";
import SelectionToolbar from "./SelectionToolbar";
import ActionToolbar from "./ActionToolbar";
import NoteEditor from "./NoteEditor";
import { Note } from "../../types";
import "../css/FillBlanksQuestion.css";
import TranslationPopup from "./TranslationPopup";
import { sanitizeContent, isFillBlankAnswerCorrect } from "../lib/utils";
import AddFlashcardDialog from "./ui/flashcards/AddFlashcardDialog";
import { useFlashcard } from "../hooks/useFlashcard";
import { FaCheckCircle, FaTimesCircle, FaMinusCircle, FaLightbulb } from "react-icons/fa";
import CorrectAnswerPopup from "./CorrectAnswerPopup";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

interface Props {
  paragraph: string;
  userAnswers: Record<string, string>;
  onChange: (number: string, value: string) => void;
  onBlankFocus?: (number: string) => void;
  submitted: boolean;
  highlightedBlank?: string | number | null;
  correctAnswersMap: Record<string, string[]>;
  tableSpacerVariant?: "small" | "large";
  notesSourceLabel?: string;
  notesSourceOrder?: number;
}

const blankTextWidthCache = new Map<string, number>();

function getMeasuredTextWidth(text: string, fontSizePx: number) {
  const cacheKey = `${fontSizePx}:${text}`;
  const cached = blankTextWidthCache.get(cacheKey);
  if (cached !== undefined) return cached;

  let width = text.length * fontSizePx * 0.62;

  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (context) {
      context.font = `${fontSizePx}px Arial`;
      width = context.measureText(text).width;
    }
  }

  blankTextWidthCache.set(cacheKey, width);
  return width;
}

function getBlankInputWidth(value: string, placeholder: string) {
  const fontSizePx =
    typeof window !== "undefined"
      ? Number.parseFloat(window.getComputedStyle(document.body).fontSize || "16")
      : 16;
  const visibleText = (value || placeholder || "").trim() || "88";
  const measuredTextWidth = getMeasuredTextWidth(visibleText, fontSizePx);
  const measuredPlaceholderWidth = getMeasuredTextWidth(placeholder || "88", fontSizePx);

  // Add space for inner padding and keep a comfortable minimum width.
  const widthPx = Math.max(
    measuredTextWidth + 52,
    measuredPlaceholderWidth + 52,
    fontSizePx * 6
  );

  return Math.min(Math.ceil(widthPx), 360);
}

const FillBlanksQuestion: React.FC<Props> = ({
  paragraph,
  userAnswers,
  onChange,
  onBlankFocus,
  submitted,
  highlightedBlank,
  correctAnswersMap,
  tableSpacerVariant = "small",
  notesSourceLabel,
  notesSourceOrder,
}) => {
  const hasTable = /<table[\s>]/i.test(paragraph);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [showAnswerFor, setShowAnswerFor] = useState<string | null>(null);

  // Highlight & Note logic
  const notesKey = `${notesSourceOrder ?? "fillblanks"}-fillblanks-notes`;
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
  }, [notesKey]);

  const {
    panelRef,
    notes,
    selectionPopup,
    highlightAction,
    activeNote,
    editingContent,
    setEditingContent,
    translationPopup,
    actions,
  } = useHighlighter(initialNotes, notesKey, undefined, {
    sourceLabel: notesSourceLabel,
    sourceOrder: notesSourceOrder,
  });

  // Effect để đóng popup khi click ra ngoài
  // Effect để focus vào input khi chưa nộp bài
  useEffect(() => {
    if (!submitted && highlightedBlank && inputRefs.current[highlightedBlank]) {
      inputRefs.current[highlightedBlank]?.focus({ preventScroll: true });
    }
  }, [highlightedBlank, submitted]);

  // Effect để scroll tới input wrapper, hoạt động cả trước và sau khi nộp bài
  // Hàm điều chỉnh vị trí popup để không bị tràn màn hình

  // Hàm thay thế {n} bằng <input>
  const replaceBlanks = (text: string) => {
    const regex = /\{+\s*(\d+)\s*\}+/g;
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    let match;

    while ((match = regex.exec(text)) !== null) {
      const start = match.index;
      const end = regex.lastIndex;
      const blankNumber = match[1];

      const userAnswer = userAnswers[blankNumber] || "";
      const correctAnswers = correctAnswersMap[blankNumber] || [];
      const isCorrect = isFillBlankAnswerCorrect(userAnswer, correctAnswers);
      const isAnswered = userAnswer.trim() !== "";
      const inputWidth = getBlankInputWidth(userAnswer, String(blankNumber));

      // Text trước {n}
      if (start > lastIndex) {
        parts.push(text.slice(lastIndex, start));
      }

      // Thêm input thay cho {n}
      parts.push(
        <span
          className={`fillblanks-input-wrapper ${String(highlightedBlank) === blankNumber ? 'highlighted' : ''}`}
          key={`blank-${blankNumber}-${start}`}
          data-blank-number={blankNumber} // Thêm data attribute để scroll
        >
          <span className="fillblanks-input-shell">
            <input
              className={`fillblanks-input ${String(highlightedBlank) === blankNumber ? 'highlighted' : ''}`}
              ref={(el) => (inputRefs.current[blankNumber] = el)}
              value={userAnswers[blankNumber] || ""}
              onFocus={() => onBlankFocus?.(String(blankNumber))}
              onChange={(e) => onChange(String(blankNumber), e.target.value)}
              disabled={submitted}
              placeholder={String(blankNumber)}
                style={{
                  width: `${inputWidth}px`,
                  minWidth: "96px",
                  maxWidth: "360px",
                  height: "30px",
                  paddingTop: "4px",
                  paddingBottom: "4px",
                  paddingLeft: "22px",
                  paddingRight: "22px",
                  margin: "0 2px",
                  boxSizing: "border-box",
                }}
            />
            {submitted && (
              <>
                <span
                  className={`fillblanks-status-inside ${isAnswered ? (isCorrect ? "correct" : "incorrect") : "unanswered"}`}
                  aria-label={isAnswered ? (isCorrect ? "Correct" : "Incorrect") : "Not answered"}
                  title={isAnswered ? (isCorrect ? "Correct" : "Incorrect") : "Not answered"}
                >
                  {isAnswered ? (
                    isCorrect ? (
                      <FaCheckCircle size={16} />
                    ) : (
                      <FaTimesCircle size={16} />
                    )
                  ) : (
                    <FaMinusCircle size={16} />
                  )}
                </span>
                <Popover
                  open={showAnswerFor === blankNumber}
                  onOpenChange={(open) => setShowAnswerFor(open ? blankNumber : null)}
                >
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className={`fillblanks-answer-fab fillblanks-answer-inside ${(!isAnswered || !isCorrect) ? "fillblanks-answer-fab--hint" : ""}`}
                      aria-label="Show correct answer"
                      title="Show correct answer"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                    >
                      <FaLightbulb size={9} />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    side="top"
                    align="center"
                    sideOffset={8}
                    collisionPadding={10}
                    className="w-auto max-w-[min(300px,calc(100vw-24px))] p-3"
                  >
                    <CorrectAnswerPopup
                      answers={correctAnswers}
                      onClose={() => setShowAnswerFor(null)}
                    />
                  </PopoverContent>
                </Popover>
              </>
            )}
          </span>
        </span>
      );

      lastIndex = end;
    }

    // Phần còn lại sau dấu {n}
    if (lastIndex < text.length) {
      parts.push(text.slice(lastIndex));
    }

    return parts;
  };

  // Đệ quy parse nội dung HTML từ TinyMCE/CKEditor và thay thế {n}
  const options: HTMLReactParserOptions = {
    replace: (domNode) => {
      if (domNode.type === "text") {
        return <>{replaceBlanks((domNode as Text).data)}</>;
      }
      if (
        domNode.type === "tag" &&
        "children" in domNode &&
        Array.isArray((domNode as Element).children) &&
        (domNode as Element).children.length > 0
      ) {
        const el = domNode as Element;
        // Convert style string to object if exists
        let attribs = { ...el.attribs };
        if (attribs.style && typeof attribs.style === "string") {
          attribs.style = attribs.style.split(";").reduce((acc: any, rule: string) => {
            const [key, value] = rule.split(":");
            if (key && value) {
              // Convert kebab-case to camelCase
              const camelKey = key.trim().replace(/-([a-z])/g, g => g[1].toUpperCase());
              acc[camelKey] = value.trim();
            }
            return acc;
          }, {});
        }
        return React.createElement(
          el.name,
          attribs,
          domToReact(el.children as any, options)
        );
      }
      return undefined;
    },
  };

  const handleDeleteNote = () => {
    if (activeNote) actions.deleteNote(activeNote.id);
  };

  return (
    <div>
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

      <div
        ref={panelRef}
        className={`tinymce-content ${hasTable ? `fillblanks-paragraph--table fillblanks-paragraph--table--${tableSpacerVariant}` : ""}`}
      >
        {parse(sanitizeContent(paragraph), options)}
        {hasTable && (
          <div
            aria-hidden="true"
            className={`fillblanks-table-spacer fillblanks-table-spacer--${tableSpacerVariant}`}
          />
        )}
      </div>
    </div>
  );
};

export default FillBlanksQuestion;
