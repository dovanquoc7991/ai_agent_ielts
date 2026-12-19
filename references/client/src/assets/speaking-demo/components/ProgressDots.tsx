import { Check } from "lucide-react";

export function ProgressDots({ current, total, completed }: { current: number; total: number; completed: number[] }) {
  return <div className="flex items-center gap-1.5" aria-label={`Question ${current} of ${total}`}>
    {Array.from({ length: total }, (_, index) => { const number = index + 1; const done = completed.includes(number); return <span key={number} className={`grid h-6 w-6 place-items-center rounded-full border text-xs font-semibold ${number === current ? "border-[#163A5F] bg-[#163A5F] text-white" : done ? "border-[#2F80ED] bg-[#2F80ED] text-white" : "border-[#C8D1DC] bg-white text-[#1B2A3A]"}`}>{done ? <Check size={13} strokeWidth={3} /> : number}</span>; })}
  </div>;
}

