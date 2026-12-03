import { useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent, type ReactNode } from 'react'
import { Keyboard, X } from 'lucide-react'
import type { StudentGroup, StudentQuestion } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { cx } from '../../../components/ui/cx'
import { Modal } from '../../../components/ui/Modal'
import { useT } from '../../../i18n/i18nContext'
import { clearGap, gapHolding, placeChip, type Change } from '../logic/matching'
import { optionText, type Option } from './options'
import { questionDomId, valueOf, type AnswerProps } from './types'

export interface Board {
  /** The gap of one question (a dashed box holding the question number until a chip is placed). */
  gap: (q: StudentQuestion, style?: CSSProperties) => ReactNode
  /** The list of option chips. */
  bank: ReactNode
}

interface Props extends Pick<AnswerProps, 'answers' | 'readOnly' | 'onChange' | 'currentId'> {
  group: StudentGroup
  options: Option[]
  /** A chip may fill several gaps; otherwise it fills one and leaves a blank slot in the bank while placed. */
  reusable: boolean
  className?: string
  children: (board: Board) => ReactNode
}

/**
 * The drag-and-click machinery shared by matching, map labelling and word-bank completion: option chips and one gap
 * per question. Drag a chip into a gap, or without a pointer: activate a chip to pick it up, then activate a gap to
 * place it. Activating a filled gap returns its chip; Escape cancels a pick-up. Layout is left to the caller.
 */
export function ChipBoard({ group, options, reusable, answers, readOnly, onChange, currentId, className, children }: Props) {
  const { t } = useT()
  const [held, setHeld] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const dragging = useRef<string | null>(null)

  const placements = Object.fromEntries(group.questions.map((q) => [q.id, valueOf(answers, q)]))
  const numberOf = (q: StudentQuestion) => q.number ?? q.position
  const optionOf = (label: string) => options.find((o) => o.label === label)
  const apply = (changes: Change[]) => changes.forEach((c) => onChange(c.id, c.value))

  const place = (questionId: string, label: string) => {
    apply(placeChip(placements, questionId, label, reusable))
    setHeld(null)
    setOver(null)
  }
  const activateGap = (q: StudentQuestion) => {
    if (readOnly) return
    if (held !== null) place(q.id, held)
    else apply(clearGap(placements, q.id))
  }
  const activateChip = (label: string) => {
    if (!readOnly) setHeld((current) => (current === label ? null : label))
  }
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape' && held !== null) {
      e.stopPropagation()
      setHeld(null)
    }
  }

  const gap = (q: StudentQuestion, style?: CSSProperties) => {
    const value = placements[q.id]
    const chosen = value ? optionOf(value) : undefined
    const text = chosen ? optionText(chosen) : value // the accessible name keeps the letter
    const shown = chosen ? chosen.text : value // what the candidate sees: the option's words only
    return (
      <span
        className={cx('xp-dropslot', style !== undefined && 'xp-dropslot--overlay')}
        style={style}
        onDragOver={(e: DragEvent) => {
          if (readOnly || dragging.current === null) return
          e.preventDefault()
          setOver(q.id)
        }}
        onDragLeave={() => setOver((current) => (current === q.id ? null : current))}
        onDrop={(e: DragEvent) => {
          e.preventDefault()
          const label = dragging.current ?? e.dataTransfer?.getData('text/plain') ?? ''
          dragging.current = null
          if (!readOnly && label !== '') place(q.id, label)
        }}
      >
        <button
          type="button"
          id={questionDomId(q.id)}
          className={cx('xp-dropgap', value && 'is-filled', q.id === currentId && 'is-current', held !== null && 'is-target', over === q.id && 'is-over')}
          disabled={readOnly}
          aria-label={value ? t('exam.match.gapFilled', { n: numberOf(q), answer: text }) : t('exam.match.gapEmpty', { n: numberOf(q) })}
          onClick={() => activateGap(q)}
        >
          {value ? (
            <>
              <span className="xp-dropgap__text">{shown}</span>
              <X size={14} aria-hidden="true" />
            </>
          ) : (
            <span className="xp-dropgap__num" aria-hidden="true">
              {numberOf(q)}
            </span>
          )}
        </button>
      </span>
    )
  }

  const bank = (
    <ul className="xp-chips" aria-label={t('exam.player.optionList')}>
      {options.map((o) => {
        const placed = reusable ? null : gapHolding(placements, o.label)
        if (placed !== null) {
          // Placed and not reusable: a blank slot of the same size keeps the bank from shifting.
          return (
            <li key={o.label} aria-hidden="true">
              <span className="xp-chip xp-chip--blank">{o.text}</span>
            </li>
          )
        }
        return (
          <li
            key={o.label}
            draggable={!readOnly}
            onDragStart={(e: DragEvent) => {
              dragging.current = o.label
              e.dataTransfer?.setData('text/plain', o.label)
              if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
            }}
            onDragEnd={() => {
              dragging.current = null
              setOver(null)
            }}
          >
            <button
              type="button"
              className={cx('xp-chip', held === o.label && 'is-held')}
              aria-pressed={held === o.label}
              aria-label={optionText(o)}
              disabled={readOnly}
              onClick={() => activateChip(o.label)}
            >
              {o.text}
            </button>
          </li>
        )
      })}
    </ul>
  )

  const heldOption = held === null ? undefined : optionOf(held)
  return (
    <div className={cx('xp-match', className)} onKeyDown={onKeyDown}>
      <div className="xp-match__bar">
        <button type="button" className="xp-helplink" onClick={() => setHelpOpen(true)}>
          <Keyboard size={18} aria-hidden="true" />
          {t('exam.match.help')}
        </button>
      </div>
      <p role="status" className="xp-hint xp-match__status">
        {heldOption ? t('exam.match.holding', { answer: optionText(heldOption) }) : ''}
      </p>
      {children({ gap, bank })}
      <Modal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        title={t('exam.match.helpTitle')}
        size="sm"
        footer={<Button onClick={() => setHelpOpen(false)}>{t('common.close')}</Button>}
      >
        <ul className="xp-rules">
          <li>{t('exam.match.helpDrag')}</li>
          <li>{t('exam.match.helpKeys')}</li>
          <li>{t('exam.match.helpReturn')}</li>
          <li>{t('exam.match.helpEscape')}</li>
        </ul>
      </Modal>
    </div>
  )
}
