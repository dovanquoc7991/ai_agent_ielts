import { Ruler } from 'lucide-react'
import { Link } from 'react-router'
import { useSiteInfo } from './siteInfo'

/** Logo + site name, linking home. Name and logo come from public settings. */
export function Brand({ onNavigate }: { onNavigate?: () => void }) {
  const { siteName, logoUrl } = useSiteInfo()
  return (
    <Link to="/" className="brand" onClick={onNavigate}>
      {logoUrl ? (
        <img className="brand__logo" src={logoUrl} alt="" width={32} height={32} decoding="async" />
      ) : (
        <Ruler className="brand__glyph" size={24} aria-hidden="true" />
      )}
      <span className="brand__name">{siteName}</span>
    </Link>
  )
}
