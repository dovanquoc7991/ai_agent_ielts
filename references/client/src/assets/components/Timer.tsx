import React, { useEffect, useRef } from 'react';

interface TimerProps {
  timeLeft: number;
  submitted: boolean;
  onTimeout: () => void;
  setTimeLeft: React.Dispatch<React.SetStateAction<number>>;
  className?: string;
}

const Timer: React.FC<TimerProps> = ({ timeLeft, submitted, onTimeout, setTimeLeft, className = "" }) => {
  const onTimeoutRef = useRef(onTimeout);
  const hasTimedOutRef = useRef(false);

  useEffect(() => {
    onTimeoutRef.current = onTimeout;
  }, [onTimeout]);

  useEffect(() => {
    if (submitted) {
      hasTimedOutRef.current = false;
    }
  }, [submitted]);

  useEffect(() => {
    // 1. Không chạy timer nếu đã nộp bài hoặc thời gian đã hết.
    if (submitted || timeLeft <= 0) {
      if (timeLeft <= 0 && !submitted && !hasTimedOutRef.current) {
        hasTimedOutRef.current = true;
        onTimeoutRef.current();
      }
      return;
    }

    // 2. Tạo một interval để đếm ngược mỗi giây
    const timerId = setInterval(() => {
      // Sử dụng "functional update" để đảm bảo luôn lấy giá trị state mới nhất
      setTimeLeft(prevTime => {
        if (prevTime <= 1) {
          clearInterval(timerId); // Dừng timer khi hết giờ
          return 0;
        }
        return prevTime - 1; // Giảm thời gian đi 1 giây
      });
    }, 1000);

    // 3. Cleanup function: Dọn dẹp interval khi component unmount hoặc useEffect chạy lại
    return () => clearInterval(timerId);
  }, [submitted, timeLeft, setTimeLeft]);

  const formatTime = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <div id="timer-container" className={className}>
      <span className="timer-icon">⏰</span>
      <span className="timer-text">{formatTime(timeLeft)}</span>
    </div>
  );
};

export default Timer;
