import { BookOpen, Briefcase, ChevronRight, Cpu, Leaf, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router'
import type { VocabDeck } from '../../api'
import { Button } from '../../components/ui/Button'
import { Emoji } from '../../components/ui/Emoji'
import { ErrorState } from '../../components/ui/ErrorState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { useOverview } from '../account/hooks'
import { useVocabDecks } from '../vocabulary/hooks'
import { DECK_HUES, type VocabHue } from '../vocabulary/vocabLogic'
import { DonutChart } from './charts/DonutChart'
import { DashboardCard, SoonButton } from './DashboardCard'
import { CONTINUE_LEARNING, SKILL_EMOJI } from './sampleData'

/** Decorative bar; the visible percentage text carries the value. */
export function ProgressBar({ percent }: { percent: number }) {
  return (
    <span className="dh-bar" aria-hidden="true">
      <span className="dh-bar__fill" style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} />
    </span>
  )
}

export function ContinueLearningBlock() {
  const { t, formatNumber } = useT()
  return (
    <DashboardCard id="continue" emoji="books" title={t('dashboardHome.continueLearning.title')} status="sample">
      <ul className="dh-list">
        {CONTINUE_LEARNING.map((item) => {
          const name = t(item.nameKey)
          return (
            <li key={item.id} className="dh-activity">
              <Emoji name={SKILL_EMOJI[item.skill]} size={20} />
              <div className="dh-activity__main">
                <p className="dh-activity__name">{name}</p>
                <ProgressBar percent={item.percent} />
                <p className="dh-activity__meta">
                  {t('dashboardHome.continueLearning.progress', { percent: formatNumber(item.percent) })}
                </p>
              </div>
              <SoonButton label={t('dashboardHome.continueLearning.actionLabel', { name })}>
                {t('dashboardHome.continueLearning.action')}
              </SoonButton>
            </li>
          )
        })}
      </ul>
    </DashboardCard>
  )
}

type CoverTone = 'violet' | 'mint' | 'peach' | 'sky' | 'rose' | 'amber'

const DECK_COVER_TONE: Record<VocabHue, CoverTone> = {
  violet: 'violet',
  teal: 'mint',
  amber: 'peach',
  rose: 'rose',
  sky: 'sky',
}

const DECK_ART: Record<string, { hue: VocabHue; tone: CoverTone; icon: LucideIcon }> = {
  environment: { hue: 'teal', tone: 'mint', icon: Leaf },
  'work-career': { hue: 'amber', tone: 'peach', icon: Briefcase },
  technology: { hue: 'sky', tone: 'sky', icon: Cpu },
}

function VocabularyDeck({ deck, index }: { deck: VocabDeck; index: number }) {
  const { t, formatNumber } = useT()
  const art = deck.topic ? DECK_ART[deck.topic] : undefined
  const Icon = art?.icon ?? BookOpen
  const hue = art?.hue ?? DECK_HUES[index % DECK_HUES.length]
  const tone = art?.tone ?? DECK_COVER_TONE[hue]
  return (
    <li className="dh-vocab__deck">
      <Link to={`/dashboard/vocabulary/decks/${encodeURIComponent(deck.id)}`} className="dh-vocab__deck-link">
        <span className={`dh-vocab__cover lib-card__cover lib-card__cover--${tone}`} data-hue={hue} aria-hidden="true">
          <Icon size={28} strokeWidth={1.6} />
        </span>
        <span className="dh-vocab__deck-copy">
          <span className="dh-vocab__deck-title">{deck.title}</span>
          <span className="dh-vocab__deck-meta">
            {deck.level && <span>{deck.level}</span>}
            {deck.level && <span aria-hidden="true">·</span>}
            <span>{t('dashboardHome.vocabulary.deckWordCount', { count: formatNumber(deck.word_count) })}</span>
          </span>
        </span>
      </Link>
    </li>
  )
}

/** Vocabulary decks and progress from the existing vocabulary and account overview APIs. */
export function VocabularyBlock() {
  const { t, formatNumber } = useT()
  const overviewQuery = useOverview()
  const decksQuery = useVocabDecks({ sort: 'newest' })
  const v = overviewQuery.data?.vocabulary
  const decks = [...(decksQuery.data?.data ?? [])]
    .filter((deck) => deck.kind === 'SYSTEM')
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, 3)

  const activeCount = (v?.learning ?? 0) + (v?.reviewing ?? 0)
  const rows = v
    ? [
        { key: 'mastered', label: t('dashboardHome.vocabulary.mastered'), value: v.mastered, token: 'success' },
        { key: 'learning', label: t('dashboardHome.vocabulary.learning'), value: activeCount, token: 'step-b-fg' },
        { key: 'new', label: t('dashboardHome.vocabulary.new'), value: v.new, token: 'warning' },
      ]
    : []

  let deckContent
  if (decksQuery.isPending) {
    deckContent = (
      <ul className="dh-vocab__decks" aria-busy="true">
        {Array.from({ length: 3 }, (_, index) => (
          <li className="dh-vocab__deck-skeleton" key={index}>
            <Skeleton variant="rect" height={84} />
            <Skeleton variant="text" width="72%" />
            <Skeleton variant="text" width="48%" />
          </li>
        ))}
      </ul>
    )
  } else if (decksQuery.isError || !decksQuery.data) {
    deckContent = (
      <ErrorState
        variant="inline"
        title={t('dashboardHome.vocabulary.loadDecksError')}
        message={t('dashboardHome.vocabulary.loadDecksErrorText')}
        retryLabel={t('common.tryAgain')}
        retrying={decksQuery.isFetching}
        onRetry={() => void decksQuery.refetch()}
      />
    )
  } else if (decks.length === 0) {
    deckContent = <p className="dh-muted">{t('dashboardHome.vocabulary.noDecks')}</p>
  } else {
    deckContent = (
      <ul className="dh-vocab__decks">
        {decks.map((deck, index) => (
          <VocabularyDeck key={deck.id} deck={deck} index={index} />
        ))}
      </ul>
    )
  }

  let progressContent
  if (overviewQuery.isError || (!overviewQuery.isPending && !overviewQuery.data)) {
    progressContent = (
      <ErrorState
        variant="inline"
        title={t('dashboardHome.vocabulary.loadError')}
        message={t('dashboardHome.vocabulary.loadErrorText')}
        retryLabel={t('common.tryAgain')}
        retrying={overviewQuery.isFetching}
        onRetry={() => void overviewQuery.refetch()}
      />
    )
  } else if (overviewQuery.isPending) {
    progressContent = (
      <div className="dh-vocab__summary-skeleton" aria-busy="true">
        <Skeleton className="dh-vocab__donut-skeleton" width={64} height={64} />
        <div>
          <Skeleton variant="text" width="65%" />
          <Skeleton variant="text" width="90%" />
        </div>
        <Skeleton variant="rect" width={132} height={40} />
      </div>
    )
  } else {
    const progress = v ?? { due_today: 0, new: 0, learning: 0, reviewing: 0, mastered: 0, total: 0 }
    progressContent = (
      <div className="dh-vocab__summary">
        <DonutChart
          size={64}
          segments={rows.map(({ key, value, token }) => ({ key, value, token }))}
          center={
            <>
              <span className="dh-donut__value dh-donut__value--word">{formatNumber(progress.total)}</span>
              <span className="dh-donut__label">{t('dashboardHome.vocabulary.wordsLabel')}</span>
            </>
          }
          summary={t('dashboardHome.vocabulary.summary', {
            due: formatNumber(progress.due_today),
            new: formatNumber(progress.new),
            learning: formatNumber(progress.learning + progress.reviewing),
            mastered: formatNumber(progress.mastered),
          })}
        />
        <div className="dh-vocab__progress-copy">
          <p className="dh-vocab__total">
            {t('dashboardHome.vocabulary.totalWords', { count: formatNumber(progress.total) })}
          </p>
          <ul className="dh-vocab__stats">
            {rows.map((row) => (
              <li className="dh-vocab__stat" key={row.key}>
                {row.label} {formatNumber(row.value)}
              </li>
            ))}
          </ul>
        </div>
        {progress.due_today > 0 ? (
          <Button className="dh-vocab__button" to="/dashboard/vocabulary/review">
            {t('dashboardHome.vocabulary.reviewCount', { count: formatNumber(progress.due_today) })}
          </Button>
        ) : (
          <Button className="dh-vocab__button" variant="secondary" to="/dashboard/vocabulary/learn">
            {t('dashboardHome.vocabulary.learn')}
          </Button>
        )}
      </div>
    )
  }

  return (
    <DashboardCard
      id="vocab"
      title={t('dashboardHome.vocabulary.title')}
      action={
        <Link to="/dashboard/vocabulary" className="dh-card__action-link">
          {t('dashboardHome.vocabulary.browse')}
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
      }
      className="dh-card--vocab"
    >
      <div className="dh-vocab">
        {deckContent}
        {progressContent}
      </div>
    </DashboardCard>
  )
}
