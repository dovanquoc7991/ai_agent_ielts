import React from 'react';
import {
    AlertDialog,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogHeader,
    AlertDialogTitle,
} from '../ui/alert-dialog';
import { FaXmark } from 'react-icons/fa6';
import { calculateIELTSBand } from '../utils/helpers';

interface TestPart {
    id: string;
    exam_id: number;
    title: string;
    time: number;
    part_number: number;
    questions_count: number;
    score: number;
    total: number;
}

interface TestResultDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    testParts: TestPart[];
    testType?: 'Reading' | 'Listening'; // Thêm testType để xác định loại bài test
}

// Component hiển thị band score IELTS
const IELTSBandDisplay: React.FC<{ bandScore: number; rawScore: number; testType: 'Reading' | 'Listening' }> = ({ 
    bandScore, 
    rawScore, 
    testType 
}) => {
    const getBandColor = (band: number): string => {
        if (band >= 8.0) return "from-green-500 to-emerald-600";
        if (band >= 7.0) return "from-blue-500 to-cyan-600";
        if (band >= 6.0) return "from-yellow-500 to-amber-600";
        if (band >= 5.0) return "from-orange-500 to-red-500";
        return "from-red-500 to-pink-600";
    };

    const getBandLabel = (band: number): string => {
        if (band >= 8.0) return "Expert User";
        if (band >= 7.0) return "Good User";
        if (band >= 6.0) return "Competent User";
        if (band >= 5.0) return "Modest User";
        return "Limited User";
    };

    return (
        <div className="bg-gradient-to-br from-gray-50 to-blue-50 rounded-xl p-3 border border-blue-200 shadow-sm">
            <div className="text-center mb-2">
                <p className="text-xs font-semibold text-gray-700 uppercase tracking-wide">
                    IELTS {testType} Band Score
                </p>
            </div>
            
            <div className="flex items-center justify-between mb-2">
                <div className="text-left">
                    <p className="text-[10px] text-gray-600">Raw Score</p>
                    <p className="text-sm font-bold text-gray-800">{rawScore}/40</p>
                </div>
                
                <div className="text-center flex-1 mx-3">
                    <div className={`text-2xl font-bold bg-gradient-to-r ${getBandColor(bandScore)} bg-clip-text text-transparent`}>
                        {bandScore.toFixed(1)}
                    </div>
                    <p className="text-[10px] text-gray-600 mt-1">{getBandLabel(bandScore)}</p>
                </div>
                
                <div className="text-right">
                    <p className="text-[10px] text-gray-600">Band</p>
                    <p className="text-sm font-bold text-gray-800">0.0 - 9.0</p>
                </div>
            </div>

            {/* IELTS Band Scale Mini Indicator */}
            <div className="mt-2">
                <div className="flex justify-between text-[8px] text-gray-500 mb-1">
                    <span>0</span>
                    <span>1</span>
                    <span>2</span>
                    <span>3</span>
                    <span>4</span>
                    <span>5</span>
                    <span>6</span>
                    <span>7</span>
                    <span>8</span>
                    <span>9</span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-1.5">
                    <div 
                        className="h-1.5 rounded-full bg-gradient-to-r from-red-400 via-yellow-400 to-green-400"
                        style={{ width: `${(bandScore / 9) * 100}%` }}
                    ></div>
                </div>
            </div>
        </div>
    );
};

const TestResultDialog: React.FC<TestResultDialogProps> = ({ 
    open, 
    onOpenChange, 
    testParts,
    testType = 'Reading' // Mặc định là Reading
}) => {
    const totalScore = testParts.reduce((sum, part) => sum + (part.score || 0), 0);
    const totalQuestions = testParts.reduce((sum, part) => sum + (part.total || 0), 0);
    const overallPercentage = totalQuestions > 0 ? (totalScore / totalQuestions) * 100 : 0;

    // Tính IELTS Band Score
    const ieltsBandScore = calculateIELTSBand(totalScore, testType);

    const getOverallEmoji = (percentage: number) => {
        if (percentage >= 90) return "🏆";
        if (percentage >= 80) return "🎯";
        if (percentage >= 70) return "✨";
        if (percentage >= 60) return "😊";
        if (percentage >= 50) return "🙂";
        return "😢";
    };

    const getProgressColor = (percentage: number) => {
        if (percentage >= 80) return "bg-green-400";
        if (percentage >= 60) return "bg-yellow-400";
        if (percentage >= 40) return "bg-orange-400";
        return "bg-red-400";
    };

    const getTotalScoreGradient = (percentage: number) => {
        if (percentage >= 80) return "from-green-500 to-blue-600";
        if (percentage >= 60) return "from-yellow-500 to-orange-600";
        if (percentage >= 40) return "from-orange-500 to-red-600";
        return "from-red-500 to-pink-600";
    };

    return (
        <AlertDialog open={open} onOpenChange={onOpenChange}>
            <AlertDialogContent className="w-[min(92vw,28rem)] max-w-sm max-h-[calc(100vh-2rem)] overflow-hidden animate-scale-in flex flex-col p-0 sm:max-h-[calc(100vh-3rem)]">
                <button
                    type="button"
                    onClick={() => onOpenChange(false)}
                    aria-label="Close dialog"
                    className="absolute right-3 top-3 z-10 inline-flex h-8 w-8 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 shadow-sm transition-colors hover:bg-gray-100 hover:text-gray-800"
                >
                    <FaXmark className="h-4 w-4" />
                </button>

                {/* Header - Fixed */}
                <AlertDialogHeader className="text-center pb-1 flex-shrink-0 px-5 pt-5 sm:px-6 sm:pt-6">
                    <div className="relative">
                        <div className="absolute -top-4 left-1/2 transform -translate-x-1/2">
                            <div className="w-10 h-10 sm:w-12 sm:h-12 bg-gradient-to-r from-pink-400 to-purple-500 rounded-full flex items-center justify-center animate-bounce">
                                <svg className="w-5 h-5 sm:w-6 sm:h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                                </svg>
                            </div>
                        </div>
                        <AlertDialogTitle className="pt-5 text-lg font-bold bg-gradient-to-r from-pink-500 to-purple-600 bg-clip-text text-transparent sm:pt-6 sm:text-xl">
                            Test Results
                        </AlertDialogTitle>
                    </div>
                    <AlertDialogDescription className="text-xs text-gray-600 sm:text-sm">
                        Great effort! Here's your performance summary.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                
                {/* Scrollable Content */}
                <div className="flex-1 min-h-0 overflow-y-auto px-5 pt-3 pb-3 space-y-3 sm:px-6 sm:pt-4 sm:pb-4 sm:space-y-4">
                    {/* Total Score Compact */}
                    <div className="text-center">
                        <div className="bg-white rounded-xl p-4 border-2 border-blue-100 shadow-sm">
                            <p className="text-sm text-gray-600 mb-1 flex items-center justify-center gap-1">
                                Total Score 
                                <span className="text-lg">{getOverallEmoji(overallPercentage)}</span>
                            </p>
                            <p className={`text-3xl font-bold bg-gradient-to-r ${getTotalScoreGradient(overallPercentage)} bg-clip-text text-transparent`}>
                                {totalScore}<span className="text-lg text-gray-500">/{totalQuestions}</span>
                            </p>
                            <div className="mt-2 w-full bg-gray-200 rounded-full h-1.5">
                                <div 
                                    className={`h-1.5 rounded-full transition-all duration-1000 ease-out ${getProgressColor(overallPercentage)}`}
                                    style={{ width: `${overallPercentage}%` }}
                                ></div>
                            </div>
                            <p className="text-xs text-gray-500 mt-1">
                                {overallPercentage.toFixed(1)}% Completed
                            </p>
                        </div>
                    </div>

                    {/* IELTS Band Score Display */}
                    <IELTSBandDisplay 
                        bandScore={ieltsBandScore}
                        rawScore={totalScore}
                        testType={testType}
                    />

                    {/* Compact Parts List - Scrollable */}
                    <div className="space-y-2 pr-1 sm:pr-2">
                        {testParts.map((part) => {
                            const percentage = part.total > 0 ? ((part.score || 0) / part.total) * 100 : 0;
                            const partEmoji = getOverallEmoji(percentage);
                            const partColor = getProgressColor(percentage);

                            return (
                                <div 
                                    key={part.id} 
                                    className="bg-white rounded-lg p-2 border border-gray-200 shadow-xs hover:shadow-sm transition-shadow duration-200"
                                >
                                    <div className="flex justify-between items-center mb-1">
                                        <span className="font-medium text-gray-700 flex items-center text-xs">
                                            <span className="w-4 h-4 bg-purple-500 text-white rounded-full flex items-center justify-center text-[10px] mr-1">
                                                {part.part_number}
                                            </span>
                                            Part {part.part_number}
                                        </span>
                                        <span className="font-bold text-purple-600 text-xs">
                                            {part.score || 0}/{part.total || 0}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-1">
                                        <div className="w-full bg-gray-200 rounded-full h-1.5 flex-1">
                                            <div 
                                                className={`h-1.5 rounded-full transition-all duration-1000 ease-out ${partColor}`}
                                                style={{ width: `${percentage}%` }}
                                            ></div>
                                        </div>
                                        <span className="text-sm">{partEmoji}</span>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {/* Compact Feedback */}
                    <div className="text-center bg-blue-50 rounded-lg p-2 border border-blue-200 flex-shrink-0">
                        <p className="text-xs font-semibold text-gray-700">
                            {overallPercentage >= 80 ? "Excellent! 🎊" : 
                             overallPercentage >= 60 ? "Great Job! 👏" : 
                             overallPercentage >= 40 ? "Good Effort! 💪" : 
                             "Keep Practicing! 🌟"}
                        </p>
                        <p className="text-[10px] text-gray-600 mt-1">
                            {overallPercentage >= 80 ? "Outstanding performance!" : 
                             overallPercentage >= 60 ? "Well done! Keep it up!" : 
                             overallPercentage >= 40 ? "Good progress! Continue practicing!" : 
                             "Don't give up! Practice makes perfect!"}
                        </p>
                    </div>
                </div>
            </AlertDialogContent>
        </AlertDialog>
    );
};

export default TestResultDialog;
