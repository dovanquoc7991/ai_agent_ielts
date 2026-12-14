import { Volume2 } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n/i18nContext'

/** Round speaker button: the caller owns the speech source so only one voice plays at a time. */
export function PronounceButton({ word, onSpeak }: { word: string; onSpeak: (word: string) => void }) {
  const { t } = useT()
  return (
    <Button
      variant="ghost"
      size="sm"
      iconOnly
      className="vocab-speak"
      aria-label={t('vocabulary.review.pronounce', { word })}
      onClick={() => onSpeak(word)}
    >
      <Volume2 size={20} aria-hidden="true" />
    </Button>
  )
}
