/** The auth / onboarding dialog body is a separate chunk: loaded when it opens, or ahead of time. */
export const loadAuthDialog = () => import('./AuthDialogContent')

/** Starts loading the dialog chunk (hover or focus on Sign In / Sign Up). Safe to call repeatedly. */
export function prefetchAuthDialog() {
  void loadAuthDialog().catch(() => {
    // A failed prefetch is retried when the dialog opens.
  })
}
