import { useCallback, useLayoutEffect, useRef } from 'react'
import { ConfirmDialog } from '../../../components/ui/Modal'
import { useT } from '../../../i18n/i18nContext'
import { SocialErrorAlert } from '../../auth/SocialSignIn'
import { AccountSection } from './AccountSection'
import { EditPersonalInfo } from './EditPersonalInfo'
import { ProfileHeader } from './ProfileHeader'
import { ProgressSummaryPanel } from './ProgressSummaryPanel'
import type { EditField, ProfileDirtyState, ProfileSection } from './useProfileState'
import { UsageSummarySection } from '../../plan/UsageSummarySection'
import '../account.css'

interface ProfileSectionsProps {
  /** Level of the block headings (Your progress, Account): 3 under a dialog title, 2 on the page. */
  headingLevel: 2 | 3
  /** The Edit view's first field, or null for the overview. */
  editing: EditField | null
  onEdit: (field: EditField) => void
  /** Cancel in the Edit view (the parent asks before discarding changes). */
  onBack: () => void
  onSaved: () => void
  onDirtyChange: (dirty: ProfileDirtyState) => void
  onShowUsage: () => void
}

/**
 * Profile content shared by the profile dialog and /dashboard/profile: the overview (header,
 * progress, account) or the Edit view. The overview stays mounted while editing so a half-typed
 * password change survives.
 */
export function ProfileSections({ headingLevel, editing, onEdit, onBack, onSaved, onDirtyChange, onShowUsage }: ProfileSectionsProps) {
  const currentDirty = useRef<ProfileDirtyState>({ info: false, password: false })
  // Children report "clean" from their unmount cleanups; once this tree is gone (dialog closed,
  // page left) those reports are stale and must not reach the parent. A layout-effect cleanup runs
  // before any passive-effect cleanup of the children.
  const mounted = useRef(false)
  useLayoutEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const updateDirty = useCallback(
    (section: ProfileSection, dirty: boolean) => {
      if (!mounted.current || currentDirty.current[section] === dirty) return
      currentDirty.current = { ...currentDirty.current, [section]: dirty }
      onDirtyChange(currentDirty.current)
    },
    [onDirtyChange],
  )
  const onInfoDirty = useCallback((dirty: boolean) => updateDirty('info', dirty), [updateDirty])
  const onPasswordDirty = useCallback((dirty: boolean) => updateDirty('password', dirty), [updateDirty])

  return (
    <div className="profile">
      <div className="profile__overview" hidden={editing !== null}>
        <SocialErrorAlert />
        <ProfileHeader onEdit={() => onEdit('name')} />
        <ProgressSummaryPanel headingLevel={headingLevel} />
        <UsageSummarySection headingLevel={headingLevel} onShowDetails={onShowUsage} />
        <AccountSection headingLevel={headingLevel} onEditPhone={() => onEdit('phone')} onPasswordDirty={onPasswordDirty} />
      </div>
      {editing && <EditPersonalInfo focus={editing} onDirtyChange={onInfoDirty} onCancel={onBack} onSaved={onSaved} />}
    </div>
  )
}

/** "Discard unsaved changes?" for the profile dialog and page. */
export function ProfileDiscardDialog({
  open,
  section,
  onConfirm,
  onCancel,
}: {
  open: boolean
  section: ProfileSection
  onConfirm: () => void
  onCancel: () => void
}) {
  const { t } = useT()
  return (
    <ConfirmDialog
      open={open}
      title={t('profile.discard.title')}
      description={t('profile.discard.description', { section: t(`profile.discard.sections.${section}`) })}
      confirmLabel={t('profile.discard.confirm')}
      cancelLabel={t('profile.discard.keep')}
      destructive
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  )
}
