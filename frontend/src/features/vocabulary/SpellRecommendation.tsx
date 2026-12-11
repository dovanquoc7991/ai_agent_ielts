import { Link } from 'react-router'
import type { ExamSkill } from '../../api'
import { Card } from '../../components/ui/Card'
import { Emoji } from '../../components/ui/Emoji'
import { useT } from '../../i18n/i18nContext'
import { useSpellRecommendations } from './hooks'
import { SPELL_THEME, spellLink } from './spellLogic'
import './vocabulary.css'

/**
 * SPL-41: on the result of a Listening attempt with wrong form-completion answers, suggests Spelling lab categories
 * (a link with the category and level preselected, never an assignment). Shows nothing while loading, on an error
 * or when there is nothing to suggest.
 */
export function SpellRecommendation({ attemptId, skill }: { attemptId: string; skill: ExamSkill | null }) {
  const { t, formatNumber } = useT()
  // A full mock has no single skill; the server decides from the attempt's own questions.
  const query = useSpellRecommendations(attemptId, skill === 'LISTENING' || skill === null)
  const data = query.data
  if (!data || !data.form_completion || data.form_completion.wrong === 0 || data.recommendations.length === 0) return null
  return (
    <Card as="section" padding="md" className="vocab-section vocab-adaptive" data-hue="sky" aria-labelledby="spell-rec-h">
      <div className="vocab-card__head">
        <span className="vocab-history__art" aria-hidden="true">
          <Emoji name="headphone" size={32} />
        </span>
        <h2 id="spell-rec-h" className="vocab-section__title">
          {t('vocabulary.recommend.title')}
        </h2>
      </div>
      <p className="vocab-card__note">
        {t('vocabulary.recommend.text', { wrong: formatNumber(data.form_completion.wrong), total: formatNumber(data.form_completion.total) })}
      </p>
      <ul className="vocab-list vocab-list--rows" aria-label={t('vocabulary.recommend.title')}>
        {data.recommendations.map((r) => (
          <Card as="li" key={r.category} className="vocab-card" data-hue={SPELL_THEME[r.category].hue}>
            <p className="vocab-card__word">{t(`vocabulary.spelling.category.${r.category}.name`)}</p>
            <p className="vocab-card__note">{t('vocabulary.recommend.missed', { count: formatNumber(r.missed), level: formatNumber(r.level) })}</p>
            <div className="vocab-card__actions">
              <Link to={spellLink(r.category, r.level)}>
                {t('vocabulary.recommend.practise')}{' '}
                <span className="visually-hidden">{t(`vocabulary.spelling.category.${r.category}.name`)}</span>
              </Link>
            </div>
          </Card>
        ))}
      </ul>
    </Card>
  )
}
