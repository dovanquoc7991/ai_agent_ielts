import { Flame } from 'lucide-react'
import { USER_WORD_STATES } from '../../api'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Emoji } from '../../components/ui/Emoji'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { QueryError } from '../../pages/QueryError'
import { Seo } from '../../seo'
import { useVocabProgress } from './hooks'
import { STATE_KEY, localDate } from './vocabLogic'
import { CountUp } from './VocabEffects'
import { VocabHero, VocabularyNav } from './VocabularyShared'
import './vocabulary.css'

/** Decorative bar: the number in the same row carries the value. */
function Bar({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0
  return (
    <span className="vocab-bar" aria-hidden="true">
      <span className="vocab-bar__fill" style={{ width: `${pct}%` }} />
    </span>
  )
}

/** VOC-60 basics: words per level, goal, streak, 14-day accuracy and the 7-day due forecast. */
export default function VocabProgressPage() {
  const { t, formatNumber, formatDate } = useT()
  const query = useVocabProgress()
  const p = query.data
  const pct = (v: number | null) => (v === null ? t('vocabulary.progress.none') : formatNumber(v, { style: 'percent', maximumFractionDigits: 0 }))
  const labAccuracy = p?.lab_accuracy_30d ?? []
  const day = (iso: string) => formatDate(localDate(iso), { weekday: 'short', day: 'numeric', month: 'short' })

  return (
    <div className="vocab-page">
      <Seo title={t('vocabulary.progress.title')} noindex canonicalPath={false} />
      <VocabHero title={t('vocabulary.progress.title')} lead={t('vocabulary.progress.description')} emoji="bar-chart" hue="sky" />
      <VocabularyNav />
      {query.isPending ? (
        <div className="vocab-stats" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} variant="card" height={120} />
          ))}
        </div>
      ) : query.isError || !p ? (
        <QueryError error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : p.words.total === 0 ? (
        <EmptyState
          className="vocab-empty"
          icon={<Emoji name="bar-chart" size={48} />}
          title={t('vocabulary.progress.empty.title')}
          description={t('vocabulary.progress.empty.text')}
          action={<Button to="/dashboard/vocabulary">{t('vocabulary.review.empty.browse')}</Button>}
        />
      ) : (
        <>
          <section className="vocab-stats" aria-label={t('vocabulary.progress.summary')}>
            <Card padding="md" className="vocab-stat" data-hue="amber">
              <p className="vocab-stats__label">
                <Emoji name="stopwatch" size={22} /> {t('vocabulary.progress.dueToday')}
              </p>
              <p className="vocab-stats__value">
                <CountUp value={p.due_today} text={formatNumber} />
              </p>
              {p.due_today > 0 && (
                <Button size="sm" to="/dashboard/vocabulary/review">
                  {t('vocabulary.progress.reviewNow')}
                </Button>
              )}
            </Card>
            <Card padding="md" className="vocab-stat" data-hue="teal">
              <p className="vocab-stats__label">
                <Emoji name="bullseye" size={22} /> {t('vocabulary.progress.goal')}
              </p>
              <p className="vocab-stats__value">
                {t('vocabulary.progress.goalValue', { done: formatNumber(p.goal.new_today), goal: formatNumber(p.goal.daily_new_cards) })}
              </p>
              <Badge tone={p.goal.met_today ? 'success' : 'neutral'}>
                {t(p.goal.met_today ? 'vocabulary.progress.goalMet' : 'vocabulary.progress.goalNotMet')}
              </Badge>
            </Card>
            <Card padding="md" className="vocab-stat" data-hue="rose">
              <p className="vocab-stats__label">
                <Flame size={20} aria-hidden="true" /> {t('vocabulary.progress.streak')}
              </p>
              <p className="vocab-stats__value">{t('vocabulary.progress.days', { count: formatNumber(p.streak.current) })}</p>
              <p className="vocab-card__note">{t('vocabulary.progress.longest', { count: formatNumber(p.streak.longest) })}</p>
              <p className="vocab-card__note">{t('vocabulary.xp.freezes', { count: formatNumber(p.streak.freezes_available) })}</p>
              <p className="vocab-card__note">{t('vocabulary.xp.freezesHelp')}</p>
            </Card>
            <Card padding="md" className="vocab-stat" data-hue="violet">
              <p className="vocab-stats__label">
                <Emoji name="sparkles" size={22} /> {t('vocabulary.xp.title')}
              </p>
              <p className="vocab-stats__value">{t('vocabulary.xp.level', { level: formatNumber(p.xp.level) })}</p>
              <p className="vocab-card__note">{t('vocabulary.xp.total', { xp: formatNumber(p.xp.xp_total) })}</p>
              <p className="vocab-card__note">
                {p.xp.xp_to_next === null ? t('vocabulary.xp.top') : t('vocabulary.xp.toNext', { xp: formatNumber(p.xp.xp_to_next) })}
              </p>
              <p className="vocab-card__note">{t('vocabulary.xp.today', { xp: formatNumber(p.xp.today) })}</p>
            </Card>
            <Card padding="md" className="vocab-stat" data-hue="sky">
              <p className="vocab-stats__label">
                <Emoji name="light-bulb" size={22} /> {t('vocabulary.progress.accuracy')}
              </p>
              <p className="vocab-stats__value">{pct(p.accuracy_14d)}</p>
              <p className="vocab-card__note">{t('vocabulary.progress.accuracyHint')}</p>
            </Card>
            {p.retention && (
              <Card padding="md" className="vocab-stat" data-hue="teal">
                <p className="vocab-stats__label">
                  <Emoji name="bullseye" size={22} /> {t('vocabulary.progress.retention')}
                </p>
                <p className="vocab-stats__value">{pct(p.retention.rate)}</p>
                <p className="vocab-card__note">
                  {p.retention.rate === null
                    ? t('vocabulary.progress.retentionNone')
                    : t('vocabulary.progress.retentionHint', { days: formatNumber(p.retention.days), reviews: formatNumber(p.retention.reviews) })}
                </p>
              </Card>
            )}
            {p.words_learned_7d !== undefined && (
              <Card padding="md" className="vocab-stat" data-hue="amber">
                <p className="vocab-stats__label">
                  <Emoji name="books" size={22} /> {t('vocabulary.progress.learned7d')}
                </p>
                <p className="vocab-stats__value">{formatNumber(p.words_learned_7d)}</p>
                <p className="vocab-card__note">{t('vocabulary.progress.learned7dHint')}</p>
              </Card>
            )}
          </section>

          <section className="vocab-section" aria-labelledby="vp-words">
            <h2 id="vp-words">{t('vocabulary.progress.words')}</h2>
            <table className="vocab-table">
              <caption className="visually-hidden">{t('vocabulary.progress.words')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('vocabulary.progress.level')}</th>
                  <th scope="col">{t('vocabulary.progress.count')}</th>
                  <th scope="col" aria-hidden="true" />
                </tr>
              </thead>
              <tbody>
                {USER_WORD_STATES.map((s) => (
                  <tr key={s}>
                    <th scope="row">{t(STATE_KEY[s])}</th>
                    <td>{formatNumber(p.words[s])}</td>
                    <td className="vocab-table__bar">
                      <Bar value={p.words[s]} max={p.words.total} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="vocab-counts">{t('vocabulary.myWords.extraCounts', { leech: p.words.leech, suspended: p.words.suspended })}</p>
          </section>

          {labAccuracy.length > 0 && (
            <section className="vocab-section" aria-labelledby="vp-lab">
              <h2 id="vp-lab">{t('vocabulary.progress.lab')}</h2>
              <table className="vocab-table">
                <caption className="visually-hidden">{t('vocabulary.progress.lab')}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t('vocabulary.progress.labCategory')}</th>
                    <th scope="col">{t('vocabulary.progress.labCorrect')}</th>
                    <th scope="col">{t('vocabulary.progress.accuracy')}</th>
                    <th scope="col" aria-hidden="true" />
                  </tr>
                </thead>
                <tbody>
                  {labAccuracy.map((c) => (
                    <tr key={c.category}>
                      <th scope="row">{t(`vocabulary.spelling.category.${c.category}.name`)}</th>
                      <td>{t('vocabulary.spelling.history.correct', { correct: formatNumber(c.correct), total: formatNumber(c.answered) })}</td>
                      <td>{pct(c.accuracy)}</td>
                      <td className="vocab-table__bar">
                        <Bar value={c.correct} max={c.answered} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <section className="vocab-section" aria-labelledby="vp-forecast">
            <h2 id="vp-forecast">{t('vocabulary.progress.forecast')}</h2>
            <table className="vocab-table">
              <caption className="visually-hidden">{t('vocabulary.progress.forecast')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('vocabulary.progress.date')}</th>
                  <th scope="col">{t('vocabulary.progress.due')}</th>
                  <th scope="col" aria-hidden="true" />
                </tr>
              </thead>
              <tbody>
                {p.forecast_7d.map((d) => (
                  <tr key={d.date}>
                    <th scope="row">{day(d.date)}</th>
                    <td>{formatNumber(d.due)}</td>
                    <td className="vocab-table__bar">
                      <Bar value={d.due} max={Math.max(1, ...p.forecast_7d.map((x) => x.due))} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="vocab-section" aria-labelledby="vp-14">
            <h2 id="vp-14">{t('vocabulary.progress.last14')}</h2>
            <table className="vocab-table">
              <caption className="visually-hidden">{t('vocabulary.progress.last14')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('vocabulary.progress.date')}</th>
                  <th scope="col">{t('vocabulary.progress.reviews')}</th>
                  <th scope="col">{t('vocabulary.progress.accuracy')}</th>
                  <th scope="col" aria-hidden="true" />
                </tr>
              </thead>
              <tbody>
                {p.last_14_days.map((d) => (
                  <tr key={d.date}>
                    <th scope="row">{day(d.date)}</th>
                    <td>{formatNumber(d.reviews)}</td>
                    <td>{pct(d.accuracy)}</td>
                    <td className="vocab-table__bar">
                      <Bar value={d.reviews} max={Math.max(1, ...p.last_14_days.map((x) => x.reviews))} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  )
}
