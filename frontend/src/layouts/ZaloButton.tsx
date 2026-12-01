import { settingString } from '../api'
import { useT } from '../i18n/i18nContext'
import { useSiteInfo } from './siteInfo'
import './zalo.css'

/**
 * Floating "Chat on Zalo" link on every public page, built from the site phone setting
 * (`https://zalo.me/<digits>`, the phone's digits as entered, without "+" or separators). Hidden when
 * no phone is set. The mark is an inline approximation, not the Zalo logo file.
 */
export function ZaloButton() {
  const { settings } = useSiteInfo()
  const { t } = useT()
  const digits = settingString(settings, 'phone')?.replace(/\D/g, '')
  if (!digits) return null
  return (
    <a
      className="zalo"
      href={`https://zalo.me/${digits}`}
      target="_blank"
      rel="noopener noreferrer">
      {/* The accessible name, with the new-tab hint as on the InfoBar banner. */}
      <span className="visually-hidden">
        {t('shell.zaloChat')} {t('common.opensInNewTab')}
      </span>
      <span className="zalo__ring" aria-hidden="true" />
      <svg className="zalo__icon" viewBox="0 0 32 32" focusable="false" aria-hidden="true">
        <path
          className="zalo__bubble"
          d="M12 5h8a9 9 0 0 1 0 18h-6.5l-5.2 3.6a.6.6 0 0 1-.9-.7l1-3.6A9 9 0 0 1 12 5z"
        />
        {/* Proper name, drawn as part of the decorative mark. */}
        <text className="zalo__word" x="16" y="17" textAnchor="middle">
          Zalo
        </text>
      </svg>
    </a>
  )
}
