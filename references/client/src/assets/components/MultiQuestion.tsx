import React, { useEffect, useState } from "react";
import { useHighlighter } from "../hooks/useHighlight";
import SelectionToolbar from "./SelectionToolbar";
import ActionToolbar from "./ActionToolbar";
import NoteEditor from "./NoteEditor";
import { Note } from "../../types";
import TranslationPopup from "./TranslationPopup";
import AddFlashcardDialog from "./ui/flashcards/AddFlashcardDialog";
import { useFlashcard } from "../hooks/useFlashcard";
import { FaCheck, FaTimes } from "react-icons/fa";

interface MultiQuestionProps {
  qKey: string;
  q: {
    number: number;
    question: string;
    options?: string[];
    answers?: string[];
  };
  multiRange: { from: number; to: number };
  answers: Record<string, any>;
  setAnswers: React.Dispatch<React.SetStateAction<Record<string, any>>>;
  setHighlightedQ: (n: number | string) => void;
  submitted: boolean;
  isHighlighted?: boolean;
}

interface MultiOptionProps {
  qKey: string;
  q: {
    number: number;
    question: string;
    options?: string[];
    answers?: string[];
  };
  option: string;
  idx: number;
  answers: Record<string, any>;
  setAnswers: React.Dispatch<React.SetStateAction<Record<string, any>>>;
  setHighlightedQ: (n: number | string) => void;
  submitted: boolean;
  maxSelect: number;
  correctAnswers: string[];
  handleAddFlashcard: () => void;
  sourceLabel: string;
  sourceOrder: number;
}

const MultiOption: React.FC<MultiOptionProps> = ({
  qKey,
  q,
  option,
  idx,
  answers,
  setAnswers,
  setHighlightedQ,
  submitted,
  maxSelect,
  correctAnswers,
  handleAddFlashcard,
  sourceLabel,
  sourceOrder,
}) => {
  const optionKey = `${qKey}-option-${idx}`;
  const [initialNotes, setInitialNotes] = useState<Note[]>([]);

  useEffect(() => {
    const saved = localStorage.getItem(optionKey);
    if (!saved) return;
    try {
      setInitialNotes(JSON.parse(saved));
    } catch {
      setInitialNotes([]);
    }
  }, [optionKey]);

  const {
    panelRef,
    selectionPopup,
    highlightAction,
    activeNote,
    editingContent,
    setEditingContent,
    translationPopup,
    actions,
  } = useHighlighter(initialNotes, optionKey, undefined, {
    sourceLabel,
    sourceOrder,
  });

  const handleDeleteOptionNote = () => {
    if (activeNote) actions.deleteNote(activeNote.id);
  };

  const shouldIgnoreOptionToggle = (target: EventTarget | null) => {
    if (!(target instanceof HTMLElement)) return false;
    return !!target.closest(".highlighted-text, .note-wrapper, .note-icon");
  };

  const isSelected = Array.isArray(answers[qKey]) && answers[qKey].includes(option);
  const isCorrectOption = correctAnswers.includes(option.trim().toLowerCase());

  let labelStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    cursor: submitted ? "default" : "pointer",
    flex: 1,
  };
  let textStyle: React.CSSProperties = { display: "inline", whiteSpace: "pre-wrap" };
  let icon = null;

  if (submitted) {
    if (isCorrectOption) {
      textStyle = { ...textStyle, color: "#2e7d32", fontWeight: "bold" };
      if (isSelected) {
        icon = <FaCheck style={{ marginLeft: "8px", fontSize: "16px", flexShrink: 0, color: "#2e7d32" }} />;
      }
    } else if (isSelected) {
      textStyle = { ...textStyle, color: "#d32f2f", fontWeight: "bold" };
      icon = <FaTimes style={{ marginLeft: "8px", fontSize: "16px", flexShrink: 0, color: "#d32f2f" }} />;
    }
  }

  return (
    <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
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
          onDelete={handleDeleteOptionNote}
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
        className="question-option multi-question-option"
        data-selected={isSelected ? "true" : "false"}
        style={labelStyle}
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
          const arr = Array.isArray(answers[qKey]) ? answers[qKey].filter((o: string) => o !== option) : [];
          setAnswers((prev) => ({ ...prev, [qKey]: arr }));
          setHighlightedQ(q.number);
        }}
      >
        <input
          type="checkbox"
          name={qKey}
          value={option}
          checked={isSelected}
          onChange={(e) => {
            let arr = Array.isArray(answers[qKey]) ? [...answers[qKey]] : [];
            if (e.target.checked) {
              if (arr.length < maxSelect) arr.push(option);
            } else {
              arr = arr.filter((o) => o !== option);
            }
            setAnswers((prev) => ({ ...prev, [qKey]: arr }));
            setHighlightedQ(q.number);
          }}
          disabled={
            submitted ||
            (Array.isArray(answers[qKey]) &&
              answers[qKey].length >= maxSelect &&
              !answers[qKey].includes(option))
          }
          style={{ marginRight: 8 }}
        />
        <span ref={panelRef} style={textStyle}>
          {option}
        </span>
        {icon}
      </label>
    </div>
  );
};

const MultiQuestion: React.FC<MultiQuestionProps> = ({
  qKey,
  q,
  multiRange,
  answers,
  setAnswers,
  setHighlightedQ,
  submitted,
  isHighlighted = false,
}) => {
  const maxSelect = Array.isArray(q.answers) ? q.answers.length : 2;
  const notesKey = `multi-${qKey}-notes`;
  const [initialNotes, setInitialNotes] = useState<Note[]>([]);

  const {
    isFlashcardOpen,
    setIsFlashcardOpen,
    flashcardWord,
    handleAddFlashcard,
    addFlashcardMutation,
    handleDialogToast,
  } = useFlashcard();

  const correctAnswers = q.answers?.map((a) => a.trim().toLowerCase()) || [];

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
    sourceLabel: multiRange.from !== multiRange.to ? `Questions ${multiRange.from}–${multiRange.to}` : `Question ${multiRange.from}`,
    sourceOrder: multiRange.from,
  });

  const handleDeleteNote = () => {
    if (activeNote) actions.deleteNote(activeNote.id);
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
        <strong className={isHighlighted ? "qnum-highlight" : "qnum-normal"}>
          {multiRange.from}
          {multiRange.to !== multiRange.from ? `–${multiRange.to}` : ""}.
        </strong>{" "}
        {q.question}
      </p>

      <div className="options">
        {q.options?.map((option, idx) => (
          <MultiOption
            key={option}
            qKey={qKey}
            q={q}
            option={option}
            idx={idx}
            answers={answers}
            setAnswers={setAnswers}
            setHighlightedQ={setHighlightedQ}
            submitted={submitted}
            maxSelect={maxSelect}
            correctAnswers={correctAnswers}
            handleAddFlashcard={handleAddFlashcard}
            sourceLabel={multiRange.from !== multiRange.to ? `Questions ${multiRange.from}–${multiRange.to}` : `Question ${multiRange.from}`}
            sourceOrder={multiRange.from}
          />
        ))}
      </div>
    </>
  );
};

export default MultiQuestion;
