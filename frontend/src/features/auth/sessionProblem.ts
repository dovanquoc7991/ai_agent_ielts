import type { SessionProblem } from './authContext'

export function sessionProblemText(problem: SessionProblem): string {
  return problem === 'rate_limited'
    ? 'Too many requests right now, so we could not check whether you are signed in.'
    : 'We could not check whether you are signed in. The server may be busy or unreachable.'
}
