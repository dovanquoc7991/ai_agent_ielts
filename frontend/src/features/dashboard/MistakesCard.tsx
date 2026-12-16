import { Button } from '../../components/ui/Button'
import { ErrorState } from '../../components/ui/ErrorState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { MISTAKES_PAGE } from '../practice/spelling/spellingGames'
import { useSpellMistakes } from '../practice/spelling/useSpellMistakes'
import { useMyWords } from '../vocabulary/hooks'
import { DashboardCard } from './DashboardCard'

/**
 * Review card: learned words whose review day has come (not the ones answered wrong). Only when there are none
 * does it offer the mistakes (words and spelling) instead.
 */
export function MistakesCard() {
  const { t, formatNumber } = useT()
  const spelling = useSpellMistakes()
  const words = useMyWords({ due: true, missed: false, per_page: 1 })
  const ready = spelling.data && words.data
  const due = words.data?.meta.total ?? 0
  const mistakes = (spelling.data?.count ?? 0) + (words.data?.counts.missed ?? 0)
  const view = !ready || due > 0 ? 'review' : mistakes > 0 ? 'mistakes' : 'empty'
  const count = view === 'review' ? due : mistakes
  // The sentence is translated whole; the number is picked out of it to be highlighted.
  const [before, after] = t(view === 'mistakes' ? 'dashboardHome.mistakes.count' : 'dashboardHome.mistakes.dueCount', { count: '|' }).split('|')
  const action = {
    review: { to: '/practice/flashcards?source=due', label: t('dashboardHome.mistakes.dueAction') },
    mistakes: { to: MISTAKES_PAGE, label: t('dashboardHome.mistakes.mistakesAction') },
    empty: { to: '/dashboard/practice', label: t('dashboardHome.mistakes.action') },
  }[view]

  return (
    <DashboardCard
      id="mistakes"
      title={t(view === 'mistakes' ? 'dashboardHome.mistakes.mistakesTitle' : 'dashboardHome.mistakes.title')}
      className="dh-card--mistakes"
    >
      {!ready ? (
        spelling.isError || words.isError ? (
          <ErrorState
            variant="inline"
            title={t('dashboardHome.mistakes.loadError')}
            message={t('dashboardHome.plan.loadErrorText')}
            retryLabel={t('common.tryAgain')}
            onRetry={() => void Promise.all([spelling.refetch(), words.refetch()])}
          />
        ) : (
          <div aria-busy="true">
            <Skeleton variant="text" lines={2} />
          </div>
        )
      ) : (
        <div className="dh-mistakes">
          <p className="dh-mistakes__text">
            {view === 'empty' ? (
              t('dashboardHome.mistakes.empty')
            ) : (
              <>
                {before}
                <strong className="dh-mistakes__number">{formatNumber(count)}</strong>
                {after}
              </>
            )}
          </p>
          <Button size="sm" variant="accent" to={action.to}>
            {action.label}
          </Button>
        </div>
      )}
    </DashboardCard>
  )
}
