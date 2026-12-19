import React, { useEffect, useState } from "react";
import { useHighlighter } from "../hooks/useHighlight";
import SelectionToolbar from "./SelectionToolbar";
import ActionToolbar from "./ActionToolbar";
import NoteEditor from "./NoteEditor";
import { Note } from "../../types";
import { FaCheck, FaTimes } from "react-icons/fa";
import TranslationPopup from "./TranslationPopup";
import AddFlashcardDialog from "./ui/flashcards/AddFlashcardDialog";
import { useFlashcard } from "../hooks/useFlashcard";

interface MCQQuestionProps {
  q: any;
  qKey: string;
  answers: Record<string, any>;
  submitted: boolean;
  handleChange: (q: string, value: string) => void;
  isHighlighted: boolean;
  setHighlightedQ?: (n: number | string) => void;
}

interface MCQOptionProps {
  qKey: string;
  q: any;
  option: string;
  idx: number;
  sourceLabel: string;
  sourceOrder: number;
  answers: Record<string, any>;
  submitted: boolean;
  correctAnswer: string | undefined;
  setHighlightedQ?: (n: number | string) => void;
  handleChange: (q: string, value: string) => void;
  handleAddFlashcard: () => void;
}

const MCQOption: React.FC<MCQOptionProps> = ({
  qKey,
  q,
  option,
  idx,
  sourceLabel,
  sourceOrder,
  answers,
  submitted,
  correctAnswer,
  setHighlightedQ,
  handleChange,
  handleAddFlashcard,
}) => {
  const notesKey = `${qKey}-option-${idx}`;
  const [initialNotes, setInitialNotes] = useState<Note[]>([]);

  useEffect(() => {
    const saved = localStorage.getItem(notesKey);
    if (!saved) return;
    try {
      setInitialNotes(JSON.parse(saved));
    } catch {
      setInitialNotes([]);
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
    sourceLabel,
    sourceOrder,
  });

  const handleDeleteNote = () => {
    if (activeNote) actions.deleteNote(activeNote.id);
  };

  const shouldIgnoreOptionToggle = (target: EventTarget | null) => {
    if (!(target instanceof HTMLElement)) return false;
    return !!target.closest(".highlighted-text, .note-wrapper, .note-icon");
  };

  const isSelected = answers[qKey] === option;
  const isCorrectOption = option.trim().toLowerCase() === correctAnswer;
  const hasAnswer = !!answers[qKey];

  let labelStyle: React.CSSProperties = {
    cursor: submitted ? "default" : "pointer",
    display: "flex",
    alignItems: "center",
  };
  let icon = null;

  if (submitted) {
    if (isCorrectOption) {
      labelStyle = { ...labelStyle, color: "#2e7d32", fontWeight: "bold" };
      if (hasAnswer) {
        icon = <FaCheck style={{ marginLeft: "8px", fontSize: "16px", flexShrink: 0 }} />;
      }
    } else if (isSelected) {
      labelStyle = { ...labelStyle, color: "#d32f2f", fontWeight: "bold" };
      icon = <FaTimes style={{ marginLeft: "8px", fontSize: "16px", flexShrink: 0 }} />;
    }
  }

  return (
    <div style={{ position: "relative", display: "flex", alignItems: "center", width: "100%" }}>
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
        showDeleteHighlight={true}
        showDeleteAllHighlights={true}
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

      <label
        className="question-option mcq-question-option"
        data-selected={isSelected ? "true" : "false"}
        style={labelStyle}
        onClick={() => setHighlightedQ?.(q.number)}
        onClickCapture={(e) => {
          if (shouldIgnoreOptionToggle(e.target)) e.preventDefault();
        }}
        onDoubleClickCapture={(e) => {
          if (shouldIgnoreOptionToggle(e.target)) e.preventDefault();
        }}
        onDoubleClick={(e) => {
          if (submitted || !isSelected) return;
          e.preventDefault();
          e.stopPropagation();
          handleChange(qKey, "");
        }}
      >
        <input
          type="radio"
          name={qKey}
          value={option}
          checked={isSelected}
          onChange={() => handleChange(qKey, option)}
          disabled={submitted}
        />
        <span ref={panelRef}>{option}</span>
        {icon}
      </label>
    </div>
  );
};

const MCQQuestion: React.FC<MCQQuestionProps> = ({
  q,
  qKey,
  answers,
  submitted,
  handleChange,
  isHighlighted,
  setHighlightedQ,
}) => {
  const notesKey = `mcq-${qKey}-notes`;
  const [initialNotes, setInitialNotes] = useState<Note[]>([]);

  const {
    isFlashcardOpen,
    setIsFlashcardOpen,
    flashcardWord,
    handleAddFlashcard,
    addFlashcardMutation,
    handleDialogToast,
  } = useFlashcard();

  useEffect(() => {
    const saved = localStorage.getItem(notesKey);
    if (!saved) return;
    try {
      setInitialNotes(JSON.parse(saved));
    } catch {
      setInitialNotes([]);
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
    sourceLabel: `Question ${q.number}`,
    sourceOrder: q.number,
  });

  const correctAnswer = q.answers?.[0]?.trim().toLowerCase();

  const handleDeleteNote = () => {
    if (activeNote) actions.deleteNote(activeNote.id);
  };

  const shouldIgnoreOptionToggle = (target: EventTarget | null) => {
    if (!(target instanceof HTMLElement)) return false;
    return !!target.closest(".highlighted-text, .note-wrapper, .note-icon");
  };

  return (
    <>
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

      <p ref={panelRef}>
        <strong className={isHighlighted ? "qnum-highlight" : "qnum-normal"}>{q.number}.</strong>{" "}
        {q.question}
      </p>

      <div className="options">
        {q.options?.map((option: string, idx: number) => (
          <MCQOption
            key={option}
            qKey={qKey}
            q={q}
            option={option}
            idx={idx}
            sourceLabel={`Question ${q.number}`}
            sourceOrder={q.number}
            answers={answers}
            submitted={submitted}
            correctAnswer={correctAnswer}
            setHighlightedQ={setHighlightedQ}
            handleChange={handleChange}
            handleAddFlashcard={handleAddFlashcard}
          />
        ))}
      </div>
    </>
  );
};

export default MCQQuestion;
