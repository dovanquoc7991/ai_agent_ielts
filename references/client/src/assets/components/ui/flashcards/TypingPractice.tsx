import { useEffect } from "react";
import { FlashcardData } from "./type";
import React from "react";
import { Button } from '@/assets/ui/button';
import { Input } from '@/assets/ui/input';
import { 
    CheckCircle,
    Eye,
    EyeOff,
  XCircle
} from 'lucide-react';

// Component cho chế độ Typing
export default function TypingPractice({ 
  card, 
  userAnswer, 
  setUserAnswer, 
  onSubmit,
  onNext,
  showDefinition,
  setShowDefinition,
  isAnswerCorrect
}: { 
  card: FlashcardData;
  userAnswer: string;
  setUserAnswer: (answer: string) => void;
  onSubmit: () => void;
  onNext: () => void;
  showDefinition: boolean;
  setShowDefinition: (show: boolean) => void;
  isAnswerCorrect: boolean | null;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.focus();
    }
  }, []);

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && userAnswer.trim()) {
      onSubmit();
    }
  };

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h3 className="text-xl font-semibold text-gray-800 mb-6">Type the word from the definition:</h3>
        
        <div className="bg-blue-50 p-6 rounded-lg border border-blue-200 mb-6">
          <p className="text-lg text-gray-700">{card.definition}</p>
          {showDefinition && (
            <p className="text-gray-600 italic mt-3">"{card.example}"</p>
          )}
        </div>

        <div className="flex items-center justify-center gap-2 mb-6">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowDefinition(!showDefinition)}
            className="flex items-center gap-2"
          >
            {showDefinition ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            {showDefinition ? 'Hide Example' : 'Show Example'}
          </Button>
        </div>

        <div className="max-w-md mx-auto space-y-4">
          <Input
            ref={inputRef}
            type="text"
            placeholder="Type the word here..."
            value={userAnswer}
            onChange={(e) => setUserAnswer(e.target.value)}
            onKeyPress={handleKeyPress}
            className="h-12 text-lg text-center"
            disabled={isAnswerCorrect !== null}
          />
          
          {isAnswerCorrect !== null && (
            <div className={`p-4 rounded-lg ${isAnswerCorrect ? 'bg-green-50 border border-green-200' : 'bg-red-50 border border-red-200'}`}>
              <div className="flex items-center justify-center gap-3">
                {isAnswerCorrect ? (
                  <>
                    <CheckCircle className="h-5 w-5 text-green-600" />
                    <p className="font-medium text-green-800">Correct! The word is "{card.word}"</p>
                  </>
                ) : (
                  <>
                    <XCircle className="h-5 w-5 text-red-600" />
                    <p className="font-medium text-red-800">Incorrect. The word is "{card.word}"</p>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="flex justify-center">
        <Button
          onClick={isAnswerCorrect !== null ? onNext : onSubmit}
          disabled={isAnswerCorrect === null && !userAnswer.trim()}
          className="px-8"
        >
          {isAnswerCorrect === null ? 'Check Answer' : 'Next Card'}
        </Button>
      </div>
    </div>
  );
}