import type { IeltsLevel, VocabDeckDetail } from '../../../api'
import type { Locale, Translate } from '../../../i18n/types'

/** IELTS bands of each level; the same in every language. */
export const LEVEL_BANDS: Record<IeltsLevel, string> = { BASIC: '3.0–4.5', FUNDAMENTAL: '5.0–6.0', ADVANCED: '6.5–8.0' }

/** Name of a station in the learner's language. */
export const stageName = (stage: Pick<VocabDeckDetail, 'title' | 'title_vi'>, locale: Locale) => (locale === 'vi' && stage.title_vi) || stage.title

/** Name of a deck in a list: a topic has one system deck per level, so these also carry the level. */
export const deckLabel = (deck: Pick<VocabDeckDetail, 'title' | 'title_vi' | 'ielts_level'>, locale: Locale, t: Translate) =>
  deck.ielts_level ? `${stageName(deck, locale)} · ${t(`vocabRoadmap.level.${deck.ielts_level}`)}` : deck.title

export const stagePath = (id: string) => `/dashboard/practice/vocabulary/decks/${encodeURIComponent(id)}`
