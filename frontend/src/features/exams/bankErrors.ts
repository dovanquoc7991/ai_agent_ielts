import { isApiError } from '../../api'
import { useT } from '../../i18n/i18nContext'
import { reasonText } from '../admin/reasons'
import { errorText } from '../admin/useAdminMutation'
import { pathCrumbs } from './composerDraft'
import { BANK_REASON_KEY } from './labels'

/** Translated text for a failed request: known conflict reasons first, then the generic admin text. */
export function useErrorText() {
  const { t } = useT()
  return (error: unknown): string => {
    if (isApiError(error) && error.reason && BANK_REASON_KEY[error.reason]) return t(BANK_REASON_KEY[error.reason])
    if (isApiError(error) && (error.status === 409 || error.status === 422)) return reasonText(error) ?? error.message
    return errorText(error, t('bank.errors.generic'))
  }
}

/** Latest-revision id of a 409 `newer_revision_exists` response, if the server sent it. */
export function latestRevisionId(error: unknown): string | null {
  if (!isApiError(error) || error.reason !== 'newer_revision_exists') return null
  const data = error.data
  if (typeof data === 'object' && data !== null && 'latest_revision_id' in data) {
    const id = (data as { latest_revision_id: unknown }).latest_revision_id
    return typeof id === 'string' ? id : null
  }
  return null
}

/** Human location of an API path: "Section 2 > Part 1 > Item 3", "Exam modes", "Version". */
export function usePathLabel() {
  const { t } = useT()
  return (path: string): string => {
    const c = pathCrumbs(path)
    if (c.section !== undefined) {
      return [
        t('exams.composer.sectionN', { n: c.section }),
        c.part !== undefined ? t('exams.composer.partN', { n: c.part }) : null,
        c.item !== undefined ? t('exams.composer.itemN', { n: c.item }) : null,
      ]
        .filter(Boolean)
        .join(' > ')
    }
    if (path.startsWith('allowed_modes')) return t('exams.validate.pathModes')
    if (path.startsWith('config')) return t('exams.validate.pathConfig')
    return t('exams.validate.pathVersion')
  }
}
