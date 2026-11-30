import { useId } from 'react'
import { Mail } from 'lucide-react'
import { settingString } from '../../api'
import { SocialIcons } from '../../components/ui/SocialIcons'
import { useT } from '../../i18n/i18nContext'
import { useSiteInfo } from '../../layouts/siteInfo'
import './contact-info.css'

/**
 * Contact card shown next to a contact form (overview "Get advice today" panel and the Contact page):
 * the site contact email (only when configured) and the shared social icons. The site phone is
 * deliberately not shown (only the Zalo button uses it).
 */
export function ContactInfo({
  headingLevel,
  title = 'contactCard.title',
}: {
  headingLevel: 2 | 3
  /** The Contact page already has a "Contact us" h1, so it passes a different card title. */
  title?: 'contactCard.title' | 'contactCard.otherWays'
}) {
  const { t } = useT()
  const { settings } = useSiteInfo()
  const email = settingString(settings, 'contact_email')
  const headingId = useId()
  const Heading = headingLevel === 3 ? 'h3' : 'h2'
  return (
    <section className="contact-info" aria-labelledby={headingId}>
      <Heading id={headingId} className="contact-info__title">
        {t(title)}
      </Heading>
      {email && (
        <p className="contact-info__email">
          <a href={`mailto:${email}`}>
            <Mail size={18} aria-hidden="true" />
            <span>{email}</span>
          </a>
        </p>
      )}
      <SocialIcons />
    </section>
  )
}
