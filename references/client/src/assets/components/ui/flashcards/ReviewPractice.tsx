import { useEffect, useState } from "react";
import { FlashcardData } from "./type";
import {
    CheckCircle, Clock, Eye, EyeOff, Volume2, XCircle,
} from 'lucide-react';

import { Button } from '@/assets/ui/button';

function ReviewPractice({ 
  card, 
  onSpeak, 
  onRateDifficulty,
  onNext 
}: { 
  card: FlashcardData; 
  onSpeak: (e: React.MouseEvent, text: string, lang?: string) => void;
  onRateDifficulty: (id: number, difficulty: 'easy' | 'medium' | 'hard') => void;
  onNext: () => void;
}) {
  const [isFlipped, setIsFlipped] = useState(false);
  const [showWord, setShowWord] = useState(true);

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h3 className="text-xl font-semibold text-gray-800 mb-4">What does this word mean?</h3>
        <div className="flex items-center justify-center gap-2 mb-4">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowWord(!showWord)}
            className="flex items-center gap-2"
          >
            {showWord ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            {showWord ? 'Hide Word' : 'Show Word'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={(e) => onSpeak(e, card.word, 'en-US')}
            className="flex items-center gap-2"
          >
            <Volume2 className="h-4 w-4" />
            Hear Pronunciation
          </Button>
        </div>

        {showWord && (
          <div className="text-4xl font-bold text-blue-600 mb-6">{card.word}</div>
        )}

        <div className="bg-gray-50 p-6 rounded-lg border border-gray-200">
          <p className="text-lg text-gray-700">{card.definition}</p>
          <p className="text-gray-600 italic mt-3">"{card.example}"</p>
        </div>
      </div>

      <div className="space-y-4">
        <p className="text-center font-medium text-gray-700">How well did you know this word?</p>
        <div className="flex justify-center gap-3">
          <Button
            variant="outline"
            className="bg-red-50 text-red-700 hover:bg-red-100 border-red-200"
            onClick={() => {
              onRateDifficulty(card.id, 'hard');
              onNext();
            }}
          >
            <XCircle className="mr-2 h-4 w-4" />
            Hard
          </Button>
          <Button
            variant="outline"
            className="bg-yellow-50 text-yellow-700 hover:bg-yellow-100 border-yellow-200"
            onClick={() => {
              onRateDifficulty(card.id, 'medium');
              onNext();
            }}
          >
            <Clock className="mr-2 h-4 w-4" />
            Medium
          </Button>
          <Button
            variant="outline"
            className="bg-green-50 text-green-700 hover:bg-green-100 border-green-200"
            onClick={() => {
              onRateDifficulty(card.id, 'easy');
              onNext();
            }}
          >
            <CheckCircle className="mr-2 h-4 w-4" />
            Easy
          </Button>
        </div>
      </div>
    </div>
  );
}

export default ReviewPractice;
