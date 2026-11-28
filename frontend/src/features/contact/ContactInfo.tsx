import { Mail, MapPin, Phone } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { Skeleton } from '../../components/ui/Skeleton'
import type { ContactInfoData } from './useContactInfo'
import './contact.css'

export function ContactInfo({ info }: { info: ContactInfoData }) {
  if (info.pending) {
    return (
      <Card className="contact-info">
        <Skeleton variant="text" lines={3} />
      </Card>
    )
  }
  if (!info.hasAny) return null
  return (
    <Card as="section" className="contact-info" aria-label="Contact details">
      <dl className="contact-info__list">
        {info.email && (
          <div>
            <dt>
              <Mail size={18} aria-hidden="true" /> Email
            </dt>
            <dd>
              <a href={`mailto:${info.email}`}>{info.email}</a>
            </dd>
          </div>
        )}
        {info.phone && (
          <div>
            <dt>
              <Phone size={18} aria-hidden="true" /> Phone
            </dt>
            <dd>
              <a href={`tel:${info.phone.replace(/[^+\d]/g, '')}`}>{info.phone}</a>
            </dd>
          </div>
        )}
        {info.address && (
          <div>
            <dt>
              <MapPin size={18} aria-hidden="true" /> Address
            </dt>
            <dd className="contact-info__pre">{info.address}</dd>
          </div>
        )}
        {info.hours && (
          <div>
            <dt>Support hours</dt>
            <dd className="contact-info__pre">{info.hours}</dd>
          </div>
        )}
      </dl>
      {info.socials.length > 0 && (
        <div>
          <h2 className="contact-info__follow">Follow us</h2>
          <ul className="contact-info__social">
            {info.socials.map((s) => (
              <li key={s.label}>
                <a href={s.url} target="_blank" rel="noopener noreferrer" aria-label={`${s.label} (opens in new tab)`}>
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  )
}
