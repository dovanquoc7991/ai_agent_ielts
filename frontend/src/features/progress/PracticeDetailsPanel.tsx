import { useId } from 'react'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import { QueryError } from '../../pages/QueryError'
import { PRACTICE_GAMES } from '../practice/games/gameCatalog'
import { SPELL_GAMES } from '../practice/spelling/spellingGames'
import { useSpellMistakes } from '../practice/spelling/useSpellMistakes'
import { usePracticeProgress } from './usePracticeProgress'

const MAX_MISTAKES = 10

interface Row {
  key: string
  cells: string[]
}

/** A titled table; the first column names the row. */
function Table({ title, head, rows }: { title: string; head?: string[]; rows: Row[] }) {
  const id = useId()
  return (
    <div>
      <h4 id={id}>{title}</h4>
      <div className="pr-table-scroll">
        <table className="pr-practice-table" aria-labelledby={id}>
          {head && (
            <thead>
              <tr>
                {head.map((label) => (
                  <th key={label} scope="col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {rows.map(({ key, cells }) => (
              <tr key={key}>
                <th scope="row">{cells[0]}</th>
                {cells.slice(1).map((cell, i) => (
                  <td key={i}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** The Practice tab of the progress details: words, spelling per type, games and the items often misspelt. */
export function PracticeDetailsPanel() {
  const { t, formatNumber } = useT()
  const practice = usePracticeProgress()
  const mistakes = useSpellMistakes()
  const { data, vocab } = practice
  /** A score of 0..100, or a dash. */
  const score = (value: number | null | undefined) => (value == null ? '–' : formatNumber(value / 100, { style: 'percent', maximumFractionDigits: 0 }))
  const scoreHead = [t('progressPage.practice.details.average'), t('progressPage.practice.details.best'), t('progressPage.practice.details.plays')]
  const worst = [...(mistakes.data?.data ?? [])].sort((a, b) => b.miss_count - a.miss_count).slice(0, MAX_MISTAKES)

  return (
    <section className="pr-details-panel" aria-labelledby="pr-practice-details-title">
      <div className="pr-details-panel__head">
        <div>
          <h3 id="pr-practice-details-title">{t('progressPage.practice.title')}</h3>
          <p>{t('progressPage.practice.details.description')}</p>
        </div>
      </div>
      {practice.isPending ? (
        <Skeleton variant="card" />
      ) : !data ? (
        <QueryError error={vocab.error} onRetry={() => void vocab.refetch()} retrying={vocab.isFetching} />
      ) : (
        <div className="pr-practice__tables">
          <Table
            title={t('progressPage.practice.details.words')}
            rows={[
              ...(['NEW', 'LEARNING', 'REVIEWING', 'MASTERED'] as const).map((state) => ({
                key: state,
                cells: [t(`progressPage.practice.details.states.${state}`), formatNumber(data.words[state])],
              })),
              ...(data.retention?.rate != null
                ? [{ key: 'retention', cells: [t('progressPage.practice.details.retention', { days: data.retention.days }), score(data.retention.rate * 100)] }]
                : []),
              { key: 'due', cells: [t('progressPage.practice.details.due'), formatNumber(data.due_today)] },
            ]}
          />
          <Table
            title={t('progressPage.practice.details.spelling')}
            head={[t('progressPage.practice.details.type'), t('progressPage.practice.details.level'), ...scoreHead]}
            rows={SPELL_GAMES.map((category) => {
              const s = practice.spellStats.find((item) => item.category === category)
              return {
                key: category,
                cells: [
                  t(`vocabulary.spelling.category.${category}.name` as MessageKey),
                  s?.level == null ? '–' : String(s.level),
                  score(s?.avg_score_pct_30d),
                  score(s?.best_score_pct),
                  formatNumber(s?.sessions ?? 0),
                ],
              }
            })}
          />
          <Table
            title={t('progressPage.practice.details.games')}
            head={[t('progressPage.practice.details.game'), ...scoreHead]}
            rows={PRACTICE_GAMES.map((game) => {
              const s = practice.gameStats.find((item) => item.game === game)
              return {
                key: game,
                cells: [t(`vocabulary.games.type.${game}.name`), score(s?.avg_score_pct_30d), score(s?.best_score_pct), formatNumber(s?.sessions ?? 0)],
              }
            })}
          />
          {worst.length > 0 && (
            <Table
              title={t('progressPage.practice.details.mistakes')}
              rows={worst.map((m) => ({ key: String(m.id), cells: [m.expected, t('progressPage.practice.details.times', { count: m.miss_count })] }))}
            />
          )}
        </div>
      )}
    </section>
  )
}
