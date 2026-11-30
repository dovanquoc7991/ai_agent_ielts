import { useCallback, useEffect, useState } from 'react'
import { useBlocker } from 'react-router'
import { ConfirmDialog } from '../../components/ui/Modal'
import { AccountCard } from '../../features/account/profile/AccountCard'
import { ConnectedAccountsCard } from '../../features/account/profile/ConnectedAccountsCard'
import { PasswordCard } from '../../features/account/profile/PasswordCard'
import { PersonalInfoCard } from '../../features/account/profile/PersonalInfoCard'
import { SessionsCard } from '../../features/account/profile/SessionsCard'
import { SocialErrorAlert } from '../../features/auth/SocialSignIn'
import { Seo } from '../../seo'
import '../pages.css'
import '../../features/account/account.css'

type Section = 'info' | 'password'
const SECTION_NAMES: Record<Section, string> = { info: 'personal information', password: 'password' }

export default function ProfilePage() {
  const [dirty, setDirty] = useState<Record<Section, boolean>>({ info: false, password: false })
  const dirtySection = (Object.keys(dirty) as Section[]).find((s) => dirty[s])
  const anyDirty = dirtySection !== undefined

  const onInfoDirty = useCallback((d: boolean) => setDirty((s) => (s.info === d ? s : { ...s, info: d })), [])
  const onPasswordDirty = useCallback((d: boolean) => setDirty((s) => (s.password === d ? s : { ...s, password: d })), [])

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
      <div className="profile">
        <SocialErrorAlert />
        <PersonalInfoCard onDirtyChange={onInfoDirty} />
        <PasswordCard onDirtyChange={onPasswordDirty} />
        <AccountCard />
        <ConnectedAccountsCard />
        <SessionsCard />
      </div>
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
