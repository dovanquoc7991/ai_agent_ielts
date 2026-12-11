import { useEffect, useRef, useState } from 'react'
import { useBlocker, useLocation } from 'react-router'
import { Modal } from '../../../components/ui/Modal'
import { useT } from '../../../i18n/i18nContext'
import { EditProfileButton } from './ProfileHeader'
import { ProfileDiscardDialog, ProfileSections } from './ProfileSections'
import { useProfileState } from './useProfileState'

export function ProfileDialog({ open, onClose, onShowUsage }: { open: boolean; onClose: () => void; onShowUsage: () => void }) {
  const { t } = useT()
  const { pathname } = useLocation()
  const previousPath = useRef(pathname)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const state = useProfileState()
  const { editing, setEditing, anyDirty, dirtySection, confirm, setConfirm } = state
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      open && anyDirty && currentLocation.pathname !== nextLocation.pathname,
  )

  // Each opening starts clean, on the overview (nothing from a previous opening carries over).
  const [wasOpen, setWasOpen] = useState(open)
  if (wasOpen !== open) {
    setWasOpen(open)
    setEditing(null)
    setConfirm(null)
    state.resetDirty()
  }

  // Back from the Edit view: focus the title (the Back button is gone).
  const previousEditing = useRef(editing)
  useEffect(() => {
    if (previousEditing.current !== null && editing === null) titleRef.current?.focus()
    previousEditing.current = editing
  }, [editing])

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
    if (anyDirty) setConfirm('close')
    else onClose()
  }
  const discardChanges = () => {
    const action = confirm
    setConfirm(null)
    if (blocker.state === 'blocked') {
      state.resetDirty()
      blocker.proceed()
    } else if (action === 'back') {
      setEditing(null)
    } else {
      state.resetDirty()
      onClose()
    }
  }
  const keepEditing = () => {
    setConfirm(null)
    if (blocker.state === 'blocked') blocker.reset()
  }

  return (
    <>
      <Modal
        open={open}
        onClose={requestClose}
        restoreFocus={false}
        title={editing ? t('profile.editTitle') : t('profile.title')}
        titleRef={titleRef}
        onBack={editing ? state.requestBack : undefined}
        actions={editing ? undefined : <EditProfileButton onClick={() => setEditing('name')} />}
        size="lg"
        className="profile-dialog"
      >
        <ProfileSections
          headingLevel={3}
          editing={editing}
          onEdit={setEditing}
          onBack={state.requestBack}
          onSaved={() => setEditing(null)}
          onDirtyChange={state.onDirtyChange}
          onShowUsage={onShowUsage}
        />
      </Modal>
      <ProfileDiscardDialog
        open={confirm !== null || blocker.state === 'blocked'}
        section={confirm === 'back' ? 'info' : (dirtySection ?? 'info')}
        onConfirm={discardChanges}
        onCancel={keepEditing}
      />
    </>
  )
}
