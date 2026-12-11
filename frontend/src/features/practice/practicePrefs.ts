/*
 * Practice defaults chosen on the Settings page and kept in this browser. The practice pages start from them; a choice
 * made on those pages is for that round only.
 */
import { GAME_DIFFICULTIES, SPELL_ITEM_COUNTS, type GameDifficulty } from '../../api'

export const SPELL_COUNT_KEY = 'practice.spellCount'
export const DIFFICULTY_KEY = 'practice.gameDifficulty'

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

/** False when the store is blocked or full: the choice is then not remembered. */
function write(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

export const readSpellCount = (): number => {
  const stored = read(SPELL_COUNT_KEY)
  return SPELL_ITEM_COUNTS.find((n) => String(n) === stored) ?? 10
}
export const writeSpellCount = (count: number) => write(SPELL_COUNT_KEY, String(count))

export const readDifficulty = (): GameDifficulty => {
  const stored = read(DIFFICULTY_KEY)
  return GAME_DIFFICULTIES.find((d) => d === stored) ?? 'NORMAL'
}
export const writeDifficulty = (difficulty: GameDifficulty) => write(DIFFICULTY_KEY, difficulty)
