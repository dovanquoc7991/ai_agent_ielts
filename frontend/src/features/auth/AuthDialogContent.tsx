import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import type { User } from '../../api'
import { Modal } from '../../components/ui/Modal'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import { OnboardingFooter, OnboardingStepBody } from '../onboarding/OnboardingWizard'
import { useOnboardingWizard } from '../onboarding/useOnboardingWizard'
import { authHref, withoutAuthParams, type AuthKind } from './authDialogUrl'
import { useAuth } from './authContext'
import { useLogout } from './useLogout'
import { ForgotForm } from './forms/ForgotForm'
import { LoginForm, type LoginNotice } from './forms/LoginForm'
import { RegisterForm, type RegisterStep } from './forms/RegisterForm'
import '../../layouts/auth.css'
import './auth-dialog.css'

function noticeFrom(state: unknown, param: string | null): LoginNotice | null {
  const n = (state as { notice?: unknown } | null)?.notice ?? param
  return n === 'reset' || n === 'expired' || n === 'required' ? n : null
}

interface AuthDialogContentProps {
  kind: AuthKind | null
  needsOnboarding: boolean
}

/** Lazy body of AuthDialog (mounted only while the dialog is open): one Modal, the current step. */
export default function AuthDialogContent({ kind, needsOnboarding }: AuthDialogContentProps) {
  const { user, setUser } = useAuth()
  const { logout, pending: loggingOut } = useLogout()
  const location = useLocation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { t } = useT()
  const params = new URLSearchParams(location.search)
  const next = params.get('next')
  // A provider error in the URL takes initial focus (read once: the alert removes the parameter).
  const [socialError] = useState(() => params.has('social_error'))
  const socialAlertRef = useRef<HTMLDivElement>(null)
  // Email typed in one step, offered in the next (sign-up "email taken" -> sign in / reset).
  const [carriedEmail, setCarriedEmail] = useState('')

  const [registerStep, setRegisterStep] = useState<RegisterStep>(1)
  const [forgotSentTo, setForgotSentTo] = useState<string | null>(null)
  // Switching between login, register and forgot starts each flow from its first step.
  const [flow, setFlow] = useState(kind)
  if (flow !== kind) {
    setFlow(kind)
    setRegisterStep(1)
    setForgotSentTo(null)
  }

  const onOnboarded = (updated: User) => {
    setUser(updated)
    // Requests refused with 403 onboarding_required can now succeed.
    void queryClient.invalidateQueries()
    // With `?auth=` still in the URL, AuthDialog sends the user to the landing page.
    if (!kind) void navigate('/dashboard', { replace: true })
  }
  const wizard = useOnboardingWizard({ active: needsOnboarding, user, onDone: onOnboarded })

  const switchTo = (target: AuthKind, email = '') => {
    setCarriedEmail(email)
    void navigate(authHref(location, target), { replace: true, preventScrollReset: true })
  }
  const close = () => void navigate(withoutAuthParams(location), { replace: true, preventScrollReset: true })

  let title: MessageKey = 'auth.login.title'
  let description: MessageKey | undefined
  let onBack: (() => void) | undefined
  let stepKey = ''
  if (needsOnboarding) {
    title = wizard.titleKey
    description = wizard.subtitleKey
    onBack = wizard.back
    stepKey = `onboarding-${wizard.step}`
  } else if (kind === 'login') {
    description = 'auth.login.subtitle'
    stepKey = 'login'
  } else if (kind === 'register') {
    title = 'auth.register.title'
    description = registerStep === 1 ? 'auth.register.subtitle' : 'auth.register.detailsStep'
    onBack = registerStep === 2 ? () => setRegisterStep(1) : undefined
    stepKey = `register-${registerStep}`
  } else if (kind === 'forgot') {
    title = forgotSentTo ? 'auth.forgot.sentTitle' : 'auth.forgot.title'
    description = forgotSentTo ? undefined : 'auth.forgot.subtitle'
    onBack = () => switchTo('login')
    stepKey = forgotSentTo ? 'forgot-sent' : 'forgot'
  }

  // Onboarding steps are announced by a polite live region (auth steps move focus to the heading,
  // which reads the title).
  const announcement = needsOnboarding
    ? t('onboarding.progressAnnounce', { step: wizard.step + 1, total: wizard.total, title: t(title) })
    : ''

  // Focus follows the step: the step heading (register step 2 focuses its first empty field, and a
  // step reached through validation errors its first invalid field).
  const titleRef = useRef<HTMLHeadingElement>(null)
  const focusedKey = useRef<string | null>(null)
  useEffect(() => {
    const changed = focusedKey.current !== null && focusedKey.current !== stepKey
    focusedKey.current = stepKey
    if (!changed || stepKey === 'register-2') return
    // A step change caused by validation errors focuses the first invalid field instead.
    if (needsOnboarding && wizard.consumePendingFocus()) return
    titleRef.current?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs on step changes only
  }, [stepKey])

  return (
    <Modal
      open
      onClose={close}
      title={t(title)}
      description={description ? t(description) : undefined}
      size="md"
      className="auth-dialog"
      dismissible={!needsOnboarding}
      showClose={!needsOnboarding}
      onBack={onBack}
      titleRef={titleRef}
      initialFocusRef={socialError && !needsOnboarding ? socialAlertRef : titleRef}
      footer={
        needsOnboarding ? (
          <OnboardingFooter wizard={wizard} onSignOut={() => void logout()} signingOut={loggingOut} />
        ) : undefined
      }
    >
      {needsOnboarding && (
        <p className="visually-hidden" aria-live="polite">
          {announcement}
        </p>
      )}
      {needsOnboarding ? (
        <OnboardingStepBody wizard={wizard} />
      ) : kind === 'login' ? (
        <LoginForm
          next={next}
          notice={noticeFrom(location.state, params.get('notice'))}
          defaultEmail={carriedEmail}
          socialAlertRef={socialAlertRef}
          onForgot={(email) => switchTo('forgot', email)}
          onRegister={() => switchTo('register')}
        />
      ) : kind === 'register' ? (
        <RegisterForm
          next={next}
          step={registerStep}
          onStepChange={setRegisterStep}
          socialAlertRef={socialAlertRef}
          onLogin={(email) => switchTo('login', email)}
          onForgot={(email) => switchTo('forgot', email)}
        />
      ) : kind === 'forgot' ? (
        <ForgotForm
          sentTo={forgotSentTo}
          onSentChange={setForgotSentTo}
          defaultEmail={carriedEmail}
          onBackToLogin={() => switchTo('login')}
        />
      ) : null}
    </Modal>
  )
}
