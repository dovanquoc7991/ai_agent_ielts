import type { MessageKey } from '../../i18n/types'
import type { AuthKind } from '../auth/authDialogUrl'

/**
 * Slides of the overview hero slider (HeroSlider.tsx), in display order.
 *
 * To edit:
 * - Reorder, add or remove entries in HERO_SLIDES. The copy lives in i18n/messages (en.ts, vi.ts) under
 *   `home.slides.<id>` (overline, title, sub); the introduction slide uses the admin `hero_title` /
 *   `hero_subtitle` settings.
 * - `comingSoon: true` shows the "Coming soon" badge. When the feature ships, set it to false and point
 *   the slide's first action at the new page. Actions must only link to pages that exist.
 * - The first action is the primary button, the second (optional) the secondary one.
 */
export type HeroSlideId = 'intro' | 'aiFeedback' | 'flashcards' | 'games'

export type HeroSlideAction = {
  label: MessageKey
  /** Optional in-page target id: the link scrolls to and focuses this element instead of navigating. */
  scrollTo?: string
} & (
  | {
      /** Router path (or in-page anchor with scrollTo). */
      to: string
      auth?: never
    }
  | {
      /** Opens the auth dialog over the page (same link as the header Sign Up). */
      auth: AuthKind
      to?: never
    }
)

export interface HeroSlideConfig {
  id: HeroSlideId
  comingSoon?: boolean
  actions: HeroSlideAction[]
}

export const HERO_SLIDES: HeroSlideConfig[] = [
  {
    id: 'intro',
    actions: [
      { label: 'home.hero.explore', to: '/packages' },
      { label: 'home.hero.learnMore', to: '#latest-tests', scrollTo: 'latest-tests-heading' },
    ],
  },
  {
    id: 'aiFeedback',
    comingSoon: true,
    actions: [
      { label: 'home.slides.explore', to: '/packages' },
      { label: 'home.slides.createAccount', auth: 'register' },
    ],
  },
  {
    id: 'flashcards',
    comingSoon: true,
    actions: [
      { label: 'home.slides.explore', to: '/packages' },
      { label: 'home.slides.createAccount', auth: 'register' },
    ],
  },
  {
    id: 'games',
    // Live since VT-3 (multiple choice, word match, type the word, fill the gap). Speed Quiz stays "Coming soon" in PlayLearn.
    actions: [
      { label: 'home.slides.playGames', to: '/dashboard/vocabulary/games' },
      { label: 'home.slides.explore', to: '/packages' },
    ],
  },
]

/** Time each slide stays before autoplay moves on. */
export const HERO_AUTOPLAY_MS = 7000
