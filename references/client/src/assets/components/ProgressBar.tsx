import React from "react";
import type { Group, Question } from "../pages/ReadingTestPage";
import "../css/ProgressBar.css"; // Import CSS file for styling

interface Props {
  groups: Group[];
  getMultiRange: (q: Question) => { from: number; to: number };
  getMultiSquareColor: (q: Question, idx: number) => string;
  getSquareColor: (i: number | string) => string;
  setHighlightedQ: (n: number | string) => void;
  current?: number | string | null;
  variant?: "squares" | "inline";
}

const ProgressBar: React.FC<Props> = ({
  groups,
  getMultiRange,
  getMultiSquareColor,
  getSquareColor,
  setHighlightedQ,
  current,
  variant = "squares",
}) => (
  <div id="progress-container" className={variant === "inline" ? "progress-inline" : ""}>
    {groups.flatMap((group) =>
      group.questions.flatMap((q) => {
        const type = group.type;
        const currentNumber =
          typeof current === "string"
            ? Number(String(current).split("-")[0])
            : typeof current === "number"
              ? current
              : null;

        if (type === "MULTI") {
          const { from, to } = getMultiRange(q);
          const isCurrent = currentNumber !== null && currentNumber >= from && currentNumber <= to;
          const label = from === to ? `${from}` : `${from}–${to}`;
          return [
            <div
              className={
                variant === "inline"
                  ? `progress-item ${isCurrent ? "current" : ""}`
                  : `square ${isCurrent ? "current" : ""}`
              }
              key={`${q.number}-multi`}
              onClick={() => setHighlightedQ(q.number)}
              style={
                variant === "inline"
                  ? ({ "--status-color": getMultiSquareColor(q, 0) } as React.CSSProperties)
                  : { backgroundColor: getMultiSquareColor(q, 0) }
              }
            >
              {label}
            </div>
          ];
        }

        return (
          <div
            className={
              variant === "inline"
                ? `progress-item ${currentNumber === q.number ? "current" : ""}`
                : `square ${currentNumber === q.number ? "current" : ""}`
            }
            key={q.number}
            onClick={() => setHighlightedQ(q.number)}
            style={
              variant === "inline"
                ? ({ "--status-color": getSquareColor(q.number) } as React.CSSProperties)
                : { backgroundColor: getSquareColor(q.number) }
            }
          >
            {q.number}
          </div>
        );
      })
    )}
  </div>
);

export default ProgressBar;
