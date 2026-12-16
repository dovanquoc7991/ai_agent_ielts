import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n/i18nContext'
import { useAuth } from '../auth/authContext'
import { useCookieChoice } from './useCookieNotice'
import './cookieNotice.css'

/** Full-screen shells (exam player, practice play, student preview) never show the notice over their controls. */
const HIDDEN_PATHS = /^\/(exam|practice)(\/|$)|^\/admin\/.*student-preview/

/** Publishes the bar height plus an 8px gap so the floating Zalo button can sit above it (see layouts/zalo.css). */
function useBarHeight(active: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!active || !el) return
    const root = document.documentElement
    const update = () => root.style.setProperty('--cookie-notice-h', `${el.offsetHeight + 8}px`)
    update()
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null
    observer?.observe(el)
    return () => {
      observer?.disconnect()
      root.style.removeProperty('--cookie-notice-h')
    }
  }, [active])
  return ref
}

/** Asks for the cookie choice. It blocks nothing: the site stays usable while it shows. */
export function CookieNotice() {
  const { t } = useT()
  const { pathname } = useLocation()
  const { status } = useAuth()
  const { choice, choose } = useCookieChoice()
  const show = choice === null && !HIDDEN_PATHS.test(pathname)
  const barRef = useBarHeight(show)

  if (!show) return null
  return (
    <div ref={barRef} role="region" aria-label={t('cookies.noticeLabel')} className="cookie-notice">
      <p className="cookie-notice__text">
        {t('cookies.text')}{' '}
        <Link to="/cookie-policy">{t('cookies.policyLink')}</Link>
        {/* The Settings page needs an account, so guests get no link to it. */}
        {status === 'authenticated' && (
          <>
            {' · '}
            <Link to="/dashboard/settings#cookies">{t('cookies.settingsLink')}</Link>
          </>
        )}
      </p>
      <div className="cookie-notice__actions">
        <Button size="sm" onClick={() => choose('rejected')}>
          {t('cookies.reject')}
        </Button>
        <Button size="sm" onClick={() => choose('accepted')}>
          {t('cookies.accept')}
        </Button>
      </div>
    </div>
  )
}
