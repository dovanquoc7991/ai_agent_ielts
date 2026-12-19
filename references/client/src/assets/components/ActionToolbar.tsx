import React from 'react';
import { MdDeleteOutline } from 'react-icons/md';
import { HighlightActionState } from '../../types';

interface ActionToolbarProps {
  state: HighlightActionState;
  onDeleteHighlight: () => void;
}

const ActionToolbar: React.FC<ActionToolbarProps> = ({ state, onDeleteHighlight }) => {
  if (!state.visible) return null;

  return (
    <div
      className="popup-toolbar action-toolbar action-toolbar--single"
      style={{ top: state.top, left: state.left, transform: 'translate(-50%, -100%)' }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <button className="popup-btn action-toolbar__delete-btn" onClick={onDeleteHighlight} type="button">
        <MdDeleteOutline className="action-toolbar__icon" />
        <span className="action-toolbar__label">
          <span>Delete</span>
          <span>Highlight</span>
        </span>
      </button>
    </div>
  );
};

export default ActionToolbar;
