import { useState } from "react";
import { FlashcardData } from "./type";
import { Button } from '@/assets/ui/button';
import { Badge } from '@/assets/ui/badge';
import {
    Volume2, RotateCw, Check,
    Trash2
} from 'lucide-react';

// Component hiển thị từng thẻ Flashcard với hiệu ứng lật
function FlashcardItem({
    card,
    onSpeak,
    onToggleMastered,
    onDelete,
    onRateDifficulty,
    isActive = false
}: {
    card: FlashcardData;
    onSpeak: (e: React.MouseEvent, text: string, lang?: string) => void;
    onToggleMastered?: (id: number, currentMastered: boolean) => void;
    onDelete?: (e: React.MouseEvent, card: FlashcardData) => void;
    onRateDifficulty?: (id: number, difficulty: 'easy' | 'medium' | 'hard') => void;
    isActive?: boolean;
}) {
    const [isFlipped, setIsFlipped] = useState(false);
    const [isHovered, setIsHovered] = useState(false);

    return (
        <div
            className={`group h-96 w-full cursor-pointer perspective-1000 ${isActive ? 'scale-100' : 'scale-95'}`}
            onClick={() => setIsFlipped(!isFlipped)}
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
        >
            <div className={`relative h-full w-full transition-all duration-700 transform-style-preserve-3d ${isFlipped ? 'rotate-y-180' : ''}`}>
                {/* Mặt trước */}
                <div className="absolute h-full w-full backface-hidden rounded-2xl shadow-lg hover:shadow-xl bg-gradient-to-br from-white to-gray-50 border border-gray-200 flex flex-col items-center justify-center p-8">
                    <div className="text-center space-y-6">
                        <div className="relative">
                            <h3 className="text-4xl md:text-5xl font-bold text-gray-900 mb-2">{card.word}</h3>
                            <div className="flex items-center justify-center gap-2 mt-4">
                                {card.difficulty && (
                                    <Badge className={`${card.difficulty === 'easy' ? 'bg-green-100 text-green-800' :
                                            card.difficulty === 'medium' ? 'bg-yellow-100 text-yellow-800' :
                                                'bg-red-100 text-red-800'
                                        }`}>
                                        {card.difficulty}
                                    </Badge>
                                )}
                                {card.mastered && (
                                    <Badge className="bg-green-100 text-green-800">
                                        <Check className="h-3 w-3 mr-1" /> Mastered
                                    </Badge>
                                )}
                            </div>
                        </div>

                        <div className="flex items-center justify-center gap-3">
                            <Button
                                variant="outline"
                                size="icon"
                                className="rounded-full bg-blue-50 hover:bg-blue-100 text-blue-600"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onSpeak(e, card.word, 'en-US');
                                }}
                            >
                                <Volume2 className="h-5 w-5" />
                            </Button>
                            <span className="text-sm text-gray-400 flex items-center gap-1">
                                <RotateCw className="h-4 w-4" />
                                Click to flip
                            </span>
                        </div>
                    </div>

                    {isHovered && !isFlipped && (
                        <div className="absolute bottom-4 left-1/2 transform -translate-x-1/2 animate-in fade-in">
                            <div className="text-xs text-gray-400 bg-white/80 backdrop-blur-sm px-3 py-1 rounded-full border">
                                Tap/Click to see definition
                            </div>
                        </div>
                    )}
                </div>

                {/* Mặt sau */}
                <div className="absolute h-full w-full backface-hidden rotate-y-180 rounded-2xl shadow-lg bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-200 flex flex-col p-8">
                    <div className="flex-1 flex flex-col justify-center space-y-6">
                        <div className="text-center">
                            <div className="inline-block px-3 py-1 rounded-full bg-blue-100 text-blue-800 text-sm font-medium mb-4">
                                DEFINITION
                            </div>
                            <p className="text-lg md:text-xl text-gray-800 leading-relaxed">{card.definition}</p>
                        </div>

                        <div className="space-y-3">
                            <div className="inline-block px-3 py-1 rounded-full bg-indigo-100 text-indigo-800 text-sm font-medium">
                                EXAMPLE
                            </div>
                            <div className="bg-white/50 backdrop-blur-sm rounded-xl p-4 border border-blue-100">
                                <p className="text-gray-700 italic leading-relaxed">"{card.example}"</p>
                            </div>
                        </div>

                        {onRateDifficulty && (
                            <div className="space-y-2">
                                <p className="text-center text-sm text-gray-600">Rate your knowledge:</p>
                                <div className="flex justify-center gap-2">
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        className="text-red-500 hover:bg-red-50 hover:text-red-600"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onRateDifficulty(card.id, 'hard');
                                        }}
                                    >
                                        Hard
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        className="text-yellow-500 hover:bg-yellow-50 hover:text-yellow-600"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onRateDifficulty(card.id, 'medium');
                                        }}
                                    >
                                        Medium
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        className="text-green-500 hover:bg-green-50 hover:text-green-600"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onRateDifficulty(card.id, 'easy');
                                        }}
                                    >
                                        Easy
                                    </Button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

export default FlashcardItem;
