export function capitalizeEachWord(text: string) {
    return text
        .split(' ')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}

export function capitalizeFirstLetter(text: string): string {
    if (!text) return '';
    return text.charAt(0).toUpperCase() + text.slice(1);
}

export function separateLettersAndNumbers(text: string) {
    return text.replace(/([a-zA-Z])(\d)/g, '$1 $2');
}

export function getMultiRange(q: Question) {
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

export interface Question {
    number: number;
    question: string;
    answers?: string[];
    options?: string[];
    type?: QuestionType;
}

export const calculateIELTSBand = (rawScore: number, testType: 'Reading' | 'Listening'): number => {
    if (testType === 'Listening') {
        if (rawScore >= 39) return 9.0;
        if (rawScore >= 37) return 8.5;
        if (rawScore >= 35) return 8.0;
        if (rawScore >= 33) return 7.5;
        if (rawScore >= 30) return 7.0;
        if (rawScore >= 27) return 6.5;
        if (rawScore >= 23) return 6.0;
        if (rawScore >= 20) return 5.5;
        if (rawScore >= 16) return 5.0;
        if (rawScore >= 13) return 4.5;
        if (rawScore >= 10) return 4.0;
        return 3.5;
    } else { // Reading
        if (rawScore >= 39) return 9.0;
        if (rawScore >= 37) return 8.5;
        if (rawScore >= 35) return 8.0;
        if (rawScore >= 33) return 7.5;
        if (rawScore >= 30) return 7.0;
        if (rawScore >= 27) return 6.5;
        if (rawScore >= 23) return 6.0;
        if (rawScore >= 19) return 5.5;
        if (rawScore >= 15) return 5.0;
        if (rawScore >= 13) return 4.5;
        if (rawScore >= 10) return 4.0;
        if (rawScore >= 8) return 3.5;
        if (rawScore >= 6) return 3.0;
        return 2.5;
    }
};

export type QuestionType = 'TFNG' | 'FILL' | 'MCQ' | 'MULTI' | 'FILL_BLANKS' | 'MATCH_TABLE' | 'DRAG_DROP' | 'MATCHING_HEADER' | 'YNNG';

