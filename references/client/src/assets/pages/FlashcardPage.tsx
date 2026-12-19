import React, { useState, useEffect, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { 
  Plus, Loader2, Volume2, BookOpen, Check, 
  Play, Pause, Trash2, AlertCircle, CheckCircle, XCircle,
  Brain, Target, Lock, Repeat, Award, TrendingUp, Zap, Timer,
  Edit3, Download, Layers
} from 'lucide-react';
import { Users } from 'lucide-react';
import { Button } from '@/assets/ui/button';
import { Card } from '@/assets/ui/card';
import { Progress } from '@/assets/ui/progress';
import { Badge } from '@/assets/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/assets/ui/tabs';
import { 
  Toast,
  ToastProvider,
  ToastViewport,
  ToastTitle,
  ToastDescription,
  ToastAction,
  ToastClose,
} from '@/assets/ui/toast';
import { apiRequest } from '@/assets/lib/queryClient';
import '../css/FlashcardPage.css';
import { StudyProgress, ToastData, FlashcardData, PracticeSession } from '../components/ui/flashcards/type';
import TypingPractice from '../components/ui/flashcards/TypingPractice';
import FlashcardItem from '../components/ui/flashcards/FlashcardItem';
import QuizPractice from '../components/ui/flashcards/QuizPractice';
import ReviewPractice from '../components/ui/flashcards/ReviewPractice';
import MatchingPractice from '../components/ui/flashcards/MatchingPractice';
import SpeedChallengePractice from '../components/ui/flashcards/SpeedChallengePractice';
import AddFlashcardDialog from '../components/ui/flashcards/AddFlashcardDialog';



type PracticeMode = 'review' | 'quiz' | 'typing' | 'matching' | 'speed';

export default function FlashcardPage() {
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [viewMode, setViewMode] = useState<'my' | 'others'>('my');
    const [currentCardIndex, setCurrentCardIndex] = useState(0);
    const [studyProgress, setStudyProgress] = useState<StudyProgress>({ 
      total: 0, 
      mastered: 0,
      todayReviewed: 0,
      streak: 0
    });
    const [isAutoPlay, setIsAutoPlay] = useState(false);
    const [toasts, setToasts] = useState<ToastData[]>([]);
    const [cardToDelete, setCardToDelete] = useState<FlashcardData | null>(null);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [activeTab, setActiveTab] = useState<'collection' | 'practice'>('collection');
    const [practiceMode, setPracticeMode] = useState<PracticeMode>('review');
    const [practiceSession, setPracticeSession] = useState<PracticeSession | null>(null);
    const [showDefinition, setShowDefinition] = useState(false);
    const [userAnswer, setUserAnswer] = useState('');
    const [isAnswerCorrect, setIsAnswerCorrect] = useState<boolean | null>(null);
    const [speechVoices, setSpeechVoices] = useState<SpeechSynthesisVoice[]>([]);
    const [practiceStats, setPracticeStats] = useState({
      totalCards: 0,
      dueCards: 0,
      averageAccuracy: 0,
      totalTimeSpent: 0
    });
    const queryClient = useQueryClient();

    // Fetch danh sách flashcard từ Backend
    const { data: flashcards = [], isLoading } = useQuery<FlashcardData[]>({
        queryKey: ['flashcards', viewMode],
        queryFn: async () => {
            const res = await apiRequest("GET", `/api/flashcards?mode=${viewMode}`);
            return Array.isArray(res) ? res : [];
        }
    });

    // Tính toán thống kê thực hành
    useEffect(() => {
      if (flashcards.length > 0) {
          const mastered = flashcards.filter(card => card.mastered).length;
          const today = new Date().toDateString();
          const todayReviewed = flashcards.filter(card => 
            card.lastReviewed && new Date(card.lastReviewed).toDateString() === today
          ).length;
          
          // Tính toán thẻ cần ôn tập (dựa trên spaced repetition)
          const dueCards = flashcards.filter(card => {
            if (!card.lastReviewed) return true;
            const lastReview = new Date(card.lastReviewed);
            const daysSinceReview = (Date.now() - lastReview.getTime()) / (1000 * 60 * 60 * 24);
            
            if (card.difficulty === 'easy') return daysSinceReview >= 7;
            if (card.difficulty === 'medium') return daysSinceReview >= 3;
            return daysSinceReview >= 1; // hard
          }).length;

          const totalAccuracy = flashcards.reduce((sum, card) => sum + (card.accuracy || 0), 0);
          const averageAccuracy = flashcards.length > 0 ? totalAccuracy / flashcards.length : 0;

          setStudyProgress({
              total: flashcards.length,
              mastered,
              todayReviewed,
              streak: calculateStreak(flashcards)
          });

          setPracticeStats({
            totalCards: flashcards.length,
            dueCards,
            averageAccuracy,
            totalTimeSpent: flashcards.reduce((sum, card) => sum + (card.reviewCount || 0) * 2, 0) // Ước tính 2 phút mỗi lần ôn
          });
      }
    }, [flashcards]);

    const calculateStreak = (cards: FlashcardData[]): number => {
      // Đơn giản: streak tăng lên nếu có thẻ được ôn tập hôm nay
      const today = new Date().toDateString();
      const hasReviewedToday = cards.some(card => 
        card.lastReviewed && new Date(card.lastReviewed).toDateString() === today
      );
      return hasReviewedToday ? 3 : 0; // Đơn giản hóa, thực tế cần lưu streak vào database
    };

    // Thêm toast
    const addToast = useCallback((toast: Omit<ToastData, 'id'>) => {
        const id = Math.random().toString(36).substr(2, 9);
        setToasts((prev) => [{ ...toast, id }, ...prev]);
        
        // Tự động xóa toast sau 5 giây
        setTimeout(() => {
            removeToast(id);
        }, 5000);
    }, []);

    const removeToast = useCallback((id: string) => {
        setToasts((prev) => prev.filter((toast) => toast.id !== id));
    }, []);

    useEffect(() => {
      const synth = window.speechSynthesis;

      const loadVoices = () => {
        setSpeechVoices(synth.getVoices());
      };

      loadVoices();
      synth.addEventListener('voiceschanged', loadVoices);

      return () => {
        synth.removeEventListener('voiceschanged', loadVoices);
      };
    }, []);

    // Đảm bảo index hợp lệ khi danh sách thay đổi
    useEffect(() => {
        if (flashcards.length > 0 && currentCardIndex >= flashcards.length) {
            setCurrentCardIndex(Math.max(0, flashcards.length - 1));
        }
    }, [flashcards.length, currentCardIndex]);

    // Mutation thêm từ mới
    const addMutation = useMutation({
        mutationFn: async (data: { word: string; definition?: string; example?: string }) => {
            return apiRequest("POST", "/api/flashcards", data);
        },
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({ queryKey: ['flashcards', 'my'] });
            setIsModalOpen(false);
            addToast({
                title: "Flashcard Added",
                description: `"${variables.word}" has been added to your collection`,
                type: 'success'
            });
        },
        onError: (error) => {
            console.error("Failed to add flashcard:", error);
            addToast({
                title: "Failed to Add",
                description: "Failed to generate flashcard. Please try again.",
                type: 'error'
            });
        }
    });

    // Mutation cập nhật flashcard (cho ôn tập)
    const updateCardMutation = useMutation({
      mutationFn: async ({ 
        id, 
        mastered, 
        difficulty,
        lastReviewed,
        reviewCount,
        accuracy 
      }: { 
        id: number; 
        mastered?: boolean; 
        difficulty?: 'easy' | 'medium' | 'hard';
        lastReviewed?: string;
        reviewCount?: number;
        accuracy?: number;
      }) => {
          return apiRequest("PATCH", `/api/flashcards/${id}`, { 
            mastered, 
            difficulty,
            lastReviewed,
            reviewCount,
            accuracy 
          });
      },
      onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: ['flashcards', viewMode] });
      },
      onError: () => {
          addToast({
              title: "Update Failed",
              description: "Failed to update flashcard",
              type: 'error'
          });
      }
    });

    // Mutation đánh dấu đã học
    const markMasteredMutation = useMutation({
        mutationFn: async ({ id, mastered }: { id: number; mastered: boolean }) => {
            return apiRequest("PATCH", `/api/flashcards/${id}`, { 
                mastered,
                lastReviewed: new Date().toISOString()
            });
        },
        onSuccess: (_, variables) => {
            queryClient.invalidateQueries({ queryKey: ['flashcards', viewMode] });
            const action = variables.mastered ? "marked as mastered" : "marked as learning";
            addToast({
                title: "Status Updated",
                description: `Flashcard ${action}`,
                type: 'success'
            });
        },
        onError: () => {
            addToast({
                title: "Update Failed",
                description: "Failed to update flashcard status",
                type: 'error'
            });
        }
    });

    // Mutation xóa flashcard
    const deleteMutation = useMutation({
        mutationFn: async (id: number) => {
            return apiRequest("DELETE", `/api/flashcards/${id}`);
        },
        onSuccess: (_, id) => {
            queryClient.invalidateQueries({ queryKey: ['flashcards', viewMode] });
            setShowDeleteConfirm(false);
            setCardToDelete(null);
            
            // Tìm flashcard vừa xóa để hiển thị thông báo
            const deletedCard = flashcards.find(card => card.id === id);
            if (deletedCard) {
                addToast({
                    title: "Flashcard Deleted",
                    description: `"${deletedCard.word}" has been removed from your collection`,
                    type: 'success',
                    action: {
                        label: "Undo",
                        onClick: () => {
                            // Gửi yêu cầu khôi phục
                            apiRequest("POST", "/api/flashcards", { word: deletedCard.word })
                                .then(() => {
                                    queryClient.invalidateQueries({ queryKey: ['flashcards', viewMode] });
                                    addToast({
                                        title: "Flashcard Restored",
                                        description: `"${deletedCard.word}" has been restored`,
                                        type: 'success'
                                    });
                                })
                                .catch(() => {
                                    addToast({
                                        title: "Restore Failed",
                                        description: "Failed to restore flashcard",
                                        type: 'error'
                                    });
                                });
                        }
                    }
                });
            }
        },
        onError: (error) => {
            console.error("Failed to delete flashcard:", error);
            addToast({
                title: "Delete Failed",
                description: "Failed to delete flashcard. Please try again.",
                type: 'error'
            });
            setShowDeleteConfirm(false);
            setCardToDelete(null);
        }
    });

    // Mutation clone flashcard (Pick up)
    const cloneMutation = useMutation({
        mutationFn: async (card: FlashcardData) => {
            return apiRequest("POST", "/api/flashcards", { 
                word: card.word,
                definition: card.definition,
                example: card.example
            });
        },
        onSuccess: (_, variables) => {
            addToast({
                title: "Card Picked Up",
                description: `"${variables.word}" added to your collection`,
                type: 'success'
            });
            // Không cần invalidate query 'others' vì danh sách cộng đồng không đổi
            // Có thể invalidate 'my' nếu muốn cập nhật ngầm, nhưng người dùng đang ở tab 'others'
            queryClient.invalidateQueries({ queryKey: ['flashcards', 'my'] });
        },
        onError: () => {
            addToast({
                title: "Pickup Failed",
                description: "Failed to add card to your collection",
                type: 'error'
            });
        }
    });

    // Hàm bắt đầu phiên luyện tập
    const startPracticeSession = (mode: PracticeMode) => {
      if (flashcards.length === 0) {
        addToast({
          title: "No Cards to Practice",
          description: "Add some flashcards first to start practicing",
          type: 'warning'
        });
        return;
      }

      // Lọc các thẻ chưa thuộc (mastered: false)
      let cardsToPractice = flashcards.filter(card => !card.mastered);
      
      // Nếu đã thuộc hết, fallback về toàn bộ thẻ để ôn tập
      if (cardsToPractice.length === 0) {
        cardsToPractice = [...flashcards];
      }

      // Xáo trộn ngẫu nhiên
      cardsToPractice.sort(() => Math.random() - 0.5);

      setPracticeSession({
        mode,
        cards: cardsToPractice.slice(0, 15), // Lấy tối đa 5 thẻ ngẫu nhiên
        currentIndex: 0,
        score: 0,
        startTime: new Date(),
        completed: false
      });
      
      setPracticeMode(mode);
      setActiveTab('practice');
      setUserAnswer('');
      setIsAnswerCorrect(null);
      setShowDefinition(false);
    };

    // Xử lý câu trả lời trong quiz
    const handleQuizAnswer = (isCorrect: boolean, points = 10) => {
      if (!practiceSession) return;

      const currentCard = practiceSession.cards[practiceSession.currentIndex];
      
      // Cập nhật thống kê
      if (viewMode === 'my') {
          const newReviewCount = (currentCard.reviewCount || 0) + 1;
          const newAccuracy = ((currentCard.accuracy || 0) * (newReviewCount - 1) + (isCorrect ? 100 : 0)) / newReviewCount;
          
          updateCardMutation.mutate({
            id: currentCard.id,
            lastReviewed: new Date().toISOString(),
            reviewCount: newReviewCount,
            accuracy: Math.round(newAccuracy),
            difficulty: isCorrect ? 'easy' : 'hard'
          });
      }

      // Cập nhật điểm
      const newScore = practiceSession.score + (isCorrect ? points : 0);
      
      if (practiceSession.currentIndex === practiceSession.cards.length - 1) {
        // Kết thúc phiên
        const endTime = new Date();
        const timeSpent = Math.round((endTime.getTime() - practiceSession.startTime.getTime()) / 1000);
        const maxScore = practiceSession.cards.length * (practiceSession.mode === 'speed' ? 12 : 10);
        
        setPracticeSession({
          ...practiceSession,
          score: newScore,
          completed: true
        });

        addToast({
          title: "Practice Complete!",
          description: `Score: ${newScore}/${maxScore} • Time: ${timeSpent}s`,
          type: 'success'
        });
      } else {
        // Chuyển sang thẻ tiếp theo
        setPracticeSession({
          ...practiceSession,
          currentIndex: practiceSession.currentIndex + 1,
          score: newScore
        });
        setUserAnswer('');
        setIsAnswerCorrect(null);
        setShowDefinition(false);
      }
    };

    const handleSpeedChallengeTimeUp = () => {
      if (!practiceSession || practiceSession.mode !== 'speed' || practiceSession.completed) return;

      setPracticeSession({
        ...practiceSession,
        completed: true
      });

      addToast({
        title: "Time's up!",
        description: `Final score: ${practiceSession.score}/${practiceSession.cards.length * 12}`,
        type: 'info'
      });
    };

    // Xử lý câu trả lời trong typing mode
    const handleTypingSubmit = () => {
      if (!practiceSession || !userAnswer.trim()) return;

      const currentCard = practiceSession.cards[practiceSession.currentIndex];
      const isCorrect = userAnswer.toLowerCase().trim() === currentCard.word.toLowerCase();
      setIsAnswerCorrect(isCorrect);
    };

    // Xử lý kết thúc matching game
    const handleMatchingComplete = (score: number) => {
      if (!practiceSession) return;

      // Cập nhật stats cho các thẻ (đánh dấu là đã ôn)
      if (viewMode === 'my') {
          practiceSession.cards.forEach(card => {
            updateCardMutation.mutate({
              id: card.id,
              lastReviewed: new Date().toISOString(),
              reviewCount: (card.reviewCount || 0) + 1
            });
          });
      }

      const endTime = new Date();
      const timeSpent = Math.round((endTime.getTime() - practiceSession.startTime.getTime()) / 1000);
      
      setPracticeSession({
        ...practiceSession,
        score: score,
        completed: true
      });

      addToast({
        title: "Matching Complete!",
        description: `Score: ${score} • Time: ${timeSpent}s`,
        type: 'success'
      });
    };

    // Kết thúc phiên luyện tập
    const endPracticeSession = () => {
      setPracticeSession(null);
      setActiveTab('collection');
    };

    // Thay đổi độ khó của thẻ
    const rateDifficulty = (cardId: number, difficulty: 'easy' | 'medium' | 'hard') => {
      if (viewMode !== 'my') return;
      updateCardMutation.mutate({
        id: cardId,
        difficulty,
        lastReviewed: new Date().toISOString()
      });
    };

    const getPreferredEnglishVoice = useCallback((lang = 'en-US'): SpeechSynthesisVoice | null => {
      const normalizedLang = lang.toLowerCase();

      const exactMatch = speechVoices.find((voice) => voice.lang.toLowerCase() === normalizedLang);
      if (exactMatch) return exactMatch;

      const englishMatch = speechVoices.find((voice) => voice.lang.toLowerCase().startsWith('en'));
      if (englishMatch) return englishMatch;

      const knownEnglishVoice = speechVoices.find((voice) => {
        const name = voice.name.toLowerCase();
        return name.includes('english') || name.includes('samantha') || name.includes('daniel');
      });

      return knownEnglishVoice ?? null;
    }, [speechVoices]);

    const handleSpeak = (e: React.MouseEvent, text: string, lang: string = 'en-US') => {
        e.stopPropagation();
        const synth = window.speechSynthesis;
        synth.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = lang;
        utterance.rate = 0.8;
        utterance.pitch = 1;
        utterance.voice = getPreferredEnglishVoice(lang);

        window.setTimeout(() => {
          synth.speak(utterance);
        }, 50);
    };

    const handleNextCard = () => {
        setCurrentCardIndex((prev) => (prev + 1) % flashcards.length);
    };

    const handlePrevCard = () => {
        setCurrentCardIndex((prev) => (prev - 1 + flashcards.length) % flashcards.length);
    };

    const toggleMastered = (id: number, currentMastered: boolean) => {
        if (viewMode === 'others') return;
        markMasteredMutation.mutate({ id, mastered: !currentMastered });
    };

    const handleDelete = (e: React.MouseEvent, card: FlashcardData) => {
        if (viewMode === 'others') return;
        e.stopPropagation();
        setCardToDelete(card);
        setShowDeleteConfirm(true);
    };

    const handleClone = (e: React.MouseEvent, card: FlashcardData) => {
        e.stopPropagation();
        cloneMutation.mutate(card);
    };

    const confirmDelete = () => {
        if (cardToDelete) {
            deleteMutation.mutate(cardToDelete.id);
        }
    };

    const cancelDelete = () => {
        setShowDeleteConfirm(false);
        setCardToDelete(null);
    };

    const autoPlaySequence = useCallback(() => {
        if (!isAutoPlay || flashcards.length === 0) return;

        const currentCard = flashcards[currentCardIndex];
        if (!currentCard) return;
        const synth = window.speechSynthesis;
        const voice = getPreferredEnglishVoice('en-US');
        const utterance = new SpeechSynthesisUtterance(currentCard.word);
        utterance.lang = 'en-US';
        utterance.rate = 0.8;
        utterance.pitch = 1;
        utterance.voice = voice;
        
        utterance.onend = () => {
            setTimeout(() => {
                const exampleUtterance = new SpeechSynthesisUtterance(currentCard.example);
                exampleUtterance.lang = 'en-US';
                exampleUtterance.rate = 0.8;
                exampleUtterance.pitch = 1;
                exampleUtterance.voice = voice;
                exampleUtterance.onend = () => {
                    setTimeout(() => {
                        setCurrentCardIndex((prev) => (prev + 1) % flashcards.length);
                    }, 1000);
                };
                synth.speak(exampleUtterance);
            }, 1000);
        };
        
        synth.speak(utterance);
    }, [isAutoPlay, currentCardIndex, flashcards, getPreferredEnglishVoice]);

    useEffect(() => {
        if (isAutoPlay) {
            autoPlaySequence();
        }
    }, [isAutoPlay, currentCardIndex, autoPlaySequence]);

    const currentCard = flashcards[currentCardIndex];

    return (
        <ToastProvider>
            <div className="flashcard-page container mx-auto p-4 md:p-6 min-h-screen">
                {/* Toast Notifications */}
                <div className="fixed top-4 right-4 z-[100001] flex flex-col gap-2 w-full max-w-md">
                    {toasts.map((toast) => (
                        <Toast 
                            key={toast.id} 
                            className={`border-l-4 ${
                                toast.type === 'success' ? 'border-green-500' :
                                toast.type === 'error' ? 'border-red-500' :
                                toast.type === 'warning' ? 'border-yellow-500' : 'border-blue-500'
                            } shadow-lg`}
                        >
                            <div className="flex items-start gap-3">
                                <div className={`mt-0.5 ${
                                    toast.type === 'success' ? 'text-green-500' :
                                    toast.type === 'error' ? 'text-red-500' :
                                    toast.type === 'warning' ? 'text-yellow-500' : 'text-blue-500'
                                }`}>
                                    {toast.type === 'success' && <CheckCircle className="h-5 w-5" />}
                                    {toast.type === 'error' && <XCircle className="h-5 w-5" />}
                                    {toast.type === 'warning' && <AlertCircle className="h-5 w-5" />}
                                    {toast.type === 'info' && <AlertCircle className="h-5 w-5" />}
                                </div>
                                <div className="flex-1">
                                    <ToastTitle className="font-semibold">{toast.title}</ToastTitle>
                                    {toast.description && (
                                        <ToastDescription className="text-gray-600">
                                            {toast.description}
                                        </ToastDescription>
                                    )}
                                </div>
                                <div className="flex items-center gap-2">
                                    {toast.action && (
                                        <ToastAction 
                                            altText={toast.action.label}
                                            className="text-blue-600 hover:text-blue-800 font-medium"
                                            onClick={toast.action.onClick}
                                        >
                                            {toast.action.label}
                                        </ToastAction>
                                    )}
                                    <ToastClose onClick={() => removeToast(toast.id)} />
                                </div>
                            </div>
                        </Toast>
                    ))}
                </div>

                {/* Header */}
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
                    <div>
                        <h1 className="text-2xl md:text-3xl font-bold text-gray-800 flex items-center gap-2">
                            <Layers className="h-6 w-6 md:h-8 md:w-8 text-blue-600" />
                            My Flashcards
                        </h1>
                        <p className="text-gray-500 mt-1">Learn, practice, and master vocabulary</p>
                    </div>
                    <div className="flex items-center gap-3">
                        {flashcards.length > 0 && (
                            <Button
                                variant="outline"
                                onClick={() => setIsAutoPlay(!isAutoPlay)}
                                className="flex items-center gap-2"
                            >
                                {isAutoPlay ? (
                                    <>
                                        <Pause className="h-4 w-4" /> Pause Auto
                                    </>
                                ) : (
                                    <>
                                        <Play className="h-4 w-4" /> Auto Play
                                    </>
                                )}
                            </Button>
                        )}
                        <Button 
                            onClick={() => setIsModalOpen(true)} 
                            className="bg-blue-600 hover:bg-blue-700 shadow-md"
                        >
                            <Plus className="mr-2 h-4 w-4" /> Add Word
                        </Button>
                    </div>
                </div>

                {/* Tabs Navigation */}
                <Tabs value={activeTab} onValueChange={(v) => {
                    setActiveTab(v as any);
                    if (v === 'practice') {
                        setViewMode('my');
                    }
                }} className="mb-8">
                  <TabsList className="grid grid-cols-2 max-w-md mx-auto">
                    <TabsTrigger value="collection" className="flex items-center gap-2">
                      <BookOpen className="h-4 w-4" />
                      Collection
                    </TabsTrigger>
                    <TabsTrigger value="practice" className="flex items-center gap-2">
                      <Brain className="h-4 w-4" />
                      Practice
                    </TabsTrigger>
                  </TabsList>

                  {/* Collection Tab */}
                  <TabsContent value="collection" className="space-y-8">
                    {/* View Mode Switcher */}
                    <div className="flex justify-center">
                        <div className="bg-gray-100 p-1 rounded-lg inline-flex">
                            <button
                                onClick={() => setViewMode('my')}
                                className={`px-4 py-2 rounded-md text-sm font-medium transition-all flex items-center gap-2 ${
                                    viewMode === 'my' 
                                    ? 'bg-white text-blue-600 shadow-sm' 
                                    : 'text-gray-600 hover:text-gray-900'
                                }`}
                            >
                                <Lock className="h-4 w-4" /> My Flashcards
                            </button>
                            <button
                                onClick={() => setViewMode('others')}
                                className={`px-4 py-2 rounded-md text-sm font-medium transition-all flex items-center gap-2 ${
                                    viewMode === 'others' 
                                    ? 'bg-white text-blue-600 shadow-sm' 
                                    : 'text-gray-600 hover:text-gray-900'
                                }`}
                            >
                                <Users className="h-4 w-4" /> Community
                            </button>
                        </div>
                    </div>

                    {/* Stats Overview */}
                    {viewMode === 'my' && (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      <Card className="p-4 bg-gradient-to-br from-blue-50 to-blue-100 border-blue-200">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm text-gray-600">Total Cards</p>
                            <p className="text-2xl font-bold text-gray-800">{studyProgress.total}</p>
                          </div>
                          <BookOpen className="h-8 w-8 text-blue-500" />
                        </div>
                      </Card>
                      
                      <Card className="p-4 bg-gradient-to-br from-green-50 to-green-100 border-green-200">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm text-gray-600">Mastered</p>
                            <p className="text-2xl font-bold text-gray-800">{studyProgress.mastered}</p>
                          </div>
                          <Award className="h-8 w-8 text-green-500" />
                        </div>
                      </Card>
                      
                      <Card className="p-4 bg-gradient-to-br from-purple-50 to-purple-100 border-purple-200">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm text-gray-600">Today's Review</p>
                            <p className="text-2xl font-bold text-gray-800">{studyProgress.todayReviewed}</p>
                          </div>
                          <Target className="h-8 w-8 text-purple-500" />
                        </div>
                      </Card>
                      
                      <Card className="p-4 bg-gradient-to-br from-amber-50 to-amber-100 border-amber-200">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm text-gray-600">Streak</p>
                            <p className="text-2xl font-bold text-gray-800">{studyProgress.streak} days</p>
                          </div>
                          <TrendingUp className="h-8 w-8 text-amber-500" />
                        </div>
                      </Card>
                    </div>
                    )}

                    {/* Progress Bar */}
                    {flashcards.length > 0 && (
                        <Card className="p-4 border-blue-100 bg-gradient-to-r from-blue-50 to-indigo-50">
                            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <span className="text-sm font-medium text-gray-700">Learning Progress</span>
                                        <Badge variant="outline" className="text-blue-600">
                                            {studyProgress.mastered}/{studyProgress.total} mastered
                                        </Badge>
                                    </div>
                                    <Progress 
                                        value={(studyProgress.mastered / studyProgress.total) * 100} 
                                        className="h-2"
                                    />
                                </div>
                                <div className="flex items-center gap-2 text-sm text-gray-600">
                                    <span className="flex items-center gap-1">
                                        <div className="w-3 h-3 rounded-full bg-blue-500"></div>
                                        Mastered
                                    </span>
                                    <span className="flex items-center gap-1">
                                        <div className="w-3 h-3 rounded-full bg-gray-300"></div>
                                        To Learn
                                    </span>
                                </div>
                            </div>
                        </Card>
                    )}

                    {/* Main Content */}
                    {isLoading ? (
                        <div className="flex justify-center items-center h-64">
                            <div className="flex flex-col items-center gap-4">
                                <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
                                <p className="text-gray-500">Loading flashcards...</p>
                            </div>
                        </div>
                    ) : Array.isArray(flashcards) && flashcards.length > 0 && currentCard ? (
                        <>
                            {/* Flashcard Display */}
                            <div className="flex flex-col items-center">
                                <div className="relative w-full max-w-2xl mb-8">
                                    {/* Card Counter */}
                                    <div className="absolute -top-8 left-1/2 transform -translate-x-1/2 z-10">
                                        <Badge className="bg-blue-100 text-blue-800 border-blue-200">
                                            Card {currentCardIndex + 1} of {flashcards.length}
                                        </Badge>
                                    </div>
                                    
                                    {/* Flashcard */}
                                    <FlashcardItem 
                                        key={currentCard?.id}
                                        card={currentCard} 
                                        onSpeak={handleSpeak}
                                        onToggleMastered={toggleMastered}
                                        onDelete={viewMode === 'my' ? handleDelete : undefined}
                                        isActive={true}
                                        onRateDifficulty={viewMode === 'my' ? rateDifficulty : undefined}
                                    />
                                </div>

                                {/* Navigation Controls */}
                                <div className="flex items-center justify-center gap-4 mb-8">
                                    <Button
                                        variant="outline"
                                        onClick={handlePrevCard}
                                        className="rounded-full w-12 h-12 p-0"
                                        disabled={flashcards.length <= 1}
                                    >
                                        ←
                                    </Button>
                                    
                                    <div className="flex gap-2">
                                        <Button
                                            variant="outline"
                                            onClick={(e) => handleSpeak(e, currentCard?.word)}
                                            className="flex items-center gap-2"
                                        >
                                            <Volume2 className="h-4 w-4" /> Word
                                        </Button>
                                        <Button
                                            variant="outline"
                                            onClick={(e) => handleSpeak(e, currentCard?.example)}
                                            className="flex items-center gap-2"
                                        >
                                            <Volume2 className="h-4 w-4" /> Example
                                        </Button>
                                        {viewMode === 'my' && (
                                        <Button
                                            variant={currentCard?.mastered ? "default" : "outline"}
                                            onClick={() => toggleMastered(currentCard?.id, currentCard?.mastered || false)}
                                            className={`flex items-center gap-2 ${currentCard?.mastered ? 'bg-green-600 hover:bg-green-700' : ''}`}
                                        >
                                            <Check className="h-4 w-4" /> Mastered
                                        </Button>
                                        )}
                                        {viewMode === 'my' && (
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            className="text-red-400 hover:text-red-600 hover:bg-red-50"
                                            onClick={(e) => handleDelete(e, currentCard)}
                                            title="Delete Card"
                                            disabled={deleteMutation.isPending}
                                        >
                                            {deleteMutation.isPending ? (
                                                <Loader2 className="h-4 w-4 animate-spin" />
                                            ) : (
                                                <Trash2 className="h-4 w-4" />
                                            )}
                                        </Button>
                                        )}
                                        {viewMode === 'others' && (
                                            <Button
                                                variant="outline"
                                                onClick={(e) => handleClone(e, currentCard)}
                                                className="flex items-center gap-2 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                                                disabled={cloneMutation.isPending}
                                            >
                                                <Download className="h-4 w-4" /> Pick Up
                                            </Button>
                                        )}
                                    </div>

                                    <Button
                                        variant="outline"
                                        onClick={handleNextCard}
                                        className="rounded-full w-12 h-12 p-0"
                                        disabled={flashcards.length <= 1}
                                    >
                                        →
                                    </Button>
                                </div>

                                {/* All Cards Grid */}
                                <div className="w-full">
                                    <div className="flex items-center justify-between mb-4">
                                        <h3 className="text-lg font-semibold text-gray-700">All Cards</h3>
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={() => startPracticeSession('review')}
                                            className="flex items-center gap-2"
                                        >
                                            <Brain className="h-4 w-4" />
                                            Start Practice
                                        </Button>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                                        {flashcards.map((card, index) => (
                                            <div 
                                                key={card.id}
                                                className={`group relative cursor-pointer transform transition-transform hover:scale-105 ${index === currentCardIndex ? 'ring-2 ring-blue-500' : ''}`}
                                                onClick={() => setCurrentCardIndex(index)}
                                            >
                                                {viewMode === 'my' ? (
                                                <div className="absolute top-2 right-2 z-10 opacity-0 group-hover:opacity-100 transition-opacity flex gap-1">
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-8 w-8 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-full bg-white/80 backdrop-blur-sm shadow-sm"
                                                        onClick={(e) => handleDelete(e, card)}
                                                        disabled={deleteMutation.isPending}
                                                    >
                                                        {deleteMutation.isPending && cardToDelete?.id === card.id ? (
                                                            <Loader2 className="h-4 w-4 animate-spin" />
                                                        ) : (
                                                            <Trash2 className="h-4 w-4" />
                                                        )}
                                                    </Button>
                                                </div>
                                                ) : (
                                                <div className="absolute top-2 right-2 z-10 opacity-0 group-hover:opacity-100 transition-opacity flex gap-1">
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-8 w-8 text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded-full bg-white/80 backdrop-blur-sm shadow-sm"
                                                        onClick={(e) => handleClone(e, card)}
                                                        disabled={cloneMutation.isPending}
                                                        title="Pick up to my collection"
                                                    >
                                                        <Download className="h-4 w-4" />
                                                    </Button>
                                                </div>
                                                )}
                                                <Card className={`p-4 h-40 flex flex-col justify-between ${card.mastered ? 'bg-green-50 border-green-200' : 'bg-white'}`}>
                                                    <div>
                                                        <div className="flex items-start justify-between">
                                                            <h4 className="font-semibold text-gray-800 truncate">{card.word}</h4>
                                                            {card.difficulty && (
                                                                <Badge variant="outline" className={`text-xs ${
                                                                    card.difficulty === 'easy' ? 'bg-green-100 text-green-800' :
                                                                    card.difficulty === 'medium' ? 'bg-yellow-100 text-yellow-800' :
                                                                    'bg-red-100 text-red-800'
                                                                }`}>
                                                                    {card.difficulty}
                                                                </Badge>
                                                            )}
                                                        </div>
                                                        <p className="text-xs text-gray-500 truncate mt-1">{card.definition}</p>
                                                        <div className="flex items-center gap-2 mt-2">
                                                            {/* {card.accuracy && (
                                                                <span className="text-xs text-gray-500 flex items-center gap-1">
                                                                    <BarChart3 className="h-3 w-3" />
                                                                    {Math.round(card.accuracy)}%
                                                                </span>
                                                            )} */}
                                                            {card.reviewCount && (
                                                                <span className="text-xs text-gray-500 flex items-center gap-1">
                                                                    <Repeat className="h-3 w-3" />
                                                                    {card.reviewCount}x
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center justify-between mt-2">
                                                        {viewMode === 'my' ? (
                                                        <Badge 
                                                            variant={card.mastered ? "default" : "outline"}
                                                            className={`text-xs ${card.mastered ? 'bg-green-100 text-green-800' : ''}`}
                                                        >
                                                            {card.mastered ? '✓ Mastered' : 'Learning'}
                                                        </Badge>
                                                        ) : <div></div>}
                                                        <div className="flex gap-1">
                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                className="h-6 w-6"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    handleSpeak(e, card.word);
                                                                }}
                                                            >
                                                                <Volume2 className="h-3 w-3" />
                                                            </Button>
                                                        </div>
                                                    </div>
                                                </Card>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </>
                    ) : (
                        <div className="text-center py-16 bg-gradient-to-br from-gray-50 to-blue-50 rounded-2xl border border-dashed border-gray-300">
                            <div className="max-w-md mx-auto space-y-4">
                                <BookOpen className="h-16 w-16 mx-auto text-gray-400" />
                                <h3 className="text-xl font-semibold text-gray-600">No flashcards yet</h3>
                                <p className="text-gray-500">Start building your vocabulary collection by adding your first word!</p>
                                <Button 
                                    onClick={() => setIsModalOpen(true)}
                                    className="mt-4 bg-blue-600 hover:bg-blue-700"
                                >
                                    <Plus className="mr-2 h-4 w-4" /> Add First Word
                                </Button>
                            </div>
                        </div>
                    )}
                  </TabsContent>

                  {/* Practice Tab */}
                  <TabsContent value="practice" className="space-y-8">
                    {!practiceSession ? (
                      <>
                        {/* Practice Mode Selection */}
                        <div className="text-center mb-8">
                          <h2 className="text-2xl font-bold text-gray-800 mb-2">Choose Practice Mode</h2>
                          <p className="text-gray-600">Select a method to practice your vocabulary</p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                          {/* Review Mode */}
                          <Card 
                            className="p-6 cursor-pointer hover:shadow-lg transition-shadow border-2 hover:border-blue-300"
                            onClick={() => startPracticeSession('review')}
                          >
                            <div className="text-center space-y-4">
                              <div className="w-16 h-16 rounded-full bg-blue-100 flex items-center justify-center mx-auto">
                                <Repeat className="h-8 w-8 text-blue-600" />
                              </div>
                              <h3 className="text-xl font-semibold text-gray-800">Review</h3>
                              <p className="text-gray-600 text-sm">
                                Traditional flashcard review with spaced repetition
                              </p>
                              <Badge className="bg-blue-100 text-blue-800">
                                {practiceStats.dueCards} cards due
                              </Badge>
                            </div>
                          </Card>

                          {/* Quiz Mode */}
                          <Card 
                            className="p-6 cursor-pointer hover:shadow-lg transition-shadow border-2 hover:border-purple-300"
                            onClick={() => startPracticeSession('quiz')}
                          >
                            <div className="text-center space-y-4">
                              <div className="w-16 h-16 rounded-full bg-purple-100 flex items-center justify-center mx-auto">
                                <Brain className="h-8 w-8 text-purple-600" />
                              </div>
                              <h3 className="text-xl font-semibold text-gray-800">Multiple Choice</h3>
                              <p className="text-gray-600 text-sm">
                                Test your knowledge with multiple choice questions
                              </p>
                              <Badge className="bg-purple-100 text-purple-800">
                                Quiz Mode
                              </Badge>
                            </div>
                          </Card>

                          {/* Typing Mode */}
                          <Card 
                            className="p-6 cursor-pointer hover:shadow-lg transition-shadow border-2 hover:border-green-300"
                            onClick={() => startPracticeSession('typing')}
                          >
                            <div className="text-center space-y-4">
                              <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center mx-auto">
                                <Edit3 className="h-8 w-8 text-green-600" />
                              </div>
                              <h3 className="text-xl font-semibold text-gray-800">Typing Test</h3>
                              <p className="text-gray-600 text-sm">
                                Type the word from its definition
                              </p>
                              <Badge className="bg-green-100 text-green-800">
                                Active Recall
                              </Badge>
                            </div>
                          </Card>

                          {/* Matching Mode */}
                          <Card 
                            className="p-6 cursor-pointer hover:shadow-lg transition-shadow border-2 hover:border-amber-300"
                            onClick={() => startPracticeSession('matching')}
                          >
                            <div className="text-center space-y-4">
                              <div className="w-16 h-16 rounded-full bg-amber-100 flex items-center justify-center mx-auto">
                                <Target className="h-8 w-8 text-amber-600" />
                              </div>
                              <h3 className="text-xl font-semibold text-gray-800">Matching Game</h3>
                              <p className="text-gray-600 text-sm">
                                Match words with their definitions
                              </p>
                              <Badge className="bg-amber-100 text-amber-800">
                                Memory Game
                              </Badge>
                            </div>
                          </Card>

                          {/* Speed Challenge Mode */}
                          <Card
                            className="p-6 cursor-pointer hover:shadow-lg transition-shadow border-2 hover:border-rose-300"
                            onClick={() => startPracticeSession('speed')}
                          >
                            <div className="text-center space-y-4">
                              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-rose-100">
                                <Timer className="h-8 w-8 text-rose-600" />
                              </div>
                              <h3 className="text-xl font-semibold text-gray-800">Speed Challenge</h3>
                              <p className="text-sm text-gray-600">
                                Answer quickly before the timer runs out and build a combo.
                              </p>
                              <Badge className="bg-rose-100 text-rose-800">
                                Timed Game
                              </Badge>
                            </div>
                          </Card>
                        </div>

                        {/* Practice Stats */}
                        <Card className="p-6 mt-8 bg-gradient-to-r from-gray-50 to-blue-50">
                          <h3 className="text-lg font-semibold mb-4 text-gray-800">Practice Statistics</h3>
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            <div className="text-center">
                              <p className="text-2xl font-bold text-gray-800">{practiceStats.totalCards}</p>
                              <p className="text-sm text-gray-600">Total Cards</p>
                            </div>
                            <div className="text-center">
                              <p className="text-2xl font-bold text-amber-600">{practiceStats.dueCards}</p>
                              <p className="text-sm text-gray-600">Due for Review</p>
                            </div>
                            <div className="text-center">
                              <p className="text-2xl font-bold text-green-600">{Math.round(practiceStats.averageAccuracy)}%</p>
                              <p className="text-sm text-gray-600">Average Accuracy</p>
                            </div>
                            <div className="text-center">
                              <p className="text-2xl font-bold text-blue-600">{Math.round(practiceStats.totalTimeSpent)}m</p>
                              <p className="text-sm text-gray-600">Time Spent</p>
                            </div>
                          </div>
                        </Card>
                      </>
                    ) : practiceSession.completed ? (
                      // Practice Session Results
                      <div className="text-center py-12">
                        <div className="max-w-md mx-auto space-y-6">
                          <div className="w-24 h-24 rounded-full bg-gradient-to-r from-green-400 to-blue-500 flex items-center justify-center mx-auto">
                            <Award className="h-12 w-12 text-white" />
                          </div>
                        <h2 className="text-3xl font-bold text-gray-800">
                          {practiceSession.mode === 'speed' ? 'Challenge Complete!' : 'Practice Complete!'}
                        </h2>
                          
                          <div className="space-y-4">
                            <div className="grid grid-cols-2 gap-4">
                              <Card className="p-4">
                              <p className="text-sm text-gray-600">Score</p>
                              <p className="text-2xl font-bold text-gray-800">
                                  {practiceSession.score}/{practiceSession.cards.length * (practiceSession.mode === 'speed' ? 12 : 10)}
                              </p>
                              </Card>
                              <Card className="p-4">
                                <p className="text-sm text-gray-600">Accuracy</p>
                                <p className="text-2xl font-bold text-gray-800">
                                  {Math.min(100, Math.round((practiceSession.score / (practiceSession.cards.length * (practiceSession.mode === 'speed' ? 12 : 10))) * 100))}%
                                </p>
                              </Card>
                            </div>
                            
                            <div className="grid grid-cols-2 gap-4">
                              <Card className="p-4">
                                <p className="text-sm text-gray-600">Cards Reviewed</p>
                                <p className="text-2xl font-bold text-gray-800">
                                  {practiceSession.cards.length}
                                </p>
                              </Card>
                              <Card className="p-4">
                                <p className="text-sm text-gray-600">Time</p>
                                <p className="text-2xl font-bold text-gray-800">
                                  {Math.round((new Date().getTime() - practiceSession.startTime.getTime()) / 1000)}s
                                </p>
                              </Card>
                            </div>
                          </div>
                          
                          <div className="flex gap-3 justify-center">
                            <Button
                              onClick={() => startPracticeSession(practiceMode)}
                              className="bg-blue-600 hover:bg-blue-700"
                            >
                              <Repeat className="mr-2 h-4 w-4" />
                              Practice Again
                            </Button>
                            <Button
                              onClick={endPracticeSession}
                              variant="outline"
                            >
                              Back to Collection
                            </Button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      // Active Practice Session
                      <div className="max-w-2xl mx-auto">
                        <div className="flex items-center justify-between mb-6">
                          <div>
                          <h2 className="text-2xl font-bold text-gray-800 capitalize">
                            {practiceSession.mode === 'speed' ? 'Speed Challenge' : `${practiceSession.mode} Practice`}
                          </h2>
                            <p className="text-gray-600">
                              Card {practiceSession.currentIndex + 1} of {practiceSession.cards.length}
                            </p>
                          </div>
                          <div className="flex items-center gap-4">
                            <Badge className="bg-blue-100 text-blue-800">
                              Score: {practiceSession.score}
                            </Badge>
                            <Button
                              onClick={endPracticeSession}
                              variant="ghost"
                              size="sm"
                            >
                              Exit
                            </Button>
                          </div>
                        </div>

                        <Card className="p-8 mb-6">
                          {practiceSession.mode === 'review' && (
                            <ReviewPractice 
                              card={practiceSession.cards[practiceSession.currentIndex]}
                              onSpeak={handleSpeak}
                              onRateDifficulty={rateDifficulty}
                              onNext={() => handleQuizAnswer(true)}
                            />
                          )}

                          {practiceSession.mode === 'quiz' && (
                            <QuizPractice 
                              card={practiceSession.cards[practiceSession.currentIndex]}
                              allCards={flashcards}
                              onAnswer={handleQuizAnswer}
                            />
                          )}

                          {practiceSession.mode === 'typing' && (
                            <TypingPractice 
                              card={practiceSession.cards[practiceSession.currentIndex]}
                              userAnswer={userAnswer}
                              setUserAnswer={setUserAnswer}
                              onSubmit={handleTypingSubmit}
                              onNext={() => handleQuizAnswer(isAnswerCorrect === true)}
                              showDefinition={showDefinition}
                              setShowDefinition={setShowDefinition}
                              isAnswerCorrect={isAnswerCorrect}
                            />
                          )}

                          {practiceSession.mode === 'matching' && (
                            <MatchingPractice 
                              cards={practiceSession.cards}
                              onComplete={handleMatchingComplete}
                            />
                          )}

                          {practiceSession.mode === 'speed' && (
                            <SpeedChallengePractice
                              card={practiceSession.cards[practiceSession.currentIndex]}
                              allCards={flashcards}
                              score={practiceSession.score}
                              onAnswer={handleQuizAnswer}
                              onTimeUp={handleSpeedChallengeTimeUp}
                              timeLimit={60}
                            />
                          )}
                        </Card>

                        {/* Progress Bar */}
                        <Progress 
                          value={(practiceSession.currentIndex / practiceSession.cards.length) * 100} 
                          className="h-2"
                        />
                      </div>
                    )}
                  </TabsContent>
                </Tabs>

                {/* Delete Confirmation Modal */}
                {showDeleteConfirm && cardToDelete && (
                    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
                        <Card className="w-full max-w-md relative shadow-2xl bg-white border-0">
                            <div className="p-6">
                                <div className="text-center mb-6">
                                    <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-red-100 mb-3">
                                        <AlertCircle className="h-6 w-6 text-red-600" />
                                    </div>
                                    <h2 className="text-2xl font-bold text-gray-800">Delete Flashcard</h2>
                                    <p className="text-gray-500 mt-1">This action cannot be undone</p>
                                </div>
                                
                                <div className="bg-red-50 p-4 rounded-lg border border-red-100 mb-6">
                                    <div className="flex items-start gap-3">
                                        <div className="mt-0.5">
                                            <div className="w-6 h-6 rounded-full bg-red-100 flex items-center justify-center">
                                                <span className="text-xs font-semibold text-red-600">!</span>
                                            </div>
                                        </div>
                                        <div>
                                            <p className="text-sm font-medium text-gray-700">You're about to delete:</p>
                                            <p className="text-lg font-bold text-red-600 mt-1">"{cardToDelete.word}"</p>
                                            <p className="text-xs text-gray-600 mt-2">
                                                Definition: {cardToDelete.definition}
                                            </p>
                                        </div>
                                    </div>
                                </div>
                                
                                <div className="flex gap-3">
                                    <Button
                                        variant="outline"
                                        onClick={cancelDelete}
                                        className="flex-1"
                                        disabled={deleteMutation.isPending}
                                    >
                                        Cancel
                                    </Button>
                                    <Button
                                        variant="destructive"
                                        onClick={confirmDelete}
                                        className="flex-1 bg-red-600 hover:bg-red-700"
                                        disabled={deleteMutation.isPending}
                                    >
                                        {deleteMutation.isPending ? (
                                            <>
                                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                Deleting...
                                            </>
                                        ) : (
                                            <>
                                                <Trash2 className="mr-2 h-4 w-4" />
                                                Delete Permanently
                                            </>
                                        )}
                                    </Button>
                                </div>
                            </div>
                        </Card>
                    </div>
                )}

                {/* Modal Add Flashcard */}
                {isModalOpen && (
                    <AddFlashcardDialog 
                        isOpen={isModalOpen}
                        onClose={() => setIsModalOpen(false)}
                        onAdd={(data) => addMutation.mutate(data)}
                        isAdding={addMutation.isPending}
                        onToast={(title, description, type) => addToast({ title, description, type })}
                    />
                )}

                <ToastViewport />
            </div>
        </ToastProvider>
    );
}
