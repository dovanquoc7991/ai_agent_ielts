import type { GameBadge } from '../../api'

/** Achievement families of four tiers: the server's keys, in tier order. Mirrors `vocabulary.achievements.badges`. */
export const FAMILIES = {
  vocabulary: ['words_50', 'words_200', 'words_500', 'words_1000'],
  review: ['reviews_100', 'reviews_500', 'reviews_2000', 'reviews_5000'],
  streak: ['streak_7', 'streak_30', 'streak_100', 'streak_365'],
  spelling: ['lab_100_correct', 'lab_500_correct', 'lab_1500_correct', 'lab_3000_correct'],
  game: ['games_10', 'games_50', 'games_200', 'games_500'],
  exam: ['first_exam', 'exams_10', 'exams_30', 'exams_100'],
  listening: ['listening_55', 'listening_65', 'listening_70', 'listening_80'],
  reading: ['reading_55', 'reading_65', 'reading_70', 'reading_80'],
  level: ['level_10', 'level_20', 'level_30', 'level_40'],
} as const

export type Family = keyof typeof FAMILIES
export type TierBadgeKey = (typeof FAMILIES)[Family][number]
/** 1 bronze, 2 silver, 3 gold, 4 diamond. */
export type Tier = 1 | 2 | 3 | 4
export const TIER_NAMES = ['bronze', 'silver', 'gold', 'diamond'] as const

export const asFamily = (value: string | null | undefined): Family | null => (value && value in FAMILIES ? (value as Family) : null)

export const asTierKey = (key: string | null | undefined): TierBadgeKey | null =>
  Object.values(FAMILIES)
    .flat()
    .find((k) => k === key) ?? null

export interface FamilyProgress {
  family: Family
  /** All tiers, lowest first. */
  tiers: GameBadge[]
  earned: GameBadge[]
  /** The highest earned tier, if any. */
  top: GameBadge | null
  /** The next tier to earn; null once the family is complete. */
  next: GameBadge | null
}

const ratio = (b: GameBadge | null) => (b ? b.progress / Math.max(1, b.target) : 0)

/** The tiered badges grouped by family: the furthest along first, then the closest to the next medal. */
export function familyProgress(badges: GameBadge[]): FamilyProgress[] {
  return (Object.keys(FAMILIES) as Family[])
    .map((family) => {
      const tiers = badges.filter((b) => b.family === family).sort((a, b) => (a.tier ?? 0) - (b.tier ?? 0))
      const earned = tiers.filter((b) => b.earned)
      return { family, tiers, earned, top: earned.at(-1) ?? null, next: tiers.find((b) => !b.earned) ?? null }
    })
    .filter((f) => f.tiers.length > 0)
    .sort((a, b) => b.earned.length - a.earned.length || ratio(b.next) - ratio(a.next))
}

/** Band targets travel as the band times ten (65 is band 6.5). */
export const medalValue = (family: Family, value: number, format: (n: number) => string) =>
  family === 'listening' || family === 'reading' ? (value / 10).toFixed(1) : format(value)

/** The medal a title belongs to. */
export function medalOfTitle(key: TierBadgeKey): { family: Family; tier: Tier } {
  const family = (Object.keys(FAMILIES) as Family[]).find((f) => (FAMILIES[f] as readonly string[]).includes(key))!
  return { family, tier: ((FAMILIES[family] as readonly string[]).indexOf(key) + 1) as Tier }
}
