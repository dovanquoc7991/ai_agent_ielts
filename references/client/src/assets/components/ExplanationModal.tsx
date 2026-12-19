import React from "react";
import { sanitizeContent } from "../lib/utils";

interface ExplanationModalProps {
    open: boolean;
    onClose: () => void;
    content: string;
    title?: string;
}

const panelStyle: React.CSSProperties = {
    background: "#fff",
    width: "100%",
    height: "100%",
    overflowY: "auto",
    padding: "10px",
    position: "relative",
    display: 'flex',
    flexDirection: 'column'
};

const closeBtnStyle: React.CSSProperties = {
    position: "absolute",
    top: "10px",
    right: "10px",
    fontSize: "24px",
    color: "#5b6472",
    background: "#ffffff",
    border: "1px solid #e5e7eb",
    cursor: "pointer",
    width: "34px",
    height: "34px",
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    transition: "all 0.2s ease"
};

const contentStyle: React.CSSProperties = {
    fontSize: 16,
    color: "#111827",
    whiteSpace: "pre-line",
    overflowY: 'auto',
    flexGrow: 1,
    textAlign: 'left',
    padding: '8px 6px 112px',
    borderTopLeftRadius: '16px',
    lineHeight: 1.8
};

const contentWrapStyle: React.CSSProperties = {
    background: "#ffffff",
    border: "1px solid #eef1f6",
    borderRadius: "16px",
    padding: "20px 22px",
    boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.6)"
};

// Add these global styles for hover effect and content spacing
const globalStyles = `
    .close-btn-hover:hover {
        background-color: #f3f4f6 !important;
        border-color: #d1d5db !important;
        color: #374151 !important;
    }
    .explanation-panel {
        background: #ffffff !important;
        background-color: #ffffff !important;
    }
    .explanation-content p { margin: 0 0 0.9em; }
    .explanation-content h1,
    .explanation-content h2,
    .explanation-content h3 { margin: 0.6em 0 0.4em; }
    .explanation-content ul,
    .explanation-content ol { padding-left: 1.25em; margin: 0.6em 0; }
    .explanation-content li { margin: 0.35em 0; }

    @media (max-width: 768px) {
        .explanation-panel {
            padding: 8px !important;
        }

        .explanation-close {
            width: 30px !important;
            height: 30px !important;
            font-size: 20px !important;
            right: 10px !important;
        }

        .explanation-content-wrap {
            padding: 10px !important;
            border-radius: 14px !important;
        }

        .explanation-content {
            font-size: 14px !important;
            line-height: 1.65 !important;
            padding: 6px 6px 90px !important;
        }

        .explanation-content p { margin: 0 0 0.7em; }
        .explanation-content h1,
        .explanation-content h2,
        .explanation-content h3 { margin: 0.45em 0 0.3em; }
        .explanation-content ul,
        .explanation-content ol { padding-left: 1.1em; margin: 0.45em 0; }
        .explanation-content li { margin: 0.22em 0; }
    }

    @media (max-width: 480px) {
        .explanation-panel {
            padding: 6px !important;
        }

        .explanation-content-wrap {
            padding: 8px !important;
        }

        .explanation-content {
            font-size: 13px !important;
            line-height: 1.55 !important;
            padding: 4px 4px 76px !important;
        }
    }
`;

// Add global styles to document head
if (typeof document !== 'undefined' && !document.getElementById('explanation-modal-styles')) {
    const styleElement = document.createElement('style');
    styleElement.id = 'explanation-modal-styles';
    styleElement.innerHTML = globalStyles;
    document.head.appendChild(styleElement);
}

const ExplanationModal: React.FC<ExplanationModalProps> = ({ open, onClose, content, title }) => {
    if (!open) return null;
    const cleanContent = sanitizeContent(content);
    return (
        <div style={panelStyle} className="explanation-panel">
            <button 
                style={closeBtnStyle} 
                onClick={onClose} 
                aria-label="Đóng"
                title="Close"
                className="close-btn-hover explanation-close"
            >
                &times;
            </button>
            <div className="explanation-content-wrap" style={contentWrapStyle}>
                <div 
                    className="tinymce-content explanation-content" 
                    style={contentStyle}
                    dangerouslySetInnerHTML={{ __html: cleanContent }} 
                />
            </div>
        </div>
    );
};

export default ExplanationModal;
