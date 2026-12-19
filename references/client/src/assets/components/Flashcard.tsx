import React, { useState } from 'react';

interface FlashcardProps {
  frontContent: React.ReactNode;
  backContent: React.ReactNode;
}

const Flashcard: React.FC<FlashcardProps> = ({ frontContent, backContent }) => {
  const [isFlipped, setIsFlipped] = useState(false);

  const handleFlip = () => {
    setIsFlipped(!isFlipped);
  };

  return (
    <div
      className="w-full max-w-md h-64 perspective-1000 cursor-pointer group"
      onClick={handleFlip}
    >
      <div
        className={`relative w-full h-full transition-transform duration-700 transform-style-preserve-3d ${
          isFlipped ? 'rotate-y-180' : ''
        }`}
      >
        {/* Card Front */}
        <div className="absolute w-full h-full backface-hidden rounded-xl shadow-lg border border-gray-200 bg-white flex items-center justify-center p-6">
          {frontContent}
        </div>
        {/* Card Back */}
        <div className="absolute w-full h-full backface-hidden rounded-xl shadow-lg border border-gray-200 bg-blue-50 flex items-center justify-center p-6 rotate-y-180">
          {backContent}
        </div>
      </div>
    </div>
  );
};

export default Flashcard;