import React from "react";
import { FaRegPenToSquare } from "react-icons/fa6";
import { Note } from "../../types";
import { cn } from "../lib/utils";
import { scrollElementWithinContainer } from "../utils/scroll";

export type NotesSidebarItem = Note & {
  sourceKey: string;
  noteKey: string;
  sourceLabel?: string;
  sourceOrder?: number;
  partLabel?: string;
  partOrder?: number;
};

interface NotesSidebarProps {
  title: string;
  notes: NotesSidebarItem[];
  activeNoteKey?: string | null;
  className?: string;
  onChangeNote: (noteKey: string, content: string) => void;
  onDeleteNote: (noteKey: string) => void;
  onActivateNote?: (noteKey: string) => void;
  onClosePanel?: () => void;
}

const NotesSidebar: React.FC<NotesSidebarProps> = ({
  title,
  notes,
  activeNoteKey,
  className,
  onChangeNote,
  onDeleteNote,
  onActivateNote,
  onClosePanel,
}) => {
  const cardRefs = React.useRef<Record<string, HTMLTextAreaElement | null>>({});
  const sourceRefs = React.useRef<Record<string, HTMLDivElement | null>>({});
  const [draftNotes, setDraftNotes] = React.useState<Record<string, string>>({});
  const [expandedNotes, setExpandedNotes] = React.useState<Record<string, boolean>>({});
  const [overflowNotes, setOverflowNotes] = React.useState<Record<string, boolean>>({});
  const [pendingDeleteKey, setPendingDeleteKey] = React.useState<string | null>(null);
  const notesRef = React.useRef(notes);
  const draftNotesRef = React.useRef(draftNotes);
  const notesBodyRef = React.useRef<HTMLDivElement | null>(null);

  const resizeTextarea = React.useCallback((textarea: HTMLTextAreaElement | null) => {
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, []);

  React.useEffect(() => {
    notesRef.current = notes;
  }, [notes]);

  React.useEffect(() => {
    draftNotesRef.current = draftNotes;
  }, [draftNotes]);

  const groupedNotes = React.useMemo(() => {
    const groups = new Map<string, { partLabel: string; partOrder: number; notes: NotesSidebarItem[] }>();

    notes.forEach((note) => {
      const partLabel = note.partLabel || title;
      const partOrder = note.partOrder ?? note.sourceOrder ?? 0;
      const key = `${partOrder}:${partLabel}`;
      const existing = groups.get(key);
      if (existing) {
        existing.notes.push(note);
      } else {
        groups.set(key, { partLabel, partOrder, notes: [note] });
      }
    });

    return [...groups.values()]
      .sort((a, b) => {
        const orderDiff = a.partOrder - b.partOrder;
        if (orderDiff !== 0) return orderDiff;
        return a.partLabel.localeCompare(b.partLabel);
      })
      .map((group) => ({
        ...group,
        notes: group.notes.sort((a, b) => {
          const orderDiff = (a.sourceOrder ?? 0) - (b.sourceOrder ?? 0);
          if (orderDiff !== 0) return orderDiff;
          const labelDiff = (a.sourceLabel || "").localeCompare(b.sourceLabel || "");
          if (labelDiff !== 0) return labelDiff;
          return a.noteKey.localeCompare(b.noteKey);
        }),
      }));
  }, [notes, title]);

  React.useEffect(() => {
    if (!activeNoteKey) return;
    const activeCard = cardRefs.current[activeNoteKey];
    if (activeCard) {
      scrollElementWithinContainer(activeCard, {
        behavior: "smooth",
        offset: 20,
        containerSelectors: ".notes-panel__body",
      });
    }
    activeCard?.focus();
  }, [activeNoteKey]);

  React.useEffect(() => {
    setDraftNotes((prev) => {
      const next: Record<string, string> = { ...prev };

      notes.forEach((note) => {
        if (!(note.noteKey in next)) {
          next[note.noteKey] = note.content;
        }
      });

      Object.keys(next).forEach((key) => {
        if (!notes.some((note) => note.noteKey === key)) {
          delete next[key];
        }
      });

      return next;
    });
  }, [notes]);

  React.useLayoutEffect(() => {
    let frameId = window.requestAnimationFrame(() => {
      const nextOverflow: Record<string, boolean> = {};

      notes.forEach((note) => {
        const sourceEl = sourceRefs.current[note.noteKey];
        if (!sourceEl) return;

        const clone = sourceEl.cloneNode(true) as HTMLDivElement;
        clone.style.position = "absolute";
        clone.style.left = "-99999px";
        clone.style.top = "0";
        clone.style.visibility = "hidden";
        clone.style.pointerEvents = "none";
        clone.style.width = `${sourceEl.clientWidth}px`;
        clone.classList.add("notes-panel__card-source--collapsed");

        document.body.appendChild(clone);
        nextOverflow[note.noteKey] = clone.scrollHeight > clone.clientHeight + 1;
        document.body.removeChild(clone);
      });

      setOverflowNotes((prev) => {
        const prevKeys = Object.keys(prev);
        const nextKeys = Object.keys(nextOverflow);
        if (
          prevKeys.length === nextKeys.length &&
          nextKeys.every((key) => prev[key] === nextOverflow[key])
        ) {
          return prev;
        }
        return nextOverflow;
      });
    });

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [notes]);

  React.useEffect(() => {
    const bodyEl = notesBodyRef.current;
    if (!bodyEl || typeof ResizeObserver === "undefined") return;

    let frameId = 0;
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(frameId);
      frameId = window.requestAnimationFrame(() => {
        const nextOverflow: Record<string, boolean> = {};

        notes.forEach((note) => {
          const sourceEl = sourceRefs.current[note.noteKey];
          if (!sourceEl) return;

          const clone = sourceEl.cloneNode(true) as HTMLDivElement;
          clone.style.position = "absolute";
          clone.style.left = "-99999px";
          clone.style.top = "0";
          clone.style.visibility = "hidden";
          clone.style.pointerEvents = "none";
          clone.style.width = `${sourceEl.clientWidth}px`;
          clone.classList.add("notes-panel__card-source--collapsed");

          document.body.appendChild(clone);
          nextOverflow[note.noteKey] = clone.scrollHeight > clone.clientHeight + 1;
          document.body.removeChild(clone);
        });

        setOverflowNotes((prev) => {
          const prevKeys = Object.keys(prev);
          const nextKeys = Object.keys(nextOverflow);
          if (
            prevKeys.length === nextKeys.length &&
            nextKeys.every((key) => prev[key] === nextOverflow[key])
          ) {
            return prev;
          }
          return nextOverflow;
        });
      });
    });

    observer.observe(bodyEl);

    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frameId);
    };
  }, [notes]);

  React.useLayoutEffect(() => {
    Object.values(cardRefs.current).forEach((textarea) => resizeTextarea(textarea));
  }, [draftNotes, notes, resizeTextarea]);

  React.useEffect(() => {
    return () => {
      Object.entries(draftNotesRef.current).forEach(([noteKey, content]) => {
        const note = notesRef.current.find((item) => item.noteKey === noteKey);
        if (!note) return;
        if (note.content === content) return;
        onChangeNote(noteKey, content);
      });
    };
  }, [onChangeNote]);

  return (
    <aside className={cn("notes-panel", className)}>
      <div className="notes-panel__header">
        <div className="notes-panel__header-title">
          <span className="notes-sidebar__header-icon" aria-hidden="true">
            <FaRegPenToSquare />
          </span>
          <span>Notes</span>
        </div>
        {onClosePanel && (
          <button
            type="button"
            className="notes-panel__close"
            onClick={onClosePanel}
            aria-label="Close notes panel"
          >
            ×
          </button>
        )}
      </div>
      <div
        ref={notesBodyRef}
        className={cn("notes-panel__body", notes.length === 0 && "notes-panel__body--empty")}
      >
        {notes.length === 0 ? (
          <div className="notes-panel__empty">
            <div className="notes-panel__empty-message">Your private notes will show here</div>
            <div className="notes-panel__empty-subtitle">Select text to highlight or create a note.</div>
          </div>
        ) : (
          groupedNotes.map((group) => (
            <section key={`${group.partOrder}:${group.partLabel}`} className="notes-panel__group">
              <div className="notes-panel__group-title">{group.partLabel}</div>
              <div className="notes-panel__group-body">
                {group.notes.map((note, index) => (
                  (() => {
                    const isExpanded = !!expandedNotes[note.noteKey];
                    const needsToggle = !!overflowNotes[note.noteKey];

                    return (
                  <article
                    key={note.noteKey}
                    className={cn(
                      "notes-panel__card",
                      activeNoteKey === note.noteKey && "notes-panel__card--active",
                      pendingDeleteKey === note.noteKey && "notes-panel__card--confirm-delete"
                    )}
                    onClick={() => onActivateNote?.(note.noteKey)}
                  >
                    <div className="notes-panel__card-header">
                      <span className="notes-panel__card-part">{note.sourceLabel || title}</span>
                    </div>

                    <div
                      ref={(el) => {
                        sourceRefs.current[note.noteKey] = el;
                      }}
                      className={cn(
                        "notes-panel__card-source",
                        !isExpanded && needsToggle && "notes-panel__card-source--collapsed"
                      )}
                    >
                      {note.text}
                    </div>

                    {needsToggle && (
                      <button
                        type="button"
                        className="notes-panel__toggle"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedNotes((prev) => ({
                            ...prev,
                            [note.noteKey]: !prev[note.noteKey],
                          }));
                        }}
                      >
                        {isExpanded ? "Show less" : "Show more"}
                      </button>
                    )}

                    <textarea
                      ref={(el) => {
                        cardRefs.current[note.noteKey] = el;
                        resizeTextarea(el);
                      }}
                      className="notes-panel__textarea"
                      value={draftNotes[note.noteKey] ?? note.content}
                      rows={1}
                      onInput={(e) => resizeTextarea(e.currentTarget)}
                      onChange={(e) => {
                        const nextValue = e.target.value;
                        setDraftNotes((prev) => ({
                          ...prev,
                          [note.noteKey]: nextValue,
                        }));
                        onChangeNote(note.noteKey, nextValue);
                        resizeTextarea(e.currentTarget);
                      }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      placeholder="Start typing your note"
                      aria-label={`Note ${index + 1}`}
                    />

                    {pendingDeleteKey === note.noteKey ? (
                      <div className="notes-panel__delete-confirm">
                        <div className="notes-panel__delete-confirm-text">
                          You are about to delete a note from {note.sourceLabel || title}
                        </div>
                        <div className="notes-panel__delete-confirm-actions">
                          <button
                            type="button"
                            className="notes-panel__cancel"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPendingDeleteKey(null);
                            }}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            className="notes-panel__confirm-delete"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteNote(note.noteKey);
                              setPendingDeleteKey(null);
                            }}
                          >
                            Confirm deleting
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="notes-panel__card-footer">
                        <button
                          type="button"
                          className="notes-panel__delete"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPendingDeleteKey(note.noteKey);
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </article>
                    );
                  })()
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </aside>
  );
};

export default NotesSidebar;
