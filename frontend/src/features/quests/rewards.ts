import type { GameBadge, GamificationOverview, Quest } from '../../api'

export interface Rewards {
  xp: number
  /** The new level when it went up. */
  level: number | null
  quests: Quest[]
  badges: GameBadge[]
}

const allQuests = (o: GamificationOverview) => [...o.quests.daily, ...o.quests.weekly]
/** A quest completes once per period, so its completion time tells two periods apart. */
const completion = (q: Quest) => `${q.key}|${q.completed_at}`

/** What the learner won between two snapshots. */
export function rewardsBetween(before: GamificationOverview, after: GamificationOverview): Rewards {
  const done = new Set(allQuests(before).filter((q) => q.completed).map(completion))
  const earned = new Set(before.badges.filter((b) => b.earned).map((b) => b.key))
  return {
    xp: Math.max(0, after.xp_total - before.xp_total),
    level: after.level > before.level ? after.level : null,
    quests: allQuests(after).filter((q) => q.completed && !done.has(completion(q))),
    badges: after.badges.filter((b) => b.earned && !earned.has(b.key)),
  }
}
