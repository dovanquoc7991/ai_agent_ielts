import { settingString } from '../api'
import { useT } from '../i18n/i18nContext'
import { useSiteInfo } from './siteInfo'
import './zalo.css'

/**
 * Floating "Chat on Zalo" link on every public page, built from the site phone setting
 * (`https://zalo.me/<digits>`, the phone's digits as entered, without "+" or separators). Hidden when
 * no phone is set. The mark uses the supplied Zalo icon from `public/brand/`.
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
      <img className="zalo__icon" src="/brand/zalo-chat-icon.png" alt="" />
    </a>
  )
}
