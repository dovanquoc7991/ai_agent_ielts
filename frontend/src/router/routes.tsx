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
      // The customer preview shows the real dashboard home, including its guest state.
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
    { path: 'dev/ui/stations', lazy: page(() => import('../features/practice/roadmap/dev/StationGallery')) },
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
              { path: 'packages/:slug', element: <Navigate to="/packages" replace /> },
              // The API links plan upgrades to /pricing (ADR-018); the plans are on the packages page.
              { path: 'pricing', element: <Navigate to="/packages" replace /> },
              // Legacy purchase links return to the subscription plans.
              { path: 'cart', element: <Navigate to="/packages" replace /> },
              { path: 'checkout', lazy: page(() => import('../pages/commerce/CheckoutPage')) },
              {
                element: <RequireAuth />,
                children: [
                  { path: 'orders/:orderId/confirmation', element: <Navigate to="/dashboard" replace /> },
                ],
              },
              { path: 'about', lazy: page(() => import('../pages/AboutPage')) },
              { path: 'contact', lazy: page(() => import('../pages/ContactPage')) },
              { path: 'payment-methods', lazy: page(() => import('../pages/PaymentMethodsPage')) },
              { path: 'refund-policy', lazy: page(() => import('../pages/RefundPolicyPage')) },
              { path: 'cookie-policy', lazy: page(() => import('../pages/CookiePolicyPage')) },
              { path: 'privacy-policy', lazy: page(() => import('../pages/PrivacyPolicyPage')) },
              { path: 'terms', lazy: page(() => import('../pages/TermsPage')) },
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
              { path: 'vocabulary/*', element: <Navigate to="/dashboard/practice" replace /> },
              { path: 'vocabulary/achievements', element: <Navigate to="/dashboard/quests" replace /> },
              { path: 'quests', lazy: page(() => import('../features/quests/QuestsPage')) },
              { path: 'leaderboard', lazy: page(() => import('../features/leaderboard/LeaderboardPage')) },
              { path: 'practice', lazy: page(() => import('../features/practice/PracticePage')) },
              { path: 'bundles', lazy: page(() => import('../features/bundles/BundlesShopPage')) },
              { path: 'bundles/:slug', lazy: page(() => import('../features/bundles/BundleDetailPage')) },
              { path: 'my-bundles', lazy: page(() => import('../features/bundles/MyBundlesPage')) },
              { path: 'practice/spelling', lazy: page(() => import('../features/practice/spelling/SpellingHubPage')) },
              { path: 'practice/spelling/:game', lazy: page(() => import('../features/practice/spelling/SpellingGamePage')) },
              { path: 'practice/games', lazy: page(() => import('../features/practice/games/GamesHubPage')) },
              { path: 'practice/games/:game', lazy: page(() => import('../features/practice/games/GameOverviewPage')) },
              { path: 'practice/vocabulary/review', lazy: page(() => import('../features/practice/NeedsReviewPage')) },
              { path: 'practice/vocabulary/words', lazy: page(() => import('../features/practice/MyWordsPage')) },
              { path: 'practice/vocabulary', lazy: page(() => import('../features/practice/VocabReviewPage')) },
              { path: 'practice/vocabulary/decks', lazy: page(() => import('../features/practice/MyDecksPage')) },
              { path: 'practice/vocabulary/decks/:deckId', lazy: page(() => import('../features/practice/DeckPreviewPage')) },
              { path: 'practice/vocabulary/decks/:deckId/words', lazy: page(() => import('../features/practice/DeckWordsPage')) },
              { path: 'practice/vocabulary/:type', lazy: page(() => import('../features/practice/PackPickerPage')) },
              { path: 'practice/vocabulary/:type/:pack', lazy: page(() => import('../features/practice/roadmap/RoadmapPage')) },
              { path: 'progress', lazy: page(() => import('../features/progress/ProgressPage')) },
              { path: 'exams', lazy: page(() => import('../features/exam-player/ExamCatalogPage')) },
              { path: 'exams/:slug', lazy: page(() => import('../features/exam-player/ExamDetailPage')) },
              { path: 'attempts/:attemptId/result', lazy: page(() => import('../features/exam-player/AttemptResultPage')) },
              { path: 'help', lazy: page(() => import('../features/help/HelpPage')) },
              { path: 'packages', element: <Navigate to="/packages" replace /> },
              { path: 'orders/*', element: <Navigate to="/dashboard" replace /> },
              { path: 'payments', element: <Navigate to="/dashboard" replace /> },
              { path: 'profile', lazy: page(() => import('../pages/account/ProfilePage')) },
              { path: 'settings', lazy: page(() => import('../pages/account/SettingsPage')) },
              { path: '*', lazy: notFound },
            ],
          },
        ],
      },
      // Spelling practice plays in the same full-screen shell as the flashcards.
      {
        path: 'practice/spelling/:id',
        element: <RequireAuth />,
        errorElement: <RouteErrorBoundary />,
        children: [{ index: true, lazy: page(() => import('../features/practice/spelling/SpellingPlayPage')) }],
      },
      // Game practice plays in the same full-screen shell.
      {
        path: 'practice/games/:id',
        element: <RequireAuth />,
        errorElement: <RouteErrorBoundary />,
        children: [{ index: true, lazy: page(() => import('../features/practice/games/GamePlayPage')) }],
      },
      // Flashcard practice is a full-screen shell too (logo, a few icon actions, small footer).
      {
        path: 'practice/flashcards',
        element: <RequireAuth />,
        errorElement: <RouteErrorBoundary />,
        children: [{ index: true, lazy: page(() => import('../features/practice/flashcards/FlashcardPage')) }],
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
              { path: 'users', lazy: page(() => import('../pages/admin/UsersPage')) },
              { path: 'users/:id', lazy: page(() => import('../pages/admin/UserDetailPage')) },
              { path: 'packages/*', element: <Navigate to="/admin" replace /> },
              { path: 'orders/*', element: <Navigate to="/admin" replace /> },
              { path: 'payments/*', element: <Navigate to="/admin" replace /> },
              { path: 'coupons/*', element: <Navigate to="/admin" replace /> },
              { path: 'schedule', lazy: page(() => import('../pages/admin/SchedulePage')) },
              { path: 'schedule/new', lazy: page(() => import('../pages/admin/ScheduleFormPage')) },
              { path: 'schedule/:type/:id', lazy: page(() => import('../pages/admin/ScheduleFormPage')) },
              { path: 'question-bank', lazy: page(() => import('../pages/admin/QuestionBankPage')) },
              { path: 'question-bank/passages/new', lazy: page(() => import('../pages/admin/PassageFormPage')) },
              { path: 'question-bank/passages/:id', lazy: page(() => import('../pages/admin/PassageFormPage')) },
              { path: 'question-bank/groups/new', lazy: page(() => import('../pages/admin/QuestionGroupFormPage')) },
              { path: 'question-bank/groups/:id', lazy: page(() => import('../pages/admin/QuestionGroupFormPage')) },
              { path: 'question-bank/media/:id', lazy: page(() => import('../pages/admin/MediaDetailPage')) },
              { path: 'writing', lazy: page(() => import('../pages/admin/WritingQueuePage')) },
              { path: 'writing/:id', lazy: page(() => import('../pages/admin/WritingSubmissionPage')) },
              { path: 'speaking', lazy: page(() => import('../pages/admin/SpeakingQueuePage')) },
              { path: 'speaking/:id', lazy: page(() => import('../pages/admin/SpeakingSubmissionPage')) },
              { path: 'ai-settings', lazy: page(() => import('../pages/admin/AiSettingsPage')) },
              { path: 'exam-sets', lazy: page(() => import('../pages/admin/ExamSetsPage')) },
              { path: 'bundles', lazy: page(() => import('../features/admin/bundles/AdminBundlesPage')) },
              { path: 'bundles/new', lazy: page(() => import('../features/admin/bundles/AdminBundleFormPage')) },
              { path: 'bundles/:id', lazy: page(() => import('../features/admin/bundles/AdminBundleFormPage')) },
              { path: 'exam-sets/new', lazy: page(() => import('../pages/admin/ExamSetFormPage')) },
              { path: 'exam-import', lazy: page(() => import('../features/admin/examImport/ExamImportPage')) },
              { path: 'exam-sets/new-part', lazy: page(() => import('../features/admin/examBuilder/PartBuilderPage')) },
              { path: 'exam-sets/new-full', lazy: page(() => import('../features/admin/examBuilder/ComposePage')) },
              { path: 'exam-sets/:id', lazy: page(() => import('../pages/admin/ExamSetDetailPage')) },
              { path: 'exam-sets/:id/versions/:version', lazy: page(() => import('../pages/admin/ExamVersionPage')) },
              { path: 'exam-sets/:id/versions/:version/preview', lazy: page(() => import('../pages/admin/ExamPreviewPage')) },
              { path: 'vocabulary', lazy: page(() => import('../features/admin/vocabulary/AdminVocabTopicsPage')) },
              { path: 'vocabulary/topics/:topicId', lazy: page(() => import('../features/admin/vocabulary/AdminVocabTopicPage')) },
              { path: 'vocabulary/types', lazy: page(() => import('../features/admin/vocabulary/AdminVocabTypesPage')) },
              { path: 'vocabulary/types/:type/packs', lazy: page(() => import('../features/admin/vocabulary/AdminVocabPacksPage')) },
              { path: 'vocabulary/packs/:packId', lazy: page(() => import('../features/admin/vocabulary/AdminVocabPackPage')) },
              { path: 'vocabulary/packs/:packId/stations/:stationId', lazy: page(() => import('../features/admin/vocabulary/AdminVocabStationPage')) },
              { path: 'spelling-practice', lazy: page(() => import('../features/admin/vocabulary/AdminSpellPoolPage')) },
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
