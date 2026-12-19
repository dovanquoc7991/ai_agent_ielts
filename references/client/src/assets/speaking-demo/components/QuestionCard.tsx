import { EyeOff } from "lucide-react";
import type { SpeakingQuestion } from "../types";

export function QuestionCard({ question, hidden, onToggle }: { question: SpeakingQuestion; hidden: boolean; onToggle: () => void }) {
  return <section className="rounded-lg border border-[#DCE3EA] bg-white p-6 shadow-[0_2px_8px_rgba(22,58,95,0.04)]"><div className="flex items-start justify-between gap-5"><div><p className="text-lg font-bold text-[#163A5F]">Question {question.id}</p>{hidden ? <p className="mt-4 text-base text-[#66788A]">Question hidden</p> : <><h2 className="mt-4 text-[24px] font-semibold leading-tight text-[#101C2B]">{question.prompt}</h2><p className="mt-4 text-[16px] text-[#66788A]">{question.instruction}</p></>}</div><button type="button" onClick={onToggle} className="flex shrink-0 items-center gap-2 rounded-md border border-[#C9D8E8] px-4 py-2.5 text-sm font-semibold text-[#163A5F] hover:bg-[#F3F7FB]"><EyeOff size={16} /> {hidden ? "Show Question" : "Hide Question"}</button></div></section>;
}

