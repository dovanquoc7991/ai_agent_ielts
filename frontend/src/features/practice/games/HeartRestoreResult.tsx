import type { GameSummary } from '../../../api'
import heartIcon from '../../../assets/dashboard/heart.svg'
import { Button } from '../../../components/ui/Button'
import { useT } from '../../../i18n/i18nContext'
import { HeartCountdown } from '../../plan/HeartCountdown'
import { useResultScreen } from '../flashcards/practiceActive'
import { useExitLoader } from '../loading/loaderContext'
import { PRACTICE_PATH } from './gameCatalog'

/** The result of a heart-restore game: the heart outcome and the words missed. It gives no XP. */
export function HeartRestoreResult({ summary, restore, again, onAgain }: {
  summary: GameSummary
  restore: NonNullable<GameSummary['restore']>
  again: 'idle' | 'sending' | 'failed'
  onAgain: () => void
}) {
  const { t, formatNumber } = useT()
  useResultScreen()
  const exitLoader = useExitLoader()
  const { hearts } = restore
  const won = restore.hearts_awarded > 0
  const missed = [...new Map(summary.missed.map((m) => [m.term, m])).values()]
  const left = hearts.restore ? hearts.restore.restore_cap - hearts.restore.restored_today : 0
  const canAgain = typeof hearts.remaining === 'number' && typeof hearts.daily_limit === 'number' && hearts.remaining < hearts.daily_limit && left > 0 && hearts.restore?.eligible !== false

  return (
    <section className="fc-result" aria-labelledby="hr-result-h">
      <img className={`hr-heart${won ? ' is-won' : ''}`} src={heartIcon} alt="" draggable={false} style={won ? undefined : { opacity: 0.35, filter: 'grayscale(1)' }} />
      <h1 id="hr-result-h" tabIndex={-1} ref={(el) => el?.focus()} className="fc-result__title">
        {won ? t('heartRestore.won') : t('heartRestore.lostTitle')}
      </h1>
      {won ? (
        <>
          <p className="hr-plus">{t('heartRestore.plusOne')}</p>
          <p className="hr-balance">
            {t('heartRestore.balance', { remaining: formatNumber(hearts.remaining ?? 0), limit: formatNumber(hearts.daily_limit ?? 0) })}
          </p>
        </>
      ) : (
        <p className="fc-result__sub">
          {t('heartRestore.lost', { score: formatNumber(summary.correct_count), total: formatNumber(summary.round_count), need: formatNumber(restore.need_correct) })}
        </p>
      )}
      {!won && !canAgain && <HeartCountdown balance={hearts} />}
      {missed.length > 0 && (
        <div className="fc-result__missed">
          <h2>{t('gamesPractice.result.review')}</h2>
          <p className="fc-result__count">{t('flashcards.result.missedCount', { count: missed.length })}</p>
          <ol className="fc-result__list">
            {missed.map((m, i) => (
              <li key={m.term}>
                <span className="fc-result__num" aria-hidden="true">{i + 1}</span>
                <div className="fc-result__word">
                  <p><strong>{m.term}</strong></p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
      {again === 'failed' && <p className="fc-result__sync" role="status">{t('gamesPractice.againFailed')}</p>}
      <div className="fc-result__actions">
        <Button variant={canAgain ? 'secondary' : 'primary'} onClick={exitLoader} to={PRACTICE_PATH}>{t('heartRestore.back')}</Button>
        {canAgain && (
          <Button loading={again === 'sending'} onClick={onAgain}>
            {won ? t('heartRestore.again') : t('heartRestore.retry')}
          </Button>
        )}
      </div>
    </section>
  )
}
