import { api } from './client'

/** XP, levels, aura, quests and badges of the signed-in learner (DRAFT). */

const G = '/api/v1/gamification'

export interface LevelInfo {
  xp_total: number
  level: number
  /** Null at the top level. */
  xp_to_next: number | null
  level_start: number
  /** Levels at which the aura changes, lowest first. */
  aura_levels: number[]
  /** 0 (no aura yet) to 5. */
  aura_tier: number
  show_aura: boolean
  /** The earned tier badge whose title the learner wears. */
  title_key: string | null
}

export interface Quest {
  key: string
  event: string
  target: number
  progress: number
  completed: boolean
  completed_at: string | null
  xp: number
}

export interface GameBadge {
  key: string
  /** Achievement family and tier 1..4; both null for a milestone. */
  family: string | null
  tier: number | null
  target: number
  progress: number
  earned: boolean
  awarded_at: string | null
}

export interface GamificationOverview extends LevelInfo {
  streak: { current: number; longest: number; freezes_available: number }
  today: { date: string; activity_xp: number; quest_xp: number }
  quests: { daily: Quest[]; weekly: Quest[]; day_ends_at: string; week_ends_at: string }
  badges: GameBadge[]
}

export const getLevel = (signal?: AbortSignal) => api.get<{ data: LevelInfo }>(`${G}/level`, { signal }).then((r) => r.data)

export const getGamificationOverview = (signal?: AbortSignal) => api.get<{ data: GamificationOverview }>(G, { signal }).then((r) => r.data)

export const saveGamificationSettings = (settings: { show_aura?: boolean; title_key?: string | null }) =>
  api.put<{ data: LevelInfo }>(`${G}/settings`, settings).then((r) => r.data)
