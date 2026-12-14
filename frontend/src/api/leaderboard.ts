import type { AvatarEmoji, AvatarPreset } from './auth'
import { api } from './client'

/** XP boards (ADR-021). */

const L = '/api/v1/leaderboard'

export type LeaderboardPeriod = 'day' | 'week' | 'all'

export interface LeaderboardEntry {
  rank: number
  /** A random public key, never a user id. */
  key: string
  nickname: string | null
  /** Shown when there is no nickname. */
  code: string
  avatar_url: string | null
  /** The chosen preset or emoji, as on the user object; used when there is no picture. */
  avatar_id: AvatarPreset | null
  avatar_emoji: AvatarEmoji | null
  level: number
  /** 0 = no aura (not reached, or turned off). */
  aura_tier: number
  xp: number
  is_me: boolean
}

export interface Leaderboard {
  period: LeaderboardPeriod
  /** Null for the all-time board. */
  ends_at: string | null
  /** Review XP counts at most this much per day. */
  /** Positive `rank_change` means moved up; null when not ranked in the previous period. */
  entries: (LeaderboardEntry & { rank_change: number | null })[]
  me: { rank: number | null; xp: number; rank_change: number | null; xp_to_next_rank: number | null }
}

export interface LastWeek {
  week_start: string | null
  week_end: string | null
  entries: LeaderboardEntry[]
}

export const getLeaderboard = (period: LeaderboardPeriod, signal?: AbortSignal) =>
  api.get<{ data: Leaderboard }>(L, { query: { period }, signal }).then((r) => r.data)

export const getLastWeek = (signal?: AbortSignal) => api.get<{ data: LastWeek }>(`${L}/last-week`, { signal }).then((r) => r.data)

