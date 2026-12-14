import type { GameSummary } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { useT } from '../../../i18n/i18nContext'
import type { MessageKey } from '../../../i18n/types'
import { TrophyArt } from '../flashcards/TrophyArt'
import { useResultScreen } from '../flashcards/practiceActive'
import { useExitLoader } from '../loading/loaderContext'
import { scoreLevel } from '../spelling/spellingGames'
import { GAMES_HUB, seconds } from './gameCatalog'
import '../spelling/spelling.css'

/** The page after the last round: a cheer, the score, the recorded numbers and the words to look at again. No XP or level for now. */
export function GameResult({ summary, again, onAgain }: { summary: GameSummary; again: 'idle' | 'sending' | 'failed'; onAgain: () => void }) {
  const { t, formatNumber } = useT()
  useResultScreen()
  const exitLoader = useExitLoader()
  const total = summary.round_count
  const pct = Math.round((summary.accuracy ?? 0) * 100)
  const say = summary.correct_count === total ? 'perfect' : pct >= 80 ? 'high' : pct >= 50 ? 'mid' : 'low'
  const missed = [...new Map(summary.missed.map((m) => [m.term, m])).values()]
  const extras: { label: MessageKey; value: string }[] = []
  if (summary.duration_ms > 0) extras.push({ label: 'gamesPractice.result.time', value: seconds(summary.duration_ms) })
  if (summary.avg_response_ms != null) extras.push({ label: 'gamesPractice.result.avg', value: seconds(summary.avg_response_ms) })
  if (summary.best_streak !== undefined) extras.push({ label: 'gamesPractice.result.streak', value: formatNumber(summary.best_streak) })

  return (
    <section className="fc-result" aria-labelledby="gp-result-h">
      <TrophyArt />
      <h1 id="gp-result-h" tabIndex={-1} ref={(el) => el?.focus()} className="fc-result__title">
        {t(`flashcards.result.say.${say}` as MessageKey)}
      </h1>
      <p className="fc-result__sub">{t('gamesPractice.result.sub', { count: summary.answered, game: t(`vocabulary.games.type.${summary.game}.name`) })}</p>
      <dl className="fc-result__stats">
        <div className={`fc-result__stat is-${scoreLevel(pct)}`}>
          <dd>{formatNumber(pct / 100, { style: 'percent', maximumFractionDigits: 0 })}</dd>
          <dt>{t('flashcards.result.accuracy')}</dt>
        </div>
        <div className={`fc-result__stat is-${scoreLevel(pct)}`}>
          <dd>{`${formatNumber(summary.correct_count)} / ${formatNumber(total)}`}</dd>
          <dt>{t('vocabulary.spelling.results.correct')}</dt>
        </div>
      </dl>
      {extras.length > 0 && (
        <ul className="sp-extras">
          {extras.map((e) => (
            <li key={e.label}>
              {t(e.label)} <b>{e.value}</b>
            </li>
          ))}
        </ul>
      )}
      <div className="fc-result__missed">
        {missed.length > 0 ? (
          <>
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
          </>
        ) : (
          <p className="fc-result__none">{t('flashcards.result.noneMissed')}</p>
        )}
      </div>
      {again === 'failed' && <p className="fc-result__sync" role="status">{t('gamesPractice.againFailed')}</p>}
      <div className="fc-result__actions">
        <Button loading={again === 'sending'} onClick={onAgain}>{t('vocabulary.spelling.results.again')}</Button>
        <Button variant="secondary" onClick={exitLoader} to={GAMES_HUB}>{t('gamesPractice.backToList')}</Button>
      </div>
    </section>
  )
}
