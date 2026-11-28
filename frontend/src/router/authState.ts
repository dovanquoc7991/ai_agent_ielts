/**
 * Auth state placeholder (Sprint 3 fills this in).
 *
 * Sprint 3 TODO:
 *  1. Replace useAuthState() with the real session query (current user via Sanctum cookie).
 *  2. Flip AUTH_ENFORCED to true (or delete the flag).
 *  3. Add the real admin role check in RequireAdmin (router/auth.tsx).
 * Until then the guards pass through so the dashboard shell can be reviewed.
 */
export const AUTH_ENFORCED = false

export type AuthState =
  | { status: 'loading' }
  | { status: 'guest' }
  | { status: 'authenticated'; isAdmin: boolean }

/** Placeholder: no auth endpoints exist yet, so every visitor is a guest. */
export function useAuthState(): AuthState {
  return { status: 'guest' }
}
