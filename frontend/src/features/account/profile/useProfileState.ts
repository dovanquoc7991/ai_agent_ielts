import { useCallback, useState } from 'react'

/** Forms in the profile that can hold unsaved changes. */
export type ProfileSection = 'info' | 'password'
export type ProfileDirtyState = Record<ProfileSection, boolean>
/** Field focused when the Edit view opens. */
export type EditField = 'name' | 'phone'

const CLEAN: ProfileDirtyState = { info: false, password: false }

/**
 * State shared by the profile dialog and the profile page: which view is shown (`editing` is the
 * Edit view's first field, null for the overview), which forms are dirty, and a pending "discard
 * changes?" question (`close`: leave the profile, `back`: leave the Edit view).
 */
export function useProfileState() {
  const [editing, setEditing] = useState<EditField | null>(null)
  const [dirty, setDirty] = useState<ProfileDirtyState>(CLEAN)
  const [confirm, setConfirm] = useState<'close' | 'back' | null>(null)

  const onDirtyChange = useCallback((next: ProfileDirtyState) => {
    setDirty((current) => (current.info === next.info && current.password === next.password ? current : next))
  }, [])
  const dirtySection = (Object.keys(dirty) as ProfileSection[]).find((section) => dirty[section])

  /** Back / Cancel in the Edit view: asks first when the edit form has unsaved changes. */
  const requestBack = () => {
    if (dirty.info) setConfirm('back')
    else setEditing(null)
  }

  return {
    editing,
    setEditing,
    dirty,
    dirtySection,
    anyDirty: dirtySection !== undefined,
    onDirtyChange,
    resetDirty: () => setDirty(CLEAN),
    confirm,
    setConfirm,
    requestBack,
  }
}
