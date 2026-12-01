import { useCallback, useEffect, useRef, useState } from 'react'
import { useBlocker, useLocation } from 'react-router'
import { ConfirmDialog, Modal } from '../../../components/ui/Modal'
import { useT } from '../../../i18n/i18nContext'
import { ProfileSections, type ProfileDirtyState, type ProfileSection } from './ProfileSections'

const SECTION_NAMES: Record<ProfileSection, string> = {
  info: 'personal information',
  learning: 'learning profile',
  password: 'password',
}

export function ProfileDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useT()
  const { pathname } = useLocation()
  const previousPath = useRef(pathname)
  const [dirty, setDirty] = useState<ProfileDirtyState>({ info: false, learning: false, password: false })
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const dirtySection = (Object.keys(dirty) as ProfileSection[]).find((section) => dirty[section])
  const anyDirty = dirtySection !== undefined
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      open && anyDirty && currentLocation.pathname !== nextLocation.pathname,
  )

  const onDirtyChange = useCallback((next: ProfileDirtyState) => {
    setDirty((current) =>
      current.info === next.info && current.learning === next.learning && current.password === next.password
        ? current
        : next,
    )
  }, [])
  useEffect(() => {
    const pathChanged = previousPath.current !== pathname
    previousPath.current = pathname
    if (open && pathChanged) onClose()
  }, [open, onClose, pathname])
  useEffect(() => {
    if (!open || !anyDirty) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [anyDirty, open])
  const requestClose = () => {
    if (anyDirty) setConfirmDiscard(true)
    else onClose()
  }
  const discardChanges = () => {
    setConfirmDiscard(false)
    setDirty({ info: false, learning: false, password: false })
    if (blocker.state === 'blocked') blocker.proceed()
    else onClose()
  }
  const keepEditing = () => {
    setConfirmDiscard(false)
    if (blocker.state === 'blocked') blocker.reset()
  }
  const showDiscardDialog = confirmDiscard || blocker.state === 'blocked'

  return (
    <>
      <Modal open={open} onClose={requestClose} title={t('nav.profile')} size="lg" className="profile-dialog">
        <ProfileSections onDirtyChange={onDirtyChange} />
      </Modal>
      <ConfirmDialog
        open={showDiscardDialog}
        title="Discard unsaved changes?"
        description={`Your changes to ${SECTION_NAMES[dirtySection ?? 'info']} haven't been saved.`}
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        destructive
        onConfirm={discardChanges}
        onCancel={keepEditing}
      />
    </>
  )
}
