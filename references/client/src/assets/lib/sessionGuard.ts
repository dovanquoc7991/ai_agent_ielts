const PENDING_LOGOUT_KEY = 'pending_logout_after_exam';
const AUTH_TOKEN_KEY = 'auth_token';

export function isExamRoute() {
  if (typeof window === 'undefined') return false;
  return window.location.pathname.startsWith('/practice/');
}

export function markPendingLogout() {
  if (typeof window === 'undefined') return;
  window.sessionStorage.setItem(PENDING_LOGOUT_KEY, '1');
}

export function hasPendingLogout() {
  if (typeof window === 'undefined') return false;
  return window.sessionStorage.getItem(PENDING_LOGOUT_KEY) === '1';
}

export function completePendingLogout() {
  if (typeof window === 'undefined') return false;
  if (!hasPendingLogout()) return false;

  window.sessionStorage.removeItem(PENDING_LOGOUT_KEY);
  window.sessionStorage.removeItem(AUTH_TOKEN_KEY);
  window.localStorage.removeItem(AUTH_TOKEN_KEY);
  window.location.href = '/login';
  return true;
}

export function clearPendingLogoutFlag() {
  if (typeof window === 'undefined') return;
  window.sessionStorage.removeItem(PENDING_LOGOUT_KEY);
}
