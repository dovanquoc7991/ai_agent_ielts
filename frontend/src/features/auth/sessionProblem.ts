import type { MessageKey } from '../../i18n/types'
import type { SessionProblem } from './authContext'

/** Dictionary key of the explanation for a failed startup session check. */
export function sessionProblemKey(problem: SessionProblem): MessageKey {
  return problem === 'rate_limited' ? 'auth.session.rateLimited' : 'auth.session.unavailable'
}
