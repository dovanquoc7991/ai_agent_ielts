import { useCallback, useEffect, useState } from 'react'
import { useBlocker } from 'react-router'
import { ConfirmDialog } from '../../components/ui/Modal'
import { ProfileSections, type ProfileDirtyState, type ProfileSection } from '../../features/account/profile/ProfileSections'
import { Seo } from '../../seo'
import '../pages.css'

const SECTION_NAMES: Record<ProfileSection, string> = {
  info: 'personal information',
  learning: 'learning profile',
  password: 'password',
}

export default function ProfilePage() {
  const [dirty, setDirty] = useState<ProfileDirtyState>({ info: false, learning: false, password: false })
  const dirtySection = (Object.keys(dirty) as ProfileSection[]).find((s) => dirty[s])
  const anyDirty = dirtySection !== undefined

  const onDirtyChange = useCallback((next: ProfileDirtyState) => {
    setDirty((current) =>
      current.info === next.info && current.learning === next.learning && current.password === next.password
        ? current
        : next,
    )
  }, [])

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

  return (
    <div className="stack">
      <Seo title="Profile" noindex canonicalPath={false} />
      <div className="acct-head">
        <h1>Profile</h1>
      </div>
      <ProfileSections onDirtyChange={onDirtyChange} />
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Discard unsaved changes?"
        description={`Your changes to ${SECTION_NAMES[dirtySection ?? 'info']} haven't been saved.`}
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        destructive
        onConfirm={() => blocker.state === 'blocked' && blocker.proceed()}
        onCancel={() => blocker.state === 'blocked' && blocker.reset()}
      />
    </div>
  )
}
