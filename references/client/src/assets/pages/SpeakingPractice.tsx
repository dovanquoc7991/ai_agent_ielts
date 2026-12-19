import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, RotateCcw } from "lucide-react";
import { useLocation, useRoute } from "wouter";
import { speakingTests } from "../speaking-demo/data/speakingTests";
import type { SpeakingTest } from "../speaking-demo/types";
import { SpeakingLayout } from "../speaking-demo/components/SpeakingLayout";
import { DemoSidebar } from "../speaking-demo/components/DemoSidebar";
import { QuestionCard } from "../speaking-demo/components/QuestionCard";
import { RecordingPanel } from "../speaking-demo/components/RecordingPanel";
import { AudioPlayer } from "../speaking-demo/components/AudioPlayer";
import "../css/SpeakingDemo.css";

export default function SpeakingPractice() {
  const [, params] = useRoute("/speaking-demo/:testId");
  const [, setLocation] = useLocation();
  const test: SpeakingTest = useMemo(() => speakingTests.find((item) => item.id === params?.testId) || speakingTests[0], [params?.testId]);
  const [current, setCurrent] = useState(3); const [recording, setRecording] = useState(false); const [recorded, setRecorded] = useState(false); const [playing, setPlaying] = useState(false); const [paused, setPaused] = useState(false); const [recordSeconds, setRecordSeconds] = useState(0); const [playSeconds, setPlaySeconds] = useState(0); const [timeLeft, setTimeLeft] = useState(test.duration); const [hidden, setHidden] = useState(false); const [completed, setCompleted] = useState<number[]>([1, 2]);
  const question = test.questions[current - 1];
  useEffect(() => { const timer = window.setInterval(() => { if (recording) setRecordSeconds((value) => value >= 40 ? 40 : value + 1); if (playing && !paused) setPlaySeconds((value) => { if (value >= recordSeconds) { setPlaying(false); return 0; } return value + 1; }); setTimeLeft((value) => Math.max(0, value - 1)); }, 1000); return () => window.clearInterval(timer); }, [recording, playing, paused, recordSeconds]);
  const nextQuestion = () => { setCompleted((items) => items.includes(current) ? items : [...items, current]); setRecorded(false); setRecording(false); setPlaying(false); setPlaySeconds(0); setRecordSeconds(0); setCurrent((value) => value >= test.questions.length ? 1 : value + 1); setHidden(false); };
  const startRecording = () => { setRecording((value) => !value); setRecorded(false); if (recording) setRecorded(true); };
  return <SpeakingLayout title="SPEAKING PRACTICE" center={test.part.split(" · ")[0]} timeLeft={timeLeft} onEnd={() => setLocation("/speaking-demo")}><DemoSidebar questions={test.questions} current={current} completed={completed} timeLeft={timeLeft} onSelect={(id) => { setCurrent(id); setHidden(false); }} onHome={() => setLocation("/speaking-demo")} /><main className="flex-1 overflow-y-auto px-6 py-6"><div className="mx-auto max-w-[1240px]"><div className="mb-5 flex items-center justify-between"><div className="text-sm font-semibold text-[#2F80ED]">Section 1</div><span className="text-sm text-[#66788A]">{test.title}</span></div><div className="space-y-5"><QuestionCard question={question} hidden={hidden} onToggle={() => setHidden((value) => !value)} /><RecordingPanel recording={recording} seconds={recordSeconds} maxSeconds={40} onToggle={startRecording} />{recorded && <AudioPlayer playing={playing} paused={paused} seconds={playSeconds} duration={recordSeconds || 18} onToggle={() => { if (!playing) { setPlaying(true); setPaused(false); } else setPaused((value) => !value); }} onSeek={setPlaySeconds} />}<div className="flex items-center justify-between pt-1"><button type="button" onClick={() => { setRecorded(false); setRecording(false); setRecordSeconds(0); setPlaySeconds(0); }} className="flex items-center gap-2 rounded-md border border-[#C9D8E8] bg-white px-5 py-3 font-semibold text-[#163A5F] hover:bg-[#F3F7FB]"><RotateCcw size={17} /> Record Again</button><button type="button" onClick={nextQuestion} className="flex items-center gap-3 rounded-md bg-[#163A5F] px-7 py-3 font-semibold text-white hover:bg-[#1C4E80]"><span>Next Question</span><ArrowLeft size={18} className="rotate-180" /></button></div></div></div></main></SpeakingLayout>;
}

