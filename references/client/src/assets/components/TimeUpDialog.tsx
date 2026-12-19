import React from "react";
import "../css/TimeUpDialog.css";

interface TimeUpDialogProps {
  open: boolean;
  onClose: () => void;
}

const TimeUpDialog: React.FC<TimeUpDialogProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="timeup-backdrop">
      <div className="timeup-dialog">
        <div className="timeup-icon">⏰</div>
        <h2>Time is up!</h2>
        <p>You have reached the time limit for this test.</p>
        <button onClick={onClose}>OK</button>
      </div>
    </div>
  );
};

export default TimeUpDialog;
