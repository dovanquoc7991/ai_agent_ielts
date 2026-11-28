import type { ComponentType } from 'react'
import type { RouteObject } from 'react-router'
import { DashboardLayout } from '../layouts/DashboardLayout'
import { AuthLayout } from '../layouts/AuthLayout'
import { PublicLayout } from '../layouts/PublicLayout'
import { RootLayout } from '../layouts/RootLayout'
import { GuestOnly, RequireAuth } from './auth'
import { RouteErrorBoundary } from './ErrorBoundaries'

/** Route-level code splitting: `lazy: page(() => import('../pages/X'))` (default export). */
function page(load: () => Promise<{ default: ComponentType }>): RouteObject['lazy'] {
  return async () => ({ Component: (await load()).default })
}

const notFound = page(() => import('../pages/NotFoundPage'))
const dashboardSection = page(() => import('../pages/dashboard/DashboardSectionPage'))

/** Dev-only routes. The lazy imports sit inside the DEV branch so production builds drop them. */
function devRoutes(): RouteObject[] {
  if (!import.meta.env.DEV) return []
  const shell = (variant: 'customer' | 'admin'): RouteObject => ({
    path: `dev/ui/shell/${variant}`,
    element: <DashboardLayout variant={variant} basePath={`/dev/ui/shell/${variant}`} />,
    errorElement: <RouteErrorBoundary />,
    children: [
      { index: true, lazy: dashboardSection },
      { path: '*', lazy: dashboardSection },
    ],
  })
  return [
    {
      path: 'dev/ui',
      lazy: async () => ({ Component: (await import('../components/ui/dev/UiGallery')).default }),
    },
    shell('customer'),
    shell('admin'),
  ]
}

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    errorElement: <RouteErrorBoundary />,
    children: [
      {
        element: <PublicLayout />,
        children: [
          {
            errorElement: <RouteErrorBoundary />,
            children: [
              { index: true, lazy: page(() => import('../pages/HomePage')) },
              { path: 'packages', lazy: page(() => import('../pages/PackagesPage')) },
              { path: 'packages/:slug', lazy: page(() => import('../pages/PackageDetailPage')) },
              { path: 'about', lazy: page(() => import('../pages/AboutPage')) },
              { path: 'contact', lazy: page(() => import('../pages/ContactPage')) },
              { path: 'terms', lazy: page(() => import('../pages/legal/TermsPage')) },
              { path: 'privacy', lazy: page(() => import('../pages/legal/PrivacyPage')) },
              { path: 'refund-policy', lazy: page(() => import('../pages/legal/RefundPage')) },
              { path: '*', lazy: notFound },
            ],
          },
        ],
      },
      {
        element: <AuthLayout />,
        errorElement: <RouteErrorBoundary />,
        children: [
          {
            element: <GuestOnly />,
            children: [
              { path: 'login', lazy: page(() => import('../pages/LoginPage')) },
              { path: 'forgot-password', lazy: page(() => import('../pages/ForgotPasswordPage')) },
            ],
          },
          {
            element: <GuestOnly after="verify" />,
            children: [{ path: 'register', lazy: page(() => import('../pages/RegisterPage')) }],
          },
          { path: 'reset-password', lazy: page(() => import('../pages/ResetPasswordPage')) },
          // The emailed link lands on /verify-email with id, hash, expires and signature.
          { path: 'verify-email', lazy: page(() => import('../pages/VerifyEmailPage')) },
          { path: 'verify-email/confirm', lazy: page(() => import('../pages/VerifyEmailPage')) },
        ],
      },
      {
        path: 'dashboard',
        element: <RequireAuth />,
        children: [
          {
            element: <DashboardLayout variant="customer" />,
            errorElement: <RouteErrorBoundary />,
            children: [
              { index: true, lazy: page(() => import('../pages/account/OverviewPage')) },
              { path: 'packages', lazy: page(() => import('../pages/account/MyPackagesPage')) },
              { path: 'orders', lazy: page(() => import('../pages/account/OrdersPage')) },
              { path: 'payments', lazy: page(() => import('../pages/account/PaymentsPage')) },
              { path: 'profile', lazy: page(() => import('../pages/account/ProfilePage')) },
              { path: '*', lazy: notFound },
            ],
          },
        ],
      },
      { path: 'status', lazy: page(() => import('../HealthPage')) },
      ...devRoutes(),
    ],
  },
]
