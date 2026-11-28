import { useCallback, useEffect, useState } from 'react'
import { getHealth, type HealthResponse } from './api/health'
import { Button } from './components/ui/Button'
import './HealthPage.css'

type State =
  | { kind: 'loading' }
  | { kind: 'ok'; data: HealthResponse }
  | { kind: 'error'; message: string }

export default function HealthPage() {
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    getHealth(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ kind: 'ok', data })
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setState({
          kind: 'error',
          message: err instanceof Error ? err.message : 'Unknown error',
        })
      })
    return () => controller.abort()
  }, [attempt])

  const retry = useCallback(() => {
    setState({ kind: 'loading' })
    setAttempt((n) => n + 1)
  }, [])

  return (
    <main className="health">
      <h1>API health</h1>
      {state.kind === 'loading' && (
        <p role="status" aria-live="polite">
          Checking...
        </p>
      )}
      {state.kind === 'ok' && (
        <div role="status" aria-live="polite" className="health-ok">
          <p>Status: {state.data.status}</p>
          <p>
            Server time: <time dateTime={state.data.time}>{state.data.time}</time>
          </p>
        </div>
      )}
      {state.kind === 'error' && (
        <div role="alert" className="health-error">
          <p>Could not reach the API: {state.message}</p>
          <Button onClick={retry}>Retry</Button>
        </div>
      )}
    </main>
  )
}
