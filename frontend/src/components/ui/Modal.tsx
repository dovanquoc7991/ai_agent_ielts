import { useEffect, useId, useRef, type MouseEvent, type ReactNode, type RefObject } from 'react'
import { ArrowLeft, X } from 'lucide-react'
import { useT } from '../../i18n/i18nContext'
import { Button } from './Button'
import { cx } from './cx'
import './modal.css'

export interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  size?: 'sm' | 'md' | 'lg'
  /** 'end' is a right-hand drawer from 640px up (bottom sheet below). */
  placement?: 'center' | 'end'
  /** Set false while submitting: disables Esc, the close button and, with `closeOnBackdrop`, the backdrop click. */
  dismissible?: boolean
  /** A click outside closes it. Off for dialogs (a stray click must not lose work); on for popovers shown as a phone sheet. */
  closeOnBackdrop?: boolean
  /** Set false to leave the close (X) button out entirely (required steps such as onboarding). */
  showClose?: boolean
  /** Shows a back-arrow button before the title (multi-step dialogs). */
  onBack?: () => void
  /** Accessible name of the back button; defaults to the translated "Back". */
  backLabel?: string
  /** The title heading (tabIndex -1), for content that moves focus to it on a step change. */
  titleRef?: RefObject<HTMLHeadingElement | null>
  /** Extra header buttons, shown before the close button (e.g. an edit icon). */
  actions?: ReactNode
  footer?: ReactNode
  initialFocusRef?: RefObject<HTMLElement | null>
  /** Return focus to the previously focused element on close (default true). */
  restoreFocus?: boolean
  role?: 'dialog' | 'alertdialog'
  className?: string
  children?: ReactNode
}

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

let lockCount = 0
function lockScroll() {
  if (lockCount++ === 0) {
    document.documentElement.style.scrollbarGutter = 'stable'
    document.body.style.overflow = 'hidden'
  }
}
function unlockScroll() {
  if (--lockCount <= 0) {
    lockCount = 0
    document.documentElement.style.scrollbarGutter = ''
    document.body.style.overflow = ''
  }
}

export function Modal({
  open,
  onClose,
  title,
  description,
  size = 'md',
  placement = 'center',
  dismissible = true,
  closeOnBackdrop = false,
  showClose = true,
  onBack,
  backLabel,
  titleRef: titleRefProp,
  actions,
  footer,
  initialFocusRef,
  restoreFocus = true,
  role = 'dialog',
  className,
  children,
}: ModalProps) {
  const { t } = useT()
  const ref = useRef<HTMLDialogElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const ownTitleRef = useRef<HTMLHeadingElement>(null)
  const titleRef = titleRefProp ?? ownTitleRef
  const id = useId()
  const titleId = `${id}-title`
  const descId = `${id}-desc`

  useEffect(() => {
    const dlg = ref.current
    if (!dlg || !open) return
    const previous = document.activeElement as HTMLElement | null
    if (typeof dlg.showModal === 'function') {
      if (!dlg.open) dlg.showModal()
    } else {
      dlg.setAttribute('open', '')
    }
    lockScroll()
    const target =
      initialFocusRef?.current ?? bodyRef.current?.querySelector<HTMLElement>(FOCUSABLE) ?? titleRef.current
    // Focus moves into the dialog without a focus ring on a button (the ring shows once the keyboard is used); text fields keep theirs.
    target?.focus({ focusVisible: false } as FocusOptions)
    return () => {
      unlockScroll()
      if (typeof dlg.close === 'function') {
        if (dlg.open) dlg.close()
      } else {
        dlg.removeAttribute('open')
      }
      if (restoreFocus) {
        if (previous && document.contains(previous)) previous.focus()
      } else if (dlg.contains(document.activeElement) || document.activeElement === previous) {
        // dialog.close() itself returns focus to the opener; drop it so the opener shows no focus ring.
        ;(document.activeElement as HTMLElement | null)?.blur()
      }
    }
    // titleRef is stable for the dialog's lifetime (own ref or the caller's).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFocusRef])

  if (!open) return null

  const requestClose = () => {
    if (dismissible) onClose()
  }
  const onCancel = (e: React.SyntheticEvent) => {
    e.preventDefault() // parent owns the open state
    requestClose()
  }
  const onBackdrop = (e: MouseEvent<HTMLDialogElement>) => {
    if (closeOnBackdrop && e.target === e.currentTarget) requestClose()
  }
  // The browser can close a modal dialog itself (e.g. a repeated Esc "close request" that skips
  // `cancel`). The parent still owns the state: a dismissible dialog reports the close, a required
  // one is shown again.
  const onNativeClose = () => {
    const dlg = ref.current
    if (!dlg || dlg.open) return
    if (dismissible) onClose()
    else if (typeof dlg.showModal === 'function') dlg.showModal()
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    // Fallback for environments without native dialog cancel handling.
    if (e.key === 'Escape') onCancel(e)
  }

  return (
    <dialog
      ref={ref}
      role={role === 'alertdialog' ? 'alertdialog' : undefined}
      className={cx('modal', `modal--${size}`, placement === 'end' && 'modal--end', className)}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      // A file input's `cancel` (picker dismissed) bubbles here; only the dialog's own one closes it.
      onCancel={(e) => {
        if (e.target === e.currentTarget) onCancel(e)
      }}
      onClose={onNativeClose}
      onClick={onBackdrop}
      onKeyDown={onKeyDown}
    >
      <div className="modal__panel">
        <span className="modal__handle" aria-hidden="true" />
        <header className={cx('modal__header', onBack && 'has-back')}>
          {onBack && (
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              className="modal__back"
              aria-label={backLabel ?? t('common.back')}
              onClick={onBack}
            >
              <ArrowLeft size={20} aria-hidden="true" />
            </Button>
          )}
          <h2 id={titleId} ref={titleRef} tabIndex={-1} className="modal__title">
            {title}
          </h2>
          {actions}
          {showClose && (
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              className="modal__close"
              aria-label={t('common.close')}
              disabled={!dismissible}
              onClick={requestClose}
            >
              <X size={20} aria-hidden="true" />
            </Button>
          )}
        </header>
        <div className="modal__body" ref={bodyRef}>
          {description && (
            <p id={descId} className="modal__desc">
              {description}
            </p>
          )}
          {children}
        </div>
        {footer && <footer className="modal__footer">{footer}</footer>}
      </div>
    </dialog>
  )
}

export interface ConfirmDialogProps {
  open: boolean
  title: string
  description?: string
  confirmLabel: string
  cancelLabel?: string
  destructive?: boolean
  loading?: boolean
  /** Return focus to the opener on close (default true); false when the opener is a menu that has closed. */
  restoreFocus?: boolean
  onConfirm: () => void
  onCancel: () => void
  children?: ReactNode
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  destructive,
  loading,
  restoreFocus,
  onConfirm,
  onCancel,
  children,
}: ConfirmDialogProps) {
  const { t } = useT()
  const cancelRef = useRef<HTMLButtonElement>(null)
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      description={description}
      size="sm"
      role="alertdialog"
      dismissible={!loading}
      initialFocusRef={cancelRef}
      restoreFocus={restoreFocus}
      footer={
        <>
          <Button
            ref={cancelRef as RefObject<HTMLElement>}
            variant="secondary"
            onClick={onCancel}
            disabled={loading}
          >
            {cancelLabel ?? t('common.cancel')}
          </Button>
          <Button variant={destructive ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  )
}
