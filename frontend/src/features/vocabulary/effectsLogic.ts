import type { ReviewRating } from '../../api'

/** Pure helpers for the Vocabulary celebration effects (no DOM, no React): easy to test, reusable on mobile. */

/** Confetti never exceeds this many elements (spec, mobile performance). */
export const MAX_CONFETTI = 36

/** Strong review session: something was reviewed and (accuracy >= 80% or the daily goal was met). */
export function shouldCelebrateReview(s: { reviewed: number; accuracy: number | null; goalMet: boolean }): boolean {
  if (s.reviewed <= 0) return false
  return s.goalMet || (s.accuracy !== null && s.accuracy >= 0.8)
}

/** Strong game: a perfect game or at least 80% correct (threshold to be confirmed by the Product Owner). */
export function shouldCelebrateGame(s: { correct: number; total: number }): boolean {
  if (s.total <= 0) return false
  return s.correct / s.total >= 0.8
}

export interface ConfettiPiece {
  /** Horizontal drift in vw units (-45..45) and vertical fall in vh units. */
  dx: number
  dy: number
  rot: number
  delay: number
  hue: number
  round: boolean
}

export const CONFETTI_HUES = 5

/** Deterministic pseudo random pieces (a seedable generator keeps renders and tests stable). */
export function confettiPieces(count: number, random: () => number = Math.random): ConfettiPiece[] {
  const n = Math.max(0, Math.min(MAX_CONFETTI, Math.floor(count)))
  return Array.from({ length: n }, (_, i) => ({
    dx: Math.round((random() * 90 - 45) * 10) / 10,
    dy: Math.round((38 + random() * 40) * 10) / 10,
    rot: Math.round(random() * 720 - 360),
    delay: Math.round(random() * 180),
    hue: i % CONFETTI_HUES,
    round: random() < 0.35,
  }))
}

/** Eased value of a count-up at `progress` (0..1); the end is always exactly `to`. */
export function countUpValue(from: number, to: number, progress: number): number {
  if (progress >= 1) return to
  if (progress <= 0) return from
  const eased = 1 - (1 - progress) ** 3
  return Math.round(from + (to - from) * eased)
}

/** Share of the way to the next level for the XP bar (total XP over the next level's threshold); 1 at the top level. */
export function xpFraction(xpTotal: number, xpToNext: number | null): number {
  if (xpToNext === null) return 1
  const next = xpTotal + xpToNext
  return next <= 0 ? 0 : Math.max(0, Math.min(1, xpTotal / next))
}

/** True when the level went up from a value seen earlier (never on the first value). */
export function didLevelUp(previous: number | null, current: number): boolean {
  return previous !== null && current > previous
}

export const SWIPE_THRESHOLD = 72

/** Horizontal swipe on the flashcard: right = Good, left = Again. Mostly-vertical drags (scrolling) never rate. */
export function swipeRating(dx: number, dy: number, threshold = SWIPE_THRESHOLD): ReviewRating | null {
  if (Math.abs(dx) < threshold || Math.abs(dx) < Math.abs(dy) * 1.5) return null
  return dx > 0 ? 'GOOD' : 'AGAIN'
}
