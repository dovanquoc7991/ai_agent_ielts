import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import { Seo } from '../../seo'
import { ContactForm } from '../contact/ContactForm'
import './help.css'

const QUESTIONS: readonly { id: string; question: MessageKey; answer: MessageKey }[] = [
  {
    id: 'profile',
    question: 'helpPage.questions.profile.question',
    answer: 'helpPage.questions.profile.answer',
  },
  {
    id: 'practice-test',
    question: 'helpPage.questions.practiceTest.question',
    answer: 'helpPage.questions.practiceTest.answer',
  },
  {
    id: 'band-scores',
    question: 'helpPage.questions.bandScores.question',
    answer: 'helpPage.questions.bandScores.answer',
  },
  {
    id: 'feedback',
    question: 'helpPage.questions.feedback.question',
    answer: 'helpPage.questions.feedback.answer',
  },
  {
    id: 'plan',
    question: 'helpPage.questions.plan.question',
    answer: 'helpPage.questions.plan.answer',
  },
  {
    id: 'sign-in',
    question: 'helpPage.questions.signIn.question',
    answer: 'helpPage.questions.signIn.answer',
  },
]

export default function HelpPage() {
  const { t } = useT()
  const [expanded, setExpanded] = useState<string | null>('profile')
  const [contactOpen, setContactOpen] = useState(false)

  return (
    <div className="help-page">
      <Seo title={t('helpPage.seoTitle')} noindex canonicalPath={false} />
      <section className="help-faq" aria-labelledby="help-faq-title">
        <h1 id="help-faq-title">{t('helpPage.faqTitle')}</h1>
        <div className="help-faq__list">
          {QUESTIONS.map(({ id, question, answer }) => {
            const isExpanded = expanded === id
            const answerId = `help-answer-${id}`
            return (
              <article className="help-faq__item" key={id}>
                <h2>
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    aria-controls={answerId}
                    onClick={() => setExpanded(isExpanded ? null : id)}
                  >
                    <span>{t(question)}</span>
                    <ChevronDown size={17} aria-hidden="true" />
                  </button>
                </h2>
                <div id={answerId} className="help-faq__answer" hidden={!isExpanded}>
                  {t(answer)}
                </div>
              </article>
            )
          })}
        </div>
      </section>

      <div className="help-contact-cta">
        <p>{t('helpPage.contact.otherQuestion')}</p>
        <Button type="button" variant="secondary" onClick={() => setContactOpen(true)}>
          {t('helpPage.contact.link')}
        </Button>
      </div>

      <Modal
        open={contactOpen}
        onClose={() => setContactOpen(false)}
        title={t('helpPage.contact.dialogTitle')}
        size="md"
        className="help-contact-modal"
      >
        <ContactForm />
      </Modal>
    </div>
  )
}
