import { useEffect, useState } from "react";
import { ChevronDown, CheckCircle2, Clock3, Pencil, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/assets/ui/dialog";

export type FullTestType = "reading" | "listening";

interface FullTestStartDialogProps {
  open: boolean;
  testType: FullTestType;
  testName: string;
  duration: number;
  status: string;
  testInfoLabel: string;
  onStart: (duration: number) => void;
  onClose: () => void;
  allowCustomTime?: boolean;
}

const FullTestStartDialog = ({
  open,
  testType,
  testName,
  duration,
  status,
  testInfoLabel,
  onStart,
  onClose,
  allowCustomTime = true,
}: FullTestStartDialogProps) => {
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const [isCustomTimeOpen, setIsCustomTimeOpen] = useState(false);
  const [selectedDuration, setSelectedDuration] = useState(duration);
  const sectionName = testType === "reading" ? "Reading" : "Listening";

  useEffect(() => {
    setSelectedDuration(duration);
  }, [duration]);

  useEffect(() => {
    if (open) setIsCustomTimeOpen(false);
  }, [open]);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent
        className="w-[calc(100vw-2rem)] max-w-[620px] gap-0 rounded-xl border-slate-200 bg-white p-0 shadow-[0_24px_70px_rgba(15,23,42,0.2)] sm:rounded-xl [&>button]:hidden"
        overlayClassName="bg-slate-950/45 backdrop-blur-[2px]"
      >
        <div className="relative p-6 sm:p-8">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close start test dialog"
            className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
          <DialogTitle className="pr-8 text-[25px] font-bold leading-tight tracking-[-0.03em] text-slate-900 sm:text-[29px]">
            {testName}
          </DialogTitle>
          <DialogDescription className="sr-only">
            Confirmation to start the full IELTS {sectionName.toLowerCase()} test.
          </DialogDescription>

          <div className="mt-5 space-y-2 text-[15px]">
            <p className="font-semibold text-red-700">{status}</p>
            <p className="flex items-center gap-2 text-slate-700">
              <Clock3 aria-hidden="true" className="h-4 w-4 text-slate-500" />
              <span><span className="font-medium">Timing:</span> {selectedDuration} minutes</span>
              {allowCustomTime ? (
                <button
                  type="button"
                  aria-label="Customize test duration"
                  aria-expanded={isCustomTimeOpen}
                  onClick={() => setIsCustomTimeOpen((value) => !value)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                >
                  <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </p>
          </div>

          {allowCustomTime && isCustomTimeOpen ? (
            <label className="mt-4 flex items-center justify-between gap-4 rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
              <span className="font-medium">Set test time</span>
              <span className="flex items-center gap-2">
                <input
                  aria-label="Test duration in minutes"
                  type="number"
                  min={1}
                  max={180}
                  value={selectedDuration}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    if (Number.isFinite(value)) setSelectedDuration(Math.max(1, Math.min(180, value)));
                  }}
                  className="h-9 w-20 rounded-md border border-slate-300 bg-white px-2 text-center text-sm outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200"
                />
                <span className="text-slate-500">min</span>
              </span>
            </label>
          ) : null}

          <div className="mt-6 overflow-hidden rounded-md border border-slate-300">
            <button
              type="button"
              aria-expanded={isInfoOpen}
              aria-controls="full-test-information"
              onClick={() => setIsInfoOpen((value) => !value)}
              className="flex min-h-[58px] w-full items-center gap-3 px-4 py-3 text-left text-sm text-slate-800 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-inset"
            >
              <ChevronDown
                aria-hidden="true"
                className={`h-5 w-5 shrink-0 transition-transform ${isInfoOpen ? "rotate-180" : ""}`}
              />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-medium">Test information.</span>
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
                    Confirmed
                  </span>
                </span>
                <span className="mt-0.5 block truncate text-[13px] text-slate-600" title={testInfoLabel}>
                  {testInfoLabel}
                </span>
              </span>
            </button>

            <div id="full-test-information" hidden={!isInfoOpen} className="border-t border-slate-200 bg-slate-50 px-12 py-3 text-sm text-slate-600">
              This information has been confirmed and is ready to start.
            </div>
          </div>

          <button
            type="button"
            onClick={() => onStart(selectedDuration)}
            className="mt-6 inline-flex min-h-11 w-full items-center justify-center rounded-md bg-black px-5 py-3 text-center text-sm font-semibold text-white transition hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-2 sm:w-auto"
          >
            Start IELTS on Computer {sectionName}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default FullTestStartDialog;
