import { useLocation } from 'react-router'
import { useAuth } from '../auth/authContext'
import { useSiteStudyHeartbeat } from './useSiteStudyHeartbeat'

export function StudyTimeTracker() {
  const { pathname } = useLocation()
  const { status, user } = useAuth()
  const active =
    status === 'authenticated' &&
    user?.onboarding_completed === true &&
    !pathname.startsWith('/admin') &&
    !pathname.startsWith('/exam')

  useSiteStudyHeartbeat(active)

  return null
}
