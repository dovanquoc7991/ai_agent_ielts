import { Component, type ErrorInfo, type ReactNode } from 'react'
import { isRouteErrorResponse, useRouteError } from 'react-router'
import { isApiError } from '../api'
import { Button } from '../components/ui/Button'
import { ErrorState } from '../components/ui/ErrorState'

function requestIdOf(error: unknown): string | undefined {
  return isApiError(error) ? error.requestId : undefined
}

/** Router `errorElement`: renders inside the nearest layout so header/footer stay. */
export function RouteErrorBoundary() {
  const error = useRouteError()
  if (isRouteErrorResponse(error) && error.status === 404) {
    return <NotFoundState />
  }
  if (import.meta.env.DEV) console.error(error)
  return (
    <ErrorState
      variant="page"
      requestId={requestIdOf(error)}
      onRetry={() => window.location.reload()}
    />
  )
}

/** 404 content (the "Go to home page" button is built into ErrorState). */
export function NotFoundState() {
  return (
    <ErrorState
      variant="404"
      actions={
        <Button variant="secondary" to="/packages">
          Browse packages
        </Button>
      }
    />
  )
}

interface Props {
  children: ReactNode
}
interface State {
  error: unknown
  failed: boolean
}

/** Last-resort boundary for errors outside the router (providers, router crash). */
export class GlobalErrorBoundary extends Component<Props, State> {
  state: State = { error: null, failed: false }

  static getDerivedStateFromError(error: unknown): State {
    return { error, failed: true }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    if (import.meta.env.DEV) console.error(error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main id="main" tabIndex={-1}>
        <ErrorState
          variant="page"
          requestId={requestIdOf(this.state.error)}
          onRetry={() => window.location.reload()}
        />
      </main>
    )
  }
}
