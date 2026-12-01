import { useCallback, useRef } from 'react'
import { AccountCard } from './AccountCard'
import { ConnectedAccountsCard } from './ConnectedAccountsCard'
import { LearningProfileCard } from './LearningProfileCard'
import { PasswordCard } from './PasswordCard'
import { PersonalInfoCard } from './PersonalInfoCard'
import { SessionsCard } from './SessionsCard'
import { SocialErrorAlert } from '../../auth/SocialSignIn'
import '../account.css'

export type ProfileSection = 'info' | 'learning' | 'password'
export type ProfileDirtyState = Record<ProfileSection, boolean>

export function ProfileSections({ onDirtyChange }: { onDirtyChange: (dirty: ProfileDirtyState) => void }) {
  const currentDirty = useRef<ProfileDirtyState>({ info: false, learning: false, password: false })
  const updateDirty = useCallback(
    (section: ProfileSection, dirty: boolean) => {
      if (currentDirty.current[section] === dirty) return
      currentDirty.current = { ...currentDirty.current, [section]: dirty }
      onDirtyChange(currentDirty.current)
    },
    [onDirtyChange],
  )

  const onInfoDirty = useCallback((dirty: boolean) => updateDirty('info', dirty), [updateDirty])
  const onLearningDirty = useCallback((dirty: boolean) => updateDirty('learning', dirty), [updateDirty])
  const onPasswordDirty = useCallback((dirty: boolean) => updateDirty('password', dirty), [updateDirty])

  return (
    <div className="profile">
      <SocialErrorAlert />
      <PersonalInfoCard onDirtyChange={onInfoDirty} />
      <LearningProfileCard onDirtyChange={onLearningDirty} />
      <PasswordCard onDirtyChange={onPasswordDirty} />
      <AccountCard />
      <ConnectedAccountsCard />
      <SessionsCard />
    </div>
  )
}
