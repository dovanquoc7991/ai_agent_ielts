import { isApiError, type ContentStatus, type PublicationStatus } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Badge, type BadgeProps } from '../../components/ui/Badge'
import { Checkbox, TextField } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import { ErrorState } from '../../components/ui/ErrorState'
import { QueryError } from '../../pages/QueryError'
import { CONTENT_STATUS_KEY, PUBLICATION_STATUS_KEY } from './labels'
import { LIMITS } from './families'
import './exams.css'

type Tone = NonNullable<BadgeProps['tone']>

const CONTENT_TONE: Record<ContentStatus, Tone> = { DRAFT: 'neutral', READY: 'success', ARCHIVED: 'warning' }
const PUBLICATION_TONE: Record<PublicationStatus, Tone> = { DRAFT: 'neutral', PUBLISHED: 'success', ARCHIVED: 'warning' }

export function ContentStatusBadge({ status }: { status: ContentStatus }) {
  const { t } = useT()
  return <Badge tone={CONTENT_TONE[status]}>{t(CONTENT_STATUS_KEY[status])}</Badge>
}

export function PublicationBadge({ status }: { status: PublicationStatus }) {
  const { t } = useT()
  return <Badge tone={PUBLICATION_TONE[status]}>{t(PUBLICATION_STATUS_KEY[status])}</Badge>
}

/** Page-level load failure: 403 and 404 get their own copy, everything else the shared query error. */
export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  if (isApiError(error) && (error.status === 403 || error.status === 404)) {
    return <ErrorState variant={error.status === 403 ? '403' : '404'} />
  }
  return <QueryError error={error} onRetry={onRetry} />
}

/** "Revision N" plus a "Frozen" marker when a published exam version uses the row. */
export function RevisionBadges({ revision, frozen }: { revision: number; frozen: boolean }) {
  const { t } = useT()
  return (
    <span className="ex-badges">
      <Badge tone="info" variant="outline">
        {t('bank.revision', { n: revision })}
      </Badge>
      {frozen && <Badge tone="accent">{t('bank.frozen')}</Badge>}
    </span>
  )
}

interface OriginFieldsProps {
  source: string
  confirmed: boolean
  onSource: (value: string) => void
  onConfirmed: (value: boolean) => void
  sourceError?: string
  confirmError?: string
  disabled?: boolean
  /** The row is frozen: saving creates a new revision, which must be confirmed again. */
  reconfirm?: boolean
  idPrefix: string
}

/** QB-10: content origin (`source`), the originality confirmation and the copyright policy note. */
export function OriginFields({
  source,
  confirmed,
  onSource,
  onConfirmed,
  sourceError,
  confirmError,
  disabled,
  reconfirm,
  idPrefix,
}: OriginFieldsProps) {
  const { t } = useT()
  return (
    <fieldset className="adm-fieldset" disabled={disabled}>
      <legend>{t('bank.origin.legend')}</legend>
      <Alert tone="info" role="none">
        {t('bank.origin.copyrightNote')}
      </Alert>
      <TextField
        id={`${idPrefix}-source`}
        label={t('bank.origin.source')}
        hint={t('bank.origin.sourceHint')}
        maxLength={LIMITS.source}
        value={source}
        error={sourceError}
        onChange={(e) => onSource(e.target.value)}
      />
      <Checkbox
        id={`${idPrefix}-confirm_original`}
        label={t('bank.origin.confirm')}
        description={t('bank.origin.confirmHint')}
        checked={confirmed}
        error={confirmError}
        onChange={(e) => onConfirmed(e.target.checked)}
      />
      {reconfirm && (
        <Alert tone="warning" role="none">
          {t('bank.origin.reconfirm')}
        </Alert>
      )}
      {!confirmed && !reconfirm && <p className="adm-note">{t('bank.origin.requiredToPublish')}</p>}
    </fieldset>
  )
}
