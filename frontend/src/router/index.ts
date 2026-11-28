import { createBrowserRouter, createMemoryRouter } from 'react-router'
import { routes } from './routes'

export { routes } from './routes'
export { GlobalErrorBoundary, RouteErrorBoundary, NotFoundState } from './ErrorBoundaries'
export { RequireAuth, RequireAdmin, RequireVerified, GuestOnly } from './auth'
export { useAuthState } from './authState'

export const createAppRouter = () => createBrowserRouter(routes)

/** For tests. */
export const createTestRouter = (initialEntries: string[] = ['/']) =>
  createMemoryRouter(routes, { initialEntries })
