import React from "react";
import { FaTimes } from "react-icons/fa";

interface CorrectAnswerPopupProps {
  answers: string[];
  onClose: () => void;
}

const CorrectAnswerPopup: React.FC<CorrectAnswerPopupProps> = ({ answers, onClose }) => {
  return (
    <div className="correct-answer-popup">
      <div className="mb-2 flex items-center justify-between border-b border-border pb-1.5">
        <span className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
          Correct answer
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          title="Close"
          className="inline-flex h-6 w-6 items-center justify-center rounded-sm text-muted-foreground hover:text-destructive"
        >
          <FaTimes size={12} />
        </button>
      </div>

      <ul className="m-0 list-disc pl-4 text-sm">
        {answers.map((ans, i) => (
          <li key={i} className="break-words font-semibold text-green-700">
            {ans}
          </li>
        ))}
      </ul>
    </div>
  );
};

export default CorrectAnswerPopup;

