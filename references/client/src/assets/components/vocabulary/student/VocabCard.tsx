import { Link } from "wouter";
import { Check, CheckCircle2, Heart, MessageSquareQuote } from "lucide-react";
import type { Vocabulary } from "@/assets/lib/vocabulary/types";
import { Chip, LevelBadge, SpeakButton, TypeBadge, type useSpeech } from "../shared";
import type { VocabStatePatch } from "./useStudentVocab";

type Props = {
  item: Vocabulary;
  speech: ReturnType<typeof useSpeech>;
  onToggle: (id: number, patch: VocabStatePatch) => void;
};

/** Library card. The term is a stretched link (whole card clickable); toggles sit above it. */
export function VocabCard({ item, speech, onToggle }: Props) {
  const learned = Boolean(item.is_learned);
  const favorite = Boolean(item.is_favorite);
  const examples = item.examples_count ?? item.examples?.length ?? 0;

  return (
    <article className={`vl-card ${learned ? "is-learned" : ""}`}>
      <div className="vl-card__top">
        <div className="vl-card__badges">
          <LevelBadge level={item.level} />
          <TypeBadge type={item.type} />
          {learned && (
            <Chip tone="ok">
              <CheckCircle2 size={12} aria-hidden="true" /> Learned
            </Chip>
          )}
        </div>
        <button
          type="button"
          className={`vl-icon-btn vl-fav ${favorite ? "is-on" : ""}`}
          aria-pressed={favorite}
          aria-label={favorite ? `Remove ${item.term} from favourites` : `Add ${item.term} to favourites`}
          title={favorite ? "Remove from favourites" : "Add to favourites"}
          onClick={() => onToggle(item.id, { is_favorite: !favorite })}
        >
          <Heart size={17} fill={favorite ? "currentColor" : "none"} />
        </button>
      </div>

      <div className="vl-card__head">
        <h3 className="vl-card__term">
          <Link href={`/vocabulary/${item.id}`} className="vl-card__link">
            {item.term}
          </Link>
        </h3>
        <SpeakButton text={item.term} speechKey={`card-${item.id}`} speech={speech} size="sm" label={`Pronounce ${item.term}`} />
      </div>

      <p className="vl-card__meta">
        {item.ipa && <span className="vl-card__ipa">{item.ipa}</span>}
        {item.part_of_speech && <span className="vl-card__pos">{item.part_of_speech}</span>}
      </p>

      <p className="vl-card__meaning">{item.meaning_vi || item.definition_en || "—"}</p>

      <div className="vl-card__foot">
        <span className="vl-card__count">
          <MessageSquareQuote size={14} aria-hidden="true" />
          {examples} {examples === 1 ? "example" : "examples"}
        </span>
        <button
          type="button"
          className={`vl-learn-btn ${learned ? "is-on" : ""}`}
          aria-pressed={learned}
          aria-label={learned ? `Mark ${item.term} as not learned` : `Mark ${item.term} as learned`}
          title={learned ? "Mark as not learned" : "Mark as learned"}
          onClick={() => onToggle(item.id, { is_learned: !learned })}
        >
          <Check size={14} aria-hidden="true" />
          <span>{learned ? "Learned" : "Mark learned"}</span>
        </button>
      </div>
    </article>
  );
}

export function VocabCardSkeleton() {
  return (
    <div className="vl-card vl-card--skeleton" aria-hidden="true">
      <div className="vl-sk" style={{ width: 90, height: 22 }} />
      <div className="vl-sk" style={{ width: "60%", height: 24, marginTop: 14 }} />
      <div className="vl-sk" style={{ width: "40%", height: 14, marginTop: 10 }} />
      <div className="vl-sk" style={{ width: "100%", height: 14, marginTop: 14 }} />
      <div className="vl-sk" style={{ width: "80%", height: 14, marginTop: 6 }} />
      <div className="vl-sk" style={{ width: "100%", height: 30, marginTop: 18 }} />
    </div>
  );
}
