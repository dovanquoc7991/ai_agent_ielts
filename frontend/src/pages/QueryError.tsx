import { isApiError } from '../api'
import { ErrorState } from '../components/ui/ErrorState'

/** Error state for a failed query: offline/timeout/server copy, request id, retry. */
export function QueryError({
  error,
  onRetry,
  retrying,
}: {
  error: unknown
  onRetry: () => void
  retrying?: boolean
}) {
  const api = isApiError(error) ? error : null
  return (
    <ErrorState
      variant={api?.isNetworkError ? 'offline' : 'inline'}
      message={api && !api.isNetworkError ? api.message : undefined}
      requestId={api?.requestId}
      onRetry={onRetry}
      retrying={retrying}
    />
  )
}
