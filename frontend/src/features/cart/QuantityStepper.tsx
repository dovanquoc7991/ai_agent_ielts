import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Minus, Plus } from 'lucide-react'

export interface QuantityStepperProps {
  value: number
  min?: number
  max: number
  onChange: (next: number) => void
  disabled?: boolean
  /** Item name for the group label. */
  label: string
  /** Delay before a change is sent (last write wins). */
  debounceMs?: number
}

/**
 * Quantity control: buttons step by 1, typing commits on blur or Enter, values clamp to
 * [min, max]. Only render it when max > 1 (decision #8); the parent decides.
 */
export function QuantityStepper({ value, min = 1, max, onChange, disabled, label, debounceMs = 300 }: QuantityStepperProps) {
  const [draft, setDraft] = useState(String(value))
  const [note, setNote] = useState('')
  const timer = useRef<number | undefined>(undefined)
  const noteTimer = useRef<number | undefined>(undefined)
  const hintId = useId()

  useEffect(() => setDraft(String(value)), [value])
  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
      window.clearTimeout(noteTimer.current)
    },
    [],
  )

  const commit = (raw: number) => {
    const clamped = Math.max(min, Math.min(max, raw))
    if (raw > max) {
      setNote(`The most you can order is ${max}.`)
      window.clearTimeout(noteTimer.current)
      noteTimer.current = window.setTimeout(() => setNote(''), 4000)
    }
    setDraft(String(clamped))
    window.clearTimeout(timer.current)
    if (clamped !== value) {
      timer.current = window.setTimeout(() => onChange(clamped), debounceMs)
    }
  }

  const current = Number.parseInt(draft, 10)
  const base = Number.isFinite(current) ? current : value
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      commit(base)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      commit(base + 1)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      commit(base - 1)
    }
  }

  return (
    <div className="qty">
      <div role="group" aria-label={`Quantity for ${label}`} className="qty__group">
        <button
          type="button"
          className="qty__btn"
          aria-label="Decrease quantity"
          aria-disabled={disabled || base <= min || undefined}
          onClick={() => !disabled && base > min && commit(base - 1)}
        >
          <Minus size={16} aria-hidden="true" />
        </button>
        <input
          className="qty__input"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          aria-label="Quantity"
          aria-describedby={hintId}
          value={draft}
          readOnly={disabled}
          onChange={(e) => setDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
          onBlur={() => commit(base)}
          onKeyDown={onKey}
        />
        <button
          type="button"
          className="qty__btn"
          aria-label="Increase quantity"
          aria-disabled={disabled || base >= max || undefined}
          onClick={() => !disabled && base < max && commit(base + 1)}
        >
          <Plus size={16} aria-hidden="true" />
        </button>
      </div>
      <span id={hintId} className={note ? 'qty__hint qty__hint--warn' : 'qty__hint'}>
        {note || `Up to ${max} per order`}
      </span>
      <span className="visually-hidden" role="status" aria-live="polite">
        {note}
      </span>
    </div>
  )
}
