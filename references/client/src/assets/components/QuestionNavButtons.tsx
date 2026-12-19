import React, { useEffect, useState } from "react";
import { FaArrowLeft, FaArrowRight } from "react-icons/fa";
import "../css/QuestionNavButtons.css";
import type { Question } from "../pages/ReadingTestPage";
import { getMultiRange } from "../utils/helpers";

interface QuestionNavButtonsProps {
  current: number | string | null;
  questions: Question[];
  onChange: (newNumber: number | string) => void;
}

const QuestionNavButtons: React.FC<QuestionNavButtonsProps> = ({
  current,
  questions,
  onChange,
}) => {
  const [isCompactView, setIsCompactView] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const updateCompactView = () => {
      setIsCompactView(window.innerWidth <= 1024);
    };

    updateCompactView();
    window.addEventListener("resize", updateCompactView);

    return () => window.removeEventListener("resize", updateCompactView);
  }, []);

  if (isCompactView) return null;
  if (!questions || questions.length === 0) return null;

  // Build a flat navigation sequence that expands MULTI ranges,
  // then sort it so prev/next always follows question order, not array order.
  const navSequence = Array.from(
    new Set(
      questions.flatMap((q) => {
        const isMulti =
          q.type === "MULTI" || (Array.isArray(q.answers) && q.answers.length > 1);
        if (isMulti) {
          const { from, to } = getMultiRange(q);
          return Array.from({ length: to - from + 1 }, (_, index) => from + index);
        }
        return [q.number];
      })
    )
  ).sort((a, b) => a - b);

  // Xác định số câu hiện tại
  let qNum: number | null = null;
  if (typeof current === "string") {
    qNum = Number(String(current).split("-")[0]);
  } else if (typeof current === "number") {
    qNum = current;
  }

  const idx = qNum === null ? -1 : navSequence.indexOf(qNum);

  // Hàm chuyển câu
  const handleNavigate = (direction: "prev" | "next") => {
    if (idx === -1) return;
    const newIdx = direction === "next" ? idx + 1 : idx - 1;
    if (newIdx >= 0 && newIdx < navSequence.length) {
      onChange(navSequence[newIdx]);
    }
  };

  return (
    <div className="fixed-nav flex gap-2">
      <button
        aria-label="Câu trước"
        onClick={() => handleNavigate("prev")}
        disabled={idx <= 0}
        className="nav-button text-white disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-700"
      >
        <span className="flex items-center justify-center">
          <FaArrowLeft color="white" size={20} />
        </span>
      </button>
      <button
        aria-label="Câu sau"
        onClick={() => handleNavigate("next")}
        disabled={idx === -1 || idx >= navSequence.length - 1}
        className="nav-button text-white disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-700"
      >
        <span className="flex items-center justify-center">
          <FaArrowRight color="white" size={20} />
        </span>
      </button>
    </div>
  );
};

export default QuestionNavButtons;
