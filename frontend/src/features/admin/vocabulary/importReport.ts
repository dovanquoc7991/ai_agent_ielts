import { IMPORT_MAX_BYTES, type ImportRowStatus } from '../../../api'
import type { MessageKey } from '../../../i18n/types'

/** File checks and labels of the CSV import screen. Plain TypeScript: no DOM, no React. */

export type FileProblem = 'type' | 'size' | 'empty'

export function checkImportFile(file: { name: string; size: number }): FileProblem | null {
  if (!/\.(csv|txt)$/i.test(file.name)) return 'type'
  if (file.size === 0) return 'empty'
  if (file.size > IMPORT_MAX_BYTES) return 'size'
  return null
}

export const ROW_STATUS_KEY: Record<ImportRowStatus, MessageKey> = {
  ok: 'admin.vocabulary.import.row.ok',
  error: 'admin.vocabulary.import.row.error',
  skipped: 'admin.vocabulary.import.row.skipped',
  duplicate: 'admin.vocabulary.import.row.duplicate',
}

/** Reasons of a 422 on `errors.file` that have their own message. */
export const FILE_REASON_KEY: Record<string, MessageKey> = {
  invalid_header: 'admin.vocabulary.import.reasons.invalid_header',
  invalid_encoding: 'admin.vocabulary.import.reasons.invalid_encoding',
  too_many_rows: 'admin.vocabulary.import.reasons.too_many_rows',
}
