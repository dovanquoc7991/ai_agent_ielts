import { useState } from 'react'
import { useAuth } from '../auth/authContext'
import { effectiveGoals } from './goals'

/**
 * The learner's study goals in force (their own value, or the default) and target band, plus the open state of the
 * goals dialog. Every goal card reads it, so they all agree and refresh as soon as the dialog saves (auth cache).
 */
export function useStudyGoals() {
  const { user } = useAuth()
  const [editing, setEditing] = useState(false)
  return {
    goals: effectiveGoals(user?.learning_goals),
    targetBand: user?.learning_goals?.target_band ?? null,
    editing,
    openEditor: () => setEditing(true),
    closeEditor: () => setEditing(false),
  }
}
