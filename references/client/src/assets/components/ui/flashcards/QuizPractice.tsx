import { useEffect, useState } from "react";
import { FlashcardData } from "./type";
import { CheckCircle, XCircle, ChevronRight, ArrowRight } from 'lucide-react';
import { Button } from '@/assets/ui/button';

function QuizPractice({
    card,
    allCards,
    onAnswer
}: {
    card: FlashcardData;
    allCards: FlashcardData[];
    onAnswer: (isCorrect: boolean) => void;
}) {
    const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
    const [options, setOptions] = useState<string[]>([]);

    useEffect(() => {
        const wrongCards = allCards
            .filter(c => c.id !== card.id)
            .sort(() => Math.random() - 0.5)
            .slice(0, 3);

        const wrongDefinitions = wrongCards.map(c => c.definition);
        const allOptions = [...wrongDefinitions, card.definition].sort(() => Math.random() - 0.5);

        setOptions(allOptions);
        setSelectedAnswer(null);
    }, [card.id, allCards]);

    const handleSelect = (answer: string) => {
        if (selectedAnswer) return;

        setSelectedAnswer(answer);
    };

    return (
        <div className="space-y-6 max-w-4xl mx-auto">
            {/* Header với card word */}
            <div className="text-center bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl p-6 mb-4">
                <div className="mb-2">
                    <span className="inline-block bg-blue-100 text-blue-800 text-sm font-semibold px-3 py-1 rounded-full mb-3">
                        Word to Define
                    </span>
                </div>
                <h3 className="text-3xl md:text-4xl font-bold text-gray-900 break-words leading-tight">
                    {card.word}
                </h3>
                <p className="text-gray-600 mt-4 text-lg">Which definition is correct?</p>
            </div>

            {/* Options Grid - Responsive */}
            <div className="space-y-4">
                {options.map((option, index) => {
                    const isSelected = selectedAnswer === option;
                    const isCorrect = option === card.definition;
                    const showResult = selectedAnswer !== null;

                    return (
                        <div 
                            key={index}
                            className={`w-full cursor-pointer rounded-xl border-2 transition-all duration-300 transform hover:scale-[1.02]
                                ${isSelected
                                    ? isCorrect
                                        ? 'border-green-400 bg-green-50 shadow-lg shadow-green-100'
                                        : 'border-red-400 bg-red-50 shadow-lg shadow-red-100'
                                    : showResult && isCorrect
                                        ? 'border-green-300 bg-green-50'
                                        : 'border-gray-200 bg-white hover:border-blue-300 hover:bg-blue-50'
                                } ${selectedAnswer ? 'cursor-default' : 'hover:shadow-md'}`}
                            onClick={() => !selectedAnswer && handleSelect(option)}
                        >
                            <div className="p-5">
                                <div className="flex items-start gap-4">
                                    {/* Letter Indicator */}
                                    <div className={`flex-shrink-0 w-12 h-12 rounded-full flex items-center justify-center text-lg font-bold
                                        ${isSelected
                                            ? isCorrect
                                                ? 'bg-green-500 text-white'
                                                : 'bg-red-500 text-white'
                                            : 'bg-gray-100 text-gray-700'
                                        }`}>
                                        {String.fromCharCode(65 + index)}
                                    </div>

                                    {/* Option Text */}
                                    <div className="flex-1 min-w-0">
                                        <p className={`text-lg leading-relaxed break-words ${isSelected ? 'font-semibold' : ''}`}>
                                            {option}
                                        </p>
                                    </div>

                                    {/* Status Icons */}
                                    <div className="flex-shrink-0">
                                        {showResult && isCorrect && (
                                            <CheckCircle className="h-7 w-7 text-green-600 animate-bounce" />
                                        )}
                                        {isSelected && !isCorrect && (
                                            <XCircle className="h-7 w-7 text-red-600" />
                                        )}
                                        {!selectedAnswer && (
                                            <ChevronRight className="h-5 w-5 text-gray-400" />
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Feedback Section */}
            {selectedAnswer && (
                <div className={`mt-6 rounded-2xl p-6 shadow-lg transition-all duration-500 animate-in fade-in
                    ${selectedAnswer === card.definition 
                        ? 'bg-gradient-to-r from-green-50 to-emerald-50 border border-green-200' 
                        : 'bg-gradient-to-r from-red-50 to-rose-50 border border-red-200'
                    }`}>
                    <div className="flex flex-col md:flex-row gap-6">
                        <div className="flex-shrink-0">
                            {selectedAnswer === card.definition ? (
                                <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center">
                                    <CheckCircle className="h-10 w-10 text-green-600" />
                                </div>
                            ) : (
                                <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center">
                                    <XCircle className="h-10 w-10 text-red-600" />
                                </div>
                            )}
                        </div>
                        
                        <div className="flex-1">
                            <h4 className={`text-2xl font-bold mb-4 ${selectedAnswer === card.definition ? 'text-green-800' : 'text-red-800'}`}>
                                {selectedAnswer === card.definition ? 'Perfect! 🎯' : 'Almost there! 💪'}
                            </h4>
                            
                            <div className="space-y-4">
                                {selectedAnswer !== card.definition && (
                                    <div className="p-4 bg-white/50 rounded-lg border">
                                        <p className="text-gray-700 font-medium mb-1">Your selection:</p>
                                        <p className="text-gray-600 italic">"{selectedAnswer}"</p>
                                    </div>
                                )}
                                
                                <div className="p-4 bg-white/50 rounded-lg border">
                                    <p className="text-gray-700 font-medium mb-1">Correct definition:</p>
                                    <p className="text-gray-800">{card.definition}</p>
                                </div>
                                
                                <div className="p-4 bg-gradient-to-r from-blue-50 to-indigo-50 rounded-lg border border-blue-200">
                                    <p className="text-gray-700 font-medium mb-1">Example in context:</p>
                                    <p className="text-gray-700 italic">"{card.example}"</p>
                                </div>
                            </div>
                        </div>
                    </div>
                    
                    <div className="mt-6 pt-4 border-t border-gray-200 flex justify-end">
                        <Button 
                            onClick={() => onAnswer(selectedAnswer === card.definition)}
                            size="lg"
                            className="bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                        >
                            Next Card <ArrowRight className="ml-2 h-5 w-5" />
                        </Button>
                    </div>
                </div>
            )}
        </div>
    );
}

export default QuizPractice;