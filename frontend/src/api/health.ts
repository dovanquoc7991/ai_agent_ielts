export interface HealthResponse {
  status: 'ok'
  time: string
}

const API_URL: string = (
  import.meta.env.VITE_API_URL ?? 'http://localhost:8000'
).replace(/\/+$/, '')

function isHealthResponse(value: unknown): value is HealthResponse {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    v.status === 'ok' && typeof v.time === 'string' && v.time.length > 0
  )
}

/**
 * GET /api/health. Throws on network failure, non-2xx, or invalid body.
 * Aborting via `signal` rejects with the browser's AbortError.
 */
export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch(`${API_URL}/api/health`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  })
  if (!response.ok) {
    throw new Error(`Health check failed with status ${response.status}`)
  }
  let data: unknown
  try {
    data = await response.json()
  } catch {
    throw new Error('Health check returned invalid JSON')
  }
  if (!isHealthResponse(data)) {
    throw new Error('Health check returned an unexpected response')
  }
  return data
}
