import { PageTransition } from '../components/motion/PageTransition'
import { ContactForm } from '../features/contact/ContactForm'
import { ContactInfo } from '../features/contact/ContactInfo'
import { useSiteInfo } from '../layouts/siteInfo'
import { Seo, webPageLd } from '../seo'
import '../features/contact/contact.css'
import './pages.css'

export default function ContactPage() {
  const { siteName } = useSiteInfo()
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
        {/* The form never waits for settings; the contact card shows the email once it loads. */}
        <div className="contact-page__layout">
          <ContactForm />
          <div className="contact-page__info">
            <ContactInfo headingLevel={2} title="contactCard.otherWays" />
          </div>
        </div>
      </div>
    </PageTransition>
  )
}
