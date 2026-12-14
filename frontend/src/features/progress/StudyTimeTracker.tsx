import { useLocation } from 'react-router'
import { useAuth } from '../auth/authContext'
import { useSiteStudyHeartbeat } from './useSiteStudyHeartbeat'

export function StudyTimeTracker() {
  const { pathname } = useLocation()
  const { status, user } = useAuth()
  const canReport = status === 'authenticated' && user?.onboarding_completed === true
  const active = canReport && !pathname.startsWith('/admin') && !pathname.startsWith('/exam')

  useSiteStudyHeartbeat(active, canReport)

  return null
}
