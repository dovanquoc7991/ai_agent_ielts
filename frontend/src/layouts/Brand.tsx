import { useContext } from 'react'
import { Link } from 'react-router'
import { ThemeContext } from '../theme/themeContext'
import { DEFAULT_LOGO, useSiteInfo } from './siteInfo'
import './layout.css'

interface BrandProps {
  /** Where space is short (collapsed sidebar, upright phone): the bundled square mark instead of the full logo. */
  compact?: boolean
  /** Placed on a band that is dark in both themes (the public header): always the dark version. */
  onDark?: boolean
}

/**
 * The site logo linking home; its alt text is the site name. An admin-uploaded logo is used as is;
 * otherwise the bundled logo follows the theme (light / dark) and shows the mark when compact.
 */
export function Brand({ compact = false, onDark = false }: BrandProps) {
  const { siteName, uploadedLogoSrc } = useSiteInfo()
  const theme = useContext(ThemeContext)?.resolved
  const dark = onDark || theme === 'dark'
  const mark = compact && !uploadedLogoSrc
  const src = uploadedLogoSrc ?? (mark ? DEFAULT_LOGO.mark : dark ? DEFAULT_LOGO.dark : DEFAULT_LOGO.light)
  return (
    <Link to="/" className="brand">
      <img
        className={`brand__logo${mark ? ' brand__logo--mark' : ''}`}
        src={src}
        alt={siteName}
        width={mark ? 55 : 250}
        height={40}
        decoding="async"
      />
    </Link>
  )
}
