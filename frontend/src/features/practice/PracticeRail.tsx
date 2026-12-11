import { BookA, CalendarDays, Check, Headphones, Layers, ListChecks, Play, SpellCheck, Target } from 'lucide-react'
import { Link } from 'react-router'
import type { ReactNode } from 'react'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import { MiniRing } from '../../layouts/MiniRing'
import { RailDockItem } from '../../layouts/RailDockItem'
import { RailCard } from '../schedule/RailCard'
import { useMyWords, useVocabProgress } from '../vocabulary/hooks'
import { GAMES_HUB, gamePath } from './games/gameCatalog'
import { useGameStats } from './games/useGameStats'
import { gamePath as spellingPath, MISTAKES_PAGE, SPELLING_HUB } from './spelling/spellingGames'
import { useSpellMistakes } from './spelling/useSpellMistakes'
import { useSpellStats } from './spelling/useSpellStats'
import { useStartSpellMistakes } from './spelling/useStartSpellMistakes'
// The progress bar is the Library rail's.
import '../library/library.css'
import './practiceRail.css'

const PRACTICE_HUB = '/dashboard/practice'
const VOCAB_PAGES = '/dashboard/practice/vocabulary'
const MAX_MISTAKES = 3

/** A rail widget: its card when expanded, a dock entry showing that card when collapsed. */
interface Widget {
  id: string
  label: string
  icon?: ReactNode
  visual?: ReactNode
  count?: number
  card: ReactNode
}

function Bar({ percent, label }: { percent: number; label: string }) {
  return (
    <div className="lib-rail-card__progress practice-rail__bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <span style={{ width: `${percent}%` }} />
    </div>
  )
}

/** One row of a card: the same tile as the other rail cards, with an optional mark and end note. */
function Tile({ mark, title, note, end }: { mark?: ReactNode; title: ReactNode; note: string; end?: ReactNode }) {
  return (
    <li className={mark ? 'schedule-rail-tile' : 'schedule-rail-tile practice-rail__tile--plain'}>
      {mark}
      <span className="schedule-rail-tile__copy">
        <strong>{title}</strong>
        <span>{note}</span>
      </span>
      {end}
    </li>
  )
}

const mark = (tone: 'exam' | 'course' | 'event', icon: ReactNode) => (
  <span className={`schedule-rail-tile__mark schedule-rail-mark--${tone}`} aria-hidden="true">
    {icon}
  </span>
)

/** Words whose review day has come and spelling items still to get right. */
function useDueWidget(): Widget | null {
  const { t } = useT()
  const words = useMyWords({ due: true, per_page: 1 }).data?.counts.due ?? 0
  const spelling = useSpellMistakes().data?.count ?? 0
  if (words + spelling === 0) return null
  const label = t('practiceRail.due.title')
  return {
    id: 'due',
    label,
    icon: <ListChecks size={20} />,
    count: words + spelling,
    card: (
      <RailCard id="practice-rail-due" variant="practice-due" title={label}>
        <ul className="schedule-rail-list">
          {words > 0 && (
            <Tile
              mark={mark('exam', <Layers size={18} />)}
              title={t('practiceRail.due.words')}
              note={t('practiceRail.due.wordsNote')}
              end={<span className="schedule-rail-chip schedule-rail-chip--study">{words}</span>}
            />
          )}
          {spelling > 0 && (
            <Tile
              mark={mark('event', <Headphones size={18} />)}
              title={<Link to={MISTAKES_PAGE} className="practice-rail__link">{t('practiceRail.due.spelling')}</Link>}
              note={t('practiceRail.due.spellingNote')}
              end={<span className="schedule-rail-chip schedule-rail-chip--event">{spelling}</span>}
            />
          )}
        </ul>
        <Button to={words > 0 ? '/practice/flashcards?source=review' : MISTAKES_PAGE} variant="accent" size="sm">
          {t('practiceRail.due.action')}
        </Button>
      </RailCard>
    ),
  }
}

function useGoalWidget(): Widget | null {
  const { t } = useT()
  const goal = useVocabProgress().data?.goal
  if (!goal || goal.daily_new_cards <= 0) return null
  const label = t('practiceRail.goal.title')
  const percent = Math.min(100, Math.round((goal.new_today / goal.daily_new_cards) * 100))
  return {
    id: 'goal',
    label,
    visual: <MiniRing percent={percent} label={t('practiceRail.goal.progress')} />,
    card: (
      <RailCard id="practice-rail-goal" variant="practice-goal" title={label}>
        <ul className="schedule-rail-list">
          <Tile
            mark={<MiniRing percent={percent} label={t('practiceRail.goal.progress')} />}
            title={t('practiceRail.goal.newWords')}
            note={t('practiceRail.goal.newWordsValue', { done: goal.new_today, goal: goal.daily_new_cards })}
          />
          <Tile
            mark={mark('course', <Check size={18} />)}
            title={t('practiceRail.goal.reviews')}
            note={t('practiceRail.goal.reviewsValue', { count: goal.reviewed_today })}
          />
        </ul>
      </RailCard>
    ),
  }
}

function useWordsWidget(): Widget | null {
  const { t } = useT()
  const words = useVocabProgress().data?.words
  if (!words || words.total === 0) return null
  const label = t('practiceRail.words.title')
  const summary = t('practiceRail.words.mastered', { count: words.MASTERED, total: words.total })
  return {
    id: 'words',
    label,
    icon: <BookA size={20} />,
    card: (
      <RailCard id="practice-rail-words" variant="practice-words" title={label}>
        <div className="practice-rail__panel">
          <strong>{summary}</strong>
          <Bar percent={Math.round((words.MASTERED / words.total) * 100)} label={summary} />
          <dl className="practice-rail__states">
            {(
              [
                ['practiceRail.words.new', words.NEW],
                ['practiceRail.words.learning', words.LEARNING],
                ['practiceRail.words.reviewing', words.REVIEWING],
              ] as const
            ).map(([key, value]) => (
              <div key={key}>
                <dt>{t(key)}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </RailCard>
    ),
  }
}

/** The game played most recently (spelling, games, or either on the hub). Hidden on that game's own overview. */
function useResumeWidget(path: string): Widget | null {
  const { t } = useT()
  const spelling = useSpellStats().data
  const games = useGameStats().data
  const onHub = path === PRACTICE_HUB
  const fromSpelling = onHub || path.startsWith(SPELLING_HUB)
  const fromGames = onHub || path.startsWith(GAMES_HUB)
  const played = [
    ...(fromSpelling ? (spelling ?? []) : []).map((s) => ({
      to: spellingPath(s.category),
      title: t('practiceRail.resume.spelling', { name: t(`vocabulary.spelling.category.${s.category}.name` as MessageKey) }),
      note:
        s.level == null
          ? t('practiceRail.resume.plays', { count: s.sessions })
          : t('practiceRail.resume.level', { level: s.level, count: s.sessions }),
      score: s.last_score_pct,
      at: s.last_played_at,
    })),
    ...(fromGames ? (games ?? []) : []).map((s) => ({
      to: gamePath(s.game),
      title: t('practiceRail.resume.game', { name: t(`vocabulary.games.type.${s.game}.name`) }),
      note: t('practiceRail.resume.plays', { count: s.sessions }),
      score: s.last_score_pct,
      at: s.last_played_at,
    })),
  ]
  const last = played.filter((p) => p.at).sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))[0]
  if (!last || last.to === path) return null
  const label = t('practiceRail.resume.title')
  return {
    id: 'resume',
    label,
    icon: <Play size={20} />,
    card: (
      <RailCard id="practice-rail-resume" variant="practice-resume" title={label}>
        <p className="lib-rail-card__resource">{last.title}</p>
        <div className="lib-rail-card__meta">
          <span>{last.note}</span>
          {last.score != null && <span>{last.score}%</span>}
        </div>
        {last.score != null && <Bar percent={last.score} label={t('practiceRail.resume.lastScore')} />}
        <Button to={last.to} variant="accent" size="sm" className="practice-rail__action">
          {t('practiceRail.resume.action')}
        </Button>
      </RailCard>
    ),
  }
}

function MistakesCard({ title, rows }: { title: string; rows: { id: number; expected: string; category: string; miss_count: number }[] }) {
  const { t } = useT()
  const start = useStartSpellMistakes()
  return (
    <RailCard id="practice-rail-mistakes" variant="practice-mistakes" title={title}>
      <ul className="schedule-rail-list">
        {rows.map((m) => (
          <Tile
            key={m.id}
            title={<span className="spell-value">{m.expected}</span>}
            note={t(`vocabulary.spelling.category.${m.category}.name` as MessageKey)}
            end={<span className="schedule-rail-chip practice-rail__chip--missed">{t('practiceRail.mistakes.times', { count: m.miss_count })}</span>}
          />
        ))}
      </ul>
      <Button variant="accent" size="sm" loading={start.isPending} onClick={start.begin}>
        {t('practiceRail.mistakes.action')}
      </Button>
    </RailCard>
  )
}

function useMistakesWidget(path: string): Widget | null {
  const { t } = useT()
  const all = useSpellMistakes().data?.data ?? []
  if (!path.startsWith(SPELLING_HUB) || all.length === 0) return null
  const rows = [...all].sort((a, b) => b.miss_count - a.miss_count).slice(0, MAX_MISTAKES)
  const label = t('practiceRail.mistakes.title')
  return { id: 'mistakes', label, icon: <SpellCheck size={20} />, card: <MistakesCard title={label} rows={rows} /> }
}

function useForecastWidget(path: string): Widget | null {
  const { t, locale, formatDate } = useT()
  const days = useVocabProgress().data?.forecast_7d ?? []
  const max = Math.max(0, ...days.map((d) => d.due))
  if (!path.startsWith(VOCAB_PAGES) || max === 0) return null
  const label = t('practiceRail.forecast.title')
  return {
    id: 'forecast',
    label,
    icon: <CalendarDays size={20} />,
    card: (
      <RailCard id="practice-rail-forecast" variant="practice-forecast" title={label}>
        <ul className="practice-rail__panel practice-rail__days">
          {days.map((d) => {
            // The date has no time: read and shown in UTC so the weekday does not shift.
            // Vietnamese short names ("Thứ 2") wrap in a narrow column; the narrow ones ("T2") are still distinct.
            const day = formatDate(d.date, { weekday: locale === 'vi' ? 'narrow' : 'short', timeZone: 'UTC' })
            return (
              <li key={d.date} aria-label={t('practiceRail.forecast.day', { day, count: d.due })}>
                <span aria-hidden="true">{d.due}</span>
                <i aria-hidden="true" style={{ height: `${Math.round((d.due / max) * 40)}px` }} />
                <span aria-hidden="true">{day}</span>
              </li>
            )
          })}
        </ul>
      </RailCard>
    ),
  }
}

/**
 * Right rail of the Practice pages. A card without data (or whose request failed) is not shown. In the collapsed rail
 * each card is a dock entry.
 */
export function PracticeRail({ path, collapsed = false }: { path: string; collapsed?: boolean }) {
  const widgets = [
    useDueWidget(),
    useResumeWidget(path),
    useMistakesWidget(path),
    useForecastWidget(path),
    useGoalWidget(),
    useWordsWidget(),
  ].filter((w): w is Widget => w !== null)

  if (collapsed) {
    return (
      <>
        {widgets.map((w) => (
          <RailDockItem key={w.id} label={w.label} icon={w.icon ?? <Target size={20} />} visual={w.visual} count={w.count}>
            {w.card}
          </RailDockItem>
        ))}
      </>
    )
  }
  return (
    <div className="practice-rail">
      {widgets.map((w) => (
        <div key={w.id}>{w.card}</div>
      ))}
    </div>
  )
}
