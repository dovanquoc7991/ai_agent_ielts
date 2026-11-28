/** Feature flags and shared constants for the public site (docs/design/pages-public.md). */
export const FEATURES = {
  /** Cart and checkout (Sprint 4). Kill switch: false hides every purchase control. */
  cartEnabled: true,
  /** Flip in Sprint 3 when accounts exist; gates the "Your purchases in one place" point. */
  accountArea: false,
} as const

/** Flip to true once the business has reviewed the legal drafts. */
export const LEGAL_REVIEWED = false

/** Shown on About only after the business confirms the wording (open question 8). */
export const SHOW_AFFILIATION_NOTE = false

/** Fixed page size for the packages listing (never put in the URL). */
export const PAGE_SIZE = 12
