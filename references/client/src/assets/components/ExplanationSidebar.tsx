import React from "react";
import { cn } from "../lib/utils";
import { sanitizeContent } from "../lib/utils";

interface ExplanationSidebarProps {
  content: string;
  onClose?: () => void;
  className?: string;
}

const ExplanationSidebar: React.FC<ExplanationSidebarProps> = ({ content, onClose, className }) => (
  <aside className={cn("notes-panel explanation-sidebar", className)}>
    <div className="notes-panel__header">
      <div className="notes-panel__header-title">Explanation</div>
      {onClose && (
        <button type="button" className="notes-panel__close" onClick={onClose} aria-label="Close explanation">
          ×
        </button>
      )}
    </div>
    <div className="notes-panel__body explanation-sidebar__body">
      <div
        className="tinymce-content explanation-sidebar__content"
        dangerouslySetInnerHTML={{ __html: sanitizeContent(content) }}
      />
    </div>
  </aside>
);

export default ExplanationSidebar;
