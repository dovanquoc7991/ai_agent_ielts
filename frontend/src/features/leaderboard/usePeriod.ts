import { useSearchParams } from 'react-router'
import type { LeaderboardPeriod } from '../../api'

export const PERIODS = ['day', 'week', 'all'] as const

/** The board on screen, kept in `?tab=` so that the page and the right rail agree. */
export function usePeriod(): [LeaderboardPeriod, (period: LeaderboardPeriod) => void] {
  const [params, setParams] = useSearchParams()
  const period = PERIODS.find((p) => p === params.get('tab')) ?? 'week'
  return [period, (next) => setParams(next === 'week' ? {} : { tab: next }, { replace: true })]
}
