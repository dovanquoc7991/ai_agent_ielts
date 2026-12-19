export  interface FlashcardData {
    id: number;
    word: string;
    definition: string;
    example: string;
    mastered?: boolean;
    difficulty?: 'easy' | 'medium' | 'hard';
    lastReviewed?: string;
    reviewCount?: number;
    accuracy?: number;
}

export interface StudyProgress {
    total: number;
    mastered: number;
    todayReviewed: number;
    streak: number;
}

export interface PracticeSession {
  mode: 'review' | 'quiz' | 'typing' | 'matching' | 'speed';
  cards: FlashcardData[];
  currentIndex: number;
  score: number;
  startTime: Date;
  completed: boolean;
}

export interface ToastData {
  id: string;
  title: string;
  description?: string;
  type: 'success' | 'error' | 'warning' | 'info';
  action?: {
    label: string;
    onClick: () => void;
  };
}
