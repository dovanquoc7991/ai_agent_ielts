import { useState } from 'react'
import { Link } from 'react-router'
import { settingString, settingUrl } from '../api'
import { useSiteInfo } from './siteInfo'
import './layout.css'

const SOCIALS = [
  { key: 'social_facebook', label: 'Facebook' },
  { key: 'social_instagram', label: 'Instagram' },
  { key: 'social_youtube', label: 'YouTube' },
  { key: 'social_x', label: 'X' },
] as const

/** Keeps only characters valid in a tel: URI. */
function telHref(phone: string): string {
  return `tel:${phone.replace(/[^+\d]/g, '')}`
}

export function Footer() {
  const { settings, siteName, tagline } = useSiteInfo()
  const [year] = useState(() => new Date().getFullYear())
  const email = settingString(settings, 'contact_email')
  const phone = settingString(settings, 'phone')
  const address = settingString(settings, 'address')
  const socials = SOCIALS.map((s) => ({ ...s, url: settingUrl(settings, s.key) })).filter(
    (s): s is (typeof SOCIALS)[number] & { url: string } => s.url !== undefined,
  )
  const hasContact = Boolean(email || phone || address)

  return (
    <footer className="ftr">
      <div className="ftr__inner">
        <div className="ftr__grid">
          <div className="ftr__brand">
            <p className="ftr__name">{siteName}</p>
            {tagline && <p className="ftr__blurb">{tagline}</p>}
            {hasContact && (
              <ul className="ftr__contact" aria-label="Contact details">
                {email && (
                  <li>
                    <a href={`mailto:${email}`}>{email}</a>
                  </li>
                )}
                {phone && (
                  <li>
                    <a href={telHref(phone)}>{phone}</a>
                  </li>
                )}
                {address && <li className="ftr__address">{address}</li>}
              </ul>
            )}
          </div>
          <nav aria-label="Product" className="ftr__group">
            <h2 className="ftr__heading">Product</h2>
            <ul>
              <li>
                <Link to="/packages">IELTS Packages</Link>
              </li>
            </ul>
          </nav>
          <nav aria-label="Company" className="ftr__group">
            <h2 className="ftr__heading">Company</h2>
            <ul>
              <li>
                <Link to="/about">About</Link>
              </li>
              <li>
                <Link to="/contact">Contact</Link>
              </li>
            </ul>
          </nav>
          <nav aria-label="Legal" className="ftr__group">
            <h2 className="ftr__heading">Legal</h2>
            <ul>
              <li>
                <Link to="/terms">Terms</Link>
              </li>
              <li>
                <Link to="/privacy">Privacy</Link>
              </li>
              <li>
                <Link to="/refund-policy">Refund policy</Link>
              </li>
            </ul>
          </nav>
        </div>
        <div className="ftr__bottom">
          <p className="ftr__copy">
            &copy; {year} {siteName}. All rights reserved.
          </p>
          {socials.length > 0 && (
            <ul className="ftr__social" aria-label="Social media">
              {socials.map((s) => (
                <li key={s.key}>
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${s.label} (opens in new tab)`}
                  >
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </footer>
  )
}
