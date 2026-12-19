import React from 'react';
import { FaCheckCircle, FaTimesCircle } from 'react-icons/fa';
import { IoMdInformationCircleOutline } from 'react-icons/io';
import { Question } from '../pages/ReadingTestPage';
import '../css/ResultTable.css';
import { isFillBlankAnswerCorrect } from '../lib/utils';

interface ResultTableProps {
    allQuestions: Question[];
    answers: Record<string, string | string[] | Record<string, string>>;
    score: number;
    submitted: boolean;
    onExplainClick?: () => void;
}

type QuestionResult = {
    question: Question;
    hasAnswer: boolean;
    displayedUserAnswer: string;
    correctAnswer: string;
    isCorrect: boolean;
};

const formatCorrectAnswer = (question: Question) => {
    if (!Array.isArray(question.answers) || question.answers.length === 0) {
        return '';
    }

    if (question.type === 'MULTI') {
        return question.answers.join(' ; ');
    }

    if (question.type === 'FILL_BLANKS') {
        return question.answers.join(' or ');
    }

    return question.answers[0] ?? '';
};

const normalizeQuestionResult = (question: Question, answers: ResultTableProps['answers']): QuestionResult => {
    const rawAnswer = answers[`${question.number}`];

    if (question.type === 'MULTI') {
        const userAnswers = Array.isArray(rawAnswer) ? rawAnswer.map((item) => `${item}`.trim()).filter(Boolean) : [];
        const correctAnswers = Array.isArray(question.answers) ? question.answers.map((item) => item.toLowerCase()).sort() : [];
        const normalizedUserAnswers = userAnswers.map((item) => item.toLowerCase()).sort();
        const isCorrect =
            normalizedUserAnswers.length === correctAnswers.length &&
            normalizedUserAnswers.every((value, index) => value === correctAnswers[index]);

        return {
            question,
            hasAnswer: userAnswers.length > 0,
            displayedUserAnswer: userAnswers.join(', '),
            correctAnswer: formatCorrectAnswer(question),
            isCorrect,
        };
    }

    if (question.type === 'FILL_BLANKS') {
        let userAnswer = rawAnswer;

        if (typeof userAnswer === 'object' && userAnswer !== null && !Array.isArray(userAnswer)) {
            userAnswer = Object.values(userAnswer)[0] ?? '';
        } else if (Array.isArray(userAnswer)) {
            userAnswer = userAnswer[0] ?? '';
        }

        const trimmedUserAnswer = typeof userAnswer === 'string' ? userAnswer.trim() : '';
        const correctAnswers: string[] = Array.isArray(question.answers)
            ? question.answers.map((item) => (typeof item === 'string' ? item.trim() : ''))
            : [];

        return {
            question,
            hasAnswer: trimmedUserAnswer.length > 0,
            displayedUserAnswer: trimmedUserAnswer,
            correctAnswer: correctAnswers.join(' or '),
            isCorrect: isFillBlankAnswerCorrect(trimmedUserAnswer, correctAnswers),
        };
    }

    const trimmedAnswer = typeof rawAnswer === 'string' ? rawAnswer.trim() : '';
    const correctAnswer = Array.isArray(question.answers) ? question.answers[0] ?? '' : '';
    const isCorrect =
        trimmedAnswer.length > 0 &&
        typeof question.answers?.[0] === 'string' &&
        trimmedAnswer.toLowerCase() === question.answers[0].trim().toLowerCase();

    return {
        question,
        hasAnswer: trimmedAnswer.length > 0,
        displayedUserAnswer: trimmedAnswer,
        correctAnswer,
        isCorrect,
    };
};

const ResultTable: React.FC<ResultTableProps> = ({ allQuestions, answers, score, submitted, onExplainClick }) => {
    if (!submitted) return null;

    const totalQuestions = allQuestions.reduce((sum, question) => {
        if (question.type === 'MULTI' && Array.isArray(question.answers)) {
            return sum + question.answers.length;
        }
        return sum + 1;
    }, 0);

    const questionResults = allQuestions.map((question) => normalizeQuestionResult(question, answers));
    const answeredQuestions = questionResults.filter((result) => result.hasAnswer).length;
    const unansweredQuestions = questionResults.length - answeredQuestions;
    const wrongQuestions = questionResults.filter((result) => result.hasAnswer && !result.isCorrect).length;
    const correctQuestions = questionResults.filter((result) => result.isCorrect).length;

    return (
        <div id="result" className="result-table-card">
            <div className="result-table-footer">
                <div className="result-metrics">
                    <div className="metric-card metric-score">
                        <span className="metric-value">{score}/{totalQuestions}</span>
                        <span className="metric-label">Score</span>
                    </div>
                    <div className="metric-card metric-correct">
                        <span className="metric-value">{correctQuestions}</span>
                        <span className="metric-label">Correct</span>
                    </div>
                    <div className="metric-card metric-wrong">
                        <span className="metric-value">{wrongQuestions}</span>
                        <span className="metric-label">Wrong</span>
                    </div>
                    <div className="metric-card metric-skip">
                        <span className="metric-value">{unansweredQuestions}</span>
                        <span className="metric-label">Skipped</span>
                    </div>
                </div>

                {/* {onExplainClick && (
                    <button
                        type="button"
                        onClick={onExplainClick}
                        className="result-explain-btn"
                        title="Show explanation"
                    >
                        <IoMdInformationCircleOutline size={20} />
                        <span>Show explanation</span>
                    </button>
                )} */}
            </div>

            <div className="result-table-wrap">
                <table className="result-table">
                    <thead>
                        <tr>
                            <th>#</th>
                            <th>Status</th>
                            <th>Your Answer</th>
                            <th>Correct Answer</th>
                        </tr>
                    </thead>
                    <tbody>
                        {questionResults.map(({ question, displayedUserAnswer, correctAnswer, hasAnswer, isCorrect }, idx) => (
                            <tr key={question.number} className={idx % 2 === 0 ? 'result-row is-even' : 'result-row is-odd'}>
                                <td className="result-cell result-cell-number">
                                    {question.type === 'MULTI' && Array.isArray(question.answers) && question.answers.length > 1
                                        ? `${question.number}-${question.number + question.answers.length - 1}`
                                        : question.number}
                                </td>
                                <td className="result-cell status-cell">
                                    <span className={`status-pill ${isCorrect ? 'is-correct' : hasAnswer ? 'is-wrong' : 'is-skipped'}`}>
                                        {isCorrect
                                            ? <FaCheckCircle size={16} aria-hidden="true" />
                                            : hasAnswer
                                                ? <FaTimesCircle size={16} aria-hidden="true" />
                                                : <IoMdInformationCircleOutline size={16} aria-hidden="true" />
                                        }
                                        {isCorrect ? 'Correct' : hasAnswer ? 'Wrong' : 'Skipped'}
                                    </span>
                                </td>
                                <td className={`result-cell result-cell-answer ${isCorrect ? 'is-correct' : 'is-wrong'}`}>
                                    {displayedUserAnswer
                                        ? <span className="answer-text">{displayedUserAnswer}</span>
                                        : <span className="answer-placeholder">No answer</span>
                                    }
                                </td>
                                <td className="result-cell result-cell-correct">
                                    {correctAnswer
                                        ? <span className="answer-text">{correctAnswer}</span>
                                        : <span className="answer-placeholder">-</span>
                                    }
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export default ResultTable;
