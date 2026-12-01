import { useLocation } from 'react-router'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n/i18nContext'
import { useAuth } from './authContext'
import { sessionProblemKey } from './sessionProblem'
import { isProtectedPath } from './SessionExpiredDialog'
import './session-banner.css'

/**
 * Non-blocking notice shown when the startup session check failed transiently (429, 5xx, network).
 * The page stays usable and nothing is signed out; protected pages show their own error state.
 */
export function SessionCheckBanner() {
  const { sessionProblem, sessionRetrying, retrySession } = useAuth()
  const { pathname, search } = useLocation()
  const { t } = useT()
  if (!sessionProblem || isProtectedPath(pathname, search)) return null
  return (
    <div className="session-banner">
      <Alert
        tone="warning"
        role="status"
        action={
          <Button size="sm" variant="secondary" loading={sessionRetrying} onClick={retrySession}>
            {t('common.tryAgain')}
          </Button>
        }
      >
        {t(sessionProblemKey(sessionProblem))}
      </Alert>
    </div>
  )
}
