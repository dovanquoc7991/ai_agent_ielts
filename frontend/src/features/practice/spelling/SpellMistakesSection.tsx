import { Play } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { useT } from '../../../i18n/i18nContext'
import type { MessageKey } from '../../../i18n/types'
import { useSpellMistakes } from './useSpellMistakes'
import { useStartSpellMistakes } from './useStartSpellMistakes'
import '../vocabReview.css'
import '../deckWords.css'
import './spelling.css'

/** The spelling items the learner got wrong, as a block of the "Past mistakes" page: header and button outside the card. Nothing shows when there are none. */
export function SpellMistakesSection() {
  const { t } = useT()
  const mistakes = useSpellMistakes()
  const start = useStartSpellMistakes()
  const rows = mistakes.data?.data ?? []
  if (rows.length === 0) return null

  return (
    <section className="sp-block" aria-labelledby="sp-mistakes-h">
      <div className="dw-head">
        <div>
          <h2 id="sp-mistakes-h" className="dw-head__title sp-block__title">{t('spellingPractice.mistakes.title')}</h2>
          <p className="dw-head__meta">{t('spellingPractice.mistakes.count', { count: mistakes.data?.count ?? rows.length })}</p>
        </div>
        <div className="dw-head__actions">
          <Button leftIcon={<Play size={16} aria-hidden="true" />} loading={start.isPending} onClick={start.begin}>
            {t('spellingPractice.mistakes.practise')}
          </Button>
        </div>
      </div>
      <Card className="vr-card" data-hue="sky" aria-labelledby="sp-mistakes-h">
        <ul className="vr-words">
          {rows.slice(0, 10).map((m) => (
            <li key={m.id} className="vr-word">
              <div className="vr-word__body">
                <p className="vr-word__head">
                  <span className="vr-word__term spell-value">{m.expected}</span>
                </p>
                <p className="vr-word__meaning">
                  {t(`vocabulary.spelling.category.${m.category}.name` as MessageKey)} · {t('spellingPractice.mistakes.missed', { count: m.miss_count })}
                </p>
              </div>
            </li>
          ))}
        </ul>
        {rows.length > 10 && <p className="vr-note">{t('spellingPractice.mistakes.more', { count: rows.length - 10 })}</p>}
      </Card>
    </section>
  )
}
