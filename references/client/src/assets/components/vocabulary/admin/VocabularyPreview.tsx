import { useState } from "react";
import { Eye, X } from "lucide-react";
import { createPortal } from "react-dom";
import type { VocabExample, VocabularyInput } from "@/assets/lib/vocabulary/types";
import { Chip, HighlightedSentence, LevelBadge, SpeakButton, TypeBadge, useSpeech } from "../shared";

type PreviewData = Pick<
  VocabularyInput,
  "term" | "type" | "ipa" | "part_of_speech" | "definition_en" | "meaning_vi" | "level" | "topic" | "synonyms" | "antonyms" | "collocations" | "related_phrases" | "usage_note"
> & { examples: Array<Pick<VocabExample, "sentence" | "translation_vi" | "highlight">> };

/** Read-only rendering of a vocabulary entry the way a student sees it. */
export function VocabularyPreviewCard({ data }: { data: PreviewData }) {
  const speech = useSpeech();
  const [showTr, setShowTr] = useState(true);
  const examples = data.examples.filter((e) => e.sentence.trim());
  const related: Array<[string, string[]]> = [
    ["Synonyms", data.synonyms],
    ["Antonyms", data.antonyms],
    ["Collocations", data.collocations],
    ["Related phrases", data.related_phrases],
  ];

  return (
    <div className="vp-card">
      <div className="vp-word">
        <div className="vp-word__main">
          <div className="vp-word__title-row">
            <h2 className="vp-word__term">{data.term || "Untitled"}</h2>
            <SpeakButton text={data.term} speechKey="term" speech={speech} label={`Pronounce ${data.term}`} />
          </div>
          <div className="vp-word__meta">
            {data.ipa && <span className="vp-ipa">{data.ipa}</span>}
            {data.part_of_speech && <span className="vp-pos">{data.part_of_speech}</span>}
            <TypeBadge type={data.type} />
            <LevelBadge level={data.level} />
            {data.topic && <Chip tone="muted">{data.topic}</Chip>}
          </div>
        </div>
      </div>

      <div className="vp-meaning">
        {data.definition_en && (
          <div>
            <p className="vp-label">Definition</p>
            <p className="vp-text">{data.definition_en}</p>
          </div>
        )}
        {data.meaning_vi && (
          <div>
            <p className="vp-label">Vietnamese</p>
            <p className="vp-text vp-text--vi">{data.meaning_vi}</p>
          </div>
        )}
      </div>

      {data.usage_note && (
        <div className="vp-note">
          <p className="vp-label">IELTS tip</p>
          <p className="vp-text">{data.usage_note}</p>
        </div>
      )}

      <div className="vp-section-head">
        <p className="vp-label">Examples ({examples.length})</p>
        {examples.length > 0 && (
          <button type="button" className="vp-link" onClick={() => setShowTr((v) => !v)}>
            {showTr ? "Hide translations" : "Show translations"}
          </button>
        )}
      </div>
      {examples.length ? (
        <ol className="vp-examples">
          {examples.map((e, i) => (
            <li key={i} className="vp-example">
              <span className="vp-example__num">{i + 1}</span>
              <div className="vp-example__body">
                <p className="vp-example__sentence">
                  <HighlightedSentence sentence={e.sentence} term={data.term} highlight={e.highlight} />
                </p>
                {showTr && e.translation_vi && <p className="vp-example__tr">{e.translation_vi}</p>}
              </div>
              <SpeakButton text={e.sentence} speechKey={`ex-${i}`} speech={speech} size="sm" label="Play sentence" />
            </li>
          ))}
        </ol>
      ) : (
        <p className="vp-muted">No example sentences yet.</p>
      )}

      {related.some(([, list]) => list.length) && (
        <div className="vp-related">
          {related.map(([label, list]) =>
            list.length ? (
              <div key={label} className="vp-related__group">
                <p className="vp-label">{label}</p>
                <div className="vp-chips">{list.map((w) => <Chip key={w}>{w}</Chip>)}</div>
              </div>
            ) : null
          )}
        </div>
      )}
    </div>
  );
}

/** Modal wrapper ("Preview as student"). */
export function VocabularyPreviewDialog({ open, data, onClose }: { open: boolean; data: PreviewData | null; onClose: () => void }) {
  if (!open || !data) return null;
  return createPortal(
    <div className="vp-overlay" role="dialog" aria-modal="true" aria-label="Student preview" onMouseDown={onClose}>
      <div className="vp-dialog vc-scope" onMouseDown={(e) => e.stopPropagation()}>
        <div className="vp-dialog__head">
          <span className="vp-dialog__title"><Eye size={16} /> Student preview</span>
          <button type="button" className="vp-dialog__close" onClick={onClose} aria-label="Close preview">
            <X size={18} />
          </button>
        </div>
        <div className="vp-dialog__body">
          <VocabularyPreviewCard data={data} />
        </div>
      </div>
    </div>,
    document.body
  );
}
