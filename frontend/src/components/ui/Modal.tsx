import { useEffect, useId, useRef, type MouseEvent, type ReactNode, type RefObject } from 'react'
import { X } from 'lucide-react'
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
  /** Set false while submitting: disables Esc, backdrop click and the close button. */
  dismissible?: boolean
  footer?: ReactNode
  initialFocusRef?: RefObject<HTMLElement | null>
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
  footer,
  initialFocusRef,
  role = 'dialog',
  className,
  children,
}: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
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
    target?.focus()
    return () => {
      unlockScroll()
      if (typeof dlg.close === 'function') {
        if (dlg.open) dlg.close()
      } else {
        dlg.removeAttribute('open')
      }
      if (previous && document.contains(previous)) previous.focus()
    }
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
    if (e.target === e.currentTarget) requestClose()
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
      onCancel={onCancel}
      onClick={onBackdrop}
      onKeyDown={onKeyDown}
    >
      <div className="modal__panel">
        <span className="modal__handle" aria-hidden="true" />
        <header className="modal__header">
          <h2 id={titleId} ref={titleRef} tabIndex={-1} className="modal__title">
            {title}
          </h2>
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            aria-label="Close dialog"
            disabled={!dismissible}
            onClick={requestClose}
          >
            <X size={20} aria-hidden="true" />
          </Button>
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
  onConfirm: () => void
  onCancel: () => void
  children?: ReactNode
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive,
  loading,
  onConfirm,
  onCancel,
  children,
}: ConfirmDialogProps) {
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
      footer={
        <>
          <Button
            ref={cancelRef as RefObject<HTMLElement>}
            variant="secondary"
            onClick={onCancel}
            disabled={loading}
          >
            {cancelLabel}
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
