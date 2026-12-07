import { Check, Flag } from 'lucide-react'
import { useT } from '../../i18n/i18nContext'
import type { NavCell, NavStatus } from './logic/content'

interface Props {
  /** One question, or a cell of several (a "choose TWO" group, shown as a range). */
  status: NavStatus & Partial<Pick<NavCell, 'from' | 'to'>>
  onSelect: (id: string) => void
  tabIndex?: number
  /** Section name in a multi-section attempt, where numbers restart in each section. */
  section?: string
}

/**
 * One numbered button. State is shape + text + colour: a check mark (answered), a flag icon with a warning border
 * (flagged), a ring (current), reduced opacity (locked). It only ever receives status, never answer content.
 */
export function QuestionNavigatorItem({ status, onSelect, tabIndex, section }: Props) {
  const { t } = useT()
  const from = status.from ?? status.number
  const to = status.to ?? status.number
  const states = [
    status.current ? t('exam.nav.state.current') : null,
    status.locked ? t('exam.nav.state.locked') : null,
    status.flagged ? t('exam.nav.state.flagged') : null,
    status.answered ? t('exam.nav.state.answered') : t('exam.nav.state.unanswered'),
  ].filter((s): s is string => s !== null)
  const classes = ['xp-navitem']
  if (to !== from) classes.push('is-range')
  if (status.answered) classes.push('is-answered')
  if (status.flagged) classes.push('is-flagged')
  if (status.current) classes.push('is-current')
  if (status.locked) classes.push('is-locked')
  return (
    <button
      type="button"
      className={classes.join(' ')}
      data-nav-id={status.id}
      tabIndex={tabIndex}
      aria-current={status.current ? 'true' : undefined}
      aria-disabled={status.locked ? 'true' : undefined}
      aria-label={
        section
          ? to === from
            ? t('exam.nav.sectionItemLabel', { section, n: from, state: states.join(', ') })
            : t('exam.nav.sectionRangeLabel', { section, from, to, state: states.join(', ') })
          : to === from
            ? t('exam.nav.itemLabel', { n: from, state: states.join(', ') })
            : t('exam.nav.rangeLabel', { from, to, state: states.join(', ') })
      }
      onClick={() => {
        if (!status.locked) onSelect(status.id)
      }}
    >
      <span aria-hidden="true">{to === from ? from : `${from}–${to}`}</span>
      {status.answered && <Check className="xp-navitem__check" size={10} strokeWidth={4} aria-hidden="true" />}
      {status.flagged && <Flag className="xp-navitem__flag" size={11} aria-hidden="true" />}
    </button>
  )
}
