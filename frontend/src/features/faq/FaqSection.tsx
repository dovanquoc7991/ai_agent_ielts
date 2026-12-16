import { Link } from 'react-router'
import { Section, SectionHeading, type SectionProps } from '../../components/layout/Section'
import { Reveal } from '../../components/motion/Reveal'
import { Accordion, type AccordionItem } from '../../components/ui/Accordion'
import { JsonLd, faqLd } from '../../seo'
import { useFaqs, usableFaqs, type Faq, type FaqScope } from './api'
import { PanelHeading } from '../home/PanelHeading'
import '../home/panels.css'
import './faq.css'

/** Plain text answer: blank lines split paragraphs, no HTML. */
function Answer({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p, i) => (
          <p key={i} className="faq__p">
            {p}
          </p>
        ))}
    </>
  )
}

function toAccordionItems(faqs: Faq[]): AccordionItem[] {
  return faqs.map((f) => ({ id: String(f.id), title: f.question.trim(), content: <Answer text={f.answer} /> }))
}

/**
 * FAQ block. Renders nothing while loading, on error, or when the list is empty,
 * so neither the section nor any structured data is ever emitted for no content.
 */
export function FaqSection({
  scope,
  variant,
  tone,
}: {
  scope: FaqScope
  variant: 'home' | 'detail'
  /** Band tone of the home variant; the detail variant ignores it. */
  tone?: SectionProps['tone']
}) {
  const query = useFaqs(scope)
  const faqs = usableFaqs(query.data?.data)
  if (faqs.length === 0) return null
  const headingId = `faq-heading-${scope}`
  const body = (
    <div className={variant === 'home' ? 'faq faq--home' : 'faq'}>
      <JsonLd data={faqLd(faqs)} />
      {variant === 'home' ? (
        <PanelHeading id={headingId} name="faq" />
      ) : (
        <div className="faq__head">
          <SectionHeading id={headingId} overline="FAQ" title="Frequently asked questions" />
          <p className="faq__more">
            Still have a question? <Link to="/contact">Contact us</Link>
          </p>
        </div>
      )}
      <Reveal className="faq__list">
        <Accordion items={toAccordionItems(faqs)} />
      </Reveal>
    </div>
  )
  if (variant === 'home') {
    return (
      <Section id="faq" tone={tone} labelledBy={headingId}>
        {body}
      </Section>
    )
  }
  return (
    <section id="faq" aria-labelledby={headingId} className="faq-detail">
      {body}
    </section>
  )
}
