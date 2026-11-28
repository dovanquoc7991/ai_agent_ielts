import { PageTransition } from '../components/motion/PageTransition'
import { ContactForm } from '../features/contact/ContactForm'
import { ContactInfo } from '../features/contact/ContactInfo'
import { useContactInfo } from '../features/contact/useContactInfo'
import { useDocumentTitle } from './useDocumentTitle'
import '../features/contact/contact.css'
import './pages.css'

export default function ContactPage() {
  useDocumentTitle('Contact')
  const info = useContactInfo()
  // The form never waits for settings; the info column only exists when something is configured.
  const showInfo = info.pending || info.hasAny
  return (
    <PageTransition>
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
