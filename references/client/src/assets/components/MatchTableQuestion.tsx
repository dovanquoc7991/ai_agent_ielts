import React, { useEffect, useState } from "react";
import "../css/MatchTableQuestion.css";

import { useHighlighter } from "../hooks/useHighlight";
import SelectionToolbar from "./SelectionToolbar";
import ActionToolbar from "./ActionToolbar";
import NoteEditor from "./NoteEditor";
import { Note } from "../../types";
import TranslationPopup from "./TranslationPopup";
import AddFlashcardDialog from "./ui/flashcards/AddFlashcardDialog";
import { useFlashcard } from "../hooks/useFlashcard";

interface Row {
  number: number;
  question: string;
  answers?: string[];
}

interface Props {
  highlightedQ?: string | number | null;
  rows: Row[];
  choices: string[];
  userAnswers: Record<string, string>;
  onChange: (rowNumber: number, value: string) => void;
  submitted: boolean;
  correctAnswers?: Record<string, string>;
}

const MatchTableQuestion: React.FC<Props> = ({
  highlightedQ,
  rows,
  choices,
  userAnswers,
  onChange,
  submitted,
  correctAnswers
}) => {
  const notesKey = `${rows[0]?.number ?? "match-table"}-match-table-notes`;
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
    notes,
    selectionPopup,
    highlightAction,
    activeNote,
    editingContent,
    setEditingContent,
    translationPopup,
    actions
  } = useHighlighter(initialNotes, notesKey, undefined, {
    sourceLabel: rows.length > 0 ? `Questions ${rows[0].number}${rows.length > 1 ? `–${rows[rows.length - 1].number}` : ""}` : undefined,
    sourceOrder: rows[0]?.number ?? 0,
  });

  const handleDeleteNote = () => {
    if (activeNote) actions.deleteNote(activeNote.id);
  };

  return (
    <>
      {/* Toolbars */}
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

      {/* Table */}
      <div className="match-table-scroll-shell">
      <table className="match-table">
        <thead>
          <tr>
            <th></th>
            {choices.map((col, index) => (
              <th key={index}>{col}</th>
            ))}
          </tr>
        </thead>
        <tbody ref={panelRef as React.RefObject<HTMLTableSectionElement>}>
          {rows.map((row) => (
            <tr key={row.number} data-question-number={row.number}>
              {/* Câu hỏi: Cho phép highlight */}
              <td style={{ textAlign: "left", padding: 4 }} data-question-number={row.number}>
                <strong className={highlightedQ === row.number ? "qnum-highlight" : "qnum-normal"}>
                  {row.number}
                </strong>{" "}
                <span className="match-question-text">{row.question}</span>
              </td>

              {/* Lựa chọn: Không highlight */}
              {choices.map((col, index) => {
                const isSelected = userAnswers[row.number] === col;
                const correctAnswer = row.answers?.[0]?.trim();
                const isCorrectOption = correctAnswer === col;
                const cellClassName = [
                  "match-cell",
                  isSelected ? "match-cell-selected" : "match-cell-unselected",
                  submitted && isCorrectOption ? "match-cell-correct" : "",
                  submitted && isSelected && !isCorrectOption ? "match-cell-wrong" : "",
                ].filter(Boolean).join(" ");

                return (
                  <td
                    key={index}
                    className={cellClassName}
                    onClick={() => {
                      if (!submitted) onChange(row.number, col);
                    }}
                    onDoubleClick={() => {
                      if (!submitted && isSelected) onChange(row.number, "");
                    }}
                    >
                      <span className={`match-radio ${isSelected ? "selected" : ""} ${submitted && isCorrectOption ? "correct" : ""} ${submitted && isSelected && !isCorrectOption ? "wrong" : ""}`}>
                        {isSelected && <span className="match-radio-dot" />}
                      </span>
                    </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </>
  );
};

export default MatchTableQuestion;
