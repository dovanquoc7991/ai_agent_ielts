import type { ComponentType } from 'react'
import { Navigate, type RouteObject } from 'react-router'
import { DashboardLayout } from '../layouts/DashboardLayout'
import { AuthLayout } from '../layouts/AuthLayout'
import { PublicLayout } from '../layouts/PublicLayout'
import { RootLayout } from '../layouts/RootLayout'
import { AuthRedirect, GuestOnly, HomeRoute, RequireAdmin, RequireAuth } from './auth'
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
      // The customer preview shows the real dashboard home (works signed out: the package card errors).
      {
        index: true,
        lazy: variant === 'customer' ? page(() => import('../pages/account/OverviewPage')) : dashboardSection,
      },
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
              {
                element: <HomeRoute />,
                children: [{ index: true, lazy: page(() => import('../pages/OverviewPage')) }],
              },
              { path: 'packages', lazy: page(() => import('../pages/PackagesPage')) },
              { path: 'packages/:slug', lazy: page(() => import('../pages/PackageDetailPage')) },
              // The API links plan upgrades to /pricing (ADR-018); the plans are on the packages page.
              { path: 'pricing', element: <Navigate to="/packages" replace /> },
              // The cart page was replaced by single-package Buy now: old links land on the catalog.
              { path: 'cart', element: <Navigate to="/packages" replace /> },
              {
                element: <RequireAuth />,
                children: [
                  { path: 'checkout', lazy: page(() => import('../pages/commerce/CheckoutPage')) },
                  {
                    path: 'orders/:orderId/confirmation',
                    lazy: page(() => import('../pages/commerce/OrderConfirmationPage')),
                  },
                ],
              },
              { path: 'about', lazy: page(() => import('../pages/AboutPage')) },
              { path: 'contact', lazy: page(() => import('../pages/ContactPage')) },
              { path: '*', lazy: notFound },
            ],
          },
        ],
      },
      // Sign in, sign up and forgot password are steps of the auth dialog (`?auth=`); the old URLs open it.
      {
        element: <GuestOnly />,
        children: [
          { path: 'login', element: <AuthRedirect kind="login" /> },
          { path: 'register', element: <AuthRedirect kind="register" /> },
          { path: 'forgot-password', element: <AuthRedirect kind="forgot" /> },
        ],
      },
      {
        element: <AuthLayout />,
        errorElement: <RouteErrorBoundary />,
        children: [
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
              { path: 'schedule', lazy: page(() => import('../features/schedule/MySchedulePage')) },
              { path: 'library', lazy: page(() => import('../features/library/LibraryPage')) },
              { path: 'vocabulary', lazy: page(() => import('../features/vocabulary/WordBankPage')) },
              { path: 'vocabulary/words/:id', lazy: page(() => import('../features/vocabulary/WordDetailPage')) },
              { path: 'vocabulary/my-words', lazy: page(() => import('../features/vocabulary/MyWordsPage')) },
              { path: 'vocabulary/review', lazy: page(() => import('../features/vocabulary/ReviewPage')) },
              { path: 'vocabulary/learn', lazy: page(() => import('../features/vocabulary/ReviewPage')) },
              { path: 'vocabulary/games', lazy: page(() => import('../features/vocabulary/GamesPage')) },
              { path: 'vocabulary/games/:id', lazy: page(() => import('../features/vocabulary/GamePlayPage')) },
              { path: 'vocabulary/spelling', lazy: page(() => import('../features/vocabulary/SpellingPage')) },
              { path: 'vocabulary/spelling/:id', lazy: page(() => import('../features/vocabulary/SpellingPlayPage')) },
              { path: 'vocabulary/progress', lazy: page(() => import('../features/vocabulary/ProgressPage')) },
              { path: 'vocabulary/achievements', lazy: page(() => import('../features/vocabulary/AchievementsPage')) },
              { path: 'vocabulary/decks/:id', lazy: page(() => import('../features/vocabulary/DeckPage')) },
              { path: 'progress', lazy: page(() => import('../features/progress/ProgressPage')) },
              { path: 'exams', lazy: page(() => import('../features/exam-player/ExamCatalogPage')) },
              { path: 'exams/:slug', lazy: page(() => import('../features/exam-player/ExamDetailPage')) },
              { path: 'attempts/:attemptId/result', lazy: page(() => import('../features/exam-player/AttemptResultPage')) },
              { path: 'help', lazy: page(() => import('../features/help/HelpPage')) },
              { path: 'packages', lazy: page(() => import('../pages/account/MyPackagesPage')) },
              { path: 'orders', lazy: page(() => import('../pages/account/OrdersPage')) },
              { path: 'orders/:orderId', lazy: page(() => import('../pages/commerce/OrderDetailPage')) },
              { path: 'payments', lazy: page(() => import('../pages/account/PaymentsPage')) },
              { path: 'profile', lazy: page(() => import('../pages/account/ProfilePage')) },
              { path: 'settings', lazy: page(() => import('../pages/account/SettingsPage')) },
              { path: '*', lazy: notFound },
            ],
          },
        ],
      },
      // The exam player is a full-viewport shell: it sits outside the public and dashboard layouts (no site chrome).
      {
        path: 'exam',
        element: <RequireAuth />,
        errorElement: <RouteErrorBoundary />,
        children: [{ path: 'attempts/:attemptId', lazy: page(() => import('../features/exam-player/ExamPlayerPage')) }],
      },
      {
        path: 'admin',
        element: <RequireAdmin />,
        children: [
          // "Preview as student" is the exam player shell, so it sits outside the admin layout (no admin chrome).
          {
            path: 'exam-sets/:id/versions/:version/student-preview',
            errorElement: <RouteErrorBoundary />,
            lazy: page(() => import('../pages/admin/ExamStudentPreviewPage')),
          },
          {
            element: <DashboardLayout variant="admin" />,
            errorElement: <RouteErrorBoundary />,
            children: [
              { index: true, lazy: page(() => import('../pages/admin/OverviewPage')) },
              { path: 'packages', lazy: page(() => import('../pages/admin/PackagesPage')) },
              { path: 'packages/new', lazy: page(() => import('../pages/admin/PackageFormPage')) },
              { path: 'packages/:id', lazy: page(() => import('../pages/admin/PackageFormPage')) },
              { path: 'users', lazy: page(() => import('../pages/admin/UsersPage')) },
              { path: 'users/:id', lazy: page(() => import('../pages/admin/UserDetailPage')) },
              { path: 'orders', lazy: page(() => import('../pages/admin/OrdersPage')) },
              { path: 'orders/:orderId', lazy: page(() => import('../pages/admin/OrderDetailPage')) },
              { path: 'payments', lazy: page(() => import('../pages/admin/PaymentsPage')) },
              { path: 'coupons', lazy: page(() => import('../pages/admin/CouponsPage')) },
              { path: 'coupons/new', lazy: page(() => import('../pages/admin/CouponFormPage')) },
              { path: 'coupons/:id', lazy: page(() => import('../pages/admin/CouponFormPage')) },
              { path: 'schedule', lazy: page(() => import('../pages/admin/SchedulePage')) },
              { path: 'schedule/new', lazy: page(() => import('../pages/admin/ScheduleFormPage')) },
              { path: 'schedule/:type/:id', lazy: page(() => import('../pages/admin/ScheduleFormPage')) },
              { path: 'question-bank', lazy: page(() => import('../pages/admin/QuestionBankPage')) },
              { path: 'question-bank/passages/new', lazy: page(() => import('../pages/admin/PassageFormPage')) },
              { path: 'question-bank/passages/:id', lazy: page(() => import('../pages/admin/PassageFormPage')) },
              { path: 'question-bank/groups/new', lazy: page(() => import('../pages/admin/QuestionGroupFormPage')) },
              { path: 'question-bank/groups/:id', lazy: page(() => import('../pages/admin/QuestionGroupFormPage')) },
              { path: 'question-bank/media/:id', lazy: page(() => import('../pages/admin/MediaDetailPage')) },
              { path: 'exam-sets', lazy: page(() => import('../pages/admin/ExamSetsPage')) },
              { path: 'exam-sets/new', lazy: page(() => import('../pages/admin/ExamSetFormPage')) },
              { path: 'exam-sets/:id', lazy: page(() => import('../pages/admin/ExamSetDetailPage')) },
              { path: 'exam-sets/:id/versions/:version', lazy: page(() => import('../pages/admin/ExamVersionPage')) },
              { path: 'exam-sets/:id/versions/:version/preview', lazy: page(() => import('../pages/admin/ExamPreviewPage')) },
              { path: 'vocabulary', lazy: page(() => import('../features/admin/vocabulary/AdminWordsPage')) },
              { path: 'vocabulary/words/new', lazy: page(() => import('../features/admin/vocabulary/AdminWordEditorPage')) },
              { path: 'vocabulary/words/:id', lazy: page(() => import('../features/admin/vocabulary/AdminWordEditorPage')) },
              { path: 'vocabulary/topics', lazy: page(() => import('../features/admin/vocabulary/AdminTopicsPage')) },
              { path: 'vocabulary/decks', lazy: page(() => import('../features/admin/vocabulary/AdminDecksPage')) },
              { path: 'vocabulary/decks/:id', lazy: page(() => import('../features/admin/vocabulary/AdminDeckPage')) },
              { path: 'vocabulary/import', lazy: page(() => import('../features/admin/vocabulary/AdminImportPage')) },
              { path: 'messages', lazy: page(() => import('../pages/admin/MessagesPage')) },
              { path: 'faq', lazy: page(() => import('../pages/admin/FaqPage')) },
              { path: 'settings', lazy: page(() => import('../pages/admin/SettingsPage')) },
              { path: 'audit', lazy: page(() => import('../pages/admin/AuditPage')) },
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
