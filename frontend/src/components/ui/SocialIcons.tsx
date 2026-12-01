import { useT } from '../../i18n/i18nContext'
import { cx } from './cx'
import './social-icons.css'

/**
 * Facebook, TikTok and YouTube icons (footer and the contact cards). Not links yet: each is a named
 * image, not focusable. They become links once URLs exist (the social_facebook / social_youtube public
 * settings can be wired in; there is no TikTok setting yet).
 */
const ICONS = [
  {
    label: 'Facebook',
    path: 'M13.5 21v-7.5H16l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H8v3h2.5V21h3Z',
  },
  {
    label: 'TikTok',
    path: 'M16.6 3h-3.4v12.4a2.9 2.9 0 1 1-2.1-2.8V9.1a6.3 6.3 0 1 0 5.5 6.3V9.1a7.8 7.8 0 0 0 4.4 1.4V7.1a4.4 4.4 0 0 1-4.4-4.1Z',
  },
  {
    label: 'YouTube',
    path: 'M22.5 7.2a2.8 2.8 0 0 0-2-2C18.8 4.8 12 4.8 12 4.8s-6.8 0-8.5.4a2.8 2.8 0 0 0-2 2C1.1 8.9 1.1 12 1.1 12s0 3.1.4 4.8a2.8 2.8 0 0 0 2 2c1.7.4 8.5.4 8.5.4s6.8 0 8.5-.4a2.8 2.8 0 0 0 2-2c.4-1.7.4-4.8.4-4.8s0-3.1-.4-4.8ZM9.8 15.1V8.9l5.6 3.1-5.6 3.1Z',
  },
] as const

export function SocialIcons({ className }: { className?: string }) {
  const { t } = useT()
  return (
    <ul className={cx('social-icons', className)} aria-label={t('common.socialMedia')}>
      {ICONS.map((s) => (
        <li key={s.label}>
          <span className="social-icons__icon" role="img" aria-label={s.label}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false">
              <path d={s.path} />
            </svg>
          </span>
        </li>
      ))}
    </ul>
  )
}
