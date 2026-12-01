/**
 * Sample cards of the overview "Latest IELTS tests" section (LatestTests.tsx), in display order.
 *
 * These are static samples: the backend has no test entity yet, so every card links to /packages.
 *
 * To edit:
 * - Reorder, add or remove entries in LATEST_TESTS. The card title and period label live in
 *   i18n/messages (en.ts, vi.ts) under `home.latestTests.items.<id>` (title, period); a new id needs
 *   both keys in en.ts (vi.ts falls back to English).
 * - `tone` picks the cover palette (mapped to design tokens in latest-tests.css).
 * - `skills` lists the skills covered; all four shows "4 skills". `questions` and `minutes` are shown
 *   in the meta row as given. Do not add ratings or vote counts.
 */
export type LatestTestId = 'academic' | 'general' | 'listening' | 'reading'

export type LatestTestTone = 'navy' | 'violet' | 'teal' | 'coral'

export type LatestTestSkill = 'listening' | 'reading' | 'writing' | 'speaking'

export interface LatestTestConfig {
  id: LatestTestId
  tone: LatestTestTone
  skills: LatestTestSkill[]
  questions: number
  minutes: number
}

export const ALL_SKILLS: LatestTestSkill[] = ['listening', 'reading', 'writing', 'speaking']

export const LATEST_TESTS: LatestTestConfig[] = [
  { id: 'academic', tone: 'navy', skills: ALL_SKILLS, questions: 85, minutes: 165 },
  { id: 'general', tone: 'violet', skills: ALL_SKILLS, questions: 85, minutes: 165 },
  { id: 'listening', tone: 'teal', skills: ['listening'], questions: 40, minutes: 30 },
  { id: 'reading', tone: 'coral', skills: ['reading'], questions: 40, minutes: 60 },
]
