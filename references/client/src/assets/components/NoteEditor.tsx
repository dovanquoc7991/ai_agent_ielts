import React from 'react';
import { MdSave, MdClose, MdDelete } from 'react-icons/md';
import { Note } from '../../types';

interface NoteEditorProps {
  note: Note;
  content: string;
  setContent: (content: string) => void;
  onSave: () => void;
  onClose: () => void;
  onDelete: (noteId: string) => void;
}

const NoteEditor: React.FC<NoteEditorProps> = ({ note, content, setContent, onSave, onClose, onDelete }) => {
  return (
    <div className="note-editor-popup" onClick={(e) => e.stopPropagation()}>
      <div className="note-editor-header">
        <div className="note-editor-title" aria-hidden="true" />
        <button className="note-editor-close" type="button" onClick={onClose} aria-label="Close note">
          <MdClose />
        </button>
      </div>
      <textarea
        rows={5}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder="Write your note here..."
        autoFocus
      />
      <div className="note-action-group">
        <button className="note-action-btn danger" type="button" onClick={() => onDelete(note.id)}>
          <MdDelete /> Delete
        </button>
        <button className="note-action-btn primary" type="button" onClick={onSave}>
          <MdSave /> Save
        </button>
      </div>
    </div>
  );
};

export default NoteEditor;
