import type { MessageKey } from '../../../i18n/types'
import type { MeaningResult } from './meaningMatch'
import type { PlantStage } from './PlantBadge'

/** How many wordings each situation has (`deckPractice.say.<pool>.<n>` in the messages). */
const POOL_SIZE = {
  correct: 3,
  close: 2,
  recovered: 2,
  streak3: 2,
  streak5: 2,
  streak10: 2,
  wrong: 3,
  wrongAgain: 2,
  skipped: 2,
} as const

export type FeedbackPool = keyof typeof POOL_SIZE

interface Situation {
  result: MeaningResult
  /** Wrong attempts already made on this word before this answer (0 = first try). */
  retry: number
  /** Right answers in a row, counting this one (0 after a wrong answer). */
  streak: number
  /** Wrong attempts after which the word is skipped for the round. */
  maxAttempts: number
}

/** Chooses what the learner is told: cheering after repeated misses, celebrating a run of right answers. */
export function pickPool({ result, retry, streak, maxAttempts }: Situation): FeedbackPool {
  if (result === 'wrong') return retry >= maxAttempts - 1 ? 'skipped' : retry >= 1 ? 'wrongAgain' : 'wrong'
  if (streak === 10) return 'streak10'
  if (streak === 5) return 'streak5'
  if (streak === 3) return 'streak3'
  if (retry > 0) return 'recovered'
  return result === 'close' ? 'close' : 'correct'
}

/** The message key for a pool; `seed` (the answers given so far) rotates through the wordings so they do not repeat at once. */
export function feedbackKey(pool: FeedbackPool, seed: number): MessageKey {
  return `deckPractice.say.${pool}.${seed % POOL_SIZE[pool]}` as MessageKey
}

/** How far the plant has grown: wilted after a wrong answer, otherwise by the run of right answers (stages 1 to 5). */
export const plantStage = (right: boolean, streak: number): PlantStage => (right ? (Math.min(Math.max(streak, 1), 5) as PlantStage) : 'wilted')
