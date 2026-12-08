import { useMutation, useQueryClient } from '@tanstack/react-query'
import { isApiError, queryKeys } from '../../api'
import { useToast } from '../../components/ui'
import { describeWait, useThrottle } from '../auth/throttle'
import { adminKeys, invalidatePublic } from './keys'

export interface AdminMutationOptions<V, R> {
  /** Success toast text. */
  success?: string | ((data: R, vars: V) => string)
  /** Also refetch the storefront queries (packages, public settings, FAQs). */
  public?: boolean
  /** Also refetch the notification feed (the write changes scheduled items). */
  notifications?: boolean
  onSuccess?: (data: R, vars: V) => void
  /**
   * Called for every failure. When given, 409/422 are left to the caller (field errors, dialogs);
   * 401/403/429/5xx/network still get the shared handling.
   */
  onError?: (error: unknown, vars: V) => void
}

/** Human text for an error, with the request id appended for server faults. */
export function errorText(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!isApiError(error)) return fallback
  if (error.status === 0) return error.message
  if (error.status === 403) return "You don't have permission to do that."
  if (error.status === 429) return `Too many requests. Try again in ${describeWait(error.retryAfter ?? 60)}.`
  if (error.status >= 500) return `${fallback}${error.requestId ? ` (reference ${error.requestId})` : ''}`
  return error.message || fallback
}

/**
 * useMutation with the shared admin behaviour: refetch admin data, optionally the storefront,
 * a success toast, 403 / 429 / network / server toasts, and a 429 lock (`throttle.locked`) that
 * callers use to disable the submit button until Retry-After has passed.
 */
export function useAdminMutation<V = void, R = unknown>(fn: (vars: V) => Promise<R>, opts: AdminMutationOptions<V, R> = {}) {
  const qc = useQueryClient()
  const toast = useToast()
  const throttle = useThrottle('admin-write')
  const mutation = useMutation<R, unknown, V>({
    mutationFn: fn,
    onSuccess: async (data, vars) => {
      if (opts.notifications) void qc.invalidateQueries({ queryKey: queryKeys.notifications })
      await Promise.all([qc.invalidateQueries({ queryKey: adminKeys.all }), opts.public ? invalidatePublic(qc) : null])
      const message = typeof opts.success === 'function' ? opts.success(data, vars) : opts.success
      if (message) toast.success(message)
      opts.onSuccess?.(data, vars)
    },
    onError: (error, vars) => {
      if (isApiError(error) && error.status === 429) throttle.lock(error.retryAfter)
      const shared = isApiError(error) && (error.status === 0 || error.status === 403 || error.status === 429 || error.status >= 500)
      if (shared || !opts.onError) {
        if (!(isApiError(error) && error.status === 401)) toast.error(errorText(error))
      }
      opts.onError?.(error, vars)
    },
  })
  return Object.assign(mutation, { throttle })
}

/** First message per field from a 422, keyed by field name. */
export function fieldErrors(error: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (isApiError(error) && error.status === 422 && error.errors) {
    for (const [k, v] of Object.entries(error.errors)) if (v[0]) out[k] = v[0]
  }
  return out
}

export function apiReason(error: unknown): string | undefined {
  return isApiError(error) ? error.reason : undefined
}
