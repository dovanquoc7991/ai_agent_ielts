import React from 'react';

interface ExamPartHeaderProps {
  title: string;
  description: React.ReactNode;
}

const ExamPartHeader: React.FC<ExamPartHeaderProps> = ({ title, description }) => {
  return (
    <div className="page-content">
      <header className="header-section">
        <div className="header-block exam-part-header__block">
          <div className="header-title header-title--with-icon exam-part-header__title">
            <span>{title}</span>
          </div>
          <div className="header-desc">{description}</div>
        </div>
      </header>
    </div>
  );
};

export default ExamPartHeader;
