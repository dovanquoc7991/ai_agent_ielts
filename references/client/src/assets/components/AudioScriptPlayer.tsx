import React, { useRef, useState, useEffect } from "react";
import { cn } from "@lib/utils";
import AudioPlayer from "./AudioPlayer";
import { FaPlay } from "react-icons/fa";

export interface ScriptSegment {
  start: number;
  end?: number;
  text: string;
}

interface AudioScriptPlayerProps {
  audioUrl: string;
  script: ScriptSegment[];
  className?: string;
  height?: number | string;
  /**
   * When false, this component renders transcript only (no internal audio player).
   * Useful when the page already has a single shared AudioPlayer elsewhere.
   */
  showAudio?: boolean;
  /** Controlled currentTime from an external audio player (in seconds). */
  currentTime?: number;
  /** Seek handler for external audio player. */
  onSeek?: (time: number) => void;
}

const AudioScriptPlayer: React.FC<AudioScriptPlayerProps> = ({
  audioUrl,
  script,
  className,
  height = 400,
  showAudio = true,
  currentTime: controlledCurrentTime,
  onSeek,
}) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const [internalCurrentTime, setInternalCurrentTime] = useState(0);
  const [activeIndex, setActiveIndex] = useState(-1);

  const currentTime = controlledCurrentTime ?? internalCurrentTime;

  /** Click transcript */
  const handleSegmentClick = (time: number) => {
    if (onSeek) {
      onSeek(time);
      return;
    }
    if (!audioRef.current) return;
    audioRef.current.currentTime = time;
    audioRef.current.play();
  };

  /** Detect active line + auto scroll */
  useEffect(() => {
    const index = script.findIndex((segment, i) => {
      const next = script[i + 1];
      const end = segment.end ?? (next ? next.start : Infinity);
      return currentTime >= segment.start && currentTime < end;
    });

    if (index !== activeIndex) {
      setActiveIndex(index);

      if (index !== -1 && scrollRef.current) {
        const el = scrollRef.current.children[index] as HTMLElement;
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  }, [currentTime, script, activeIndex]);

  /** Format time MM:SS */
  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  return (
    <div className={cn("flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden", className)}>
      {/* Audio */}
      {showAudio && (
        <div className="sticky top-0 z-20 bg-white/80 backdrop-blur-md px-4 py-3 border-b border-slate-100 shadow-sm">
          <AudioPlayer
            ref={audioRef}
            audioSrc={audioUrl}
            autoPlay={false}
            onTimeUpdate={setInternalCurrentTime}
          />
        </div>
      )}

      {/* Transcript */}
      <div
        ref={scrollRef}
        className="overflow-y-auto px-2 py-2"
        style={{
          height: typeof height === "number" ? `${height}px` : height,
          paddingBottom: "96px",
          scrollPaddingBottom: "96px",
        }}
      >
        {script.map((segment, index) => {
          const active = index === activeIndex;

          return (
            <div
              key={index}
              onClick={() => handleSegmentClick(segment.start)}
              className={cn(
                "group flex gap-3 rounded-xl border px-3 py-3 cursor-pointer transition-all duration-200 script-segment relative",
                active 
                  ? "border-blue-200 bg-blue-50/70 shadow-sm active" 
                  : "border-slate-100 bg-white hover:border-slate-200 hover:bg-slate-50/80"
              )}
            >
              {/* Time */}
              <div
                className={cn(
                  "w-[50px] shrink-0 text-right text-[11px] font-mono leading-none script-time flex flex-col items-end gap-1 pt-1",
                  active
                    ? "text-blue-700 font-semibold"
                    : "text-slate-400"
                )}
              >
                {formatTime(segment.start)}
                {active && (
                   <span className="flex h-1.5 w-1.5 rounded-full bg-blue-500" />
                )}
                {!active && (
                  <FaPlay className="opacity-0 group-hover:opacity-100 transition-opacity text-[10px] text-slate-300 mt-0.5" />
                )}
              </div>

              {/* Text */}
              <p
                className={cn(
                  "text-[14px] leading-6 script-text transition-colors pr-1",
                  active
                    ? "text-slate-900 font-medium"
                    : "text-slate-600"
                )}
              >
                {segment.text}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default AudioScriptPlayer;
