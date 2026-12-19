import { useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Check, Languages, Loader2, RefreshCw, Sparkles, Trash2, Wand2, X } from "lucide-react";
import type { VocabExample } from "@/assets/lib/vocabulary/types";
import { HighlightedSentence, SourceBadge } from "../shared";

/* ---------- Tag input (synonyms, antonyms, …) ---------- */
export function TagInput({ value, onChange, placeholder, label }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string; label: string }) {
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const items = raw.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
    if (!items.length) return;
    onChange(Array.from(new Set([...value, ...items])));
    setDraft("");
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      add(draft);
    } else if (e.key === "Backspace" && !draft && value.length) {
      onChange(value.slice(0, -1));
    }
  };
  return (
    <div className="av-tags" onClick={(e) => (e.currentTarget.querySelector("input") as HTMLInputElement | null)?.focus()}>
      {value.map((tag) => (
        <span className="av-tag" key={tag}>
          {tag}
          <button type="button" onClick={() => onChange(value.filter((t) => t !== tag))} aria-label={`Remove ${tag}`}>
            <X size={12} />
          </button>
        </span>
      ))}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKey}
        onBlur={() => add(draft)}
        placeholder={value.length ? "" : placeholder}
        aria-label={label}
      />
    </div>
  );
}

/* ---------- Labelled field with AI badge ---------- */
export type FieldOrigin = "ai" | "edited" | undefined;

export function Field({ label, htmlFor, origin, mock, hint, error, children, className = "" }: {
  label: string;
  htmlFor?: string;
  origin?: FieldOrigin;
  mock?: boolean;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`av-field ${className}`}>
      <div className="av-label-row">
        <label className="av-field__label" htmlFor={htmlFor}>{label}</label>
        {origin === "ai" && <SourceBadge source="ai" mock={mock} />}
        {origin === "edited" && <span className="av-edited">AI · edited</span>}
      </div>
      {children}
      {error ? <span className="av-error-text">{error}</span> : hint ? <span className="av-field__hint">{hint}</span> : null}
    </div>
  );
}

/* ---------- Example editor ---------- */
export type EditorExample = VocabExample & { _key: string; _mock?: boolean; _edited?: boolean };

type ExampleAction = "regenerate" | "improve" | "translate";

export function ExampleEditor({
  example,
  index,
  total,
  term,
  busy,
  aiDisabled,
  onChange,
  onRemove,
  onMove,
  onAi,
}: {
  example: EditorExample;
  index: number;
  total: number;
  term: string;
  busy: ExampleAction | null;
  aiDisabled: boolean;
  onChange: (patch: Partial<EditorExample>) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
  onAi: (action: ExampleAction) => void;
}) {
  const isAi = example.source === "ai";
  const id = `ex-${example._key}`;
  const busyLabel = busy === "regenerate" ? "Regenerating…" : busy === "improve" ? "Improving…" : busy === "translate" ? "Translating…" : "";

  return (
    <div className={`av-example ${isAi ? "av-example--ai" : ""} ${busy ? "is-busy" : ""}`}>
      <div className="av-example__head">
        <div className="av-example__label">
          <span className="av-example__num">{index + 1}</span>
          Example {index + 1}
          <SourceBadge source={example.source} mock={example._mock} />
          {isAi && example._edited && <span className="av-edited">edited</span>}
          {busy && (
            <span className="av-inline" style={{ color: "#7c3aed", fontSize: 12 }}>
              <Loader2 size={13} className="animate-spin" /> {busyLabel}
            </span>
          )}
        </div>
        <div className="av-example__tools">
          <button type="button" className="av-icon-btn av-icon-btn--ai" disabled={aiDisabled || !!busy || !term.trim()} onClick={() => onAi("regenerate")} title="Regenerate this example with AI" aria-label={`Regenerate example ${index + 1} with AI`}>
            <RefreshCw size={15} />
          </button>
          <button type="button" className="av-icon-btn av-icon-btn--ai" disabled={aiDisabled || !!busy || !example.sentence.trim()} onClick={() => onAi("improve")} title="Improve this sentence with AI" aria-label={`Improve example ${index + 1} with AI`}>
            <Wand2 size={15} />
          </button>
          <button type="button" className="av-icon-btn av-icon-btn--ai" disabled={aiDisabled || !!busy || !example.sentence.trim()} onClick={() => onAi("translate")} title="Translate this sentence with AI" aria-label={`Translate example ${index + 1} with AI`}>
            <Languages size={15} />
          </button>
          <button type="button" className="av-icon-btn" disabled={index === 0} onClick={() => onMove(-1)} title="Move up" aria-label="Move example up">
            <ArrowUp size={15} />
          </button>
          <button type="button" className="av-icon-btn" disabled={index === total - 1} onClick={() => onMove(1)} title="Move down" aria-label="Move example down">
            <ArrowDown size={15} />
          </button>
          <button type="button" className="av-icon-btn av-icon-btn--danger" onClick={onRemove} title="Delete example" aria-label={`Delete example ${index + 1}`}>
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      <div className="av-field">
        <label className="av-field__label" htmlFor={`${id}-s`}>Sentence (English)</label>
        <textarea
          id={`${id}-s`}
          className="av-textarea"
          rows={2}
          value={example.sentence}
          onChange={(e) => onChange({ sentence: e.target.value, _edited: isAi ? true : example._edited })}
          placeholder={term ? `A sentence using "${term}"…` : "Example sentence…"}
        />
      </div>
      <div className="av-grid">
        <div className="av-field av-span-2" style={{ gridColumn: "auto" }}>
          <label className="av-field__label" htmlFor={`${id}-t`}>Vietnamese translation</label>
          <textarea
            id={`${id}-t`}
            className="av-textarea"
            rows={2}
            style={{ minHeight: 60 }}
            value={example.translation_vi}
            onChange={(e) => onChange({ translation_vi: e.target.value, _edited: isAi ? true : example._edited })}
            placeholder="Bản dịch tiếng Việt…"
          />
        </div>
        <div className="av-field">
          <label className="av-field__label" htmlFor={`${id}-h`}>Highlighted text</label>
          <input
            id={`${id}-h`}
            className="av-input"
            value={example.highlight ?? ""}
            onChange={(e) => onChange({ highlight: e.target.value })}
            placeholder={term || "Defaults to the term"}
          />
          <span className="av-field__hint">Exact words to highlight (e.g. an inflected form).</span>
        </div>
      </div>
      {example.sentence.trim() && (
        <div className="av-example__preview" aria-label="Highlight preview">
          <HighlightedSentence sentence={example.sentence} term={term} highlight={example.highlight} />
        </div>
      )}
    </div>
  );
}

/* ---------- AI progress steps ---------- */
const STEPS = ["Reading the word", "Writing definition & meaning", "Creating example sentences", "Translating & finding related words"];

export function AiProgress({ step }: { step: number }) {
  return (
    <div className="av-ai-progress" aria-live="polite">
      {STEPS.map((label, i) => (
        <div key={label} className={`av-ai-step ${i < step ? "is-done" : i === step ? "is-active" : ""}`}>
          <span className="av-ai-step__dot">{i < step ? <Check size={12} /> : i === step ? <Sparkles size={11} /> : null}</span>
          {label}
        </div>
      ))}
    </div>
  );
}
