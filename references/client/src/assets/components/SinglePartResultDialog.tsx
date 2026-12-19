import React from 'react';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '../ui/alert-dialog';

interface SinglePartResultDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    score: number;
    total: number;
    partNumber: number;
}

const SinglePartResultDialog: React.FC<SinglePartResultDialogProps> = ({
    open,
    onOpenChange,
    score,
    total,
    partNumber,
}) => {
    const overallPercentage = total > 0 ? (score / total) * 100 : 0;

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
            <AlertDialogContent className="max-w-xs max-h-[85vh] animate-scale-in flex flex-col">
                <AlertDialogHeader className="text-center pb-2 flex-shrink-0">
                    <div className="relative">
                        <div className="absolute -top-5 left-1/2 transform -translate-x-1/2">
                            <div className="w-12 h-12 bg-gradient-to-r from-pink-400 to-purple-500 rounded-full flex items-center justify-center animate-bounce">
                                <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                                </svg>
                            </div>
                        </div>
                        <AlertDialogTitle className="text-xl font-bold bg-gradient-to-r from-pink-500 to-purple-600 bg-clip-text text-transparent pt-6">
                            Test Result
                        </AlertDialogTitle>
                    </div>
                    <AlertDialogDescription className="text-sm text-gray-600">
                        Great effort! Here's your performance summary.
                    </AlertDialogDescription>
                </AlertDialogHeader>

                <div className="flex-1 overflow-y-auto pt-4 pb-6 space-y-4">
                    <div className="text-center">
                        <div className="bg-white rounded-xl p-4 border-2 border-blue-100 shadow-sm">
                            <p className="text-sm text-gray-600 mb-1 flex items-center justify-center gap-1">
                                Your Score
                                <span className="text-lg">{getOverallEmoji(overallPercentage)}</span>
                            </p>
                            <p className={`text-4xl font-bold bg-gradient-to-r ${getTotalScoreGradient(overallPercentage)} bg-clip-text text-transparent`}>
                                {score}<span className="text-xl text-gray-500">/{total}</span>
                            </p>
                            <div className="mt-3 w-full bg-gray-200 rounded-full h-2">
                                <div
                                    className={`h-2 rounded-full transition-all duration-1000 ease-out ${getProgressColor(overallPercentage)}`}
                                    style={{ width: `${overallPercentage}%` }}
                                ></div>
                            </div>
                            <p className="text-xs text-gray-500 mt-1.5">
                                {overallPercentage.toFixed(1)}% Correct
                            </p>
                        </div>
                    </div>

                    <div className="text-center bg-blue-50 rounded-lg p-3 border border-blue-200 flex-shrink-0">
                        <p className="text-xs font-semibold text-gray-700">
                            {overallPercentage >= 80 ? "Excellent! 🎊" :
                                overallPercentage >= 60 ? "Great Job! 👏" :
                                    overallPercentage >= 40 ? "Good Effort! 💪" :
                                        "Keep Practicing! 🌟"}
                        </p>
                        <p className="text-[11px] text-gray-600 mt-1">
                            {overallPercentage >= 80 ? "Outstanding performance on this part!" :
                                overallPercentage >= 60 ? "Well done! You're on the right track." :
                                    overallPercentage >= 40 ? "Good progress! Continue practicing to improve." :
                                        "Don't give up! Practice makes perfect."}
                        </p>
                    </div>
                </div>

                <AlertDialogFooter className="sm:justify-center flex-shrink-0 pt-2 pb-2">
                    <AlertDialogAction
                        onClick={() => onOpenChange(false)}
                        className="bg-gradient-to-r from-purple-500 to-pink-500 hover:from-purple-600 hover:to-pink-600 text-white font-medium py-1.5 px-3 rounded-full text-xs w-full"
                    >
                        Close
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
};

export default SinglePartResultDialog;