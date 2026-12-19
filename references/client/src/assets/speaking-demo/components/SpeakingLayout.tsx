import { CircleHelp, Clock3, X } from "lucide-react";
import type { ReactNode } from "react";

export function SpeakingLayout({ children, title, center, timeLeft, onEnd }: { children: ReactNode; title: string; center: string; timeLeft: number; onEnd: () => void }) {
  const format = (value: number) => `${Math.floor(value / 60).toString().padStart(2, "0")}:${(value % 60).toString().padStart(2, "0")}`;
  return <div className="min-h-screen min-w-[1280px] bg-[#F6F8FB] text-[#101C2B]"><header className="flex h-16 items-center justify-between bg-[#062A52] px-8 text-white"><div className="flex items-center gap-5"><span className="text-[34px] font-black tracking-tight">IELTS</span><span className="text-lg font-semibold tracking-wide">{title}</span></div><span className="text-base font-semibold">{center}</span><div className="flex items-center gap-7"><span className="flex items-center gap-2"><Clock3 size={19} /> Time Left: {format(timeLeft)}</span><span className="h-6 w-px bg-white/25" /><button type="button" className="flex items-center gap-2 hover:text-blue-200"><CircleHelp size={19} /> Help</button><button type="button" onClick={onEnd} className="flex items-center gap-2 hover:text-blue-200"><X size={21} /> End Test</button></div></header><div className="flex min-h-[calc(100vh-64px)]">{children}</div></div>;
}

