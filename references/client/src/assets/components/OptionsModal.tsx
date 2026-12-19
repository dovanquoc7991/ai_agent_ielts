import React, { useEffect, useState } from "react";
import { FaAdjust, FaCheck, FaChevronLeft, FaChevronRight, FaSearchPlus, FaTimes } from "react-icons/fa";

import "../css/OptionsModal.css";

type ContrastTheme = "black-on-grey" | "white-on-black" | "system" | "yellow-on-black";
type TextSize = "regular" | "large" | "extra-large";
type View = "home" | "contrast" | "text-size";

interface OptionsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const OptionsModal: React.FC<OptionsModalProps> = ({ isOpen, onClose }) => {
  const [selectedContrast, setSelectedContrast] = useState<ContrastTheme>(
    () => (localStorage.getItem("theme") as ContrastTheme) || "black-on-grey"
  );
  const [selectedTextSize, setSelectedTextSize] = useState<TextSize>(
    () => (localStorage.getItem("textSize") as TextSize) || "regular"
  );
  const [view, setView] = useState<View>("home");

  useEffect(() => {
    const body = document.body;
    body.classList.remove("dark", "system-theme", "grey-theme", "yellow-theme");

    if (selectedContrast === "white-on-black") {
      body.classList.add("dark");
    } else if (selectedContrast === "yellow-on-black") {
      body.classList.add("yellow-theme");
    } else if (selectedContrast === "system") {
      body.classList.add("system-theme");
    } else {
      body.classList.add("grey-theme");
    }

    localStorage.setItem("theme", selectedContrast);
  }, [selectedContrast]);

  useEffect(() => {
    const body = document.body;
    body.classList.remove("text-large", "text-extra-large");

    if (selectedTextSize === "large") {
      body.classList.add("text-large");
    } else if (selectedTextSize === "extra-large") {
      body.classList.add("text-extra-large");
    }

    localStorage.setItem("textSize", selectedTextSize);
  }, [selectedTextSize]);

  useEffect(() => {
    if (isOpen) {
      setView("home");
    }
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  const contrastOptions: { id: ContrastTheme; label: string }[] = [
    { id: "system", label: "Black on white" },
    { id: "black-on-grey", label: "Black on grey" },
    { id: "yellow-on-black", label: "Yellow on black" },
    { id: "white-on-black", label: "White on black" },
  ];

  const textSizeOptions: { id: TextSize; label: string }[] = [
    { id: "regular", label: "Regular" },
    { id: "large", label: "Large" },
    { id: "extra-large", label: "Extra large" },
  ];

  const renderHeader = () => {
    if (view === "home") {
      return (
        <div className="modal-subheader">
          <span />
          <h2 className="modal-title-centered">Options</h2>
          <button type="button" onClick={onClose} className="close-button" aria-label="Close options">
            <FaTimes />
          </button>
        </div>
      );
    }

    return (
      <div className="modal-subheader">
        <button type="button" onClick={() => setView("home")} className="back-button" aria-label="Back to options">
          <FaChevronLeft />
          <span>Options</span>
        </button>
        <h2 className="modal-title-centered">{view === "contrast" ? "Contrast" : "Text size"}</h2>
        <button type="button" onClick={onClose} className="close-button" aria-label="Close options">
          <FaTimes />
        </button>
      </div>
    );
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">{renderHeader()}</div>

        <div className="modal-body">
          {view === "home" && (
            <div className="options-group">
              <button type="button" className="option-item option-menu-item" onClick={() => setView("contrast")}>
                <span className="option-menu-left">
                  <FaAdjust className="option-icon option-menu-icon" />
                  <span className="option-text">Contrast</span>
                </span>
                <FaChevronRight className="option-chevron" />
              </button>

              <button type="button" className="option-item option-menu-item" onClick={() => setView("text-size")}>
                <span className="option-menu-left">
                  <FaSearchPlus className="option-icon option-menu-icon" />
                  <span className="option-text">Text size</span>
                </span>
                <FaChevronRight className="option-chevron" />
              </button>
            </div>
          )}

          {view === "contrast" && (
            <div className="options-group">
              {contrastOptions.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className="option-item"
                  onClick={() => setSelectedContrast(option.id)}
                >
                  <FaCheck className={`option-icon ${selectedContrast === option.id ? "" : "invisible"}`} />
                  <span className="option-text">{option.label}</span>
                </button>
              ))}
            </div>
          )}

          {view === "text-size" && (
            <div className="options-group">
              {textSizeOptions.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className="option-item"
                  onClick={() => setSelectedTextSize(option.id)}
                >
                  <FaCheck className={`option-icon ${selectedTextSize === option.id ? "" : "invisible"}`} />
                  <span className="option-text">{option.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default OptionsModal;
