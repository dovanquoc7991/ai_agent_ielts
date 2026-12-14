import { SPELL_CATEGORIES, type SpellCategory, type SpellSessionCategory } from '../../../api'

/** The games of the spelling practice, in list order: the six categories. */
export const SPELL_GAMES: readonly SpellCategory[] = SPELL_CATEGORIES

export const SPELLING_HUB = '/dashboard/practice/spelling'
/** The full-screen play page of one session. */
export const spellingPlayPath = (sessionId: string) => `/practice/spelling/${sessionId}`

export const gameSlug = (category: SpellSessionCategory) => category.toLowerCase().replace('_', '-')
export const gamePath = (category: SpellSessionCategory) => `${SPELLING_HUB}/${gameSlug(category)}`
/** Where the learner returns to from a session: the game's overview, or the past-mistakes page for a session built from mistakes. */
export const MISTAKES_PAGE = '/dashboard/practice/vocabulary/review'
export const backPathOf = (category: SpellSessionCategory) => (category === 'WEAK_SPOTS' ? MISTAKES_PAGE : gamePath(category))

export const gameFromSlug = (slug: string | undefined): SpellCategory | null => SPELL_GAMES.find((c) => gameSlug(c) === slug) ?? null

/** Red below half, orange up to 80%, green from there (the same bands as the flashcard result). */
export type ScoreLevel = 'good' | 'mid' | 'bad'
export const scoreLevel = (pct: number): ScoreLevel => (pct >= 80 ? 'good' : pct >= 50 ? 'mid' : 'bad')
