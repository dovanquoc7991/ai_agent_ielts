import { Button } from '../../../components/ui/Button'
import type { SpellSummary } from '../../../api'
import { useT } from '../../../i18n/i18nContext'
import type { MessageKey } from '../../../i18n/types'
import { DiffView } from '../../vocabulary/SpellDiff'
import { confusionText } from '../../vocabulary/spellLogic'
import { TrophyArt } from '../flashcards/TrophyArt'
import { useResultScreen } from '../flashcards/practiceActive'
import { useExitLoader } from '../loading/loaderContext'
import { backPathOf, scoreLevel, SPELLING_HUB } from './spellingGames'
import './spelling.css'

/** Seconds with one decimal ("4.8 s"), or minutes and seconds from a minute on. */
function seconds(ms: number): string {
  const s = ms / 1000
  return s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : `${s.toFixed(1)}`
}

/** The page after the last item: a cheer, the score, the recorded numbers and the items to look at again. */
export function SpellingResult({ summary, again, onAgain }: { summary: SpellSummary; again: 'idle' | 'sending' | 'failed'; onAgain: () => void }) {
  const { t, formatNumber } = useT()
  useResultScreen()
  const exitLoader = useExitLoader()
  const pct = summary.score_pct ?? 0
  const total = summary.item_count
  const say = summary.correct_count === total ? 'perfect' : pct >= 80 ? 'high' : pct >= 50 ? 'mid' : 'low'
  const missed = summary.results.filter((r) => !r.correct)
  const extras: { label: MessageKey; value: string }[] = []
  if (summary.duration_ms !== undefined && summary.duration_ms > 0) extras.push({ label: 'spellingPractice.result.time', value: seconds(summary.duration_ms) })
  if (summary.avg_response_ms != null) extras.push({ label: 'spellingPractice.result.avg', value: seconds(summary.avg_response_ms) })
  if (summary.best_streak !== undefined) extras.push({ label: 'spellingPractice.result.streak', value: formatNumber(summary.best_streak) })
  if (summary.assisted_count !== undefined) extras.push({ label: 'spellingPractice.result.hints', value: formatNumber(summary.assisted_count) })

  return (
    <section className="fc-result" aria-labelledby="sp-result-h">
      <TrophyArt />
      <h1 id="sp-result-h" tabIndex={-1} ref={(el) => el?.focus()} className="fc-result__title">
        {t(`flashcards.result.say.${say}` as MessageKey)}
      </h1>
      <p className="fc-result__sub">
        {summary.category === 'WEAK_SPOTS'
          ? t('spellingPractice.result.subMistakes', { count: summary.answered })
          : t('spellingPractice.result.sub', { count: summary.answered, game: t(`vocabulary.spelling.category.${summary.category}.name` as MessageKey), level: summary.level })}
      </p>
      <dl className="fc-result__stats">
        <div className={`fc-result__stat is-${scoreLevel(pct)}`}>
          <dd>{formatNumber(pct / 100, { style: 'percent', maximumFractionDigits: 0 })}</dd>
          <dt>{t('flashcards.result.accuracy')}</dt>
        </div>
        <div className={`fc-result__stat is-${scoreLevel(pct)}`}>
          <dd>{`${formatNumber(summary.correct_count ?? 0)} / ${formatNumber(total)}`}</dd>
          <dt>{t('vocabulary.spelling.results.correct')}</dt>
        </div>
        <div className="fc-result__stat is-mid">
          <dd>{t('vocabulary.spelling.results.xpValue', { xp: formatNumber(summary.xp_awarded) })}</dd>
          <dt>{t('vocabulary.spelling.results.xpEarned')}</dt>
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
      {summary.confusions.length > 0 && (
        <div className="fc-result__missed">
          <h2>{t('vocabulary.spelling.results.confusions')}</h2>
          <ul className="sp-pairs">
            {summary.confusions.map((c) => (
              <li key={`${c.kind}-${c.expected}-${c.actual}`}>{confusionText(t, c)}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="fc-result__missed">
        {missed.length > 0 ? (
          <>
            <h2>{t('spellingPractice.result.review')}</h2>
            <p className="fc-result__count">{t('flashcards.result.missedCount', { count: missed.length })}</p>
            <ol className="fc-result__list">
              {missed.map((r) => (
                <li key={r.position}>
                  <span className="fc-result__num" aria-hidden="true">{r.position}</span>
                  <div className="fc-result__word">
                    <p><strong className="spell-value">{r.expected}</strong></p>
                    <p className="fc-result__meaning">
                      {r.answered ? t('vocabulary.spelling.play.youTyped') : t('vocabulary.spelling.results.notAnswered')}{' '}
                      {r.answered && <span className="spell-value">{r.given || t('vocabulary.spelling.play.nothing')}</span>}
                    </p>
                    {r.answered && <DiffView diff={r.diff} />}
                  </div>
                </li>
              ))}
            </ol>
          </>
        ) : (
          <p className="fc-result__none">{t('flashcards.result.noneMissed')}</p>
        )}
      </div>
      {again === 'failed' && <p className="fc-result__sync" role="status">{t('vocabulary.spelling.results.againFailed')}</p>}
      <div className="fc-result__actions">
        <Button loading={again === 'sending'} onClick={onAgain}>{t('vocabulary.spelling.results.again')}</Button>
        {summary.category === 'WEAK_SPOTS' && <Button variant="secondary" onClick={exitLoader} to={backPathOf(summary.category)}>{t('spellingPractice.backToMistakes')}</Button>}
        <Button variant="secondary" onClick={exitLoader} to={SPELLING_HUB}>{t('spellingPractice.backToList')}</Button>
      </div>
    </section>
  )
}
