import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useBlocker } from 'react-router'
import type { AiErrorDetail } from '../../api'
import { Alert } from '../../components/ui/Alert'
import { Breadcrumb, type BreadcrumbItem } from '../../components/ui/Breadcrumb'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog, Modal } from '../../components/ui/Modal'
import { Textarea } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import { Seo } from '../../seo'
import { adminKeys } from './keys'
import './admin.css'

/** Every admin page is noindex (spec section 1). */
export function AdminSeo({ title }: { title: string }) {
  return <Seo title={`${title} | Admin`} noindex canonicalPath={false} />
}

export function AdminPageHeader({
  title,
  description,
  actions,
  breadcrumb,
}: {
  title: string
  description?: string
  actions?: ReactNode
  breadcrumb?: BreadcrumbItem[]
}) {
  return (
    <header className="adm-head">
      {breadcrumb && <Breadcrumb items={breadcrumb} />}
      <div className="adm-head__row">
        <div>
          <h1 tabIndex={-1}>{title}</h1>
          {description && <p className="adm-head__desc">{description}</p>}
        </div>
        {actions && <div className="adm-head__actions">{actions}</div>}
      </div>
    </header>
  )
}

export type ListParams = Record<string, string | number | boolean | undefined>

/** Paginated admin list query; keeps the previous page on screen while the next loads. */
export function useAdminList<T>(
  resource: string,
  params: ListParams,
  fetcher: (p: ListParams, signal?: AbortSignal) => Promise<T>,
) {
  return useQuery({
    queryKey: adminKeys.list(resource, params),
    queryFn: ({ signal }) => fetcher(params, signal),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  })
}

/** From / To native date inputs (YYYY-MM-DD). */
export function DateRangeFields({
  from,
  to,
  onChange,
}: {
  from: string
  to: string
  onChange: (u: Record<string, string | null>) => void
}) {
  const bad = from !== '' && to !== '' && to < from
  const errId = useId()
  return (
    <div className="adm-dates">
      <label className="adm-dates__f">
        <span className="field__label">From</span>
        <input type="date" className="field__input" value={from} onChange={(e) => onChange({ from: e.target.value })} />
      </label>
      <label className="adm-dates__f">
        <span className="field__label">To</span>
        <input
          type="date"
          className="field__input"
          value={to}
          aria-invalid={bad || undefined}
          aria-describedby={bad ? errId : undefined}
          onChange={(e) => onChange({ to: e.target.value })}
        />
      </label>
      {bad && (
        <p id={errId} className="field__error" role="alert">
          End date must be after the start date.
        </p>
      )}
    </div>
  )
}

/** Live result count for screen readers. */
export function ResultCount({ total, loading }: { total?: number; loading?: boolean }) {
  return (
    <p className="visually-hidden" role="status" aria-live="polite">
      {loading || total === undefined ? '' : `${total} ${total === 1 ? 'result' : 'results'}`}
    </p>
  )
}

interface ReasonDialogProps {
  open: boolean
  title: string
  description?: string
  confirmLabel: string
  destructive?: boolean
  reasonLabel?: string
  reasonRequired?: boolean
  minLength?: number
  maxLength?: number
  loading?: boolean
  /** Server-side error for the reason field. */
  error?: string
  disabled?: boolean
  onConfirm: (reason: string) => void
  onCancel: () => void
  children?: ReactNode
}

/** Dialog with a reason textarea (suspend, cancel, mark failed). State resets on every open. */
export function ReasonDialog(props: ReasonDialogProps) {
  if (!props.open) return null
  return <ReasonDialogInner {...props} />
}

function ReasonDialogInner({
  title,
  description,
  confirmLabel,
  destructive,
  reasonLabel = 'Reason',
  reasonRequired = false,
  minLength = 3,
  maxLength = 500,
  loading,
  error,
  disabled,
  onConfirm,
  onCancel,
  children,
}: ReasonDialogProps) {
  const [reason, setReason] = useState('')
  const [touched, setTouched] = useState(false)
  const trimmed = reason.trim()
  const tooShort = (reasonRequired || trimmed !== '') && trimmed.length < minLength
  const local = tooShort ? `Enter at least ${minLength} characters.` : undefined
  const submit = () => {
    setTouched(true)
    if (local) return
    onConfirm(trimmed)
  }
  return (
    <Modal
      open
      onClose={onCancel}
      title={title}
      description={description}
      size="sm"
      role="alertdialog"
      dismissible={!loading}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={loading}>
            Cancel
          </Button>
          <Button variant={destructive ? 'danger' : 'primary'} onClick={submit} loading={loading} disabled={disabled}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
      <Textarea
        label={`${reasonLabel}${reasonRequired ? '' : ' (optional)'}`}
        required={reasonRequired}
        value={reason}
        maxLength={maxLength}
        rows={3}
        onChange={(e) => setReason(e.target.value)}
        onBlur={() => setTouched(true)}
        error={error ?? (touched ? local : undefined)}
      />
    </Modal>
  )
}

/**
 * Browser unload warning plus a router blocker dialog while `dirty`. Render `node`; call
 * `allowNext()` right before navigating away after a successful save (it lets exactly the next
 * navigation through).
 */
export function useUnsavedChangesGuard(dirty: boolean): { node: ReactNode; allowNext: () => void } {
  const { t } = useT()
  const live = useRef(dirty)
  // One-shot pass set by allowNext(): consumed by the next navigation, then the guard is armed again.
  const skipOnce = useRef(false)
  useEffect(() => {
    live.current = dirty
  }, [dirty])
  const blocker = useBlocker(() => {
    if (skipOnce.current) {
      skipOnce.current = false
      return false
    }
    return live.current
  })
  useEffect(() => {
    if (!dirty) return
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])
  const node = (
    <ConfirmDialog
      open={blocker.state === 'blocked'}
      title={t('common.discardTitle')}
      description={t('common.discardText')}
      confirmLabel={t('common.discard')}
      cancelLabel={t('common.keepEditing')}
      destructive
      onConfirm={() => blocker.proceed?.()}
      onCancel={() => blocker.reset?.()}
    />
  )
  return {
    node,
    allowNext: () => {
      skipOnce.current = true
    },
  }
}

/** Plain-text block: line breaks kept, never rendered as HTML. */
export function PlainText({ children, className }: { children: string; className?: string }) {
  return <p className={className ? `adm-plain ${className}` : 'adm-plain'}>{children}</p>
}

export function FormAlert({ message }: { message?: string | null }) {
  if (!message) return null
  return (
    <Alert tone="error" role="alert">
      {message}
    </Alert>
  )
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(d)
}

export const titleCase = (s: string) =>
  s
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .replace(/^\w|\s\w/g, (c) => c.toUpperCase())


/** Vendor diagnostics of a failed AI call: only the non-null parts, the vendor message as plain pre-wrapped text. */
export function AiDetail({ detail }: { detail: AiErrorDetail | null | undefined }) {
  const { t } = useT()
  if (!detail) return null
  const parts = [
    detail.http_status !== null ? t('adminAi.test.http', { status: detail.http_status }) : null,
    detail.vendor_code,
    detail.keys_tried > 0 ? t('adminAi.test.keysTried', { count: detail.keys_tried }) : null,
  ].filter((p): p is string => p !== null && p !== '')
  if (parts.length === 0 && !detail.message) return null
  return (
    <div className="adm-ai__detail" aria-label={t('adminAi.test.diagnostics')}>
      {parts.length > 0 && <div>{parts.join(' · ')}</div>}
      {detail.message && <p className="adm-ai__detail-message">{detail.message}</p>}
    </div>
  )
}
