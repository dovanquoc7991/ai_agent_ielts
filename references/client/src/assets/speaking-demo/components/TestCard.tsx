import { ArrowRight, Clock3 } from "lucide-react";
import type { SpeakingTest } from "../types";

export function TestCard({ test, onStart }: { test: SpeakingTest; onStart: () => void }) {
  return <button type="button" onClick={onStart} className="group flex w-full items-center justify-between rounded-lg border border-[#DCE3EA] bg-white px-6 py-5 text-left shadow-[0_2px_8px_rgba(22,58,95,0.04)] transition hover:-translate-y-0.5 hover:border-[#2F80ED] hover:shadow-[0_7px_18px_rgba(22,58,95,0.1)]"><span><span className="block text-lg font-semibold text-[#163A5F]">{test.title}</span><span className="mt-1 block text-sm text-[#66788A]">{test.part}</span><span className="mt-3 flex items-center gap-1.5 text-xs text-[#66788A]"><Clock3 size={14} /> {test.questions.length} questions · 20 minutes</span></span><span className="grid h-10 w-10 place-items-center rounded-full border border-[#DCE3EA] text-[#163A5F] transition group-hover:bg-[#163A5F] group-hover:text-white"><ArrowRight size={18} /></span></button>;
}

