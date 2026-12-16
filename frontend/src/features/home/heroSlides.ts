import type { MessageKey } from '../../i18n/types'
import type { AuthKind } from '../auth/authDialogUrl'

/**
 * Slides of the overview hero slider (HeroSlider.tsx), in display order.
 *
 * To edit:
 * - Reorder, add or remove entries in HERO_SLIDES. The copy lives in i18n/messages (en.ts, vi.ts) under
 *   `home.slides.<id>` (overline, title, sub); the introduction slide uses the admin `hero_title` /
 *   `hero_subtitle` settings.
 * - Only advertise features that are live.
 * - The first action is the primary button, the second (optional) the secondary one.
 */
export type HeroSlideId = 'intro' | 'library' | 'games' | 'leaderboard'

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
  actions: HeroSlideAction[]
}

export const HERO_SLIDES: HeroSlideConfig[] = [
  {
    id: 'intro',
    actions: [
      { label: 'home.hero.explore', to: '/packages' },
      { label: 'home.hero.learnMore', to: '#library', scrollTo: 'library-heading' },
    ],
  },
  {
    id: 'library',
    actions: [
      { label: 'home.slides.createAccount', auth: 'register' },
      { label: 'home.slides.explore', to: '/packages' },
    ],
  },
  {
    id: 'games',
    actions: [
      { label: 'home.slides.playGames', to: '/dashboard/practice/games' },
      { label: 'home.slides.explore', to: '/packages' },
    ],
  },
  {
    id: 'leaderboard',
    actions: [
      { label: 'home.slides.createAccount', auth: 'register' },
      { label: 'home.slides.explore', to: '/packages' },
    ],
  },
]

/** Time each slide stays before autoplay moves on. */
export const HERO_AUTOPLAY_MS = 7000
