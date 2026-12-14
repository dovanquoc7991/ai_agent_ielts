import { Button } from '../../components/ui/Button'
import { ErrorState } from '../../components/ui/ErrorState'
import { Skeleton } from '../../components/ui/Skeleton'
import { useT } from '../../i18n/i18nContext'
import { useSpellMistakes } from '../practice/spelling/useSpellMistakes'
import { useMyWords } from '../vocabulary/hooks'
import { DashboardCard } from './DashboardCard'

/** How many things are waiting to be fixed (spelling mistakes and due words), and the way to practice. */
export function MistakesCard() {
  const { t, formatNumber } = useT()
  const spelling = useSpellMistakes()
  const words = useMyWords({ due: true, per_page: 1 })
  const ready = spelling.data && words.data
  const count = ready ? spelling.data.count + (words.data.counts.due ?? 0) : 0
  // The sentence is translated whole; the number is picked out of it to be highlighted.
  const [before, after] = t('dashboardHome.mistakes.count', { count: '|' }).split('|')

  return (
    <DashboardCard id="mistakes" title={t('dashboardHome.mistakes.title')} className="dh-card--mistakes">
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
            {count === 0 ? (
              t('dashboardHome.mistakes.empty')
            ) : (
              <>
                {before}
                <strong className="dh-mistakes__number">{formatNumber(count)}</strong>
                {after}
              </>
            )}
          </p>
          <Button size="sm" variant="accent" to="/dashboard/practice">
            {t('dashboardHome.mistakes.action')}
          </Button>
        </div>
      )}
    </DashboardCard>
  )
}
