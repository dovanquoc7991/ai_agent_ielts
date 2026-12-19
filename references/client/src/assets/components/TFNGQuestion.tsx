// components/TFNGQuestion.tsx
import React, { useEffect, useState } from "react";
import parse, { domToReact, HTMLReactParserOptions, Element, Text } from "html-react-parser";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "../hooks/use-toast";
import { apiRequest } from "../lib/queryClient";
import { useHighlighter } from "../hooks/useHighlight";
import SelectionToolbar from "./SelectionToolbar";
import ActionToolbar from "./ActionToolbar";
import NoteEditor from "./NoteEditor";
import { Note } from "../../types";
import TranslationPopup from "./TranslationPopup";
import AddFlashcardDialog from "./ui/flashcards/AddFlashcardDialog";
import { FaCheck, FaTimes } from "react-icons/fa";

interface TFNGQuestionProps {
  qKey: string;
  q: {
    number: number;
    question: string;
    answers?: string[];
  };
  answers: Record<string, string>;
  submitted: boolean;
  handleChange: (key: string, value: string) => void;
  isHighlighted?: boolean;
  setHighlightedQ?: (n: number | string) => void;
  type?: 'TFNG' | 'YNNG';
}

const TFNGQuestion: React.FC<TFNGQuestionProps> = ({
  qKey,
  q,
  answers,
  submitted,
  handleChange,
  isHighlighted = false,
  setHighlightedQ,
  type = 'TFNG',
}) => {
  const notesKey = `tfng-${qKey}-notes`;
  const [initialNotes, setInitialNotes] = useState<Note[]>([]);

  const [isFlashcardOpen, setIsFlashcardOpen] = useState(false);
  const [flashcardWord, setFlashcardWord] = useState("");
  const { toast } = useToast();
  const queryClient = useQueryClient();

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
    actions,
  } = useHighlighter(initialNotes, notesKey, undefined, {
    sourceLabel: `Question ${q.number}`,
    sourceOrder: q.number,
  });

  const handleDialogToast = (title: string, description: string, type: 'success' | 'error' | 'warning' | 'info') => {
    toast({
        title,
        description,
        variant: type === 'error' ? 'destructive' : 'default',
    });
  };

  const addFlashcardMutation = useMutation({
    mutationFn: async (data: { word: string; definition?: string; example?: string }) => {
        return apiRequest("POST", "/api/flashcards", data);
    },
    onSuccess: (_, variables) => {
        queryClient.invalidateQueries({ queryKey: ['flashcards', 'my'] });
        setIsFlashcardOpen(false);
        handleDialogToast("Flashcard Added", `"${variables.word}" has been added to your collection`, 'success');
    },
    onError: () => {
        handleDialogToast("Failed to Add", "Failed to generate flashcard. Please try again.", 'error');
    }
  });

  const handleAddFlashcard = () => {
    const selection = window.getSelection();
    if (selection && selection.toString().trim()) {
        setFlashcardWord(selection.toString().trim());
        setIsFlashcardOpen(true);
    }
  };

  const handleDeleteNote = () => {
    if (activeNote) actions.deleteNote(activeNote.id);
  };

  const shouldIgnoreOptionToggle = (target: EventTarget | null) => {
    if (!(target instanceof HTMLElement)) return false;
    return !!target.closest(".highlighted-text, .note-wrapper, .note-icon");
  };

  const displayOptions = type === 'YNNG'
    ? ["YES", "NO", "NOT GIVEN"]
    : ["TRUE", "FALSE", "NOT GIVEN"];

  const correctAnswer = q.answers?.[0]?.trim().toLowerCase();
  const userAnswer = answers[qKey]?.trim().toLowerCase();

  // Parse nội dung câu hỏi
  const options: HTMLReactParserOptions = {
    replace: (domNode) => {
      if (domNode.type === "text") {
        return <>{(domNode as Text).data}</>;
      }
      if (
        domNode.type === "tag" &&
        "children" in domNode &&
        Array.isArray((domNode as Element).children)
      ) {
        const el = domNode as Element;
        return React.createElement(
          el.name,
          el.attribs,
          domToReact(el.children as any, options)
        );
      }
      return undefined;
    },
  };

  return (
  <div>
    {/* Toolbars & Editor */}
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

    {/* Nội dung câu hỏi */}
    <p ref={panelRef}>
      <strong className={isHighlighted ? "qnum-highlight" : "qnum-normal"}>
        {q.number}.
      </strong>{" "}
      {parse(q.question, options)}
    </p>

    {/* Đáp án */}
    <div className="options">
      {displayOptions.map((option) => {
        const isSelected = answers[qKey] === option;
        const isCorrectOption = option.toLowerCase() === correctAnswer;
        const hasAnswer = !!answers[qKey];
        
        let labelStyle: React.CSSProperties = { marginRight: "16px", cursor: submitted ? "default" : "pointer", display: "inline-flex", alignItems: "center" };
        let icon = null;

        if (submitted) {
          if (isCorrectOption) {
            labelStyle = { ...labelStyle, color: "#2e7d32", fontWeight: "bold" };
            if (hasAnswer) {
              icon = <FaCheck style={{ marginLeft: "6px" }} />;
            }
          } else if (isSelected) {
            labelStyle = { ...labelStyle, color: "#d32f2f", fontWeight: "bold" };
            icon = <FaTimes style={{ marginLeft: "6px" }} />;
          }
        }

        return (
          <label
            key={option}
            className="question-option tfng-question-option"
            data-selected={isSelected ? "true" : "false"}
            style={labelStyle}
            onClick={() => setHighlightedQ?.(q.number)}
            onClickCapture={(e) => {
              if (shouldIgnoreOptionToggle(e.target)) {
                e.preventDefault();
              }
            }}
            onDoubleClickCapture={(e) => {
              if (shouldIgnoreOptionToggle(e.target)) {
                e.preventDefault();
              }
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
              style={{ marginRight: "4px" }}
            />
            <span>{option}</span>
            {icon}
          </label>
        );
      })}
    </div>
  </div>
);
}

export default TFNGQuestion;
