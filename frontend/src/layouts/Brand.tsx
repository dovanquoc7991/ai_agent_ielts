import { Link } from 'react-router'
import { useSiteInfo } from './siteInfo'
import './layout.css'

/** The site logo linking home; its alt text is the site name. Logo and name come from public settings. */
export function Brand() {
  const { siteName, logoSrc } = useSiteInfo()
  return (
    <Link to="/" className="brand">
      <img className="brand__logo" src={logoSrc} alt={siteName} width={160} height={40} decoding="async" />
    </Link>
  )
}
