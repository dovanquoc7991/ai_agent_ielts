import React from 'react';
import { MessageSquareQuote } from 'lucide-react';
import { MdBorderColor, MdFlashOn, MdTranslate } from 'react-icons/md';
import { PopupState } from '../../types';

interface SelectionToolbarProps {
  position: PopupState;
  onHighlight: () => void;
  onNote: () => void;
  onTranslate: () => void;
  onAddFlashcard?: () => void;
  showFlashcard?: boolean;
}

const SelectionToolbar: React.FC<SelectionToolbarProps> = ({
  position,
  onHighlight,
  onNote,
  onTranslate,
  onAddFlashcard,
  showFlashcard = true,
}) => {
  if (!position.visible) return null;

  return (
    <div
      className="popup-toolbar selection-toolbar"
      style={{ top: position.top, left: position.left, transform: 'translateY(-100%)' }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <button className="popup-btn" onClick={onNote} type="button">
        <span className="popup-btn-icon popup-btn-icon--note">
          <MessageSquareQuote />
        </span>
        <span className="popup-btn-label">Note</span>
      </button>
      <button className="popup-btn" onClick={onHighlight} type="button">
        <span className="popup-btn-icon popup-btn-icon--highlight">
          <MdBorderColor />
        </span>
        <span className="popup-btn-label">Highlight</span>
      </button>
      {showFlashcard && onAddFlashcard && (
        <button className="popup-btn" onClick={onAddFlashcard} type="button">
          <span className="popup-btn-icon popup-btn-icon--flashcard">
            <MdFlashOn />
          </span>
          <span className="popup-btn-label">Flashcard</span>
        </button>
      )}
      <button className="popup-btn" onClick={onTranslate} type="button">
        <span className="popup-btn-icon popup-btn-icon--translate">
          <MdTranslate />
        </span>
        <span className="popup-btn-label">Translate</span>
      </button>
    </div>
  );
};

export default SelectionToolbar;
