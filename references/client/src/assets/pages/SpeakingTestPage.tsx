import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { ArrowLeft, ChevronDown, ChevronUp, Eye, EyeOff, FastForward, FilePenLine, Hourglass, Lightbulb, Maximize, Mic, Mic2, Minimize, Pause, Play, RotateCcw, Rewind, Square, Timer, Volume2, VolumeX } from "lucide-react";
import { apiRequest } from "../lib/queryClient";
import { sanitizeContent } from "../lib/utils";
import "../css/SpeakingPartTwoQuestion.css";

interface SpeakingTestPageProps {
  skill: string;
  part: string;
  id: string;
}

const formatTime = (value: number) => {
  if (!Number.isFinite(value)) return "00:00";
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60);
  return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
};

const playPreparationEndSignal = () => {
  try {
    const audioContext = new window.AudioContext();
    const notes = [659.25, 783.99, 1046.5];

    notes.forEach((frequency, index) => {
      const startTime = audioContext.currentTime + index * 0.2;
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, startTime);
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.exponentialRampToValueAtTime(0.18, startTime + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.17);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(startTime);
      oscillator.stop(startTime + 0.18);
    });
  } catch {}
};

const playPreparationWarningSignal = () => {
  try {
    const audioContext = new window.AudioContext();
    [880, 1046.5].forEach((frequency, index) => {
      const startTime = audioContext.currentTime + index * 0.2;
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, startTime);
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.exponentialRampToValueAtTime(0.14, startTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.14);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(startTime);
      oscillator.stop(startTime + 0.15);
    });
  } catch {}
};

const speakingPageBackgroundStyle: React.CSSProperties = {
  backgroundImage: "linear-gradient(rgba(255, 255, 255, 0.58), rgba(255, 255, 255, 0.58)), url('https://huy-nguyen-ielts.com/public/uploads/images/background4.jpg')",
  backgroundAttachment: "fixed",
  backgroundPosition: "center",
  backgroundRepeat: "no-repeat",
  backgroundSize: "cover",
};

const getSpeakingContentLines = (html: string) => {
  if (!html || typeof window === "undefined") return [];
  const documentFragment = new DOMParser().parseFromString(html, "text/html");
  documentFragment.body.querySelectorAll("br").forEach((lineBreak) => lineBreak.replaceWith("\n"));

  return (documentFragment.body.innerText || documentFragment.body.textContent || "")
    .split(/\n+/)
    .flatMap((line) => line.replace(/\s+/g, " ").trim().split(/(?<=\?)\s+(?=[A-Z])/))
    .map((line) => line.trim())
    .filter(Boolean);
};

const SpeakingQuestionList = ({ content, isPartTwo = false, isQuestionVisible = true, onToggleQuestionVisibility }: { content: string; isPartTwo?: boolean; isQuestionVisible?: boolean; onToggleQuestionVisibility?: () => void }) => {
  const [activeQuestion, setActiveQuestion] = useState<number | null>(null);
  const [recordingQuestionIndex, setRecordingQuestionIndex] = useState<number | null>(null);
  const [questionRecordingSeconds, setQuestionRecordingSeconds] = useState(0);
  const [questionRecordings, setQuestionRecordings] = useState<Record<number, { url: string; duration: number }>>({});
  const [expandedAnswerIndex, setExpandedAnswerIndex] = useState<number | null>(null);
  const [questionRecordingError, setQuestionRecordingError] = useState("");
  const [localTextVisible, setLocalTextVisible] = useState(true);
  const [speechVoices, setSpeechVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceName, setSelectedVoiceName] = useState("");
  const [isVoiceMenuOpen, setIsVoiceMenuOpen] = useState(false);
  const [activeVoiceIndex, setActiveVoiceIndex] = useState(0);
  const speechRef = useRef<SpeechSynthesisUtterance | null>(null);
  const speechTimerRef = useRef<number | null>(null);
  const voiceSelectorRef = useRef<HTMLDivElement | null>(null);
  const voiceTriggerRef = useRef<HTMLButtonElement | null>(null);
  const voiceListRef = useRef<HTMLDivElement | null>(null);
  const questionRecorderRef = useRef<MediaRecorder | null>(null);
  const questionStreamRef = useRef<MediaStream | null>(null);
  const questionChunksRef = useRef<Blob[]>([]);
  const questionRecordingsRef = useRef(questionRecordings);
  questionRecordingsRef.current = questionRecordings;
  const lines = useMemo(() => getSpeakingContentLines(sanitizeContent(content)), [content]);
  const hasTopic = lines.length > 1 && !lines[0].endsWith("?");
  const topic = hasTopic ? lines[0] : "";
  const questions = hasTopic ? lines.slice(1) : lines;
  const isTextVisible = onToggleQuestionVisibility ? isQuestionVisible : localTextVisible;
  const selectedVoice = speechVoices.find((voice) => voice.name === selectedVoiceName);

  useEffect(() => {
    if (!isVoiceMenuOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !voiceSelectorRef.current?.contains(event.target)) {
        setIsVoiceMenuOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsVoiceMenuOpen(false);
        voiceTriggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isVoiceMenuOpen]);

  useEffect(() => {
    if (!isVoiceMenuOpen) return;
    voiceListRef.current?.focus();
    voiceListRef.current?.querySelector<HTMLElement>(`[data-voice-index="${activeVoiceIndex}"]`)?.scrollIntoView({ block: "nearest" });
  }, [isVoiceMenuOpen, activeVoiceIndex]);

  useEffect(() => {
    if (!window.speechSynthesis) return;
    const loadVoices = () => {
      const englishVoices = window.speechSynthesis.getVoices()
        .filter((voice) => voice.lang.toLowerCase().startsWith("en"))
        .sort((first, second) => Number(second.default) - Number(first.default) || first.name.localeCompare(second.name));
      setSpeechVoices(englishVoices);
      const preferredVoice = englishVoices.find((voice) =>
        voice.lang.toLowerCase() === "en-us" && /microsoft andrew online \(natural\)/i.test(voice.name)
      );
      const fallbackVoice = englishVoices.find((voice) => voice.lang.toLowerCase() === "en-us" && voice.default)
        || englishVoices[0];
      setSelectedVoiceName((current) => current || preferredVoice?.name || fallbackVoice?.name || "");
    };

    loadVoices();
    window.speechSynthesis.addEventListener("voiceschanged", loadVoices);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", loadVoices);
  }, []);

  useEffect(() => {
    return () => {
      window.speechSynthesis?.cancel();
      if (speechTimerRef.current) window.clearTimeout(speechTimerRef.current);
      speechRef.current = null;
      if (questionRecorderRef.current?.state !== "inactive") questionRecorderRef.current?.stop();
      questionStreamRef.current?.getTracks().forEach((track) => track.stop());
      Object.values(questionRecordingsRef.current).forEach(({ url }) => URL.revokeObjectURL(url));
    };
  }, [content]);

  useEffect(() => {
    if (recordingQuestionIndex === null) return;
    const timer = window.setInterval(() => setQuestionRecordingSeconds((seconds) => seconds + 1), 1000);
    return () => window.clearInterval(timer);
  }, [recordingQuestionIndex]);

  const startQuestionRecording = async (index: number) => {
    if (recordingQuestionIndex !== null) return;
    setQuestionRecordingError("");
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recordingStartedAt = Date.now();
      const supportedMimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]
        .find((mimeType) => MediaRecorder.isTypeSupported(mimeType));
      const recorder = supportedMimeType ? new MediaRecorder(stream, { mimeType: supportedMimeType }) : new MediaRecorder(stream);
      questionChunksRef.current = [];
      questionStreamRef.current = stream;
      questionRecorderRef.current = recorder;
      let hasFinalizedRecording = false;
      const finalizeRecording = () => {
        if (hasFinalizedRecording) return;
        hasFinalizedRecording = true;
        const blobType = recorder.mimeType || questionChunksRef.current.find((chunk) => chunk.type)?.type || "audio/webm";
        const blob = new Blob(questionChunksRef.current, { type: blobType });
        if (!blob.size) {
          setQuestionRecordingError("No audio was captured. Please check your microphone and try again.");
        } else {
          const url = URL.createObjectURL(blob);
          const duration = Math.max(1, Math.ceil((Date.now() - recordingStartedAt) / 1000));
          setQuestionRecordings((previous) => {
            if (previous[index]) URL.revokeObjectURL(previous[index].url);
            return { ...previous, [index]: { url, duration } };
          });
          setExpandedAnswerIndex(index);
        }
        stream?.getTracks().forEach((track) => track.stop());
        questionStreamRef.current = null;
        questionRecorderRef.current = null;
        setRecordingQuestionIndex(null);
      };
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) questionChunksRef.current.push(event.data);
      };
      recorder.onstop = finalizeRecording;
      recorder.onerror = () => setQuestionRecordingError("The recording could not be completed. Please try again.");
      recorder.start(250);
      setQuestionRecordingSeconds(0);
      setRecordingQuestionIndex(index);
    } catch (error: unknown) {
      stream?.getTracks().forEach((track) => track.stop());
      const errorName = error instanceof DOMException ? error.name : "";
      if (errorName === "NotAllowedError" || errorName === "PermissionDeniedError") {
        setQuestionRecordingError("Microphone permission was blocked. Please allow microphone access in your browser settings and try again.");
      } else if (errorName === "NotFoundError" || errorName === "DevicesNotFoundError") {
        setQuestionRecordingError("No microphone was found on this device. Please connect a microphone and try again.");
      } else {
        setQuestionRecordingError("Unable to start audio recording. Please check your microphone and try again.");
      }
    }
  };

  const stopQuestionRecording = () => {
    const recorder = questionRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    }
  };

  const toggleQuestion = (question: string, index: number) => {
    if (!window.speechSynthesis) return;
    if (activeQuestion === index) {
      window.speechSynthesis.cancel();
      speechRef.current = null;
      setActiveQuestion(null);
      return;
    }

    window.speechSynthesis.cancel();
    if (speechTimerRef.current) window.clearTimeout(speechTimerRef.current);
    setActiveQuestion(index);
    speechTimerRef.current = window.setTimeout(() => {
      const utterance = new SpeechSynthesisUtterance(question);
      utterance.lang = "en-US";
      utterance.rate = 0.95;
      utterance.pitch = 1;
      const selectedVoice = speechVoices.find((voice) => voice.name === selectedVoiceName && voice.lang.toLowerCase().startsWith("en"));
      if (selectedVoice) utterance.voice = selectedVoice;
      utterance.onend = () => {
        setActiveQuestion((current) => current === index ? null : current);
        speechRef.current = null;
      };
      utterance.onerror = () => {
        setActiveQuestion((current) => current === index ? null : current);
        speechRef.current = null;
      };
      speechRef.current = utterance;
      window.speechSynthesis.resume();
      window.speechSynthesis.speak(utterance);
    }, 50);
  };

  return (
    <div className={`mt-3 ${isPartTwo ? "rounded-xl border-2 border-[#D8C98B] bg-[#FFFDF3] p-4 sm:p-5" : ""}`}>
      {isPartTwo && (
        <div className="mb-4 flex items-center justify-between border-b border-[#E8DFAE] pb-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#8A6A18]">Part 2</p>
            {/* <p className="mt-1 text-sm font-medium text-[#6E5B2A]">Long turn</p> */}
          </div>
          <span className="rounded-md border border-[#D8C98B] bg-white px-2.5 py-1 text-xs font-semibold text-[#8A6A18]">Cue card</span>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {topic && <p className={`text-lg font-semibold leading-7 text-[#263348] ${isPartTwo ? "max-w-3xl text-xl" : ""}`}>{topic}</p>}
        {questions.length > 0 && (
          <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto sm:justify-end">
            {speechVoices.length > 0 && (
              <div ref={voiceSelectorRef} className="relative min-w-0 flex-1 sm:flex-none">
                <button
                  ref={voiceTriggerRef}
                  type="button"
                  aria-label="Choose reading voice"
                  aria-haspopup="listbox"
                  aria-expanded={isVoiceMenuOpen}
                  onClick={() => {
                    const selectedIndex = speechVoices.findIndex((voice) => voice.name === selectedVoiceName);
                    setActiveVoiceIndex(selectedIndex >= 0 ? selectedIndex : 0);
                    setIsVoiceMenuOpen((open) => !open);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                      event.preventDefault();
                      const selectedIndex = speechVoices.findIndex((voice) => voice.name === selectedVoiceName);
                      setActiveVoiceIndex(selectedIndex >= 0 ? selectedIndex : 0);
                      setIsVoiceMenuOpen(true);
                    }
                  }}
                  className={`group inline-flex min-h-10 w-full min-w-0 items-center gap-2 rounded-xl border bg-white px-3 text-left text-xs font-medium text-[#5145B5] shadow-[0_2px_8px_rgba(45,55,100,0.04)] transition hover:border-[#AAA7D8] hover:bg-[#FBFBFE] hover:shadow-[0_4px_12px_rgba(81,69,181,0.07)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6557D9]/20 sm:w-[300px] sm:px-3.5 ${isVoiceMenuOpen ? "border-[#908BCB] ring-2 ring-[#6557D9]/10" : "border-[#E0E3EF]"}`}
                >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#F0F1FA] text-[#666AA8]">
                  <Volume2 size={14} />
                </span>
                  <span className="min-w-0 flex-1 truncate font-semibold text-[#4D547B]">
                    {selectedVoice ? `${selectedVoice.name} (${selectedVoice.lang})` : "Choose voice"}
                  </span>
                  <ChevronDown size={14} className={`shrink-0 text-[#858AA8] transition-transform ${isVoiceMenuOpen ? "rotate-180" : ""}`} />
                </button>
                {isVoiceMenuOpen && (
                  <div
                    ref={voiceListRef}
                    role="listbox"
                    aria-label="Available English voices"
                    aria-activedescendant={`speaking-voice-option-${activeVoiceIndex}`}
                    tabIndex={0}
                    onKeyDown={(event) => {
                      if (event.key === "ArrowDown") {
                        event.preventDefault();
                        setActiveVoiceIndex((index) => (index + 1) % speechVoices.length);
                      } else if (event.key === "ArrowUp") {
                        event.preventDefault();
                        setActiveVoiceIndex((index) => (index - 1 + speechVoices.length) % speechVoices.length);
                      } else if (event.key === "Home") {
                        event.preventDefault();
                        setActiveVoiceIndex(0);
                      } else if (event.key === "End") {
                        event.preventDefault();
                        setActiveVoiceIndex(speechVoices.length - 1);
                      } else if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        const voice = speechVoices[activeVoiceIndex];
                        if (voice) setSelectedVoiceName(voice.name);
                        setIsVoiceMenuOpen(false);
                        voiceTriggerRef.current?.focus();
                      }
                    }}
                    className="absolute left-0 top-[calc(100%+8px)] z-50 max-h-72 w-[min(340px,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-[#E0E3EF] bg-white p-1.5 shadow-[0_16px_40px_rgba(43,47,91,0.14)] outline-none [scrollbar-color:#C9CDDF_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#C9CDDF] [&::-webkit-scrollbar-track]:bg-transparent"
                  >
                    {speechVoices.map((voice, index) => {
                      const isSelected = voice.name === selectedVoiceName;
                      const isActive = index === activeVoiceIndex;
                      return (
                        <button
                          id={`speaking-voice-option-${index}`}
                          data-voice-index={index}
                          key={`${voice.name}-${voice.lang}`}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onMouseEnter={() => setActiveVoiceIndex(index)}
                          onClick={() => {
                            setSelectedVoiceName(voice.name);
                            setIsVoiceMenuOpen(false);
                            voiceTriggerRef.current?.focus();
                          }}
                          className={`flex min-h-10 w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-xs transition ${isActive ? "bg-[#F1F2F9] text-[#414A70]" : "text-[#505970] hover:bg-[#F7F8FC]"} ${isSelected ? "font-semibold" : "font-medium"}`}
                        >
                          <span className="min-w-0 truncate">{voice.name}</span>
                          <span className="flex shrink-0 items-center gap-2 text-[10px] text-[#8B8EA3]">
                            {voice.lang}
                            {isSelected && <span className="h-1.5 w-1.5 rounded-full bg-[#6B70B5]" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={() => onToggleQuestionVisibility ? onToggleQuestionVisibility() : setLocalTextVisible((visible) => !visible)}
              aria-label={isTextVisible ? "Hide question text" : "Show question text"}
              aria-pressed={!isTextVisible}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-[#E0E3EF] bg-white px-3 text-xs font-medium text-[#596184] shadow-[0_2px_8px_rgba(55,65,105,0.04)] transition hover:border-[#BFC4DC] hover:bg-[#F7F8FC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#777DB8] focus-visible:ring-offset-2 sm:gap-2 sm:px-3.5"
            >
              {isTextVisible ? <EyeOff size={15} /> : <Eye size={15} />}
              <span className="sm:hidden">{isTextVisible ? "Hide" : "Show"}</span>
              <span className="hidden sm:inline">{isTextVisible ? "Hide text" : "Show text"}</span>
            </button>
          </div>
        )}
      </div>
      {questions.length > 0 ? (
        <div className={`mt-3 space-y-2 ${isPartTwo ? "border-l-2 border-[#D8C98B] pl-3" : "rounded-2xl border border-[#E2E5F0] bg-[linear-gradient(145deg,#F5F7FB,#F5F5FA)] p-2"}`}>
          {questions.map((question, index) => {
            const isPlaying = activeQuestion === index;
            const hasRecordedAnswer = Boolean(questionRecordings[index]);
            const isAnswerExpanded = expandedAnswerIndex === index;
            return (
              <article key={`${question}-${index}`} className={`group rounded-xl border px-3 py-2.5 transition duration-200 hover:-translate-y-px hover:shadow-[0_5px_15px_rgba(70,84,150,0.06)] sm:px-2.5 sm:py-1.5 ${isPartTwo ? "border-[#E8DFAE] bg-white/80 hover:border-[#CDBB72]" : "border-[#E0E4EF] bg-white shadow-[0_2px_8px_rgba(55,68,110,0.035)] hover:border-[#BFC5DF] hover:bg-[#FEFEFF]"}`}>
                <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                  <div className="flex min-w-0 items-start gap-3 sm:items-center">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#E3E5F2] bg-[linear-gradient(145deg,#F4F5FB,#ECEEFA)] text-[10px] font-bold tracking-[0.06em] text-[#676D9D] shadow-[0_2px_5px_rgba(80,89,145,0.06)]">{String(index + 1).padStart(2, "0")}</span>
                    {isTextVisible && <p className="min-w-0 text-[15px] leading-6 text-[#263348]">{question}</p>}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:flex-nowrap sm:justify-end sm:gap-2">
                    <button
                      type="button"
                      onClick={() => toggleQuestion(question, index)}
                      aria-label={`${isPlaying ? "Stop listening to" : "Listen to"}: ${question}`}
                      aria-pressed={isPlaying}
                      className={`inline-flex min-h-10 w-24 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-2 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#777DB8] focus-visible:ring-offset-2 sm:min-h-9 sm:w-[104px] sm:px-3 ${isPlaying ? "border-[#636AAB] bg-[#6971B5] text-white shadow-[0_5px_12px_rgba(84,94,160,0.18)]" : "border-[#D5D8EA] bg-white text-[#606895] hover:border-[#AEB5D4] hover:bg-[#F4F5FA]"}`}
                    >
                      <Volume2 size={15} className={isPlaying ? "animate-pulse" : "transition-transform group-hover:translate-x-0.5"} />
                      {isPlaying ? "Playing..." : "Listen"}
                    </button>
                    <button
                      type="button"
                      onClick={() => recordingQuestionIndex === index ? stopQuestionRecording() : startQuestionRecording(index)}
                      disabled={recordingQuestionIndex !== null && recordingQuestionIndex !== index}
                      aria-label={recordingQuestionIndex === index ? `Stop recording answer ${index + 1}` : `Record answer ${index + 1}`}
                      className={`inline-flex min-h-10 w-[116px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#777DB8] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-9 sm:w-[132px] sm:px-3 ${recordingQuestionIndex === index ? "border-[#C83F48] bg-[#FFF2F1] text-[#B42318] hover:bg-[#FFE8E6]" : "border-[#D9DDEC] bg-[#F6F7FB] text-[#606895] hover:border-[#B8BED8] hover:bg-[#EEF0F8]"}`}
                    >
                      {recordingQuestionIndex === index ? <Square size={13} /> : <Mic size={14} />}
                      {recordingQuestionIndex === index ? "Stop" : questionRecordings[index] ? "Record again" : "Record answer"}
                    </button>
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center">
                      {hasRecordedAnswer && recordingQuestionIndex !== index ? (
                        <button
                          type="button"
                          onClick={() => setExpandedAnswerIndex((current) => current === index ? null : index)}
                          aria-label={isAnswerExpanded ? `Hide answer ${index + 1}` : `Show answer ${index + 1}`}
                          aria-expanded={isAnswerExpanded}
                          aria-controls={`question-answer-${index}`}
                          title={isAnswerExpanded ? "Hide answer" : "Show answer"}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#E1E4EF] bg-white text-[#7B819D] transition hover:border-[#BFC5DC] hover:bg-[#F4F5FA] hover:text-[#535B89] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#777DB8] focus-visible:ring-offset-2"
                        >
                          {isAnswerExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </button>
                      ) : null}
                    </span>
                  </div>
                </div>
                {recordingQuestionIndex === index && (
                  <div className="mt-3 flex items-center gap-3 rounded-xl border border-[#F2CFCD] bg-[linear-gradient(110deg,#FFF9F8,#FFF2F1)] px-3.5 py-2.5 shadow-[0_4px_12px_rgba(180,35,24,0.06)]">
                    <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[#C83F48] shadow-sm">
                      <span className="absolute inset-0 animate-ping rounded-full bg-[#EF7771]/20" />
                      <Mic size={15} className="relative" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 text-xs font-bold text-[#A83238]">
                        <span className="relative flex h-2 w-2">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#E05B5B] opacity-60" />
                          <span className="relative inline-flex h-2 w-2 rounded-full bg-[#D84949]" />
                        </span>
                        Recording answer
                      </span>
                      <span className="mt-0.5 block text-[11px] text-[#9A6466]">Speak clearly; press Stop when you finish.</span>
                    </span>
                    <span className="rounded-lg border border-[#F2D8D5] bg-white/80 px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-[#A83238]">
                      {formatTime(questionRecordingSeconds)}
                    </span>
                  </div>
                )}
                {hasRecordedAnswer && recordingQuestionIndex !== index && isAnswerExpanded && (
                  <div id={`question-answer-${index}`} className="mt-2.5 rounded-xl border border-[#E0E3F0] bg-[linear-gradient(135deg,#FFFFFF,#F6F7FC)] p-2.5 shadow-[0_4px_12px_rgba(70,79,130,0.05)]">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#59618F]">
                        <Mic size={13} /> Your answer
                      </span>
                      <span className="rounded-full border border-[#E1E4EF] bg-white px-2 py-0.5 text-[10px] font-medium text-[#858AA3]">Saved</span>
                    </div>
                    <CustomAudioPlayer key={questionRecordings[index].url} src={questionRecordings[index].url} fallbackDuration={questionRecordings[index].duration} label="Answer recording" compact />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <p className="mt-4 text-sm text-[#667085]">No questions available</p>
      )}
      {questionRecordingError && <p role="alert" className="mt-3 rounded-lg border border-[#F2C7C3] bg-[#FFF5F4] px-3 py-2 text-xs text-[#B42318]">{questionRecordingError}</p>}
    </div>
  );
};

const CustomVideoPlayer = ({ src }: { src: string }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);

  const keepControlsVisible = () => {
    setShowControls(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    if (isPlaying) {
      hideTimerRef.current = window.setTimeout(() => setShowControls(false), 3000);
    }
  };

  useEffect(() => {
    const handleFullscreen = () => setIsFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener("fullscreenchange", handleFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreen);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isPlaying) {
      setShowControls(true);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    } else {
      keepControlsVisible();
    }
  }, [isPlaying]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
    keepControlsVisible();
  };

  const skip = (seconds: number) => {
    if (!videoRef.current) return;
    videoRef.current.currentTime = Math.max(0, Math.min(videoRef.current.currentTime + seconds, duration));
    keepControlsVisible();
  };

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    else await containerRef.current.requestFullscreen?.().catch(() => {});
    keepControlsVisible();
  };

  return (
    <div ref={containerRef} className="group relative aspect-video overflow-hidden rounded-2xl bg-[#101522]" onMouseMove={keepControlsVisible} onMouseEnter={keepControlsVisible}>
      <video
        ref={videoRef}
        src={src}
        controls={false}
        playsInline
        className="h-full w-full object-contain"
        onClick={togglePlay}
        onLoadedMetadata={(event) => {
          const metadataDuration = event.currentTarget.duration;
          if (Number.isFinite(metadataDuration) && metadataDuration > 0) {
            setDuration(metadataDuration);
          }
        }}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime || 0)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
        onVolumeChange={(event) => {
          setVolume(event.currentTarget.volume);
          setIsMuted(event.currentTarget.muted || event.currentTarget.volume === 0);
        }}
        onRateChange={(event) => setPlaybackRate(event.currentTarget.playbackRate)}
      />
      <div className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0A0F1E]/95 via-[#0A0F1E]/75 to-transparent px-3 pb-3 pt-10 transition-opacity duration-300 ${showControls ? "opacity-100" : "pointer-events-none opacity-0"}`} onMouseMove={(event) => { event.stopPropagation(); keepControlsVisible(); }}>
        <input type="range" min="0" max={duration || 0} step="0.01" value={currentTime} onChange={(event) => {
          const nextTime = Number(event.target.value);
          setCurrentTime(nextTime);
          if (videoRef.current) videoRef.current.currentTime = nextTime;
          keepControlsVisible();
        }} className="mb-2 h-1.5 w-full cursor-pointer accent-[#6557D9]" aria-label="Video progress" />
        <div className="flex flex-wrap items-center gap-2 text-white">
          <button type="button" onClick={togglePlay} aria-label={isPlaying ? "Pause video" : "Play video"} className="flex h-10 w-10 items-center justify-center rounded-full bg-[linear-gradient(135deg,#3B6EDB,#6557D9)] shadow-lg transition hover:scale-105">
            {isPlaying ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" className="ml-0.5" />}
          </button>
          <button type="button" onClick={() => skip(-10)} aria-label="Rewind 10 seconds" className="rounded-lg p-2 text-white/85 hover:bg-white/15"><Rewind size={17} /></button>
          <button type="button" onClick={() => skip(10)} aria-label="Forward 10 seconds" className="rounded-lg p-2 text-white/85 hover:bg-white/15"><FastForward size={17} /></button>
          <span className="min-w-[86px] text-xs tabular-nums text-white/90">{formatTime(currentTime)} / {formatTime(duration)}</span>
          <div className="ml-auto flex items-center gap-1.5">
            <button type="button" onClick={() => {
              const nextMuted = !isMuted;
              setIsMuted(nextMuted);
              if (videoRef.current) videoRef.current.muted = nextMuted;
              keepControlsVisible();
            }} aria-label={isMuted ? "Unmute video" : "Mute video"} className="rounded-lg p-2 hover:bg-white/15">
              {isMuted ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </button>
            <input type="range" min="0" max="1" step="0.01" value={isMuted ? 0 : volume} onChange={(event) => {
              const nextVolume = Number(event.target.value);
              setVolume(nextVolume);
              setIsMuted(nextVolume === 0);
              if (videoRef.current) { videoRef.current.volume = nextVolume; videoRef.current.muted = nextVolume === 0; }
              keepControlsVisible();
            }} className="hidden w-16 accent-[#7C6CF2] sm:block" aria-label="Video volume" />
            <select value={playbackRate} onChange={(event) => {
              const nextRate = Number(event.target.value);
              setPlaybackRate(nextRate);
              if (videoRef.current) videoRef.current.playbackRate = nextRate;
              keepControlsVisible();
            }} className="rounded-lg border border-white/20 bg-white/10 px-2 py-1.5 text-xs text-white outline-none" aria-label="Playback speed">
              {[0.75, 1, 1.25, 1.5, 2].map((rate) => <option key={rate} value={rate} className="text-slate-900">{rate.toFixed(2).replace(".00", ".0")}x</option>)}
            </select>
            <button type="button" onClick={toggleFullscreen} aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"} className="rounded-lg p-2 hover:bg-white/15">
              {isFullscreen ? <Minimize size={17} /> : <Maximize size={17} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const CustomAudioPlayer = ({ src, label, fallbackDuration = 0, compact = false }: { src: string; label: string; fallbackDuration?: number; compact?: boolean }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [playbackError, setPlaybackError] = useState("");
  const validMetadataDuration = Number.isFinite(duration) ? duration : 0;
  const displayDuration = validMetadataDuration > 0 ? validMetadataDuration : Math.max(fallbackDuration || 0, currentTime || 0);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
    audio.playbackRate = playbackRate;
  }, [volume, playbackRate]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(false);
    setPlaybackError("");
    audio.currentTime = 0;
    audio.load();
  }, [src]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio.play().catch(() => setPlaybackError("Unable to play this recording. Please record your answer again."));
    } else {
      audio.pause();
    }
  };

  return (
    <div className="rounded-xl border border-[#E0E3EF] bg-[linear-gradient(135deg,#FAFBFD,#F5F6FB)] p-2">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(event) => {
          const metadataDuration = event.currentTarget.duration;
          if (Number.isFinite(metadataDuration) && metadataDuration > 0) {
            setDuration(metadataDuration);
          }
        }}
        onDurationChange={(event) => {
          const metadataDuration = event.currentTarget.duration;
          if (Number.isFinite(metadataDuration) && metadataDuration > 0) setDuration(metadataDuration);
        }}
        onTimeUpdate={(event) => {
          const audio = event.currentTarget;
          const metadataDuration = audio.duration;
          if (Number.isFinite(metadataDuration) && metadataDuration > 0) setDuration(metadataDuration);
          setCurrentTime(audio.currentTime || 0);
        }}
        onSeeked={(event) => setCurrentTime(event.currentTarget.currentTime || 0)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onCanPlay={() => setPlaybackError("")}
        onError={() => {
          setIsPlaying(false);
          setPlaybackError("This recording could not be loaded. Please record your answer again.");
        }}
        onEnded={(event) => {
          const actualDuration = event.currentTarget.duration;
          setCurrentTime(Number.isFinite(actualDuration) && actualDuration > 0 ? actualDuration : fallbackDuration);
          setIsPlaying(false);
        }}
      />
      <div className="flex items-center gap-2">
        <button type="button" onClick={togglePlay} aria-label={isPlaying ? `Pause ${label}` : `Play ${label}`} className={`flex shrink-0 items-center justify-center rounded-full bg-[#6971B5] text-white shadow-[0_4px_10px_rgba(84,94,160,0.18)] transition hover:-translate-y-0.5 hover:bg-[#5F68AA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#777DB8] focus-visible:ring-offset-2 ${compact ? "h-9 w-9" : "h-8 w-8"}`}>
          {isPlaying ? <Pause size={compact ? 12 : 14} fill="currentColor" /> : <Play size={compact ? 12 : 14} fill="currentColor" className="ml-0.5" />}
        </button>
        <div className="min-w-0 flex-1">
          <div className={`mb-1 flex items-center justify-between font-medium text-[#667085] ${compact ? "text-[11px]" : "text-[10px]"}`}>
            <span>{label}</span>
            <span className="shrink-0 pl-2 tabular-nums">{formatTime(currentTime)} / {formatTime(displayDuration)}</span>
          </div>
          <input type="range" min="0" max={displayDuration} step="0.01" value={currentTime} onChange={(event) => {
            const nextTime = Number(event.target.value);
            setCurrentTime(nextTime);
            if (audioRef.current) audioRef.current.currentTime = nextTime;
          }} className={`w-full cursor-pointer accent-[#6971B5] ${compact ? "h-1 appearance-none rounded-full bg-[#DCE1EE] [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[#6971B5] [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-[#6971B5]" : "h-1.5"}`} aria-label={`${label} progress`} />
        </div>
        {compact && (
          <select value={playbackRate} onChange={(event) => setPlaybackRate(Number(event.target.value))} className="shrink-0 rounded-md border border-[#E0E3EF] bg-white px-1.5 py-1 text-[11px] text-[#4E5677]" aria-label="Playback speed">
            <option value={0.75}>0.75×</option>
            <option value={1}>1×</option>
            <option value={1.25}>1.25×</option>
            <option value={1.5}>1.5×</option>
          </select>
        )}
        <button type="button" onClick={() => setVolume((value) => value > 0 ? 0 : 1)} aria-label={volume > 0 ? "Mute" : "Unmute"} className={`flex shrink-0 items-center justify-center rounded-md text-[#6971A4] transition hover:bg-[#ECEEF7] ${compact ? "h-8 w-8" : "p-1"}`}>
          {volume > 0 ? <Volume2 size={compact ? 14 : 16} /> : <VolumeX size={compact ? 14 : 16} />}
        </button>
      </div>
      {!compact && <div className="mt-1.5 flex items-center justify-end gap-2 text-[10px] text-[#667085]">
        <span>Speed</span>
        <select value={playbackRate} onChange={(event) => setPlaybackRate(Number(event.target.value))} className="rounded-md border border-[#E0E3EF] bg-white px-1.5 py-0.5 text-[10px] text-[#4E5677]">
          <option value={0.75}>0.75×</option>
          <option value={1}>1×</option>
          <option value={1.25}>1.25×</option>
          <option value={1.5}>1.5×</option>
        </select>
        <input type="range" min="0" max="1" step="0.01" value={volume} onChange={(event) => setVolume(Number(event.target.value))} className="w-16 accent-[#6971B5]" aria-label="Volume" />
      </div>}
      {playbackError && <p role="alert" className="mt-2 text-xs font-medium text-[#B42318]">{playbackError}</p>}
    </div>
  );
};

const SpeakingTestPage: React.FC<SpeakingTestPageProps> = ({ id, part }) => {
  const [, setLocation] = useLocation();
  const partNumber = Number(String(part).match(/\d+/)?.[0] || part);
  const isPartTwo = partNumber === 2;
  const showsSampleAnswer = partNumber >= 1 && partNumber <= 3;
  const preparationDuration = 60;
  const answerRecordingLimit = 120;
  const [test, setTest] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingError, setRecordingError] = useState("");
  const [recordedUrl, setRecordedUrl] = useState("");
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedDuration, setRecordedDuration] = useState(0);
  const [preparationSecondsLeft, setPreparationSecondsLeft] = useState(preparationDuration);
  const [hasPreparationEnded, setHasPreparationEnded] = useState(false);
  const [hasPreparationStarted, setHasPreparationStarted] = useState(false);
  const [isPreparationRunning, setIsPreparationRunning] = useState(false);
  const [isQuestionVisible, setIsQuestionVisible] = useState(false);
  const [isNotesEditorOpen, setIsNotesEditorOpen] = useState(false);
  const [preparationNotes, setPreparationNotes] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordingStartedAtRef = useRef<number | null>(null);
  const preparationProgress = Math.max(0, Math.min(1, preparationSecondsLeft / preparationDuration));
  const testTitle = String(test?.title ?? "").trim();
  const sampleAnswer = typeof test?.sampleAnswer === "string" ? test.sampleAnswer.trim() : "";
  const titleCode = testTitle.match(/^\s*(\[[^\]]+\]|[^:]+)\s*:/)?.[1]?.trim();
  const speakingQuestionCode = titleCode
    ? titleCode.startsWith("[") ? titleCode : `[${titleCode}]`
    : `[${partNumber}-part]`;

  const beginAnswerRecording = async (initialStream: MediaStream | null) => {
    let stream = initialStream;
    try {
      if (!stream?.active || stream.getAudioTracks().every((track) => track.readyState !== "live")) {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      const supportedMimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]
        .find((mimeType) => MediaRecorder.isTypeSupported(mimeType));
      const recorder = supportedMimeType ? new MediaRecorder(stream, { mimeType: supportedMimeType }) : new MediaRecorder(stream);
      chunksRef.current = [];
      streamRef.current = stream;
      recorderRef.current = recorder;

      let hasFinalizedRecording = false;
      const finalizeRecording = () => {
        if (hasFinalizedRecording) return;
        hasFinalizedRecording = true;
        const elapsedSeconds = recordingStartedAtRef.current
          ? Math.max(1, Math.ceil((Date.now() - recordingStartedAtRef.current) / 1000))
          : recordingSeconds;
        setRecordedDuration(elapsedSeconds);
        const blobType = recorder.mimeType || chunksRef.current.find((chunk) => chunk.type)?.type || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: blobType });
        if (!blob.size) {
          setRecordingError("No audio was captured. Please check your microphone and try again.");
          return;
        }
        setRecordedUrl((previous) => {
          if (previous) URL.revokeObjectURL(previous);
          return URL.createObjectURL(blob);
        });
        stream?.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      };

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = finalizeRecording;
      recorder.onerror = () => {
        setRecordingError("The recording could not be completed. Please try again.");
      };

      recorder.start(250);
      recordingStartedAtRef.current = Date.now();
      return true;
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      recorderRef.current = null;
      setRecordingError("Unable to start audio recording. Please check your microphone and try again.");
      return false;
    }
  };

  useEffect(() => {
    let active = true;
    apiRequest("GET", `/api/section/${id}`)
      .then((data) => active && setTest(data))
      .catch(() => active && setRecordingError("Unable to load this speaking test."))
      .finally(() => active && setIsLoading(false));

    return () => {
      active = false;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    };
  }, [id]);

  useEffect(() => {
    if (!isRecording) return;
    const timer = window.setInterval(() => setRecordingSeconds((seconds) => Math.min(seconds + 1, answerRecordingLimit)), 1000);
    return () => window.clearInterval(timer);
  }, [answerRecordingLimit, hasPreparationEnded, isPartTwo, isRecording]);

  useEffect(() => {
    if (!isPartTwo || !isPreparationRunning) return;
    const timer = window.setInterval(() => {
      setPreparationSecondsLeft((seconds) => {
        if (seconds <= 1) {
          window.clearInterval(timer);
          setHasPreparationEnded(true);
          setIsPreparationRunning(false);
          if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate([120, 80, 120, 80, 260]);
          playPreparationEndSignal();
          return 0;
        }
        if (seconds === 6) playPreparationWarningSignal();
        return seconds - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isPartTwo, isPreparationRunning]);

  const startNotesPreparation = () => {
    if (!isPartTwo || isPreparationRunning) return;
    setRecordingError("");
    setIsNotesEditorOpen(true);
    setPreparationSecondsLeft(preparationDuration);
    setHasPreparationEnded(false);
    setHasPreparationStarted(true);
    setIsPreparationRunning(true);
  };

  const startRecording = async () => {
    setRecordingError("");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      setRecordedUrl((previous) => {
        if (previous) URL.revokeObjectURL(previous);
        return "";
      });
      setRecordedDuration(0);
      recordingStartedAtRef.current = null;
      if (!(await beginAnswerRecording(stream))) return;
      setRecordingSeconds(0);
      if (isPartTwo) {
        setIsPreparationRunning(false);
        setPreparationSecondsLeft(0);
        setHasPreparationEnded(true);
      } else {
        setPreparationSecondsLeft(preparationDuration);
        setHasPreparationEnded(false);
      }
      setIsRecording(true);
    } catch (error: any) {
      if (error?.name === "NotAllowedError" || error?.name === "PermissionDeniedError") {
        setRecordingError("Microphone permission was blocked. Please allow microphone access in your browser settings and try again.");
      } else if (error?.name === "NotFoundError" || error?.name === "DevicesNotFoundError") {
        setRecordingError("No microphone was found on this device. Please connect a microphone and try again.");
      } else {
        setRecordingError("Microphone access is required to record your answer.");
      }
    }
  };

  const stopRecording = () => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    } else {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
    setIsRecording(false);
  };

  useEffect(() => {
    if (isRecording && recordingSeconds >= answerRecordingLimit) {
      stopRecording();
    }
  }, [answerRecordingLimit, hasPreparationEnded, isPartTwo, isRecording, recordingSeconds]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F7F9FF] bg-cover bg-center bg-fixed bg-no-repeat p-4 md:p-8" style={speakingPageBackgroundStyle}>
        <div className="mx-auto max-w-5xl animate-pulse space-y-6 lg:max-w-6xl xl:max-w-[1536px] 2xl:max-w-[1680px]">
          <div className="h-10 w-48 rounded-xl bg-white/80" />
          <div className="space-y-3 px-1">
            <div className="h-3 w-36 rounded bg-[#DCE5F2]" />
            <div className="h-9 w-3/4 rounded-lg bg-[#DCE5F2]" />
            <div className="h-4 w-80 max-w-full rounded bg-[#E8EEF7]" />
          </div>
          <div className="rounded-[20px] border border-[#DCE5F2] bg-white/90 p-5 shadow-[0_12px_35px_rgba(70,90,140,0.08)]">
            <div className="mb-4 h-5 w-32 rounded bg-[#DCE5F2]" />
            <div className="aspect-video w-full rounded-2xl bg-[#E8EEF7]" />
          </div>
          <div className="rounded-[20px] border border-[#DCE5F2] bg-white/90 p-6 shadow-[0_10px_30px_rgba(50,70,110,0.06)]">
            <div className="flex gap-4">
              <div className="h-12 w-12 rounded-[14px] bg-[#E8EEF7]" />
              <div className="flex-1 space-y-3">
                <div className="h-3 w-40 rounded bg-[#DCE5F2]" />
                <div className="h-5 w-64 max-w-full rounded bg-[#E8EEF7]" />
              </div>
            </div>
          </div>
          <div className="rounded-[20px] border border-[#DCE5F2] bg-white/90 p-6 shadow-[0_12px_35px_rgba(70,90,140,0.08)]">
            <div className="h-5 w-32 rounded bg-[#DCE5F2]" />
            <div className="mt-4 h-52 rounded-[18px] border border-dashed border-[#B7C8F2] bg-[#F7F9FF]" />
          </div>
        </div>
      </div>
    );
  }
  if (!test) return <div className="p-8 text-red-600">Unable to load this speaking test.</div>;

  const mediaUrl = test.audio_url || "";
  const isVideo = /\.(mp4|webm|ogg)(\?|$)/i.test(mediaUrl);
  const recordingPanel = (
    <div className={`${isPartTwo ? "hidden md:block" : ""} order-3 md:col-start-1 md:row-start-2 ${isPartTwo ? "md:h-[240px]" : "md:h-[400px] xl:col-start-2 xl:row-start-1 xl:row-span-2"}`}>
      <section className={`relative h-full overflow-hidden rounded-[20px] border border-[#DCE5F2] bg-white/90 ${isPartTwo ? "p-3" : "p-5"} shadow-[0_12px_35px_rgba(70,90,140,0.08)]`}>
        <div className="relative z-10">
          <div className="min-w-0">
            <div className="flex items-start gap-3">
              <Mic size={22} className="mt-0.5 text-[#3B6EDB]" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6557D9]">Record your answer</p>
              </div>
            </div>

            <div className={`relative flex min-h-[110px] flex-col items-center justify-center overflow-hidden rounded-[18px] border border-dashed border-[#B7C8F2] bg-[linear-gradient(135deg,#F7F9FF,#FBFAFF)] px-4 text-center ${isPartTwo ? "mt-3 py-2.5" : "mt-4 py-3"}`}>
              {!isRecording ? (isPartTwo && recordedUrl ? (
                <div className="w-full text-left">
                  <p className="mb-2 text-xs font-semibold text-[#5145B5]">Your previous answer</p>
                  <CustomAudioPlayer src={recordedUrl} label="Recorded answer" fallbackDuration={Math.max(recordedDuration, recordingSeconds, 1)} compact />
                  <button type="button" onClick={() => { setRecordedUrl(""); setRecordingSeconds(0); setRecordedDuration(0); recordingStartedAtRef.current = null; }} className="mt-2 inline-flex h-7 items-center gap-1.5 rounded-lg border border-[#D8DDF5] bg-white px-2.5 text-[10px] font-semibold text-[#5C5BB7] shadow-sm transition hover:border-[#BFC7F0] hover:bg-[#F5F5FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6557D9] focus-visible:ring-offset-1">
                    <RotateCcw size={13} /> Record again
                  </button>
                </div>
              ) : (
                <>
                  <span className={`flex items-center justify-center rounded-full bg-[linear-gradient(135deg,#EEF4FF,#F1EDFF)] text-[#6557D9] ${isPartTwo ? "h-9 w-9" : "h-[60px] w-[60px]"}`}>
                    <Mic size={isPartTwo ? 20 : 29} />
                  </span>
                  <p className={`${isPartTwo ? "mt-1.5" : "mt-4"} text-sm font-semibold text-[#263348]`}>{recordedUrl ? "Test submitted" : "Ready to speak"}</p>
                  {!recordedUrl && (
                    <>
                      <button type="button" onClick={startRecording} className={`inline-flex items-center gap-2 rounded-xl bg-[linear-gradient(135deg,#3B6EDB,#6557D9)] text-sm font-semibold text-white shadow-[0_10px_24px_rgba(76,92,210,0.25)] transition hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(76,92,210,0.32)] ${isPartTwo ? "mt-2 px-4 py-2" : "mt-4 px-6 py-3"}`}>
                        <Mic size={17} /> Start test
                      </button>
                      <p className={`${isPartTwo ? "mt-1" : "mt-3"} text-xs text-[#98A2B3]`}>{isPartTwo ? hasPreparationEnded ? "Click when you are ready to answer." : "Click the timer for preparation time, or start recording now." : "Click when you are ready to start speaking."}</p>
                    </>
                  )}
                </>
              )) : (
                <>
                  {isPartTwo && !hasPreparationEnded && !isRecording ? (
                    <div className="w-full max-w-2xl rounded-2xl border border-[#E8DFAE] bg-[linear-gradient(135deg,#FFFEF8,#FFF9E9)] px-4 py-3 text-left shadow-[0_8px_24px_rgba(138,106,24,0.08)]">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <p className="inline-flex items-center gap-2 text-sm font-bold text-[#6E5B2A]">
                            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#D8A735]" />
                            Preparation time
                          </p>
                          <p className="mt-1.5 text-sm text-[#8A7850]">Use this time to organize your ideas.</p>
                        </div>
                        <div className="relative flex h-14 w-14 shrink-0 items-center justify-center">
                          <svg className="absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
                            <circle cx="40" cy="40" r="34" fill="none" stroke="#F1E6C3" strokeWidth="5" />
                            <circle
                              cx="40"
                              cy="40"
                              r="34"
                              fill="none"
                              stroke="#D8A735"
                              strokeLinecap="round"
                              strokeWidth="5"
                              strokeDasharray={2 * Math.PI * 34}
                              strokeDashoffset={(1 - preparationProgress) * 2 * Math.PI * 34}
                              className="transition-[stroke-dashoffset] duration-700 ease-linear"
                            />
                          </svg>
                          <span className="text-sm font-bold tabular-nums text-[#8A6A18]">{formatTime(preparationSecondsLeft)}</span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="w-full max-w-2xl text-left">
                      <div className="flex items-center justify-between gap-3">
                        <p className="inline-flex items-center gap-2 text-sm font-semibold text-[#263348]">
                          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
                          Recording your answer
                        </p>
                        <p className="text-sm font-bold tabular-nums text-[#B42318]">
                          {formatTime(recordingSeconds)} <span className="font-medium text-[#98A2B3]">/ {formatTime(answerRecordingLimit)}</span>
                        </p>
                      </div>
                      <div className="mt-3 h-3 w-full overflow-hidden rounded-full border border-[#F2C7C3] bg-white shadow-inner" role="progressbar" aria-label="Recording progress" aria-valuemin={0} aria-valuemax={answerRecordingLimit} aria-valuenow={recordingSeconds}>
                        <div
                          className="h-full rounded-full bg-[linear-gradient(90deg,#EF7771,#C83F48)] transition-[width] duration-1000 ease-linear"
                          style={{ width: `${Math.min((recordingSeconds / answerRecordingLimit) * 100, 100)}%` }}
                        />
                      </div>
                    </div>
                  )}
                  {(!isPartTwo || hasPreparationEnded || isRecording) && (
                    <button
                      type="button"
                      onClick={stopRecording}
                      className={`inline-flex items-center gap-2 rounded-xl bg-[#6557D9] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:-translate-y-0.5 ${isPartTwo ? "mt-3" : "mt-5"}`}
                    >
                      <Square size={15} /> Stop recording
                    </button>
                  )}
                </>
              )}
              <div className="pointer-events-none absolute -bottom-10 -right-3 opacity-10"><Mic size={130} className="text-[#6557D9]" /></div>
            </div>
          </div>
          {recordingError && <p className="mt-3 text-sm text-red-600">{recordingError}</p>}
        </div>
        {!isPartTwo && recordedUrl && (
          <div className="mt-5 space-y-3">
            <p className="text-sm font-semibold text-[#263348]">Your recorded answer</p>
            <CustomAudioPlayer src={recordedUrl} label="Recorded answer" fallbackDuration={Math.max(recordedDuration, recordingSeconds, 1)} />
            <button type="button" onClick={() => { setRecordedUrl(""); setRecordingSeconds(0); setRecordedDuration(0); recordingStartedAtRef.current = null; }} className="inline-flex items-center gap-1.5 rounded-md border border-[#BFD0EA] px-2.5 py-1 text-[11px] font-medium text-[#3B6EDB] hover:bg-[#F0F5FF]">
              <RotateCcw size={13} /> Record again
            </button>
          </div>
        )}
      </section>
    </div>
  );
  const notesPanel = (
    <aside className="order-2 lg:col-start-2 lg:row-start-1">
      <section className="flex h-full min-h-[260px] flex-col overflow-hidden rounded-[20px] border border-[#D9D2FF] bg-[linear-gradient(135deg,#FFFDFE,#F9F5FF)] p-4 shadow-[0_10px_28px_rgba(81,69,181,0.08)] lg:min-h-[min(72vh,760px)]">
        <div className="mb-3 flex items-center gap-2 border-b border-[#E9E5FF] pb-3 text-xs font-bold uppercase tracking-[0.14em] text-[#5145B5]">
          <FilePenLine size={17} /> Notes
        </div>
        <textarea
          value={preparationNotes}
          onChange={(event) => setPreparationNotes(event.target.value)}
          placeholder="Write your notes here..."
          aria-label={`Notes for Speaking Part ${partNumber}`}
          className="min-h-[200px] w-full flex-1 resize-none rounded-xl border border-[#D9D2FF] bg-white p-3 text-sm leading-6 text-[#263348] outline-none transition placeholder:text-[#98A2B3] focus:border-[#6557D9] focus:ring-2 focus:ring-[#6557D9]/20 xl:min-h-0"
        />
      </section>
    </aside>
  );

  return (
    <div className="min-h-screen bg-[#F7F9FF] bg-cover bg-center bg-fixed bg-no-repeat p-4 md:p-8" style={speakingPageBackgroundStyle}>
      <div className="mx-auto max-w-5xl space-y-6 lg:max-w-[1400px] xl:max-w-[1536px] 2xl:max-w-[1680px]">
        <button type="button" onClick={() => setLocation(`/practice/speaking?part=${partNumber}`)} aria-label="Back to Speaking List" className="group inline-flex min-h-11 items-center gap-2 rounded-full border border-[#D8E1F0] bg-white/85 px-2.5 pr-4 text-sm font-semibold text-[#34435B] shadow-[0_6px_18px_rgba(50,70,110,0.07)] backdrop-blur-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-[#B9B2F0] hover:bg-white hover:text-[#5145B5] hover:shadow-[0_10px_24px_rgba(81,69,181,0.13)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6557D9] focus-visible:ring-offset-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[linear-gradient(135deg,#EEF4FF,#F1EDFF)] text-[#5B50BD] transition-transform duration-200 group-hover:-translate-x-0.5">
            <ArrowLeft size={16} />
          </span>
          <span>Back to list</span>
        </button>
        <header className="px-1">
          {/* <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6557D9]">Speaking practice</p> */}
          {/* <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#263348]">{test.title}</h1> */}
        </header>

        {mediaUrl && (
          <section className="rounded-2xl border border-[#D9E2F0] bg-white p-5 shadow-[0_8px_30px_rgba(60,80,120,0.06)]">
            <div className="mb-4 flex items-center gap-2 font-semibold text-[#3B6EDB]">
              <Volume2 size={18} />
              Guidelines
            </div>
            <div className="mx-auto max-[1439px]:max-w-2xl">
              {isVideo ? (
                <CustomVideoPlayer src={mediaUrl} />
              ) : (
                <CustomAudioPlayer src={mediaUrl} label="Listen carefully to the prompt" />
              )}
            </div>
          </section>
        )}

        <div className={isPartTwo
          ? "grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1.2fr)_minmax(300px,1fr)] md:items-stretch xl:grid-cols-[minmax(0,1.2fr)_minmax(360px,1fr)]"
          : "mx-auto grid max-w-[1400px] grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(320px,0.9fr)] lg:items-stretch"}>
          <section className={`order-1 relative overflow-hidden rounded-[20px] border border-[#DCE5F2] bg-[linear-gradient(135deg,rgba(255,255,255,0.95),rgba(248,250,255,0.9))] p-6 shadow-[0_10px_30px_rgba(50,70,110,0.06)] md:row-start-1 ${isPartTwo ? "p-4 md:col-span-2" : "lg:min-h-[min(72vh,760px)] lg:col-start-1 lg:row-start-1"}`}>
            <div className={`relative z-10 ${isPartTwo ? "grid gap-4 md:grid-cols-[minmax(0,1.2fr)_minmax(280px,1fr)] xl:grid-cols-[minmax(0,1.2fr)_minmax(360px,1fr)]" : ""}`}>
              <div className="mb-2 flex items-center gap-3 border-b border-[#E8DFAE] pb-3 md:col-span-2">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[linear-gradient(135deg,#EEF4FF,#F4F1FF)] text-[#6557D9]">
                  <Mic2 size={23} strokeWidth={2.2} />
                </div>
                <p className="text-base font-bold uppercase tracking-normal text-[#D14F4C]">
                  PART {partNumber} {speakingQuestionCode}
                </p>
              </div>
              <div className="flex items-start">
                <div className="min-w-0 flex-1">
                  {isPartTwo ? (
                    <>
                      <div className="rounded-xl bg-[#F8FAFF] px-2 pb-2 pt-0 sm:px-3 sm:pb-3 sm:pt-0">
                        <div
                          className="speaking-part-two-question tinymce-content max-w-none rounded-[18px] border border-[#D9E2F0] bg-white p-5 text-[#263348] shadow-[0_8px_30px_rgba(60,80,120,0.06)] motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:slide-in-from-bottom-4 motion-safe:duration-1000 motion-safe:ease-out [&>*]:motion-safe:animate-in [&>*]:motion-safe:fade-in [&>*]:motion-safe:duration-1000 [&>*]:motion-safe:delay-150 [&>*]:motion-safe:ease-out [&>*:nth-child(odd)]:motion-safe:slide-in-from-left-8 [&>*:nth-child(even)]:motion-safe:slide-in-from-right-8 [&_img]:max-w-full [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-6"
                          dangerouslySetInnerHTML={{ __html: sanitizeContent(test.examContent) }}
                        />
                      </div>
                      <div className="mt-3 space-y-2 rounded-xl border border-[#F1D9D6] bg-[linear-gradient(135deg,#FFF9F7,#FFFDFB)] px-4 py-3 text-sm leading-6 text-[#7E3935] shadow-[0_4px_14px_rgba(126,57,53,0.05)] sm:text-base">
                        <p className="flex items-start gap-2.5">
                          <Timer size={17} className="mt-1 shrink-0 text-[#D14F4C]" />
                          <span>You will have to talk about the topic for <strong className="font-bold text-[#B83E3A]">1 to 2 minutes</strong>.</span>
                        </p>
                        <p className="flex items-start gap-2.5">
                          <Timer size={17} className="mt-1 shrink-0 text-[#D14F4C]" />
                          <span>You have <strong className="font-bold text-[#B83E3A]">1 minute</strong> to think about what you are going to say.</span>
                        </p>
                        <p className="flex items-start gap-2.5">
                          <Lightbulb size={17} className="mt-1 shrink-0 text-[#D14F4C]" />
                          <span>You can make some notes to help you if you wish.</span>
                        </p>
                      </div>
                    </>
                  ) : (
                    <>
                      <SpeakingQuestionList
                        content={test.examContent}
                        isQuestionVisible={isQuestionVisible}
                        onToggleQuestionVisibility={() => setIsQuestionVisible((visible) => !visible)}
                      />
                    </>
                  )}
                </div>
              </div>
              {isPartTwo && (
                <aside className="flex h-full flex-col gap-4">
                  <section className="relative flex flex-1 flex-col overflow-hidden rounded-[20px] border border-[#D9D2FF] bg-[linear-gradient(135deg,#FFFDFE,#F9F5FF)] p-4 shadow-[0_10px_28px_rgba(81,69,181,0.08)]">
                    <div className="mb-2 flex items-center justify-between gap-2 border-b border-[#E9E5FF] pb-2 text-xs font-bold uppercase tracking-[0.14em] text-[#5145B5]">
                      <div className="flex items-center gap-2">
                        <FilePenLine size={17} /> Notes
                      </div>
                      {hasPreparationStarted && <div className="flex items-center gap-3">
                        <span className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-base font-bold tabular-nums shadow-[0_4px_12px_rgba(81,69,181,0.08)] transition-colors duration-500 ${hasPreparationEnded ? "border-[#F2C7C3] bg-[linear-gradient(135deg,#FFF5F4,#FFEDEC)] text-[#B42318]" : preparationSecondsLeft <= 10 && isPreparationRunning ? "animate-pulse border-[#F1D4A6] bg-[linear-gradient(135deg,#FFFBF2,#FFF3DD)] text-[#A96816]" : "border-[#D9D2FF] bg-[linear-gradient(135deg,#FFFFFF,#F3F0FF)] text-[#5145B5]"}`} aria-label="Preparation time remaining" aria-live="off">
                          <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-white/80 shadow-inner" aria-hidden="true">
                            <svg className="absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 32 32">
                              <circle cx="16" cy="16" r="13" fill="none" stroke={hasPreparationEnded ? "#F2D5D2" : preparationSecondsLeft <= 10 ? "#F4E3C4" : "#E9E5FF"} strokeWidth="3" />
                              <circle
                                cx="16"
                                cy="16"
                                r="13"
                                fill="none"
                                stroke={hasPreparationEnded ? "#B42318" : preparationSecondsLeft <= 10 && isPreparationRunning ? "#D99132" : "#6557D9"}
                                strokeLinecap="round"
                                strokeWidth="3"
                                strokeDasharray={2 * Math.PI * 13}
                                strokeDashoffset={(1 - preparationProgress) * 2 * Math.PI * 13}
                                className="transition-[stroke-dashoffset,stroke] duration-500 ease-linear"
                              />
                            </svg>
                            <Hourglass size={17} strokeWidth={2.25} className={`relative ${hasPreparationEnded ? "speaking-timer-shake text-[#B42318]" : preparationSecondsLeft <= 10 && isPreparationRunning ? "text-[#A96816]" : "text-[#5145B5]"}`} />
                          </span>
                          <span className="min-w-[3.5rem] text-center tracking-[0.04em]">{formatTime(preparationSecondsLeft)}</span>
                        </span>
                      </div>}
                    </div>
                    {isNotesEditorOpen ? (
                      <>
                        <textarea
                          value={preparationNotes}
                          onChange={(event) => setPreparationNotes(event.target.value)}
                          placeholder="Write your notes here..."
                          aria-label="Notes for your answer"
                          className="min-h-32 w-full flex-1 resize-none rounded-xl border border-[#D9D2FF] bg-white p-3 text-sm leading-6 text-[#263348] outline-none transition placeholder:text-[#98A2B3] focus:border-[#6557D9] focus:ring-2 focus:ring-[#6557D9]/20"
                        />
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={startNotesPreparation}
                        disabled={isPreparationRunning}
                        className="group flex min-h-32 w-full items-center justify-between gap-4 rounded-2xl border border-[#D9D2FF] bg-[linear-gradient(115deg,#FFFFFF,#F8F6FF)] px-5 py-4 text-left shadow-[0_6px_18px_rgba(81,69,181,0.06)] transition duration-200 hover:-translate-y-0.5 hover:border-[#AFA4F5] hover:shadow-[0_12px_26px_rgba(81,69,181,0.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6557D9] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:shadow-[0_6px_18px_rgba(81,69,181,0.06)]"
                      >
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[linear-gradient(145deg,#685BE4,#8B7CF6)] text-white shadow-[0_7px_16px_rgba(101,87,217,0.28)] transition-transform duration-200 group-hover:scale-105">
                          <FilePenLine size={21} strokeWidth={2.1} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-bold text-[#34305F]">Start note</span>
                          <span className="mt-1 block text-xs leading-5 text-[#788097]">Open notes and start the 1-minute timer</span>
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#E5E1FF] bg-white/80 px-3 py-1.5 text-[11px] font-bold text-[#6557D9] shadow-sm">
                          <Hourglass size={13} />
                          1 min
                        </span>
                      </button>
                    )}
                  </section>
                  {isPartTwo && recordingPanel}
                </aside>
              )}
            </div>
            <div className="pointer-events-none absolute -right-6 -top-8 h-28 w-28 rounded-full bg-[#EEF4FF] opacity-70 blur-sm" />
            <div className="pointer-events-none absolute -bottom-10 right-12 h-20 w-20 rounded-full bg-[#F4F1FF] opacity-70 blur-sm" />
          </section>

          {!isPartTwo && notesPanel}

          <div className={isPartTwo ? "order-3 md:hidden" : "hidden"}>
        <section className={`relative h-full overflow-hidden rounded-[20px] border border-[#DCE5F2] bg-white/90 ${isPartTwo ? "p-3" : "p-5"} shadow-[0_12px_35px_rgba(70,90,140,0.08)]`}>
          <div className="relative z-10">
          <div className="min-w-0">
            <div className="flex items-start gap-3">
              <Mic size={22} className="mt-0.5 text-[#3B6EDB]" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6557D9]">Record your answer</p>
              </div>
            </div>

            <div className={`relative flex min-h-[110px] flex-col items-center justify-center overflow-hidden rounded-[18px] border border-dashed border-[#B7C8F2] bg-[linear-gradient(135deg,#F7F9FF,#FBFAFF)] px-4 text-center ${isPartTwo ? "mt-3 py-2.5" : "mt-4 py-3"}`}>
              {!isRecording ? (isPartTwo && recordedUrl ? (
                <div className="w-full text-left">
                  <p className="mb-2 text-xs font-semibold text-[#5145B5]">Your previous answer</p>
                  <CustomAudioPlayer src={recordedUrl} label="Recorded answer" fallbackDuration={Math.max(recordedDuration, recordingSeconds, 1)} compact />
                  <button type="button" onClick={() => { setRecordedUrl(""); setRecordingSeconds(0); setRecordedDuration(0); recordingStartedAtRef.current = null; }} className="mt-2 inline-flex h-7 items-center gap-1.5 rounded-lg border border-[#D8DDF5] bg-white px-2.5 text-[10px] font-semibold text-[#5C5BB7] shadow-sm transition hover:border-[#BFC7F0] hover:bg-[#F5F5FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6557D9] focus-visible:ring-offset-1">
                    <RotateCcw size={13} /> Record again
                  </button>
                </div>
              ) : (
                <>
                  <span className={`flex items-center justify-center rounded-full bg-[linear-gradient(135deg,#EEF4FF,#F1EDFF)] text-[#6557D9] ${isPartTwo ? "h-9 w-9" : "h-[60px] w-[60px]"}`}>
                    <Mic size={isPartTwo ? 20 : 29} />
                  </span>
                  <p className={`${isPartTwo ? "mt-1.5" : "mt-4"} text-sm font-semibold text-[#263348]`}>{recordedUrl ? "Test submitted" : "Ready to speak"}</p>
                  {!recordedUrl && (
                    <>
                      <button type="button" onClick={startRecording} className={`inline-flex items-center gap-2 rounded-xl bg-[linear-gradient(135deg,#3B6EDB,#6557D9)] text-sm font-semibold text-white shadow-[0_10px_24px_rgba(76,92,210,0.25)] transition hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(76,92,210,0.32)] ${isPartTwo ? "mt-2 px-4 py-2" : "mt-4 px-6 py-3"}`}>
                        <Mic size={17} /> Start test
                      </button>
                      <p className={`${isPartTwo ? "mt-1" : "mt-3"} text-xs text-[#98A2B3]`}>{isPartTwo ? hasPreparationEnded ? "Click when you are ready to answer." : "Click the timer for preparation time, or start recording now." : "Click when you are ready to start speaking."}</p>
                    </>
                  )}
                </>
              )) : (
                <>
                  {isPartTwo && !hasPreparationEnded && !isRecording ? (
                    <div className={`w-full max-w-2xl rounded-2xl border border-[#E8DFAE] bg-[linear-gradient(135deg,#FFFEF8,#FFF9E9)] text-left shadow-[0_8px_24px_rgba(138,106,24,0.08)] ${isPartTwo ? "px-4 py-3" : "px-5 py-5"}`}>
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <p className="inline-flex items-center gap-2 text-sm font-bold text-[#6E5B2A]">
                            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#D8A735]" />
                            Preparation time
                          </p>
                          <p className="mt-1.5 text-sm text-[#8A7850]">Use this time to organize your ideas.</p>
                        </div>
                        <div className={`relative flex shrink-0 items-center justify-center ${isPartTwo ? "h-14 w-14" : "h-[72px] w-[72px]"}`}>
                          <svg className="absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
                            <circle cx="40" cy="40" r="34" fill="none" stroke="#F1E6C3" strokeWidth="5" />
                            <circle
                              cx="40"
                              cy="40"
                              r="34"
                              fill="none"
                              stroke="#D8A735"
                              strokeLinecap="round"
                              strokeWidth="5"
                              strokeDasharray={2 * Math.PI * 34}
                              strokeDashoffset={(1 - preparationProgress) * 2 * Math.PI * 34}
                              className="transition-[stroke-dashoffset] duration-700 ease-linear"
                            />
                          </svg>
                          <span className="text-sm font-bold tabular-nums text-[#8A6A18]">{formatTime(preparationSecondsLeft)}</span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="w-full max-w-2xl text-left">
                      <div className="flex items-center justify-between gap-3">
                        <p className="inline-flex items-center gap-2 text-sm font-semibold text-[#263348]">
                          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
                          Recording your answer
                        </p>
                        <p className="text-sm font-bold tabular-nums text-[#B42318]">
                          {formatTime(recordingSeconds)} <span className="font-medium text-[#98A2B3]">/ {formatTime(answerRecordingLimit)}</span>
                        </p>
                      </div>
                      <div className="mt-3 h-3 w-full overflow-hidden rounded-full border border-[#F2C7C3] bg-white shadow-inner" role="progressbar" aria-label="Recording progress" aria-valuemin={0} aria-valuemax={answerRecordingLimit} aria-valuenow={recordingSeconds}>
                        <div
                          className="h-full rounded-full bg-[linear-gradient(90deg,#EF7771,#C83F48)] transition-[width] duration-1000 ease-linear"
                          style={{ width: `${Math.min((recordingSeconds / answerRecordingLimit) * 100, 100)}%` }}
                        />
                      </div>
                    </div>
                  )}
                  {(!isPartTwo || hasPreparationEnded || isRecording) && (
                    <button
                      type="button"
                      onClick={stopRecording}
                      className={`inline-flex items-center gap-2 rounded-xl bg-[#6557D9] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:-translate-y-0.5 ${isPartTwo ? "mt-3" : "mt-5"}`}
                    >
                      <Square size={15} /> Stop recording
                    </button>
                  )}
                </>
              )}
              <div className="pointer-events-none absolute -bottom-10 -right-3 opacity-10"><Mic size={130} className="text-[#6557D9]" /></div>
            </div>
          </div>
          {recordingError && <p className="mt-3 text-sm text-red-600">{recordingError}</p>}
          </div>
          {!isPartTwo && recordedUrl && (
            <div className="mt-5 space-y-3">
              <p className="text-sm font-semibold text-[#263348]">Your recorded answer</p>
              <CustomAudioPlayer src={recordedUrl} label="Recorded answer" fallbackDuration={Math.max(recordedDuration, recordingSeconds, 1)} />
              <button type="button" onClick={() => { setRecordedUrl(""); setRecordingSeconds(0); setRecordedDuration(0); recordingStartedAtRef.current = null; }} className="inline-flex items-center gap-1.5 rounded-md border border-[#BFD0EA] px-2.5 py-1 text-[11px] font-medium text-[#3B6EDB] hover:bg-[#F0F5FF]">
                <RotateCcw size={13} /> Record again
              </button>
            </div>
          )}
        </section>
        </div>
        </div>

        {showsSampleAnswer && sampleAnswer && (
          <section className="mx-auto w-full max-w-[1400px] rounded-[20px] border border-[#D9D2FF] bg-[linear-gradient(135deg,#FFFDFE,#F9F5FF)] p-6 shadow-[0_10px_28px_rgba(81,69,181,0.08)]">
            <h2 className="mb-4 flex items-center gap-2 border-b border-[#E9E5FF] pb-3 text-sm font-bold uppercase tracking-[0.14em] text-[#5145B5]">
              <Lightbulb size={17} /> Sample Answer
            </h2>
            <div
              className="tinymce-content max-w-none text-[#263348] [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-6"
              dangerouslySetInnerHTML={{ __html: sanitizeContent(sampleAnswer) }}
            />
          </section>
        )}

        {/* <div className="flex items-center gap-2 rounded-xl border border-[#D9E2F0] bg-white/70 px-4 py-3 text-xs text-[#667085]">
          <Lightbulb size={15} className="shrink-0 text-[#6557D9]" />
          <span><strong className="font-semibold text-[#3B6EDB]">Tip:</strong> You can record only once. Make sure you're ready before starting.</span>
        </div> */}
      </div>
    </div>
  );
};

export default SpeakingTestPage;
