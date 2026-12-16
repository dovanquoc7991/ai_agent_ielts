import { Section } from '../../components/layout/Section'
import { useT } from '../../i18n/i18nContext'
import { PanelHeading } from './PanelHeading'
import './panels.css'

const ITEMS = ['format', 'review', 'explain', 'progress', 'goal', 'support'] as const

/** Faded medal behind this panel: a scalloped rosette with two ribbon tails and a tick. */
function CommitmentSeal() {
  return (
    <svg className="commitments__seal" viewBox="0 0 56 64" focusable="false" aria-hidden="true">
      <path className="commitments__seal-ribbon" d="M16 36 8 62l9-4 6 7 7-25zM40 36l8 26-9-4-6 7-7-25z" />
      <path
        className="commitments__seal-body"
        d="M28 1l6 4.5 7.5-.5 2.5 7 6.5 4-2 7.5 2 7.5-6.5 4-2.5 7-7.5-.5-6 4.5-6-4.5-7.5.5-2.5-7-6.5-4 2-7.5-2-7.5 6.5-4 2.5-7 7.5.5z"
      />
      <circle className="commitments__seal-ring" cx="28" cy="23.5" r="14" />
      <path className="commitments__seal-check" d="M21.5 24l4.5 4.5 9-10" />
    </svg>
  )
}

/** What learners can expect from the tests and the service: one card per promise. */
export function CommitmentsPanel() {
  const { t } = useT()
  return (
    <Section id="commitments" tone="subtle" labelledBy="commitments-heading">
      <CommitmentSeal />
      <PanelHeading id="commitments-heading" name="commitments" />
      <ul className="commitments">
        {ITEMS.map((item) => (
          <li key={item}>
            <h3>{t(`home.commitments.items.${item}.title`)}</h3>
            <p>{t(`home.commitments.items.${item}.text`)}</p>
          </li>
        ))}
      </ul>
    </Section>
  )
}
