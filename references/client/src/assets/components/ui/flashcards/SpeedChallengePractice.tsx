import { useEffect, useRef, useState } from "react";
import { FlashcardData } from "./type";
import { Badge } from "@/assets/ui/badge";
import { CheckCircle2, Clock3, Flame, Zap, XCircle } from "lucide-react";

function SpeedChallengePractice({
  card,
  allCards,
  score,
  onAnswer,
  onTimeUp,
  timeLimit = 60,
}: {
  card: FlashcardData;
  allCards: FlashcardData[];
  score: number;
  onAnswer: (isCorrect: boolean, points?: number) => void;
  onTimeUp: () => void;
  timeLimit?: number;
}) {
  const [options, setOptions] = useState<string[]>([]);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [revealedCorrect, setRevealedCorrect] = useState<boolean | null>(null);
  const [timeLeft, setTimeLeft] = useState(timeLimit);
  const [combo, setCombo] = useState(0);
  const timeoutTriggeredRef = useRef(false);

  useEffect(() => {
    setSelectedAnswer(null);
    setRevealedCorrect(null);

    const wrongDefinitions = allCards
      .filter((c) => c.id !== card.id)
      .sort(() => Math.random() - 0.5)
      .slice(0, 3)
      .map((c) => c.definition);

    setOptions([card.definition, ...wrongDefinitions].sort(() => Math.random() - 0.5));
  }, [card.id, allCards]);

  useEffect(() => {
    setTimeLeft(timeLimit);
    timeoutTriggeredRef.current = false;
  }, [timeLimit, card.id]);

  useEffect(() => {
    if (timeLeft <= 0) {
      if (!timeoutTriggeredRef.current) {
        timeoutTriggeredRef.current = true;
        onTimeUp();
      }
      return;
    }

    const timer = window.setInterval(() => {
      setTimeLeft((prev) => prev - 1);
    }, 1000);

    return () => window.clearInterval(timer);
  }, [timeLeft, onTimeUp]);

  const handlePick = (option: string) => {
    if (selectedAnswer) return;

    const isCorrect = option === card.definition;
    setSelectedAnswer(option);
    setRevealedCorrect(isCorrect);

    if (isCorrect) {
      const nextCombo = combo + 1;
      const bonusPoints = 10 + Math.min(combo * 2, 10);
      setCombo(nextCombo);

      window.setTimeout(() => {
        onAnswer(true, bonusPoints);
      }, 350);
      return;
    }

    setCombo(0);
    window.setTimeout(() => {
      onAnswer(false, 0);
    }, 450);
  };

  const progress = (timeLeft / timeLimit) * 100;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-rose-100 bg-gradient-to-r from-rose-50 via-white to-orange-50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="mb-2 flex items-center gap-2">
              <Badge className="bg-rose-100 text-rose-700 hover:bg-rose-100">
                <Zap className="mr-1 h-3.5 w-3.5" />
                Speed Challenge
              </Badge>
              <Badge variant="outline" className="border-amber-200 bg-white text-amber-700">
                <Flame className="mr-1 h-3.5 w-3.5" />
                Combo x{combo}
              </Badge>
            </div>
            <h3 className="text-2xl font-bold text-slate-900">What does this word mean?</h3>
            <p className="mt-1 text-sm text-slate-600">Answer fast. Each streak adds bonus points.</p>
          </div>

          <div className="min-w-[140px] rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">
              <span>Time</span>
              <span>{timeLeft}s</span>
            </div>
            <div className="mt-3 h-2 rounded-full bg-slate-100">
              <div
                className="h-2 rounded-full bg-gradient-to-r from-rose-500 to-orange-500 transition-all duration-300"
                style={{ width: `${Math.max(0, progress)}%` }}
              />
            </div>
          </div>
        </div>

        <div className="mt-5">
          <div className="inline-flex rounded-full bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm ring-1 ring-slate-200">
            Current score: <span className="ml-2 font-semibold text-rose-600">{score}</span>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center shadow-sm">
        <div className="mx-auto max-w-3xl">
          <div className="mb-4 inline-flex rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-blue-700">
            Word to define
          </div>
          <h4 className="break-words text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">
            {card.word}
          </h4>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {options.map((option, index) => {
          const isCorrect = option === card.definition;
          const isSelected = selectedAnswer === option;
          const baseState = selectedAnswer
            ? isCorrect
              ? "border-emerald-400 bg-emerald-50 shadow-emerald-100"
              : isSelected
                ? "border-rose-400 bg-rose-50 shadow-rose-100"
                : "border-slate-200 bg-white opacity-70"
            : "border-slate-200 bg-white hover:border-blue-300 hover:bg-blue-50";

          return (
            <button
              key={index}
              type="button"
              onClick={() => handlePick(option)}
              disabled={selectedAnswer !== null}
              className={`group flex min-h-[120px] w-full items-stretch rounded-2xl border-2 p-4 text-left transition-all duration-200 ${baseState}`}
            >
              <div className="flex w-full items-start gap-4">
                <div
                  className={`flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-lg font-bold ${
                    isSelected && selectedAnswer
                      ? isCorrect
                        ? "bg-emerald-500 text-white"
                        : "bg-rose-500 text-white"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {String.fromCharCode(65 + index)}
                </div>
                <div className="flex-1">
                  <p className={`text-base leading-relaxed text-slate-800 ${isSelected ? "font-semibold" : ""}`}>
                    {option}
                  </p>
                </div>
                <div className="flex-shrink-0 pt-1">
                  {selectedAnswer && isCorrect && <CheckCircle2 className="h-6 w-6 text-emerald-600" />}
                  {isSelected && selectedAnswer && !revealedCorrect && <XCircle className="h-6 w-6 text-rose-600" />}
                  {!selectedAnswer && <Clock3 className="h-5 w-5 text-slate-400" />}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {selectedAnswer && (
        <div
          className={`rounded-2xl border p-5 ${
            revealedCorrect
              ? "border-emerald-200 bg-emerald-50"
              : "border-rose-200 bg-rose-50"
          }`}
        >
          <div className="flex items-start gap-4">
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-full ${
                revealedCorrect ? "bg-emerald-100" : "bg-rose-100"
              }`}
            >
              {revealedCorrect ? (
                <CheckCircle2 className="h-6 w-6 text-emerald-600" />
              ) : (
                <XCircle className="h-6 w-6 text-rose-600" />
              )}
            </div>
            <div className="flex-1">
              <h4 className={`text-lg font-bold ${revealedCorrect ? "text-emerald-800" : "text-rose-800"}`}>
                {revealedCorrect ? "Nice! Bonus combo kept going." : "Not quite. Combo reset."}
              </h4>
              <p className="mt-2 text-sm text-slate-700">
                Correct definition: <span className="font-medium text-slate-900">{card.definition}</span>
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Example: <span className="italic">"{card.example}"</span>
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default SpeedChallengePractice;
