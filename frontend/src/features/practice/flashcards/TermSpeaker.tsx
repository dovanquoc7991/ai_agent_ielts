import { useT } from '../../../i18n/i18nContext'

/** Drawn speaker button (not an icon font) that sits left of the word on the card; the caller owns the speech source. */
export function TermSpeaker({ word, onSpeak }: { word: string; onSpeak: (word: string) => void }) {
  const { t } = useT()
  return (
    <button type="button" className="fc-speaker" aria-label={t('vocabulary.review.pronounce', { word })} onClick={() => onSpeak(word)}>
      <svg viewBox="6 8 36 32" focusable="false" aria-hidden="true">
        <path className="fc-speaker__body" d="M10 20.5a3 3 0 0 1 3-3h4.5l7.2-5.6a1.6 1.6 0 0 1 2.6 1.3v21.6a1.6 1.6 0 0 1-2.6 1.3l-7.2-5.6H13a3 3 0 0 1-3-3Z" />
        <path className="fc-speaker__wave" d="M32.5 19.5a7 7 0 0 1 0 9" />
        <path className="fc-speaker__wave fc-speaker__wave--far" d="M36.5 15.5a12.5 12.5 0 0 1 0 17" />
      </svg>
    </button>
  )
}
