import { useRef, useState, type KeyboardEvent } from 'react'
import { Check } from 'lucide-react'
import { useT } from '../../i18n/i18nContext'
import { partProgress, type NavCell, type NavStatus, type PartView } from './logic/content'
import { partTitle, sectionName } from './labels'
import { QuestionNavigatorItem } from './QuestionNavigatorItem'

interface Props {
  parts: PartView[]
  /** Per question: the counts ("3 of 10") are per question. */
  statuses: NavStatus[]
  /** The buttons: one per question, one per "choose TWO" group. */
  cells: NavCell[]
  onSelect: (id: string) => void
  /** Every part listed with its numbers (the mobile sheet). Otherwise a one-row bar: the current part open, the others collapsed. */
  expandAll?: boolean
}

/**
 * Question buttons by part. In the footer bar the current part shows its numbers under a segmented progress bar
 * (one dash per question, filled when answered); every other part is one button "Part N, x of y" that jumps to it.
 * Arrow keys move between question buttons (roving tabindex).
 */
export function QuestionNavigator({ parts, statuses, cells, onSelect, expandAll = false }: Props) {
  const { t } = useT()
  const rootRef = useRef<HTMLElement>(null)
  const current = cells.find((c) => c.current)
  const [rovingId, setRovingId] = useState<string | null>(null)
  const answered = statuses.filter((s) => s.answered).length

  const isOpen = (partIndex: number) => expandAll || current?.partIndex === partIndex

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']
    if (!keys.includes(e.key) || !(e.target instanceof HTMLElement) || !e.target.dataset.navId) return
    const buttons = Array.from(rootRef.current?.querySelectorAll<HTMLButtonElement>('button[data-nav-id]') ?? [])
    const index = buttons.indexOf(e.target as HTMLButtonElement)
    if (index < 0) return
    e.preventDefault()
    const target =
      e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : index + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1)
    const button = buttons[Math.min(buttons.length - 1, Math.max(0, target))]
    setRovingId(button.dataset.navId ?? null)
    button.focus()
  }

  // One tab stop: the last arrow-key target, else the current question, else the first visible button.
  const visible = cells.filter((c) => isOpen(c.partIndex)).map((c) => c.id)
  const tabbable = [rovingId, current?.id].find((id): id is string => id != null && visible.includes(id)) ?? visible[0]

  return (
    <nav
      id="xp-navigator"
      ref={rootRef}
      className={expandAll ? 'xp-nav' : 'xp-nav xp-nav--bar'}
      aria-label={t('exam.nav.label')}
      onKeyDown={onKeyDown}
    >
      <p className={expandAll ? 'xp-nav__summary' : 'visually-hidden'}>{t('exam.nav.progress', { answered, total: statuses.length })}</p>
      <ul className="xp-nav__parts">
        {parts.map((part) => {
          const items = cells.filter((c) => c.partIndex === part.partIndex)
          if (items.length === 0) return null
          const progress = partProgress(statuses, part.partIndex)
          if (!isOpen(part.partIndex)) {
            return (
              <li key={part.key} className="xp-nav__part xp-nav__part--collapsed">
                <button
                  type="button"
                  className="xp-nav__jump"
                  aria-label={t('exam.nav.partCollapsed', { part: partTitle(t, part), answered: progress.answered, total: progress.total })}
                  aria-disabled={progress.firstId === null ? 'true' : undefined}
                  onClick={() => {
                    if (progress.firstId !== null) onSelect(progress.firstId)
                  }}
                >
                  {progress.complete && <Check className="xp-nav__tick" size={18} strokeWidth={3} aria-hidden="true" />}
                  <span className="xp-nav__jumplabel" aria-hidden="true">
                    {partTitle(t, part)}
                  </span>
                  {!progress.complete && (
                    <span className="xp-nav__jumpcount" aria-hidden="true">
                      {t('exam.nav.partCount', { answered: progress.answered, total: progress.total })}
                    </span>
                  )}
                </button>
                {/* A finished part that is not open: one green segment over its whole cell. */}
                {progress.complete && <span className="xp-nav__seg is-done" aria-hidden="true" />}
              </li>
            )
          }
          return (
            <li key={part.key} className="xp-nav__part xp-nav__part--open">
              <div className="xp-nav__row">
                <div className="xp-nav__label">
                  {progress.complete && <Check className="xp-nav__tick" size={18} strokeWidth={3} aria-hidden="true" />}
                  <p className="xp-nav__partlabel">{partTitle(t, part)}</p>
                  {/* The progress line above the cells: one longer segment over the label (green once every question is answered), one short dash per question (cell). */}
                  {!expandAll && <span className={progress.complete ? 'xp-nav__seg is-done' : 'xp-nav__seg'} aria-hidden="true" />}
                </div>
                <ul className="xp-nav__items">
                  {items.map((s) => (
                    <li key={s.id}>
                      {!expandAll && <span className={s.answered ? 'xp-nav__seg is-done' : 'xp-nav__seg'} aria-hidden="true" />}
                      <QuestionNavigatorItem status={s} onSelect={onSelect} tabIndex={s.id === tabbable ? 0 : -1} section={sectionName(t, part)} />
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
