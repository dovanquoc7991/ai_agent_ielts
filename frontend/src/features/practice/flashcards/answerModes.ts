/** How the learner answers one word: type the meaning, put the words of the meaning in order, or pick one of four meanings. */
export type AnswerMode = 'type' | 'arrange' | 'choose'
/** What the header button selects; `random` picks a mode for every word. */
export type AnswerSetting = AnswerMode | 'random'

/** The order the header button cycles through. */
export const SETTING_ORDER: readonly AnswerSetting[] = ['type', 'arrange', 'choose', 'random']
export const nextSetting = (current: AnswerSetting): AnswerSetting => SETTING_ORDER[(SETTING_ORDER.indexOf(current) + 1) % SETTING_ORDER.length]

const STORAGE_KEY = 'practice.answerSetting'

export function readSetting(storage: Pick<Storage, 'getItem'> | null): AnswerSetting {
  try {
    const value = storage?.getItem(STORAGE_KEY)
    return SETTING_ORDER.find((s) => s === value) ?? 'type'
  } catch {
    return 'type'
  }
}

export function writeSetting(storage: Pick<Storage, 'setItem'> | null, setting: AnswerSetting) {
  try {
    storage?.setItem(STORAGE_KEY, setting)
  } catch {
    // Private mode or a full store: the choice just is not remembered.
  }
}

/** Small deterministic random source, so one word keeps its shuffle across renders. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function shuffle<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** The words of a meaning, in order. */
export const meaningTokens = (meaning: string): string[] => meaning.trim().split(/\s+/).filter(Boolean)

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Up to `count` wrong choices taken from the meanings of other words, never equal to the right one or to each other. */
export function pickDistractors(correct: string, pool: readonly string[], rand: () => number, count = 3): string[] {
  const out: string[] = []
  for (const meaning of shuffle(pool, rand)) {
    if (out.length === count) break
    if (!same(meaning, correct) && !out.some((o) => same(o, meaning))) out.push(meaning)
  }
  return out
}

export interface AnswerPlan {
  mode: AnswerMode
  /** Choose: the right meaning and the wrong ones, shuffled. */
  options: string[]
  /** Arrange: the words of the meaning in the order to be put on screen (never already in the right order). */
  chips: string[]
}

/**
 * Decides how one word is asked. A mode the word cannot support falls back: arrange needs two or more words,
 * choose needs at least one wrong choice; typing always works.
 */
export function planAnswer(setting: AnswerSetting, meaning: string, otherMeanings: readonly string[], seed: number): AnswerPlan {
  const rand = seeded(seed)
  const wanted: AnswerMode = setting === 'random' ? (['type', 'arrange', 'choose'] as const)[Math.floor(rand() * 3)] : setting
  const tokens = meaningTokens(meaning)
  const distractors = pickDistractors(meaning, otherMeanings, rand)
  let mode = wanted
  if (mode === 'arrange' && tokens.length < 2) mode = 'choose'
  if (mode === 'choose' && distractors.length === 0) mode = tokens.length >= 2 && wanted === 'arrange' ? 'arrange' : 'type'
  if (mode === 'arrange' && tokens.length < 2) mode = 'type'
  let chips = shuffle(tokens, rand)
  if (chips.length > 1 && chips.join(' ') === tokens.join(' ')) chips = [...chips.slice(1), chips[0]]
  return { mode, options: shuffle([meaning, ...distractors], rand), chips: mode === 'arrange' ? chips : [] }
}
