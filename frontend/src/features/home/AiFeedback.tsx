import { useRef, type ComponentType } from 'react'
import { Info } from 'lucide-react'
import { Section } from '../../components/layout/Section'
import { useInView, useSeenOnce } from '../../components/motion/useInView'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { cx } from '../../components/ui/cx'
import { useT } from '../../i18n/i18nContext'
import { useAuthHref } from '../auth/authDialogUrl'
import { useReducedMotion } from '../../theme/useReducedMotion'
import { AnalyseStepArt, ReportStepArt, SubmitStepArt } from './aiArt/AiStepArt'
import { EssayReviewArt } from './aiArt/EssayReviewArt'
import { SpeakingReviewArt } from './aiArt/SpeakingReviewArt'
import './ai-feedback.css'

type CardId = 'writing' | 'speaking'
const CARDS: Array<{ id: CardId; tone: 'a' | 'b'; Art: ComponentType }> = [
  { id: 'writing', tone: 'a', Art: EssayReviewArt },
  { id: 'speaking', tone: 'b', Art: SpeakingReviewArt },
]

type StepId = 'submit' | 'analyse' | 'report'
const STEPS: Array<{ id: StepId; Art: ComponentType }> = [
  { id: 'submit', Art: SubmitStepArt },
  { id: 'analyse', Art: AnalyseStepArt },
  { id: 'report', Art: ReportStepArt },
]

/**
 * Overview panel promoting the planned AI Writing and Speaking feedback (F03, Phase 2 draft, not built
 * yet: "Coming soon", scores framed as estimates, and the buttons go only to existing pages). Two boxed
 * cards (Writing, Speaking; side by side from 1024px) with the art on a tinted stage, then one
 * full-width card holding the numbered 3-step timeline. No staggered card entrance (only How it
 * works has one). The art loops run only while the panel is in view (data-in-view) and never under
 * reduced motion (no `ai--animated`); the one-time art entrances wait for the panel's first view
 * (data-seen), and the timeline line draws once when the steps are first seen. The two card h3s carry a
 * visually hidden "(coming soon)"; the steps show a decorative numeral in their node.
 */
export function AiFeedback() {
  const { t } = useT()
  const authHref = useAuthHref()
  const reduced = useReducedMotion()
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref)
  const seen = useSeenOnce(inView)
  const stepsRef = useRef<HTMLOListElement>(null)
  const stepsInView = useInView(stepsRef, 0.3)
  const stepsSeen = useSeenOnce(stepsInView)
  const soon = <span className="visually-hidden">{t('home.soonSr')}</span>
  return (
    <Section id="ai-feedback" tone="subtle" labelledBy="ai-heading" className="ai">
      <div
        ref={ref}
        className={cx('ai__body', !reduced && 'ai--animated')}
        data-in-view={inView ? 'true' : 'false'}
        data-seen={seen ? '' : undefined}>
        <div className="ai__head">
          <h2 id="ai-heading" tabIndex={-1} className="section__title ai__title">
            {t('home.ai.titleBefore')}
            <span className="section__hl">{t('home.ai.titleHighlight')}</span>
            {t('home.ai.titleAfter')}
          </h2>
          <Badge tone="accent" size="md" className="ai__soon">
            {t('home.ai.comingSoon')}
          </Badge>
          <p className="section__tagline">{t('home.ai.sub')}</p>
        </div>

        <div className="ai__cards">
          {CARDS.map(({ id, tone, Art }) => (
            <div key={id} className={`ai-card ai-card--${id} ai-card--${tone}`}>
              <div className="ai-card__art">
                <Art />
              </div>
              <h3 className="ai-card__title">
                {t(`home.ai.${id}.title` as const)} {soon}
              </h3>
              <p className="ai-card__text">{t(`home.ai.${id}.text` as const)}</p>
            </div>
          ))}
        </div>

        <div className="ai__timeline">
          {/* role="list": WebKit drops list semantics when list-style is none. */}
          <ol
            ref={stepsRef}
            className="ai__steps"
            role="list"
            aria-label={t('home.ai.steps.label')}
            data-seen={stepsSeen ? '' : undefined}>
            {STEPS.map(({ id, Art }, i) => (
              <li key={id} className={`ai-step ai-step--${i % 2 === 0 ? 'a' : 'b'}`}>
                <span className="ai-step__num" aria-hidden="true">
                  {i + 1}
                </span>
                <div className="ai-step__content">
                  <div className="ai-step__art">
                    <Art />
                  </div>
                  <h3 className="ai-step__title">{t(`home.ai.steps.${id}.title` as const)}</h3>
                  <p className="ai-step__text">{t(`home.ai.steps.${id}.text` as const)}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <p className="ai__note">
          <Info size={16} aria-hidden="true" />
          {t('home.ai.note')}
        </p>

        <div className="ai__cta">
          <Button size="lg" to={authHref('register')} preventScrollReset>
            {t('home.ai.cta.register')}
          </Button>
          <Button size="lg" variant="secondary" to="/packages">
            {t('home.ai.cta.packages')}
          </Button>
        </div>
      </div>
    </Section>
  )
}
