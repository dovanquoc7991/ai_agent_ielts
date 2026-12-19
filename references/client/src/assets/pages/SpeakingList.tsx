import React, { useState, useMemo, useEffect, useRef } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/assets/ui/select";
import { usePartListByType } from "@/assets/hooks/use-user";
import SpeakingCardGrid from "../components/SpeakingCardGrid";
import "../css/SpeakingPreview.css";
import AudioPlayer from "../components/AudioPlayer";
import useSpeechRecognition from "../hooks/use-speech-recognition";
import { FaMicrophone, FaStopCircle, FaTrash, FaLanguage, FaSpinner, FaPlay, FaPause, FaStepForward, FaStepBackward, FaVolumeUp, FaVolumeMute, FaExpand } from "react-icons/fa";
import { Button } from "../ui/button";
import { sanitizeContent } from "../lib/utils";
import { navigate } from "wouter/use-browser-location";

const isMp4Media = (url: string) => /\.mp4(\?|$)/i.test(url);

const extractScriptLines = (html: string) => {
  if (!html) return [];

  if (typeof window === "undefined") {
    return [];
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");
  const rawText = doc.body.textContent || "";

  return rawText
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
};

const formatTime = (seconds: number) => {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
};

const partOptions = [
  { value: 1, label: "Part 1" },
  { value: 2, label: "Part 2" },
  { value: 3, label: "Part 3" },
];

const sortOptions = [
  { value: "az", label: "A → Z" },
  { value: "za", label: "Z → A" },
  { value: "newest", label: "Newest First" },
  { value: "oldest", label: "Oldest First" },
];

export default function SpeakingList() {
  const [selectedPart, setSelectedPart] = useState<number>(() => {
    const partFromUrl = Number(new URLSearchParams(window.location.search).get("part"));
    return partOptions.some((option) => option.value === partFromUrl) ? partFromUrl : 1;
  });
  const [search, setSearch] = useState("");
  const [sortType, setSortType] = useState<string>("az");
  const [mediaCurrentTime, setMediaCurrentTime] = useState(0);
  const [mediaDuration, setMediaDuration] = useState(0);
  const [isMediaPlaying, setIsMediaPlaying] = useState(false);
  const [videoVolume, setVideoVolume] = useState(1);
  const [videoPlaybackRate, setVideoPlaybackRate] = useState(1);
  const [isVideoMuted, setIsVideoMuted] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [audioVolume, setAudioVolume] = useState(1);
  const [audioPlaybackRate, setAudioPlaybackRate] = useState(1);
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const { data: wPartList, isLoading } = usePartListByType("Speaking");

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    searchParams.set("part", String(selectedPart));
    navigate(`/practice/speaking?${searchParams.toString()}`, { replace: true });
  }, [selectedPart]);

  // Filter by part
  const filteredByPart = useMemo(() => {
    if (!wPartList) return [];
    return wPartList.sections.filter(
      (item: any) => item.part_number === selectedPart
    );
  }, [wPartList, selectedPart]);

  // Filter by search
  const filteredItems = useMemo(() => {
    return filteredByPart.filter((item: any) =>
      item.title?.toLowerCase().includes(search.toLowerCase())
    );
  }, [filteredByPart, search]);

  // Sort
  const sortedItems = useMemo(() => {
    let arr = [...filteredItems];

    if (sortType === "az") {
      arr.sort((a, b) =>
        a.title.localeCompare(b.title, undefined, {
          numeric: true,
          sensitivity: "base",
        })
      );
    } else if (sortType === "za") {
      arr.sort((a, b) =>
        b.title.localeCompare(a.title, undefined, {
          numeric: true,
          sensitivity: "base",
        })
      );
    } else if (sortType === "newest") {
      arr.sort(
        (a, b) =>
          new Date(b.created_at).getTime() -
          new Date(a.created_at).getTime()
      );
    } else if (sortType === "oldest") {
      arr.sort(
        (a, b) =>
          new Date(a.created_at).getTime() -
          new Date(b.created_at).getTime()
      );
    }

    return arr;
  }, [filteredItems, sortType]);

  useEffect(() => {
    setMediaCurrentTime(0);
    setMediaDuration(0);
    setIsMediaPlaying(false);
    setVideoVolume(1);
    setVideoPlaybackRate(1);
    setIsVideoMuted(false);
    setAudioCurrentTime(0);
    setAudioDuration(0);
    setIsAudioPlaying(false);
    setAudioVolume(1);
    setAudioPlaybackRate(1);
    setIsAudioMuted(false);
  }, [selectedPart, search, sortType]);

  useEffect(() => {
    if (!videoRef.current) return;
    videoRef.current.volume = videoVolume;
    videoRef.current.muted = isVideoMuted || videoVolume === 0;
  }, [videoVolume, isVideoMuted]);

  useEffect(() => {
    if (!videoRef.current) return;
    videoRef.current.playbackRate = videoPlaybackRate;
  }, [videoPlaybackRate]);

  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.volume = audioVolume;
    audioRef.current.muted = isAudioMuted || audioVolume === 0;
  }, [audioVolume, isAudioMuted]);

  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.playbackRate = audioPlaybackRate;
  }, [audioPlaybackRate]);

  const filterNode = useMemo(
    () => (
      <div>
        <label className="practice-list-filter-label block text-sm font-medium text-gray-700 mb-1">
          Part
        </label>
        <Select
          value={selectedPart.toString()}
          onValueChange={(value) => setSelectedPart(Number(value))}
        >
          <SelectTrigger className="practice-list-filter-trigger w-full">
            <SelectValue placeholder="Select part" />
          </SelectTrigger>
          <SelectContent>
            {partOptions.map((opt) => (
              <SelectItem key={opt.value} value={opt.value.toString()}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    ),
    [selectedPart]
  );


  const handleVideoSeek = (nextTime: number) => {
    if (!videoRef.current) return;
    const clampedTime = Math.max(0, Math.min(nextTime, mediaDuration || nextTime));
    videoRef.current.currentTime = clampedTime;
    setMediaCurrentTime(clampedTime);
  };

  const handleVideoTogglePlay = () => {
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      videoRef.current.play().catch(() => {});
    } else {
      videoRef.current.pause();
    }
  };

  const handleVideoSkip = (delta: number) => {
    handleVideoSeek((videoRef.current?.currentTime || 0) + delta);
  };

  const handleToggleMute = () => {
    if (!videoRef.current) return;
    const nextMuted = !isVideoMuted;
    videoRef.current.muted = nextMuted;
    setIsVideoMuted(nextMuted);
  };

  const handleVideoFullscreen = async () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
      return;
    }
    await video.requestFullscreen?.().catch(() => {});
  };

  const handleAudioSeek = (nextTime: number) => {
    if (!audioRef.current) return;
    const clampedTime = Math.max(0, Math.min(nextTime, audioDuration || nextTime));
    audioRef.current.currentTime = clampedTime;
    setAudioCurrentTime(clampedTime);
  };

  const handleAudioTogglePlay = () => {
    if (!audioRef.current) return;
    if (audioRef.current.paused) {
      audioRef.current.play().catch(() => {});
    } else {
      audioRef.current.pause();
    }
  };

  const handleAudioSkip = (delta: number) => {
    handleAudioSeek((audioRef.current?.currentTime || 0) + delta);
  };

  const handleToggleAudioMute = () => {
    if (!audioRef.current) return;
    const nextMuted = !isAudioMuted;
    audioRef.current.muted = nextMuted;
    setIsAudioMuted(nextMuted);
  };

  // Component con để quản lý state ghi âm riêng cho từng item
  const SpeakingPracticeSection = () => {
    const { isListening, transcript, startListening, stopListening, hasRecognitionSupport, error } = useSpeechRecognition();
    const [finalTranscript, setFinalTranscript] = useState("");
    const [translation, setTranslation] = useState("");
    const [isTranslating, setIsTranslating] = useState(false);

    useEffect(() => { setFinalTranscript(transcript) }, [transcript]);

    useEffect(() => {
      const timer = setTimeout(async () => {
        if (!finalTranscript.trim()) {
          setTranslation("");
          return;
        }

        setIsTranslating(true);
        try {
          const response = await fetch(
            `https://api.mymemory.translated.net/get?q=${encodeURIComponent(finalTranscript)}&langpair=en|vi`
          );
          const data = await response.json();
          const translatedText = data.responseData.translatedText;
          setTranslation(translatedText);
        } catch (error) {
          console.error("Translation error:", error);
          setTranslation("Error translating text.");
        } finally {
          setIsTranslating(false);
        }
      }, 1000); // Tự động dịch sau 1 giây khi ngừng nhập/nói

      return () => clearTimeout(timer);
    }, [finalTranscript]);

    return (
      <div className="mt-8 p-4 bg-white rounded-lg border border-gray-200 shadow-sm">
        <h3 className="text-md font-semibold text-gray-800 mb-3">🎙️ Your Turn to Speak</h3>
        {!hasRecognitionSupport ? (
          <p className="text-sm text-red-600">Trình duyệt của bạn không hỗ trợ tính năng ghi âm.</p>
        ) : (
          <>
            <div className="flex items-center gap-4 mb-4">
              {!isListening ? (
                <Button onClick={startListening} disabled={isListening}>
                  <FaMicrophone className="mr-2" /> Thu âm câu trả lời
                </Button>
              ) : (
                <Button onClick={stopListening} disabled={!isListening} variant="destructive">
                  <FaStopCircle className="mr-2" /> Stop Recording
                </Button>
              )}
              {finalTranscript && !isListening && (
                <Button variant="ghost" size="sm" onClick={() => { setFinalTranscript(""); setTranslation(""); }}>
                  <FaTrash className="mr-2" /> Clear
                </Button>
              )}
            </div>
            {isListening && <p className="text-sm text-blue-600 animate-pulse">Recording in progress...</p>}
            {error && <p className="text-sm text-red-600 mt-2">{error}</p>}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">English (Transcript)</label>
                <textarea
                  className="w-full p-3 border border-gray-300 rounded-md min-h-[150px] bg-gray-50 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition resize-none"
                  value={finalTranscript}
                  onChange={(e) => setFinalTranscript(e.target.value)}
                  placeholder="Your transcribed speech will appear here..."
                  readOnly={isListening}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700 flex items-center gap-2">
                  Vietnamese (Translation)
                  {isTranslating && <FaSpinner className="animate-spin text-blue-500" />}
                </label>
                <textarea
                  className="w-full p-3 border border-gray-300 rounded-md min-h-[150px] bg-green-50 focus:ring-2 focus:ring-green-500 focus:border-green-500 transition resize-none"
                  value={translation}
                  readOnly
                  placeholder="Translation will appear here..."
                />
              </div>
            </div>
          </>
        )}
      </div>
    );
  };

  const renderContent = (selectedItem: any) => (
    <>
      <div className="mb-6">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-xl font-bold text-gray-900">
            {selectedItem.title}
          </h2>
        </div>
        <p className="text-sm text-gray-500">
          Added on {new Date(selectedItem.created_at).toLocaleDateString()}
        </p>
      </div>

      {/* Audio Player Section */}
      <div className="mb-6">
        {selectedItem.audio_url ? (
          <div className="rounded-2xl border border-slate-200 bg-white/90 p-4 shadow-sm">
            {isMp4Media(selectedItem.audio_url) ? (
              <div className="rounded-3xl border border-slate-200 bg-[radial-gradient(circle_at_top_left,_rgba(59,130,246,0.10),_transparent_34%),linear-gradient(180deg,_#ffffff,_#f8fafc)] p-3 shadow-sm">
                <div className="mx-auto flex w-full max-w-[760px] flex-col items-center">
                  <div className="w-full max-w-[680px]">
                    <div className="mb-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                      <span>Video preview</span>
                      <span className="rounded-full bg-slate-900 px-2 py-1 text-[9px] text-white shadow-sm">
                        MP4
                      </span>
                    </div>
                    <div className="overflow-hidden rounded-[22px] bg-slate-950 shadow-[0_14px_36px_rgba(15,23,42,0.20)] ring-1 ring-black/10">
                      <div className="aspect-[9/16] max-h-[48vh] w-full lg:max-h-[52vh]">
                        <video
                          key={`${selectedItem.id}-${selectedItem.audio_url}`}
                          ref={videoRef}
                          playsInline
                          preload="metadata"
                          className="h-full w-full object-contain"
                          style={{ backgroundColor: "#050816" }}
                          onLoadedMetadata={(e) => {
                            const nextDuration = e.currentTarget.duration || 0;
                            setMediaDuration(nextDuration);
                            e.currentTarget.volume = videoVolume;
                            e.currentTarget.muted = isVideoMuted || videoVolume === 0;
                            e.currentTarget.playbackRate = videoPlaybackRate;
                          }}
                          onTimeUpdate={(e) => {
                            setMediaCurrentTime(e.currentTarget.currentTime || 0);
                            setIsMediaPlaying(!e.currentTarget.paused);
                          }}
                          onPlay={() => setIsMediaPlaying(true)}
                          onPause={() => setIsMediaPlaying(false)}
                        >
                          <source src={selectedItem.audio_url} type="video/mp4" />
                          Your browser does not support the video element.
                        </video>
                      </div>
                    </div>

                    <div className="mt-2 rounded-2xl border border-slate-200 bg-slate-50/90 p-2.5 shadow-sm">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleVideoTogglePlay}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-slate-900 text-white transition hover:bg-slate-700"
                          aria-label={isMediaPlaying ? "Pause video" : "Play video"}
                        >
                          {isMediaPlaying ? <FaPause /> : <FaPlay className="ml-0.5" />}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleVideoSkip(-10)}
                          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                        >
                          <FaStepBackward />
                          <span>10s</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleVideoSkip(10)}
                          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                        >
                          <span>10s</span>
                          <FaStepForward />
                        </button>

                        <div className="ml-auto flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleToggleMute}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100"
                            aria-label={isVideoMuted ? "Unmute video" : "Mute video"}
                          >
                            {isVideoMuted || videoVolume === 0 ? <FaVolumeMute /> : <FaVolumeUp />}
                          </button>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.01}
                            value={videoVolume}
                            onChange={(e) => {
                              const nextVolume = Number(e.target.value);
                              setVideoVolume(nextVolume);
                              setIsVideoMuted(nextVolume === 0);
                            }}
                            className="w-20 accent-slate-900"
                            aria-label="Video volume"
                          />

                          <select
                            value={videoPlaybackRate}
                            onChange={(e) => setVideoPlaybackRate(Number(e.target.value))}
                            className="h-9 rounded-full border border-slate-200 bg-white px-2.5 text-xs text-slate-700 outline-none"
                            aria-label="Playback speed"
                          >
                            <option value={0.5}>0.5x</option>
                            <option value={0.75}>0.75x</option>
                            <option value={1}>1x</option>
                            <option value={1.25}>1.25x</option>
                            <option value={1.5}>1.5x</option>
                            <option value={2}>2x</option>
                          </select>

                          <button
                            type="button"
                            onClick={handleVideoFullscreen}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100"
                            aria-label="Fullscreen"
                          >
                            <FaExpand />
                          </button>
                        </div>
                      </div>

                      <div className="mt-2 flex items-center gap-2">
                        <span className="min-w-[38px] text-xs font-medium text-slate-500">
                          {formatTime(mediaCurrentTime)}
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={mediaDuration || 0}
                          value={mediaCurrentTime}
                          onChange={(e) => handleVideoSeek(Number(e.target.value))}
                          className="w-full accent-slate-900"
                          aria-label="Seek video"
                        />
                        <span className="min-w-[38px] text-right text-xs font-medium text-slate-500">
                          {formatTime(mediaDuration)}
                        </span>
                      </div>
                    </div>
                  </div>

                </div>
              </div>
            ) : (
              <div className="speaking-audio-panel">
                <h3 className="speaking-audio-title">Listen to the Audio</h3>

                <AudioPlayer
                  key={`${selectedItem.id}-${selectedItem.audio_url}`}
                  audioSrc={selectedItem.audio_url}
                  autoPlay={false}
                  onTimeUpdate={setAudioCurrentTime}
                />
              </div>
            )}
          </div>
        ) : null}
      </div>



      {/* Exam Content Section */}
      <div className="max-w-none mb-8 p-10 bg-gray-50 rounded-lg border border-gray-200 tinymce-content">
        <div
          dangerouslySetInnerHTML={{
            __html: sanitizeContent(selectedItem.examContent) || "No content available",
          }}
        />
      </div>

      {/* Thêm phần thực hành ghi âm */}
      <SpeakingPracticeSection />
    </>
  );

  // Tất cả các part dùng chung giao diện card toàn màn hình (không còn panel preview).
  return (
    <SpeakingCardGrid
      title="Speaking Tests"
      subtitle="Choose a test to practice"
      items={sortedItems}
      isLoading={isLoading}
      search={search}
      onSearchChange={setSearch}
      sortType={sortType}
      onSortChange={setSortType}
      sortOptions={sortOptions}
      selectedPart={selectedPart}
      onPartChange={setSelectedPart}
      partOptions={partOptions}
      onStart={(item) => navigate(`/practice/Speaking/${selectedPart}/${item.id}`)}
    />
  );
}
