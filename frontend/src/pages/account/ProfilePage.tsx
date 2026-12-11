import { useEffect, useRef, useState } from 'react'
import { useBlocker } from 'react-router'
import { ArrowLeft } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { EditProfileButton } from '../../features/account/profile/ProfileHeader'
import { ProfileDiscardDialog, ProfileSections } from '../../features/account/profile/ProfileSections'
import { UsageDialog } from '../../features/plan/UsageDialog'
import { useProfileState } from '../../features/account/profile/useProfileState'
import { useT } from '../../i18n/i18nContext'
import { Seo } from '../../seo'
import '../pages.css'

export default function ProfilePage() {
  const { t } = useT()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [usageOpen, setUsageOpen] = useState(false)
  const state = useProfileState()
  const { editing, setEditing, anyDirty, dirtySection, confirm, setConfirm } = state

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => anyDirty && currentLocation.pathname !== nextLocation.pathname,
  )

  useEffect(() => {
    if (!anyDirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [anyDirty])

  // Back from the Edit view: focus the title (the Back button is gone).
  const previousEditing = useRef(editing)
  useEffect(() => {
    if (previousEditing.current !== null && editing === null) titleRef.current?.focus()
    previousEditing.current = editing
  }, [editing])

  const discard = () => {
    setConfirm(null)
    if (blocker.state === 'blocked') {
      state.resetDirty()
      blocker.proceed()
    } else setEditing(null)
  }
  const keepEditing = () => {
    setConfirm(null)
    if (blocker.state === 'blocked') blocker.reset()
  }

  return (
    <div className="stack">
      <Seo title={t('profile.title')} noindex canonicalPath={false} />
      <div className="profile-page">
        <div className="profile-bar">
          {editing && (
            <Button variant="ghost" size="sm" iconOnly className="profile-icon-btn" aria-label={t('common.back')} onClick={state.requestBack}>
              <ArrowLeft size={20} aria-hidden="true" />
            </Button>
          )}
          <h1 ref={titleRef} tabIndex={-1} className="profile-bar__title">
            {editing ? t('profile.editTitle') : t('profile.title')}
          </h1>
          {!editing && <EditProfileButton onClick={() => setEditing('name')} />}
        </div>
        <ProfileSections
          headingLevel={2}
          editing={editing}
          onEdit={setEditing}
          onBack={state.requestBack}
          onSaved={() => setEditing(null)}
          onDirtyChange={state.onDirtyChange}
          onShowUsage={() => setUsageOpen(true)}
        />
      </div>
      <UsageDialog open={usageOpen} onClose={() => setUsageOpen(false)} />
      <ProfileDiscardDialog
        open={confirm !== null || blocker.state === 'blocked'}
        section={confirm === 'back' ? 'info' : (dirtySection ?? 'info')}
        onConfirm={discard}
        onCancel={keepEditing}
      />
    </div>
  )
}
