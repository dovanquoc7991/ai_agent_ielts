import React, { useEffect, useState } from "react";
import { FaBatteryThreeQuarters, FaSignOutAlt, FaWifi } from "react-icons/fa";

interface ExamSystemFooterProps {
  onExit?: () => void;
  leftAction?: React.ReactNode;
  rightAction?: React.ReactNode;
}

const formatClock = (date: Date) =>
  date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

const ExamSystemFooter: React.FC<ExamSystemFooterProps> = ({ onExit, leftAction, rightAction }) => {
  const [clock, setClock] = useState(() => formatClock(new Date()));

  useEffect(() => {
    const updateClock = () => setClock(formatClock(new Date()));
    updateClock();
    const timer = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const handleExit = () => {
    if (onExit) {
      onExit();
      return;
    }
    window.history.back();
  };

  return (
    <div className="exam-system-footer" role="contentinfo" aria-label="Exam system status">
      <div className="exam-system-footer__left">
        {leftAction}
      </div>
      <div className="exam-system-footer__right">
        <span className="exam-system-footer__clock">{clock}</span>
        <span className="exam-system-footer__status-icon" title="Battery status" aria-label="Battery status">
          <FaBatteryThreeQuarters />
        </span>
        <span className="exam-system-footer__status-icon" title="Wi-Fi status" aria-label="Wi-Fi status">
          <FaWifi />
        </span>
        <button type="button" className="exam-system-footer__exit" onClick={handleExit} aria-label="Exit test">
          <FaSignOutAlt />
          <span>Exit</span>
        </button>
        {rightAction}
      </div>
    </div>
  );
};

export default ExamSystemFooter;
