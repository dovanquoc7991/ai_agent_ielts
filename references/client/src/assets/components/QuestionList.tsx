import React from "react";
import type { Question, Group } from "../pages/ReadingTestPage";
import QuestionItem from "./QuestionItem";

interface Props {
  questions: Question[];
  groups: Group[];
  answers: Record<string, string | string[] | Record<string, string>>;
  submitted: boolean;
  highlightedQ: number | string | null;
  setAnswers: React.Dispatch<React.SetStateAction<Record<string, string | string[] | Record<string, string>>>>;
  handleChange: (q: string, value: string) => void;
  setHighlightedQ: (n: number | string) => void;
  setRef: (q: Question, el: HTMLDivElement | null) => void;
  availableMatchingHeaders?: string[];
}

function getMultiRange(q: Question) {
  const match = q.question.match(/^(\d+)[–-](\d+)/);
  if (match) {
    const from = parseInt(match[1], 10);
    const to = parseInt(match[2], 10);
    return { from, to };
  }
  if (Array.isArray(q.answers)) {
    return { from: q.number, to: q.number + q.answers.length - 1 };
  }
  return { from: q.number, to: q.number };
}

const QuestionList: React.FC<Props> = ({
  questions,
  groups,
  answers,
  submitted,
  highlightedQ,
  setAnswers,
  handleChange,
  setHighlightedQ,
  setRef,
  availableMatchingHeaders,
}) => {
  const lastQuestionNumber = questions[questions.length - 1]?.number ?? null;

  return (
    <div id="questions">
      {questions.map((q) => {
        const group = groups.find((g) =>
          Array.isArray(g.questions)
            ? g.questions.some((item: any) =>
                typeof item === "object" ? item.number === q.number : false
              )
            : false
        );

        if (!group) {
          throw new Error(`Could not find group for question ${q.number}`);
        }

        const showInstruction =
          Array.isArray(group.questions) &&
          group.questions.length > 0 &&
          (typeof group.questions[0] === "object"
            ? group.questions[0].number === q.number
            : false);

        const qKey = `${q.number}`;
        const type = group.type;
        let multiRange = { from: q.number, to: q.number };
        if (type === "MULTI") {
          multiRange = getMultiRange(q);
        }

        const currentNumber =
          typeof highlightedQ === "string"
            ? Number(String(highlightedQ).split("-")[0])
            : typeof highlightedQ === "number"
              ? highlightedQ
              : null;

        const isHighlighted =
          highlightedQ === q.number ||
          (currentNumber !== null &&
            type === "MULTI" &&
            currentNumber >= multiRange.from &&
            currentNumber <= multiRange.to);

        const isEndSpacer =
          group.type === "FILL_BLANKS" &&
          q.number === group.questions[0]?.number &&
          group.questions[group.questions.length - 1]?.number === lastQuestionNumber;

        return (
          <QuestionItem
            key={qKey}
            q={q}
            group={group}
            showInstruction={!!showInstruction}
            qKey={qKey}
            isHighlighted={isHighlighted}
            multiRange={multiRange}
            answers={answers}
            submitted={submitted}
            handleChange={handleChange}
            setAnswers={setAnswers}
            setHighlightedQ={setHighlightedQ}
            setRef={(el) => setRef(q, el)}
            highlightedQ={highlightedQ}
            availableMatchingHeaders={availableMatchingHeaders}
            isEndSpacer={isEndSpacer}
          />
        );
      })}
    </div>
  );
};

export default QuestionList;
