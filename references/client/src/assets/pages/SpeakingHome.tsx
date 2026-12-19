import { ArrowLeft } from "lucide-react";
import { useLocation } from "wouter";
import { speakingTests } from "../speaking-demo/data/speakingTests";
import { TestCard } from "../speaking-demo/components/TestCard";
import "../css/SpeakingDemo.css";

export default function SpeakingHome() {
  const [, setLocation] = useLocation();
  return <div className="speaking-demo-home"><div className="mx-auto max-w-[900px]"><button type="button" onClick={() => setLocation("/home")} className="mb-10 flex items-center gap-2 text-sm font-semibold text-[#163A5F]"><ArrowLeft size={17} /> Back to home</button><div className="mb-9"><p className="text-sm font-semibold uppercase tracking-[.12em] text-[#2F80ED]">IELTS Speaking Practice</p><h1 className="mt-2 text-4xl font-bold text-[#163A5F]">Choose a practice test</h1><p className="mt-3 max-w-xl text-base text-[#66788A]">Select a test to begin a focused speaking session. All demo content is stored locally in this browser.</p></div><div className="space-y-3">{speakingTests.map((test) => <TestCard key={test.id} test={test} onStart={() => setLocation(`/speaking-demo/${test.id}`)} />)}</div></div></div>;
}

