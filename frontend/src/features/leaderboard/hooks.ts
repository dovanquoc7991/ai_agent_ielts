import { useQuery } from '@tanstack/react-query'
import {
  getLastWeek,
  getLeaderboard,
  queryKeys,
  type LeaderboardPeriod,
} from '../../api'

/** Ranks move with other learners' activity, so every visit reads them again. */
const LIVE = { staleTime: 30_000, refetchOnMount: 'always' } as const

export function useLeaderboard(period: LeaderboardPeriod) {
  return useQuery({ queryKey: queryKeys.leaderboard.board(period), queryFn: ({ signal }) => getLeaderboard(period, signal), ...LIVE })
}

export function useLastWeek() {
  return useQuery({ queryKey: queryKeys.leaderboard.lastWeek, queryFn: ({ signal }) => getLastWeek(signal), ...LIVE })
}
