import React from "react";
import type { Question, Group } from "../pages/ReadingTestPage";
import MatchTableQuestion from "./MatchTableQuestion";
import "../css/QuestionItem.css"; // Import your CSS file for styling
import DragDropQuestion from "./DragDropQuestion";
import FillBlanksQuestion from "./FillBlanksQuestion";
import MCQQuestion from "./MCQQuestion";
import TFNGQuestion from "./TFNGQuestion";
import MultiQuestion from "./MultiQuestion";
import { sanitizeContent } from "../lib/utils";

interface Props {
  q: Question;
  group: Group;
  showInstruction: boolean;
  qKey: string;
  isHighlighted: boolean;
  multiRange: { from: number; to: number };
  answers: Record<string, any>;
  submitted: boolean;
  handleChange: (q: string, value: string) => void;
  setAnswers: React.Dispatch<React.SetStateAction<Record<string, any>>>;
  setHighlightedQ: (n: number | string) => void;
  setRef: (el: HTMLDivElement | null) => void;
  highlightedQ?: string | number | null;
  availableMatchingHeaders?: string[];
  isEndSpacer?: boolean;
}

const QuestionItem: React.FC<Props> = ({
  q, group, showInstruction, qKey, isHighlighted, multiRange, answers, submitted, handleChange, setAnswers, setHighlightedQ, setRef, highlightedQ, availableMatchingHeaders, isEndSpacer
}) => {
  if (group.type === "FILL_BLANKS" && group.paragraph) {
    if (q.number !== group.questions[0].number) return null;

    // Tạo map chứa các đáp án đúng cho mỗi blank
    const correctAnswersMap = group.questions.reduce((acc: Record<string, string[]>, question) => {
      acc[String(question.number)] = question.answers || [];
      return acc;
    }, {});
    const sourceLabel = group.questions.length > 1
      ? `Questions ${group.questions[0].number}–${group.questions[group.questions.length - 1].number}`
      : `Question ${group.questions[0].number}`;
    const sourceOrder = group.questions[0].number;

    return (
      <>
        {showInstruction && group && (
          <div className="question-instruction">
            <div style={{ fontWeight: 700, fontSize: '1em', marginBottom: 6 }}>
              {`Questions ${group.questions[0].number}–${group.questions[group.questions.length - 1].number}`}
            </div>
            {group.instruction && (
              <div className="tinymce-content" dangerouslySetInnerHTML={{ __html: sanitizeContent(group.instruction) }} />
            )}

          </div>
        )}

        {group.imgContent ? (
          <div ref={setRef} data-question-number={q.number} className="question-group-anchor">
          <div className="flex flex-row items-start justify-start gap-4">
            {/* Bên trái: ảnh sát lề trái */}
            <div style={{ minWidth: 320 }}>
              <div
                className="question-paragraph tinymce-content"
                style={{ width: "100%", minHeight: 200, marginLeft: 0 }}
                dangerouslySetInnerHTML={{ __html: sanitizeContent(group.imgContent) }}
              />
            </div>
            {/* Bên phải: bảng nhỏ hơn, sát ảnh */}
            <div style={{ marginTop: 'auto', marginBottom: 'auto' }}>
              <div>
                <FillBlanksQuestion
                  paragraph={group.paragraph}
                  userAnswers={answers}
                  onChange={(num, value) => handleChange(num, value)}
                  onBlankFocus={(num) => setHighlightedQ(num)}
                  submitted={submitted}
                  highlightedBlank={highlightedQ}
                  correctAnswersMap={correctAnswersMap}
                  tableSpacerVariant={isEndSpacer ? "large" : "small"}
                  notesSourceLabel={sourceLabel}
                  notesSourceOrder={sourceOrder}
                />
              </div>
            </div>
          </div>
          </div>
        ) : (
          <div style={{ maxWidth: "700px" }} className="question" ref={setRef} data-question-number={q.number}>
            <div data-question-number={q.number}>
              <FillBlanksQuestion
                paragraph={group.paragraph}
                userAnswers={answers}
                onChange={(num, value) => handleChange(num, value)}
                onBlankFocus={(num) => setHighlightedQ(num)}
                submitted={submitted}
                highlightedBlank={highlightedQ}
                correctAnswersMap={correctAnswersMap}
                tableSpacerVariant={isEndSpacer ? "large" : "small"}
                notesSourceLabel={sourceLabel}
                notesSourceOrder={sourceOrder}
              />
            </div>
          </div>
        )}
      </>
    );
  }
  // Nếu là MATCH_TABLE, chỉ render 1 lần cho cả group (ở câu đầu tiên)
  if (group.type === "MATCH_TABLE" && group.choices) {
    if (q.number == group.questions[0].number) {
      return (
        <>
          {showInstruction && group && (
            <div className="question-instruction">
              <div style={{ fontWeight: 700, fontSize: '1em', marginBottom: 6 }}>
                {`Questions ${group.questions[0].number}–${group.questions[group.questions.length - 1].number}`}
              </div>
              {group.instruction && (
                <div
                  className="tinymce-content"
                  dangerouslySetInnerHTML={{ __html: sanitizeContent(group.instruction) }}
                />
              )}
            </div>
          )}
          {group.imgContent ? (
            <div className="match-table-question-layout">
              <div className="match-table-question-image">
                <div
                  className="question-paragraph tinymce-content"
                  style={{ width: "100%", marginLeft: 0 }}
                  dangerouslySetInnerHTML={{ __html: sanitizeContent(group.imgContent) }}
                />
              </div>
              <div className="match-table-question-content">
                <MatchTableQuestion
                  highlightedQ={highlightedQ}
                  rows={group.questions}
                  choices={group.choices}
                  userAnswers={answers}
                  onChange={(rowNumber, value) => handleChange(String(rowNumber), value)}
                  submitted={submitted}
                />
              </div>
            </div>
          ) : group.paragraph ? (
            <div className="match-table-question-layout">
              <div className="match-table-question-image">
                <div
                  className="question-paragraph tinymce-content"
                  style={{ width: "100%", marginLeft: 0 }}
                  dangerouslySetInnerHTML={{ __html: sanitizeContent(group.paragraph) }}
                />
              </div>
              <div className="match-table-question-content">
                <MatchTableQuestion
                  highlightedQ={highlightedQ}
                  rows={group.questions}
                  choices={group.choices}
                  userAnswers={answers}
                  onChange={(rowNumber, value) => handleChange(String(rowNumber), value)}
                  submitted={submitted}
                />
              </div>
            </div>
          )
          : ( 
            <div style={{ width: "100%", maxWidth: "100%", minWidth: 0 }} className="question" ref={setRef} data-question-number={q.number}>
              <MatchTableQuestion
                highlightedQ={highlightedQ}
                rows={group.questions}
                choices={group.choices}
                userAnswers={answers}
                onChange={(rowNumber, value) => handleChange(String(rowNumber), value)}
                submitted={submitted}
              />
            </div>
          )}
        </>
      );
    } else {
      // Render một div ẩn để giữ ref cho các câu còn lại
      return <div ref={setRef} style={{ height: 1 }} />;
    }
  } else if (group.type === "DRAG_DROP") {
    if (q.number === group.questions[0].number) {
      return (
        <>
          {showInstruction && group && (
            <div className="question-instruction">
              <div style={{ fontWeight: 700, fontSize: '1em', marginBottom: 6 }}>
                {`Questions ${group.questions[0].number}–${group.questions[group.questions.length - 1].number}`}
              </div>
              {group.instruction && (
                <div className="tinymce-content" dangerouslySetInnerHTML={{ __html: sanitizeContent(group.instruction) }} />
              )}

            </div>
          )}
          <div ref={setRef} style={{ marginBottom: "12px" }}>
            <DragDropQuestion
              paragraph={group.paragraph}
              choices={group.choices}
              questions={group.questions}
              userAnswers={answers}
              onChange={(blankNum, value) => {
                handleChange(blankNum, value ?? "");
              }}
              submitted={submitted}
              highlightedQ={highlightedQ}
            />
          </div>
        </>
      );
    } else {
      return <div data-question-number={q.number} style={{ height: 1 }} />;
    }

  }

  if (group.type === "MATCHING_HEADER") {
    const usedMatchingHeaders = Object.values(answers).filter(
      (ans): ans is string => typeof ans === "string" && (group.choices || []).includes(ans)
    );
    const matchingHeaderChoices = group.choices || [];
    // Chỉ render instruction một lần cho câu hỏi đầu tiên của group
    if (q.number === group.questions[0].number) {
      return (
        <div ref={setRef}>
          {showInstruction && group && (
            <div className="question-instruction">
              <div style={{ fontWeight: 700, fontSize: '1em', marginBottom: 6 }}>
                {`Questions ${group.questions[0].number}–${group.questions[group.questions.length - 1].number}`}
              </div>
              {group.instruction && (
                <div className="tinymce-content" dangerouslySetInnerHTML={{ __html: sanitizeContent(group.instruction) }} />
              )}
            </div>
          )}
          {/* Render các lựa chọn kéo thả ngay dưới instruction */}
          {matchingHeaderChoices.length > 0 && (
            <div className="matching-header-choices-container" style={{ padding: '16px 0', borderBottom: '1px solid #eee' }}>
              {matchingHeaderChoices.map((choice) => {
                const isUsed = usedMatchingHeaders.includes(choice);
                return (
                  <div
                    key={choice}
                    className={`matching-header-choice ${isUsed ? "matching-header-choice-hidden" : ""}`}
                    draggable={!submitted && !isUsed}
                    aria-hidden={isUsed}
                    onDragStart={(e) => e.dataTransfer.setData("text/plain", choice)}
                  >
                    {choice}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    }
    return <div ref={setRef} style={{ height: 1 }} />;
  }
  // Các loại câu hỏi khác giữ nguyên
  return (
    <>
      {showInstruction && group && (
        <div className="question-instruction">
          <div style={{ fontWeight: 700, fontSize: '1em', marginBottom: 6 }}>
            {group.questions && group.questions.length > 1 || group.type === "MULTI" ? (
              group.type === "MULTI" ? (
                (() => {
                  const firstNumber = group.questions[0].number;
                  const lastQuestion = group.questions[group.questions.length - 1];
                  const lastNumber = lastQuestion.number + (lastQuestion.answers?.length || 1) - 1;
                  return `Questions ${firstNumber}–${lastNumber}`;
                })()
              ) : (
                `Questions ${group.questions[0].number}–${group.questions[group.questions.length - 1].number}`
              )
            ) : (
              `Question ${q.number}`
            )}

          </div>
          {group.instruction && (
            <div
              className="tinymce-content"
              dangerouslySetInnerHTML={{ __html: sanitizeContent(group.instruction) }}
            />
          )}
        </div>
      )}
      <div className="question" ref={setRef} data-question-number={q.number}>
        {group.type === 'TFNG' || group.type === 'YNNG' ? (
          <TFNGQuestion
            qKey={qKey}
            q={q}
            answers={answers}
            submitted={submitted}
            handleChange={handleChange}
            isHighlighted={isHighlighted}
            type={group.type}
          />
        ) : group.type === 'MULTI' ? (
          <MultiQuestion
            qKey={qKey}
            q={q}
            multiRange={multiRange}
            answers={answers}
            setAnswers={setAnswers}
            setHighlightedQ={setHighlightedQ}
            submitted={submitted}
            isHighlighted={isHighlighted}
          />
        ) : group.type === 'MCQ' ? (
          <MCQQuestion
            q={q}
            qKey={qKey}
            answers={answers}
            submitted={submitted}
            handleChange={handleChange}
            isHighlighted={isHighlighted}
          />
        ) : (
          <p>
          </p>
        )}
      </div>
    </>
  );
};

export default QuestionItem;
