import { useContext } from 'react'
import { ThemeContext } from '../../theme/themeContext'
import { DEFAULT_LOGO, useSiteInfo } from '../../layouts/siteInfo'
import { cx } from './cx'
import './site-logo.css'

export interface SiteLogoProps {
  /** `mark` is the bundled square mark; it only applies to the built-in logo (an uploaded logo is used as is). */
  variant?: 'full' | 'mark'
  className?: string
}

/**
 * The site logo as a decorative image (default art of decks, tests and courses). Follows the site logo rules of
 * `Brand`: the uploaded logo when set, else the bundled one by theme. The size comes from `className`.
 */
export function SiteLogo({ variant = 'full', className }: SiteLogoProps) {
  const { uploadedLogoSrc } = useSiteInfo()
  const dark = useContext(ThemeContext)?.resolved === 'dark'
  const src = uploadedLogoSrc ?? (variant === 'mark' ? DEFAULT_LOGO.mark : dark ? DEFAULT_LOGO.dark : DEFAULT_LOGO.light)
  return (
    <img
      className={cx('site-logo', uploadedLogoSrc && 'site-logo--uploaded', className)}
      src={src}
      alt=""
      decoding="async"
      draggable={false}
    />
  )
}
