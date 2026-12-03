import type { AttemptStatus } from '../../api'
import type { MessageKey } from '../../i18n/types'

export const ATTEMPT_STATUS_KEY: Record<AttemptStatus, MessageKey> = {
  IN_PROGRESS: 'exam.status.IN_PROGRESS',
  SUBMITTED: 'exam.status.SUBMITTED',
  EXPIRED: 'exam.status.EXPIRED',
  ABANDONED: 'exam.status.ABANDONED',
  VOIDED: 'exam.status.VOIDED',
}
