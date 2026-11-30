import { useT } from '../../../i18n/i18nContext'
import { sparkle } from './sparkle'

/**
 * Slide 3: a fanned stack of three tilted cards. The front card shows a word, its part of speech and a
 * speaker icon; the card behind it shows the meaning. Sparkles and a "12/20" progress pill decorate it.
 * When the slide is active the front card turns over once (its back face, drawn mirrored, reads
 * correctly at 180deg) and the sparkles twinkle (hero-slider.css; none under reduced motion).
 */
export function FlashcardsArt() {
  const { t } = useT()
  return (
    <svg viewBox="0 0 360 280" className="sart" focusable="false" aria-hidden="true">
      <rect className="sart__card sart__card--back" x="78" y="44" width="190" height="130" rx="16" transform="rotate(-13 173 109)" />
      <g transform="rotate(9 238 112)">
        <rect className="sart__card sart__card--meaning" x="150" y="46" width="176" height="130" rx="16" />
        <text className="sart__text sart__text--on-accent" x="250" y="76" textAnchor="middle">
          {t('home.slides.art.meaning')}
        </text>
      </g>
      <g className="sart__in">
        <g className="sart__flip">
          <rect className="sart__card sart__card--front" x="56" y="96" width="208" height="138" rx="18" />
          <g className="sart__face sart__face--front">
            {/* Speaker icon */}
            <path className="sart__speaker" d="M78 114h6l8-7v22l-8-7h-6z" />
            <path className="sart__stroke sart__stroke--accent sart__stroke--thin" d="M97 112c3 3 3 9 0 12" />
            <text className="sart__text sart__text--card-word" x="160" y="168" textAnchor="middle">
              {t('home.slides.art.word')}
            </text>
            <text className="sart__text sart__text--pos" x="160" y="192" textAnchor="middle">
              {t('home.slides.art.partOfSpeech')}
            </text>
          </g>
          <g className="sart__face sart__face--back" transform="matrix(-1 0 0 1 320 0)">
            {/* Smaller than the word: the meaning is a phrase and must fit the 208-wide card in en and vi. */}
            <text className="sart__text sart__text--card-meaning" x="160" y="170" textAnchor="middle">
              {t('home.slides.art.meaning')}
            </text>
          </g>
        </g>
      </g>
      {/* Progress pill */}
      <g className="sart__pop">
        <rect className="sart__pill" x="262" y="214" width="72" height="30" rx="15" />
        <text className="sart__text sart__text--pill" x="298" y="234" textAnchor="middle">
          12/20
        </text>
      </g>
      <g>
        <path className="sart__sparkle" d={sparkle(312, 36, 12)} />
        <path className="sart__sparkle" d={sparkle(40, 74, 9)} />
        <path className="sart__sparkle" d={sparkle(338, 172, 7)} />
      </g>
    </svg>
  )
}
