import React, { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent } from "@/assets/ui/dialog";
import { Button } from "@/assets/ui/button";
import { MdHeadphones, MdTimer, MdQuiz } from "react-icons/md";
import { FaPencilAlt } from "react-icons/fa";
import { FaTimes } from "react-icons/fa";
import "../css/PreTestDialog.css";

interface PreTestDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (customTime?: number) => void;
  testTitle: string;
  section: string;
  part?: number;
  testId?: number;
  time: number;
  questionCount?: number;
  allowCustomTime?: boolean;
}

function getQuestionCount(section: string, part: number): number {
  if (section === "Listening") return 10;
  if (section === "Reading") return part === 3 ? 14 : 13;
  return 0;
}

const PreTestDialog: React.FC<PreTestDialogProps> = ({
  open,
  onClose,
  onConfirm,
  section,
  part,
  time,
  questionCount: propQuestionCount,
  allowCustomTime = false,
}) => {
  const isListening = section === "Listening";
  const questionCount =
    propQuestionCount ?? (part ? getQuestionCount(section, part) : 40);

  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [customTime, setCustomTime] = useState<number | "">(time || "");
  const [isCustomTimeOpen, setIsCustomTimeOpen] = useState(false);

  useEffect(() => {
    setCustomTime(time || "");
  }, [time]);

  useEffect(() => {
    if (open) setIsCustomTimeOpen(false);
  }, [open]);

  const toggleAudio = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setIsPlaying(false);
    } else {
      audioRef.current.play().catch(() => {});
      setIsPlaying(true);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent
        overlayClassName="practice-pretest-overlay"
        className="practice-pretest-modal !bg-transparent !shadow-none !border-0 !p-0 [&>button]:hidden"
      >
        <div className="practice-pretest-shell">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="practice-pretest-close"
          >
            <FaTimes size={14} className="practice-pretest-close-icon" />
          </button>
          {/* Header */}
          <div className="practice-pretest-header">
            <div className="space-y-2">
              <div className="practice-pretest-badge">
                Preview
              </div>
              <div className="flex items-baseline gap-2">
                <h1 className="practice-pretest-title">
                  IELTS {section}
                </h1>
              </div>
              <div className="practice-pretest-divider" />
            </div>
          </div>

          {/* Quick Info */}
          <div className="practice-pretest-stats grid-cols-1">
            <div className="practice-pretest-stat">
              <MdQuiz className="practice-pretest-stat-icon practice-pretest-stat-icon-green" />
              <span className="practice-pretest-stat-text">
                <strong>{questionCount}</strong> questions
              </span>
            </div>
          </div>

          {allowCustomTime && (section === "Reading" || section === "Listening") && (
            <div className="practice-pretest-custom-time">
              <div className="practice-pretest-custom-time-inner">
                <div className="flex items-center gap-2">
                  <MdTimer className="practice-pretest-stat-icon practice-pretest-stat-icon-blue" />
                  <p className="practice-pretest-section-subtext">
                    Timing: <strong>{customTime || time} minutes</strong>
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Customize test duration"
                  aria-expanded={isCustomTimeOpen}
                  onClick={() => setIsCustomTimeOpen((value) => !value)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition hover:bg-white hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  <FaPencilAlt aria-hidden="true" size={12} />
                </button>
              </div>
              {isCustomTimeOpen && (
                <div className="mt-2 flex items-center justify-end gap-2 border-t border-slate-200/80 pt-2">
                  <span className="text-xs text-slate-500">Custom minutes</span>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={customTime}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === "") {
                        setCustomTime("");
                        return;
                      }
                      const num = Number(val);
                      if (!isNaN(num)) setCustomTime(num);
                    }}
                    className="practice-pretest-time-input"
                  />
                </div>
              )}
            </div>
          )}

          {/* Instructions + Info */}
          <div className="practice-pretest-panels">
            <div className="practice-pretest-panel">
              <p className="practice-pretest-section-label mb-2">
                Instructions
              </p>
              <ul className="practice-pretest-list">
                <li>Answer all the questions.</li>
                <li>You can change answers anytime.</li>
              </ul>
            </div>

            <div className="practice-pretest-panel">
              <p className="practice-pretest-section-label mb-2">
                Information
              </p>
              <ul className="practice-pretest-list">
                {isListening && (
                  <>
                    <li>You will hear the recording once.</li>
                    <li>Time to read the questions is provided.</li>
                  </>
                )}
                {section === "Reading" && (
                  <li>Read the passage carefully before answering.</li>
                )}
              </ul>
            </div>
          </div>

          {/* Audio Test */}
          {isListening && (
            <div className="practice-pretest-audio-box">
              <div className="flex items-center gap-2 mb-1">
                <MdHeadphones className="practice-pretest-audio-icon" />
                <p className="practice-pretest-audio-title">
                  Test your audio
                </p>
              </div>

              <p className="practice-pretest-audio-help">
                Make sure you can hear clearly.
              </p>

              <Button
                variant="outline"
                onClick={toggleAudio}
                className="practice-pretest-audio-btn"
              >
                {isPlaying ? "Stop audio" : "Play audio"}
              </Button>

              <audio
                ref={audioRef}
                src="https://huy-nguyen-ielts.com/audios/part1/56%20S1%20-%20Bakewell%20Travel%20Customer%20Booking%20Request%20Form.mp3"
                onEnded={() => setIsPlaying(false)}
                className="hidden"
              />
            </div>
          )}

          {/* Footer */}
          <p className="practice-pretest-note">
            Do not click <strong>Start test</strong> until you are told to do so.
          </p>

          {/* Actions */}
          <div className="practice-pretest-actions">
            <Button variant="outline" onClick={onClose} className="practice-pretest-action-btn practice-pretest-action-btn-danger">
              Cancel
            </Button>
            <Button
              onClick={() => {
                const parsed = Number(customTime);
                onConfirm(allowCustomTime && !isNaN(parsed) && parsed > 0 ? parsed : undefined);
              }}
              className="practice-pretest-action-btn practice-pretest-action-btn-success"
            >
              Start test
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default PreTestDialog;
