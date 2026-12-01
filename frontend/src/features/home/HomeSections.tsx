import type { ComponentType } from 'react'
import { Section } from '../../components/layout/Section'
import { Reveal } from '../../components/motion/Reveal'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import { AccessArt } from './stepArt/AccessArt'
import { AccountArt } from './stepArt/AccountArt'
import { PayArt } from './stepArt/PayArt'
import { SelectArt } from './stepArt/SelectArt'
import './home.css'

/* ---------- How it works ---------- */

const STEPS: Array<{ title: MessageKey; text: MessageKey; Art: ComponentType }> = [
  { title: 'home.steps.account.title', text: 'home.steps.account.text', Art: AccountArt },
  { title: 'home.steps.select.title', text: 'home.steps.select.text', Art: SelectArt },
  { title: 'home.steps.pay.title', text: 'home.steps.pay.text', Art: PayArt },
  { title: 'home.steps.access.title', text: 'home.steps.access.text', Art: AccessArt },
]

export function HowItWorks() {
  const { t } = useT()
  return (
    <Section id="how-it-works" labelledBy="how-heading">
      {/* Split title: a number badge (home.css) and a gradient "IELTS" (.section__hl, section.css). The h2's accessible name is still
          the plain sentence. */}
      <div className="how__head">
        <h2 id="how-heading" tabIndex={-1} className="section__title how__title">
          <span className="how__num">{t('home.steps.titleNumber')}</span>
          {t('home.steps.titleBefore')}
          <span className="section__hl">{t('home.steps.titleHighlight')}</span>
          {t('home.steps.titleAfter')}
        </h2>
        <p className="section__tagline">{t('home.steps.sub')}</p>
      </div>
      {/* Each card reveals when it scrolls into view; from 768px the delays keep the order 1-4 (home.css). */}
      <ol className="steps">
        {STEPS.map(({ title, text, Art }, i) => {
          const n = i + 1
          const numeral = String(n).padStart(2, '0')
          // Steps 1 and 3 share tone a, steps 2 and 4 tone b.
          return (
            <Reveal as="li" key={title} className={`step-card step-card--${i % 2 === 0 ? 'a' : 'b'}`}>
              <div className="step-card__head">
                <span className="step-card__num">
                  <span className="visually-hidden">{t('home.steps.stepLabel', { n })}</span>
                  <span aria-hidden="true">{numeral}</span>
                </span>
                <h3 className="step-card__title">{t(title)}</h3>
              </div>
              <div className="step-card__body">
                <p className="step-card__text">{t(text)}</p>
                <div className="step-card__art">
                  <Art />
                </div>
              </div>
            </Reveal>
          )
        })}
      </ol>
    </Section>
  )
}
