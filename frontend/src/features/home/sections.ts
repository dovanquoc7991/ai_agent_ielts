import type { MessageKey } from '../../i18n/types'

/** The panels of the guest home page, in page order; the guest header links scroll to them (ids of the sections). */
export const HOME_SECTIONS: { id: string; labelKey: MessageKey }[] = [
  { id: 'top', labelKey: 'nav.home' },
  { id: 'library', labelKey: 'nav.library' },
  { id: 'practice', labelKey: 'nav.practice' },
  { id: 'commitments', labelKey: 'nav.commitments' },
  { id: 'faq', labelKey: 'nav.faq' },
  { id: 'get-advice', labelKey: 'nav.contact' },
]
