import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { isApiError, type AiErrorDetail } from '../../../api'
import { Alert } from '../../../components/ui/Alert'
import { ConfirmDialog } from '../../../components/ui/Modal'
import { useT } from '../../../i18n/i18nContext'
import { AiDetail } from '../ui'

const AI_REASONS = [
  'ai_disabled',
  'provider_not_configured',
  'provider_rate_limited',
  'provider_rejected',
  'provider_model_not_found',
  'provider_blocked',
  'provider_timeout',
  'provider_unavailable',
  'provider_connection_failed',
  'provider_error',
  'invalid_output',
  'rate_limited',
] as const
const NEEDS_SETTINGS = ['ai_disabled', 'provider_not_configured']

function detailOf(error: unknown): AiErrorDetail | null {
  const data = isApiError(error) ? error.data : null
  const d = typeof data === 'object' && data !== null ? (data as { detail?: unknown }).detail : null
  return typeof d === 'object' && d !== null ? (d as AiErrorDetail) : null
}

/** A failed AI call: a friendly message per `reason`, a link to the AI settings when they are the fix, and the admin-only vendor diagnostics as plain text. */
export function AiErrorAlert({ error }: { error: unknown }) {
  const { t } = useT()
  const reason = isApiError(error) ? (error.reason ?? error.code) : undefined
  const known = AI_REASONS.find((r) => r === reason)
  return (
    <Alert tone="error" role="alert">
      <p>{known ? t(`admin.vocabulary.ai.errors.${known}`) : t('admin.vocabulary.ai.errors.unknown')}</p>
      {known && NEEDS_SETTINGS.includes(known) && <Link to="/admin/ai-settings">{t('admin.vocabulary.ai.settingsLink')}</Link>}
      <AiDetail detail={detailOf(error)} />
    </Alert>
  )
}

/** What the admin must know before using AI drafts. */
export function AiNotice() {
  const { t } = useT()
  return (
    <Alert tone="info" role="none">
      <p>{t('admin.vocabulary.ai.review')}</p>
      <p>{t('admin.vocabulary.ai.privacy')}</p>
    </Alert>
  )
}

/** Closing asks first while `dirty` (drafts not saved yet). `node` goes inside the render output. */
export function useCloseGuard(dirty: boolean, onClose: () => void): { request: () => void; node: ReactNode } {
  const { t } = useT()
  const [asking, setAsking] = useState(false)
  return {
    request: () => (dirty ? setAsking(true) : onClose()),
    node: (
      <ConfirmDialog
        open={asking}
        title={t('admin.vocabulary.ai.discardTitle')}
        description={t('admin.vocabulary.ai.discardText')}
        confirmLabel={t('common.discard')}
        cancelLabel={t('common.keepEditing')}
        destructive
        onConfirm={onClose}
        onCancel={() => setAsking(false)}
      />
    ),
  }
}
