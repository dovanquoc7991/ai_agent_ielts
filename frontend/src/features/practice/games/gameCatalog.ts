import type { GameType } from '../../../api'

/** The games of the practice area, in list order. */
export const PRACTICE_GAMES: readonly GameType[] = ['MULTIPLE_CHOICE', 'CLOZE', 'TYPE_WORD', 'MATCH_PAIRS']

export const PRACTICE_PATH = '/dashboard/practice'
export const GAMES_HUB = '/dashboard/practice/games'
/** The full-screen play page of one session. */
export const gamesPlayPath = (sessionId: string) => `/practice/games/${sessionId}`

export const gameSlug = (game: GameType) => game.toLowerCase().replaceAll('_', '-')
export const gamePath = (game: GameType) => `${GAMES_HUB}/${gameSlug(game)}`
export const gameFromSlug = (slug: string | undefined): GameType | null => PRACTICE_GAMES.find((g) => gameSlug(g) === slug) ?? null

/** Card and banner colour of each game. */
export const GAME_HUE: Record<GameType, 'violet' | 'teal' | 'amber' | 'rose'> = {
  MULTIPLE_CHOICE: 'violet',
  CLOZE: 'rose',
  TYPE_WORD: 'teal',
  MATCH_PAIRS: 'amber',
}

/** Rounds offered per game: boards for Word Match, rounds otherwise (the same limits as the server). */
export const roundChoices = (game: GameType): readonly number[] => (game === 'MATCH_PAIRS' ? [3, 5, 7, 10] : [5, 10, 15, 20])
export const defaultRounds = (game: GameType): number => (game === 'MATCH_PAIRS' ? 5 : 10)

/** Seconds with one decimal ("4.8"), or minutes and seconds from a minute on. */
export function seconds(ms: number): string {
  const s = ms / 1000
  return s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : s.toFixed(1)
}
