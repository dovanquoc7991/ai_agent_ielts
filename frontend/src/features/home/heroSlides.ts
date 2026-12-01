import type { MessageKey } from '../../i18n/types'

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

export interface HeroSlideAction {
  label: MessageKey
  /** Router path. */
  to: string
  /** Optional in-page target id: the link scrolls to and focuses this element instead of navigating. */
  scrollTo?: string
}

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
      { label: 'home.slides.createAccount', to: '/register' },
    ],
  },
  {
    id: 'flashcards',
    comingSoon: true,
    actions: [
      { label: 'home.slides.explore', to: '/packages' },
      { label: 'home.slides.createAccount', to: '/register' },
    ],
  },
  {
    id: 'games',
    comingSoon: true,
    actions: [
      { label: 'home.slides.explore', to: '/packages' },
      { label: 'home.slides.createAccount', to: '/register' },
    ],
  },
]

/** Time each slide stays before autoplay moves on. */
export const HERO_AUTOPLAY_MS = 7000
