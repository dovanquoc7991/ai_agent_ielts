import { useLayoutEffect, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Keyboard } from 'lucide-react'
import type { StudentGroup, StudentQuestion } from '../../../api'
import { Button } from '../../../components/ui/Button'
import { cx } from '../../../components/ui/cx'
import { Modal } from '../../../components/ui/Modal'
import { useT } from '../../../i18n/i18nContext'
import { clearGap, gapHolding, placeChip, type Change } from '../logic/matching'
import { headingSlotId, paragraphLetter } from '../logic/paragraphs'
import { optionText, type Option } from './options'
import { questionDomId, valueOf, type AnswerProps } from './types'

export interface Board {
  /** The gap of one question (a dashed box holding the question number until a chip is placed). */
  gap: (q: StudentQuestion, style?: CSSProperties) => ReactNode
  /** The list of option chips. */
  bank: ReactNode
  /** True when the question's gap is shown in the passage (Reading), so the caller leaves it out of its own list. */
  hosted: (q: StudentQuestion) => boolean
}

interface Props extends Pick<AnswerProps, 'answers' | 'readOnly' | 'onChange' | 'currentId'> {
  group: StudentGroup
  options: Option[]
  /** A chip may fill several gaps; otherwise it fills one and leaves a blank slot in the bank while placed. */
  reusable: boolean
  className?: string
  /** Show the option letter before its words on the chips (lettered matching lists). */
  showLetter?: boolean
  children: (board: Board) => ReactNode
}

/**
 * The drag-and-click machinery shared by matching, map labelling and word-bank completion: option chips and one gap
 * per question. Drag a chip into a gap, or without a pointer: activate a chip to pick it up, then activate a gap to
 * place it. Activating a filled gap returns its chip; Escape cancels a pick-up. Layout is left to the caller.
 */
export function ChipBoard({ group, options, reusable, answers, readOnly, onChange, currentId, className, showLetter = false, children }: Props) {
  const { t } = useT()
  const [held, setHeld] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const dragging = useRef<string | null>(null)
  // Where the chip in hand or in the air came from: a gap (moving or removing it) or the list (null).
  const [heldFrom, setHeldFrom] = useState<string | null>(null)
  const dragFrom = useRef<string | null>(null)
  const [notice, setNotice] = useState('')
  // Reading: a matching-headings question may also have a slot above its paragraph in the passage (a host element
  // the passage pane renders). The slot is another view of the same gap: same answers, same picked-up chip, same drop.
  const [hosts, setHosts] = useState<Record<string, HTMLElement>>({})
  useLayoutEffect(() => {
    if (group.question_type !== 'MATCHING_HEADINGS') return
    const found: Record<string, HTMLElement> = {}
    for (const q of group.questions) {
      const el = paragraphLetter(q) === null ? null : document.getElementById(headingSlotId(q.id))
      if (el) found[q.id] = el
    }
    setHosts((prev) => (Object.keys(found).length === Object.keys(prev).length && Object.keys(found).every((k) => prev[k] === found[k]) ? prev : found))
  }, [group])

  const placements = Object.fromEntries(group.questions.map((q) => [q.id, valueOf(answers, q)]))
  const numberOf = (q: StudentQuestion) => q.number ?? q.position
  const chipLabel = (o: Option): ReactNode => (showLetter ? <><strong className="xp-chip__letter">{o.label}</strong> {o.text}</> : o.text)
  const optionOf = (label: string) => options.find((o) => o.label === label)
  const apply = (changes: Change[]) => changes.forEach((c) => onChange(c.id, c.value))

  const place = (questionId: string, label: string) => {
    const from = heldFrom ?? dragFrom.current
    const replaced = placements[questionId]
    apply(placeChip(placements, questionId, label, reusable))
    // A chip that came from another gap leaves it: that gap takes the chip it replaced (a swap), or is emptied.
    if (from !== null && from !== questionId) apply([{ id: from, value: replaced ?? '' }])
    setHeld(null)
    setHeldFrom(null)
    dragFrom.current = null
    setOver(null)
    setNotice('')
  }
  /** Return the chip of a gap to the list and say so in the status line. */
  const remove = (q: StudentQuestion) => {
    const value = placements[q.id]
    if (!value) return
    apply(clearGap(placements, q.id))
    setHeld(null)
    setHeldFrom(null)
    dragFrom.current = null
    dragging.current = null
    setOver(null)
    const chosen = optionOf(value)
    setNotice(t('exam.match.removed', { n: numberOf(q), answer: chosen ? optionText(chosen) : value }))
  }
  const activateGap = (q: StudentQuestion) => {
    if (readOnly) return
    if (held !== null) {
      if (heldFrom === q.id) {
        setHeld(null)
        setHeldFrom(null)
      } else place(q.id, held)
    } else if (placements[q.id]) {
      // A filled gap is picked up, never cleared by one click; put it in another gap, back in the list, or Escape.
      setHeld(placements[q.id])
      setHeldFrom(q.id)
      setNotice('')
    }
  }
  const activateChip = (label: string) => {
    if (readOnly) return
    setHeldFrom(null)
    setNotice('')
    setHeld((current) => (current === label ? null : label))
  }
  const returnHeld = () => {
    const from = heldFrom === null ? undefined : group.questions.find((q) => q.id === heldFrom)
    if (from) remove(from)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape' && held !== null) {
      e.stopPropagation()
      setHeld(null)
      setHeldFrom(null)
    }
  }

  const gapButton = (q: StudentQuestion, style?: CSSProperties, inPassage = false) => {
    const value = placements[q.id]
    const chosen = value ? optionOf(value) : undefined
    const text = chosen ? optionText(chosen) : value // the accessible name keeps the letter
    const shown = chosen ? chosen.text : value // what the candidate sees: the option's words only
    return (
      <span
        className={cx('xp-dropslot', style !== undefined && 'xp-dropslot--overlay', inPassage && 'xp-dropslot--passage')}
        style={style}
        draggable={Boolean(value) && !readOnly}
        onDragStart={(e: DragEvent) => {
          if (!value) return
          dragging.current = value
          dragFrom.current = q.id
          e.dataTransfer?.setData('text/plain', value)
          if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
        }}
        onDragEnd={() => {
          // Dropped anywhere but on a gap (the list, the text, the background): the answer is removed.
          if (dragFrom.current === q.id) remove(q)
          dragFrom.current = null
          dragging.current = null
          setOver(null)
        }}
        onDragOver={(e: DragEvent) => {
          if (readOnly || (dragging.current === null && !(inPassage && e.dataTransfer?.types?.includes('text/plain')))) return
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
          className={cx('xp-dropgap', inPassage && 'xp-dropgap--passage', value && 'is-filled', q.id === currentId && 'is-current', held !== null && 'is-target', over === q.id && 'is-over')}
          disabled={readOnly}
          aria-label={
            inPassage
              ? t(value ? 'exam.reading.slotFilled' : 'exam.reading.slotEmpty', { n: numberOf(q), letter: paragraphLetter(q) ?? '', answer: text ?? '' })
              : value
                ? t('exam.match.gapFilled', { n: numberOf(q), answer: text })
                : t('exam.match.gapEmpty', { n: numberOf(q) })
          }
          onClick={() => activateGap(q)}
          onKeyDown={(e) => {
            if (value && !readOnly && (e.key === 'Delete' || e.key === 'Backspace')) {
              e.preventDefault()
              remove(q)
            }
          }}
        >
          {value ? (
            <span className="xp-dropgap__text">{shown}</span>
          ) : (
            <span className="xp-dropgap__num" aria-hidden="true">
              {numberOf(q)}
            </span>
          )}
        </button>
      </span>
    )
  }

  const gap = (q: StudentQuestion, style?: CSSProperties) => gapButton(q, style)

  const bank = (
    <ul
      className="xp-chips"
      aria-label={t('exam.player.optionList')}
      // With a placed chip in hand the list is where it goes back to (click, Enter or Space).
      tabIndex={heldFrom !== null ? 0 : undefined}
      onClick={(e) => e.target === e.currentTarget && heldFrom !== null && returnHeld()}
      onKeyDown={(e) => {
        if (heldFrom !== null && e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          returnHeld()
        }
      }}
    >
      {options.map((o) => {
        const placed = reusable ? null : gapHolding(placements, o.label)
        if (placed !== null) {
          // Placed and not reusable: a blank slot of the same size keeps the bank from shifting.
          return (
            <li key={o.label} className="xp-chips__blank" aria-hidden="true">
              <span className="xp-chip xp-chip--blank">{chipLabel(o)}</span>
            </li>
          )
        }
        return (
          <li
            key={o.label}
            draggable={!readOnly}
            onDragStart={(e: DragEvent) => {
              dragging.current = o.label
              dragFrom.current = null
              setHeldFrom(null)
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
              {chipLabel(o)}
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
        {heldOption ? t('exam.match.holding', { answer: optionText(heldOption) }) : notice}
      </p>
      {children({ gap, bank, hosted: (q) => Boolean(hosts[q.id]) })}
      {group.questions.map((q) => (hosts[q.id] ? createPortal(gapButton(q, undefined, true), hosts[q.id], q.id) : null))}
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
