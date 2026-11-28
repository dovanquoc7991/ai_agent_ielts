import { PageTransition } from '../components/motion/PageTransition'
import { ContactForm } from '../features/contact/ContactForm'
import { ContactInfo } from '../features/contact/ContactInfo'
import { useContactInfo } from '../features/contact/useContactInfo'
import { useSiteInfo } from '../layouts/siteInfo'
import { Seo, webPageLd } from '../seo'
import '../features/contact/contact.css'
import './pages.css'

export default function ContactPage() {
  const { siteName } = useSiteInfo()
  const info = useContactInfo()
  // The form never waits for settings; the info column only exists when something is configured.
  const showInfo = info.pending || info.hasAny
  return (
    <PageTransition>
      <Seo
        title="Contact"
        description={`Questions about a package or an order? Send ${siteName} a message.`}
        jsonLd={[webPageLd('ContactPage', 'Contact', '/contact')]}
      />
      <div className="page">
        <header>
          <h1>Contact us</h1>
          <p className="pkgs-page__lead">Questions about a package or your order? Send us a message.</p>
        </header>
        <div className={`contact-page__layout${showInfo ? '' : ' contact-page__layout--solo'}`}>
          <ContactForm />
          {showInfo && (
            <div className="contact-page__info">
              <ContactInfo info={info} />
            </div>
          )}
        </div>
      </div>
    </PageTransition>
  )
}
