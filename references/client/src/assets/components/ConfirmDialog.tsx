import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { FaExclamationTriangle } from "react-icons/fa";
import "../css/ConfirmDialog.css";

interface ConfirmDialogProps {
  open: boolean;
  title?: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  message,
  confirmText,
  cancelText,
  onConfirm,
  onCancel,
}) => {
  const [isMounted, setIsMounted] = useState(open);
  const [isClosing, setIsClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setIsMounted(true);
      setIsClosing(false);
      return;
    }

    if (isMounted) {
      setIsClosing(true);
      const timeoutId = window.setTimeout(() => {
        setIsMounted(false);
        setIsClosing(false);
      }, 260);

      return () => window.clearTimeout(timeoutId);
    }

    return undefined;
  }, [open, isMounted]);

  if (!isMounted) return null;

  const fallbackTitle = "Are you ready to submit your test?";
  const fallbackMessage =
    "Once you submit, you will not be able to make any further changes. Please review your answers carefully before proceeding. If you are ready, click Submit to complete your test.";

  // Render on <body>: an ancestor with overflow:hidden / backdrop-filter / transform would otherwise
  // trap and clip this position:fixed overlay (e.g. inside the practice list cards).
  return createPortal(
    <div
      className={`confirm-dialog-backdrop ${isClosing ? "is-closing" : "is-opening"}`}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className={`confirm-dialog ${isClosing ? "is-closing" : "is-opening"}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-message"
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="confirm-dialog-accent" />

        <button
          type="button"
          className="confirm-dialog-close"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
          }}
          onClick={onCancel}
          aria-label="Close dialog"
        >
          x
        </button>

        <div className="confirm-dialog-header">
          <div className="confirm-dialog-icon" aria-hidden="true">
            <FaExclamationTriangle />
          </div>
          <div className="confirm-dialog-heading">
            <div className="confirm-dialog-kicker">Please confirm</div>
            <div id="confirm-dialog-title" className="confirm-dialog-title">
              {title ?? fallbackTitle}
            </div>
          </div>
        </div>

        <div id="confirm-dialog-message" className="confirm-dialog-message">
          {message || fallbackMessage}
        </div>

        <div className="confirm-dialog-actions">
          <button className="confirm-btn cancel" onClick={onCancel}>
            {cancelText ?? "Check again"}
          </button>
          <button className="confirm-btn submit" onClick={onConfirm}>
            {confirmText ?? "Submit now"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ConfirmDialog;
