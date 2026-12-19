import React, { useState, useEffect } from 'react';
import { FlashcardData } from './type';
import { Card } from '@/assets/ui/card';
import { Button } from '@/assets/ui/button';
import { RefreshCw, Trophy } from 'lucide-react';

interface MatchingItem {
  id: string;
  type: 'word' | 'definition';
  content: string;
  cardId: number;
  status: 'default' | 'selected' | 'matched' | 'incorrect';
}

interface MatchingPracticeProps {
  cards: FlashcardData[];
  onComplete: (score: number) => void;
}

export default function MatchingPractice({ cards, onComplete }: MatchingPracticeProps) {
  const [items, setItems] = useState<MatchingItem[]>([]);
  const [selectedItem, setSelectedItem] = useState<MatchingItem | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [mistakes, setMistakes] = useState(0);
  const [matches, setMatches] = useState(0);

  useEffect(() => {
    initializeGame();
  }, [cards]);

  const initializeGame = () => {
    const gameItems: MatchingItem[] = [];
    // Tạo danh sách item từ cards (từ vựng + định nghĩa)
    cards.forEach((card) => {
      gameItems.push({
        id: `word-${card.id}`,
        type: 'word',
        content: card.word,
        cardId: card.id,
        status: 'default'
      });
      gameItems.push({
        id: `def-${card.id}`,
        type: 'definition',
        content: card.definition,
        cardId: card.id,
        status: 'default'
      });
    });

    // Xáo trộn danh sách
    setItems(gameItems.sort(() => Math.random() - 0.5));
    setMistakes(0);
    setMatches(0);
    setSelectedItem(null);
  };

  const handleItemClick = (clickedItem: MatchingItem) => {
    if (isProcessing || clickedItem.status === 'matched' || clickedItem.status === 'selected') return;

    // Nếu chưa chọn item nào, chọn item này
    if (!selectedItem) {
      setItems(prev => prev.map(item => 
        item.id === clickedItem.id ? { ...item, status: 'selected' } : item
      ));
      setSelectedItem(clickedItem);
      return;
    }

    // Nếu chọn cùng một loại (word-word hoặc def-def), đổi lựa chọn
    if (selectedItem.type === clickedItem.type) {
        setItems(prev => prev.map(item => {
            if (item.id === selectedItem.id) return { ...item, status: 'default' };
            if (item.id === clickedItem.id) return { ...item, status: 'selected' };
            return item;
        }));
        setSelectedItem(clickedItem);
        return;
    }

    // Kiểm tra ghép cặp
    setIsProcessing(true);
    const isMatch = selectedItem.cardId === clickedItem.cardId;

    // Cập nhật trạng thái
    setItems(prev => prev.map(item => 
      item.id === clickedItem.id || item.id === selectedItem.id
        ? { ...item, status: isMatch ? 'matched' : 'incorrect' }
        : item
    ));

    if (isMatch) {
      const newMatches = matches + 1;
      setMatches(newMatches);
      setSelectedItem(null);
      setIsProcessing(false);
      
      // Kiểm tra chiến thắng
      if (newMatches === cards.length) {
        setTimeout(() => {
            // Tính điểm: 10 điểm mỗi thẻ, trừ 2 điểm mỗi lỗi (tối thiểu 0)
            const maxScore = cards.length * 10;
            const penalty = mistakes * 2;
            const finalScore = Math.max(0, maxScore - penalty);
            onComplete(finalScore);
        }, 1000);
      }
    } else {
      setMistakes(prev => prev + 1);
      // Reset trạng thái sau 1s nếu sai
      setTimeout(() => {
        setItems(prev => prev.map(item => 
          item.id === clickedItem.id || item.id === selectedItem.id
            ? { ...item, status: 'default' }
            : item
        ));
        setSelectedItem(null);
        setIsProcessing(false);
      }, 1000);
    }
  };

  return (
    <div className="space-y-6">
        <div className="flex justify-between items-center bg-blue-50 p-4 rounded-lg">
            <div className="flex items-center gap-3">
                <Trophy className="h-5 w-5 text-yellow-600" />
                <div>
                    <p className="text-sm text-gray-500">Pairs Matched</p>
                    <p className="text-xl font-bold text-blue-600">{matches} / {cards.length}</p>
                </div>
            </div>
            <div className="text-right">
                <p className="text-sm text-gray-500">Mistakes</p>
                <p className="text-xl font-bold text-red-500">{mistakes}</p>
            </div>
            <Button variant="ghost" size="sm" onClick={initializeGame} className="text-gray-500 hover:text-blue-600">
                <RefreshCw className="h-4 w-4 mr-2" /> Reset
            </Button>
        </div>
        
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {items.map(item => (
                <Card
                    key={item.id}
                    className={`
                        p-3 cursor-pointer transition-all duration-200 flex items-center justify-center text-center min-h-[120px] h-full select-none relative
                        ${item.status === 'default' ? 'hover:shadow-md hover:border-blue-400 border-2 border-transparent bg-white' : ''}
                        ${item.status === 'selected' ? 'border-2 border-blue-500 bg-blue-50 shadow-inner scale-[0.98]' : ''}
                        ${item.status === 'matched' ? 'border-2 border-green-500 bg-green-50 opacity-40 grayscale' : ''} 
                        ${item.status === 'incorrect' ? 'border-2 border-red-500 bg-red-50 animate-pulse' : ''}
                    `}
                    onClick={() => handleItemClick(item)}
                >
                    <div className="text-sm w-full">
                        {item.type === 'word' ? (
                            <span className="font-bold text-lg text-gray-800 block">{item.content}</span>
                        ) : (
                            <span className="text-gray-600 text-xs md:text-sm break-words">{item.content}</span>
                        )}
                    </div>
                </Card>
            ))}
        </div>
    </div>
  );
}