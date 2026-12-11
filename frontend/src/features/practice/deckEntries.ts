import type { DeckEntry, WordItem } from '../../api'
import type { Locale } from '../../i18n/types'
import { userWordMeaning } from '../vocabulary/vocabLogic'

/** One word of a deck as a list row. `ref` is the public id the deck endpoints take (bank word or saved word). */
export interface DeckEntryView {
  key: string
  ref: string
  term: string
  pos: string | null
  meaning: string
  /** The bank word behind the row (for IPA and for saving it); null for a custom word. */
  word: WordItem | null
  /** Already in the learner's words: a saved word, or a bank word the learner saved. */
  saved: boolean
}

export function entryView(entry: DeckEntry, locale: Locale): DeckEntryView | null {
  const { word, user_word: uw } = entry
  if (uw) return { key: uw.id, ref: uw.id, term: uw.term, pos: uw.pos, meaning: userWordMeaning(uw, locale), word: uw.word, saved: true }
  if (word) {
    const meaning = (locale === 'vi' ? word.meaning_vi : word.definition_en) ?? ''
    return { key: word.id, ref: word.id, term: word.headword, pos: word.pos, meaning, word, saved: word.saved }
  }
  return null
}
