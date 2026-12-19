import React, { useCallback, useEffect, useRef, useState } from "react";
import parse, { domToReact, HTMLReactParserOptions, Element, Text } from "html-react-parser";
// Đảm bảo đường dẫn import là chính xác
import { useHighlighter } from "../hooks/useHighlight"; // Sửa lại tên file nếu cần
import SelectionToolbar from "./SelectionToolbar";
import ActionToolbar from "./ActionToolbar";
import NoteEditor from "./NoteEditor";
import TranslationPopup from "./TranslationPopup";
import { Note, PopupState, HighlightActionState } from "../../types"; // Đảm bảo import đầy đủ
import AddFlashcardDialog from "./ui/flashcards/AddFlashcardDialog";
import "../css/PassagePanel.css";
import { passageContentToHtml, sanitizeContent } from "../lib/utils";
import { useFlashcard } from "../hooks/useFlashcard";
import { scrollElementWithinContainer } from "../utils/scroll";
import type { Question } from "../pages/ReadingTestPage";
import { FaCheck, FaCheckCircle, FaLightbulb, FaTimes, FaTimesCircle } from "react-icons/fa";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

interface PassagePanelProps {
  passage: string[];
  width: number;
  notesKey?: string;
  notesSourceLabel?: string;
  notesSourceOrder?: number;
  onNotesApiChange?: (api: {
    sourceKey: string;
    notes: Note[];
    activeNoteId?: string | null;
    updateNoteContent: (noteId: string, content: string) => void;
    deleteNote: (noteId: string) => void;
    activateNote: (noteId: string) => void;
  }) => void;
  onOpenNotesPanel?: () => void;
  // Props mới để xử lý Matching Header
  matchingHeaderGroup?: {
    choices: string[];
    questions: Question[];
    userAnswers: Record<string, string>;
    onChange: (blankNum: string, value: string | null) => void;
    submitted: boolean;
    highlightedQ?: string | number | null;
    shouldScrollHighlightedBlank?: boolean;
  } | null;
}

// Danh sách các thẻ void trong HTML
const voidElements = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'keygen', 'link', 'meta', 'param', 'source', 'track', 'wbr'
]);

const PassagePanel: React.FC<PassagePanelProps> = ({ passage, width, notesKey = "passage-notes", notesSourceLabel, notesSourceOrder, onNotesApiChange, onOpenNotesPanel, matchingHeaderGroup }) => {

  const blankRefs = useRef<Record<string, HTMLSpanElement | null>>({});
  const [initialNotes, setInitialNotes] = useState<Note[]>([]);
  const [openMatchingHeaderAnswerFor, setOpenMatchingHeaderAnswerFor] = useState<string | null>(null);

  useEffect(() => {
    if (!matchingHeaderGroup?.submitted) {
      setOpenMatchingHeaderAnswerFor(null);
    }
  }, [matchingHeaderGroup?.submitted]);

  useEffect(() => {
    if (!matchingHeaderGroup?.shouldScrollHighlightedBlank) return;
    if (matchingHeaderGroup.highlightedQ === null || matchingHeaderGroup.highlightedQ === undefined) return;

    const blankNum = String(matchingHeaderGroup.highlightedQ).split('-')[0];
    const blankEl = blankRefs.current[blankNum];
    if (!blankEl) return;

    requestAnimationFrame(() => {
      scrollElementWithinContainer(blankEl, { behavior: 'smooth', offset: 72 });
    });
  }, [matchingHeaderGroup?.highlightedQ, matchingHeaderGroup?.shouldScrollHighlightedBlank]);

  const getMatchingHeaderCorrectAnswer = useCallback(
    (blankNum: string): string => {
      const question = matchingHeaderGroup?.questions?.find((q) => String(q.number) === blankNum);
      return question?.answers && question.answers.length > 0 ? question.answers[0] : "";
    },
    [matchingHeaderGroup?.questions]
  );

  const isMatchingHeaderAnswerCorrect = useCallback(
    (blankNum: string): boolean => {
      const userAnswer = matchingHeaderGroup?.userAnswers?.[blankNum] || "";
      const correctAnswer = getMatchingHeaderCorrectAnswer(blankNum);
      if (!userAnswer || !correctAnswer) return false;
      return userAnswer.toLowerCase().trim() === correctAnswer.toLowerCase().trim();
    },
    [matchingHeaderGroup?.userAnswers, getMatchingHeaderCorrectAnswer]
  );

  const {
    isFlashcardOpen,
    setIsFlashcardOpen,
    flashcardWord,
    handleAddFlashcard,
    addFlashcardMutation,
    handleDialogToast
  } = useFlashcard();

  // Chỉ đọc từ localStorage một lần khi component được mount
  useEffect(() => {
    // 2. Sử dụng key đã định nghĩa ở trên
    const savedNotes = localStorage.getItem(notesKey);
    if (savedNotes) {
      try {
        setInitialNotes(JSON.parse(savedNotes));
      } catch (e) {
        console.error("Failed to parse notes for passage:", e);
        setInitialNotes([]);
      }
    }
  }, [notesKey]); // Dependency array bây giờ là `notesKey` cho rõ ràng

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
    // 3. Cung cấp đối số thứ hai là notesKey
  } = useHighlighter(initialNotes, notesKey, onOpenNotesPanel, {
    sourceLabel: notesSourceLabel,
    sourceOrder: notesSourceOrder,
  }); // <-- SỬA LỖI Ở ĐÂY

  useEffect(() => {
    onNotesApiChange?.({
      sourceKey: notesKey,
      notes,
      activeNoteId: activeNote?.id ?? null,
      updateNoteContent: actions.updateNoteContent,
      deleteNote: actions.deleteNote,
      activateNote: actions.activateNote,
    });
  }, [activeNote?.id, actions.activateNote, actions.deleteNote, actions.updateNoteContent, notes, notesKey, onNotesApiChange]);


  const handleDeleteNote = () => {
    if (activeNote) {
      actions.deleteNote(activeNote.id);
    }
  };

  // --- NEW: Logic to parse and replace blanks for Matching Header ---
  const parseOptions: HTMLReactParserOptions = {
    replace: (domNode) => {
      if (domNode.type === 'text' && matchingHeaderGroup) {
        const text = (domNode as Text).data;
        const parts = text.split(/({\d+})/g);

        return <>{parts.map((part, idx) => {
          const match = part.match(/^{(\d+)}$/);
          if (match) {
            const num = match[1];
            const value = matchingHeaderGroup.userAnswers[num] || "";
            const correctAnswer = getMatchingHeaderCorrectAnswer(num);
            const isCorrect = matchingHeaderGroup.submitted ? isMatchingHeaderAnswerCorrect(num) : false;
            const isAnswerOpen = openMatchingHeaderAnswerFor === num;
            const shouldShowAnswerButton =
              matchingHeaderGroup.submitted && !!correctAnswer && (!value || !isCorrect);
            return (
              <span
                ref={(el) => (blankRefs.current[num] = el)}
                data-question-number={num}
                key={`blank-${num}-${idx}`}
                className={
                  "dragdrop-blank-matching-header" + // Re-use dragdrop styles
                  (value ? " dragdrop-blank-filled" : "") +
                  (matchingHeaderGroup.highlightedQ == num ? " dragdrop-blank-highlight" : "")
                }
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (matchingHeaderGroup.submitted) return;
                  const dropped = e.dataTransfer.getData("text/plain");
                  if (dropped) matchingHeaderGroup.onChange(num, dropped);
                }}
              >
                {value ? (
                  <span
                    className="dragdrop-filled"
                    draggable={!matchingHeaderGroup.submitted}
                    onDragStart={(e) => {
                      if (matchingHeaderGroup.submitted) {
                        e.preventDefault();
                        return;
                      }
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", value);
                      e.dataTransfer.setData("dragdrop/remove-blank", num);
                    }}
                    onDragEnd={(e) => {
                      if (matchingHeaderGroup.submitted) return;
                      if (e.dataTransfer.dropEffect === "none") {
                        matchingHeaderGroup.onChange(num, null);
                      }
                    }}
                  >
                    {matchingHeaderGroup.submitted && (
                      <>
                        {isCorrect
                          ? <FaCheckCircle color="#43a047" size={22} title="Correct" />
                          : <FaTimesCircle color="#e53935" size={22} title="Incorrect" />
                        }
                      </>
                    )}

                    <span className="dragdrop-answer-text">{value}</span>
                    {!matchingHeaderGroup.submitted && (
                      <button
                        className="dragdrop-remove"
                        onClick={() => matchingHeaderGroup.onChange(num, null)}
                        type="button"
                      >
                        ×
                      </button>
                    )}
                  </span>
                ) : matchingHeaderGroup.submitted ? (
                  <span className="dragdrop-filled">
                    <span className="dragdrop-placeholder">{num}</span>
                  </span>
                ) : (
                  <span className="dragdrop-placeholder">{num}</span>
                )}

                {shouldShowAnswerButton && (
                  <Popover
                    open={isAnswerOpen}
                    onOpenChange={(open) => setOpenMatchingHeaderAnswerFor(open ? num : null)}
                  >
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        className={`matching-header-answer-btn ${isAnswerOpen ? "active" : ""}`}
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
                        {value && !isCorrect && (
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
        })}</>;
      }
      if (domNode.type === 'tag') {
        const el = domNode as Element;
        if (el.attribs && el.attribs.style && typeof el.attribs.style === 'string') {
          el.attribs.style = el.attribs.style.split(';').reduce((acc: any, rule: string) => {
            const [key, value] = rule.split(':');
            if (key && value) {
              let camelKey = key.trim().replace(/-([a-z])/g, g => g[1].toUpperCase());
              // React uses `cssFloat` instead of `float` in style objects.
              if (camelKey === "float") {
                camelKey = "cssFloat";
              }
              acc[camelKey] = value.trim();
            }
            return acc;
          }, {});
        }
        // KIỂM TRA THẺ VOID: Nếu là thẻ void, không render children
        if (voidElements.has(el.name.toLowerCase())) {
          return React.createElement(el.name, el.attribs);
        }
        // Nếu không phải thẻ void, render bình thường với children
        return React.createElement(el.name, el.attribs, domToReact(el.children as any, parseOptions));
      }
    }
  };

  return (
    // Fill the column so the scrolling .left-panel below is exactly as tall as the visible area.
    <div style={{ height: "100%" }}>
      {/* Các component UI giờ chỉ nhận props và hiển thị */}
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
          onDelete={handleDeleteNote} // <-- Sửa ở đây để gọi hàm đúng cách
        />
      )}

      {/* Render the new translation popup */}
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

      {/* Container chính, logic được gắn vào thông qua ref từ hook */}
      <div id="left-panel" className="left-panel" ref={panelRef} style={{ width: `${width}px`, height: "100%", maxHeight: "100%", overflowY: "auto", paddingRight: "8px", paddingLeft: "16px" }}>
        {passage.map((p) => sanitizeContent(passageContentToHtml(p)))
          // .filter((p) => p.replace(/<[^>]+>/g, "").trim() !== "")
          .filter((p) => p.trim() !== "")
          .map((p, i) => (
            <div className="tinymce-content" key={i} >
              {matchingHeaderGroup ? parse(p, parseOptions) : parse(p)}
            </div>
          ))}
      </div>
    </div>
  );
};

export default PassagePanel;
