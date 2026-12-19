import React from "react";
import { FaHeadphones } from "react-icons/fa";
import { cn } from "../lib/utils";
import AudioScriptPlayer, { ScriptSegment } from "./AudioScriptPlayer";

interface ReplaySidebarProps {
  audioUrl?: string;
  script: ScriptSegment[];
  currentTime?: number;
  onSeek?: (time: number) => void;
  onClose: () => void;
  className?: string;
}

const ReplaySidebar: React.FC<ReplaySidebarProps> = ({ audioUrl, script, currentTime, onSeek, onClose, className }) => (
  <aside className={cn("notes-panel replay-sidebar", className)}>
    <div className="notes-panel__header">
      <div className="notes-panel__header-title">
        <span className="replay-sidebar__header-icon" aria-hidden="true">
          <FaHeadphones />
        </span>
        <span>Replay sentence</span>
      </div>
      <button type="button" className="notes-panel__close" onClick={onClose} aria-label="Close replay">
        ×
      </button>
    </div>
    <div className="notes-panel__body replay-sidebar__body">
      {audioUrl ? (
        <AudioScriptPlayer
          audioUrl={audioUrl}
          script={script}
          className="replay-sidebar__player"
          height="100%"
          showAudio={false}
          currentTime={currentTime}
          onSeek={onSeek}
        />
      ) : (
        <div className="replay-sidebar__empty">No transcript available.</div>
      )}
    </div>
  </aside>
);

export default ReplaySidebar;
