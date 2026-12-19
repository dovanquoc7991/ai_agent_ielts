import { Check, LoaderCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@components/ui/dialog";

interface AiProgressDialogProps {
  open: boolean;
  title: string;
  description: string;
  steps: string[];
  activeStep: number;
}

export default function AiProgressDialog({
  open,
  title,
  description,
  steps,
  activeStep,
}: AiProgressDialogProps) {
  return (
    <Dialog open={open} onOpenChange={() => undefined}>
      <DialogContent
        className="max-w-md [&>button:last-child]:hidden"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <div className="space-y-5">
          <div className="flex items-start gap-3 pr-4">
            <div className="rounded-xl bg-violet-100 p-2 text-violet-700">
              <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <DialogTitle className="text-lg">{title}</DialogTitle>
              <DialogDescription>{description}</DialogDescription>
            </div>
          </div>

          <ol className="space-y-3" aria-live="polite">
            {steps.map((step, index) => {
              const isComplete = index < activeStep;
              const isActive = index === activeStep;
              return (
                <li
                  key={step}
                  className={`flex items-center gap-3 text-sm ${
                    isActive ? "font-medium text-slate-900" : isComplete ? "text-emerald-700" : "text-slate-400"
                  }`}
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                    {isComplete ? (
                      <Check className="h-4 w-4" aria-label="Hoàn tất" />
                    ) : isActive ? (
                      <LoaderCircle className="h-4 w-4 animate-spin" aria-label="Đang xử lý" />
                    ) : (
                      <span className="h-2 w-2 rounded-full bg-current" aria-hidden="true" />
                    )}
                  </span>
                  <span>{step}</span>
                </li>
              );
            })}
          </ol>
          <p className="text-xs text-slate-500">
            Quá trình này có thể mất một chút thời gian. Vui lòng giữ cửa sổ này mở.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
