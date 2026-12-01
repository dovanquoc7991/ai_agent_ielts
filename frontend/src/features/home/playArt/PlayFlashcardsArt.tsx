import { useT } from '../../../i18n/i18nContext'

/**
 * Flashcards card art: a small deck whose front card turns over on a loop (word, then meaning), a
 * "Know it / Again" pill pair and a review progress bar that fills (play-learn.css). The static frame
 * (reduced motion) shows the word side, both pills and a part-filled bar.
 */
export function PlayFlashcardsArt() {
  const { t } = useT()
  return (
    <svg viewBox="0 0 320 214" className="pa" focusable="false" aria-hidden="true">
      <rect className="pa__panel pa__panel--back" x="72" y="16" width="176" height="112" rx="16" transform="rotate(-7 160 72)" />
      <rect className="pa__panel pa__panel--mid" x="66" y="20" width="188" height="116" rx="16" transform="rotate(4 160 78)" />
      <g className="pfa__flip">
        <rect className="pa__panel pa__panel--front" x="60" y="22" width="200" height="120" rx="16" />
        <g className="pfa__face pfa__face--front">
          {/* Speaker icon */}
          <path className="pa__fill" d="M78 40h6l7-6v20l-7-6h-6z" />
          <path className="pa__stroke" d="M96 38c3 3 3 9 0 12" />
          <text className="pa__text pa__text--word" x="160" y="92" textAnchor="middle">
            {t('home.play.art.word')}
          </text>
          <rect className="pa__line" x="128" y="106" width="64" height="6" rx="3" />
        </g>
        {/* Drawn mirrored so it reads correctly once the card has turned 180deg. */}
        <g className="pfa__face pfa__face--back" transform="matrix(-1 0 0 1 320 0)">
          <text className="pa__text pa__text--meaning" x="160" y="88" textAnchor="middle">
            {t('home.play.art.meaning')}
          </text>
        </g>
      </g>
      <g className="pfa__pill pfa__pill--know">
        <rect className="pa__pill pa__pill--success" x="60" y="156" width="96" height="28" rx="14" />
        <text className="pa__text pa__text--pill pa__text--success" x="108" y="174" textAnchor="middle">
          {t('home.play.art.know')}
        </text>
      </g>
      <g className="pfa__pill pfa__pill--again">
        <rect className="pa__pill pa__pill--warning" x="164" y="156" width="96" height="28" rx="14" />
        <text className="pa__text pa__text--pill pa__text--warning" x="212" y="174" textAnchor="middle">
          {t('home.play.art.again')}
        </text>
      </g>
      <rect className="pa__track" x="60" y="198" width="200" height="8" rx="4" />
      <rect className="pa__bar pfa__progress" x="60" y="198" width="200" height="8" rx="4" />
    </svg>
  )
}
