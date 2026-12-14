import { useEffect, useId, useRef, useState } from 'react'
import { CircleHelp } from 'lucide-react'

/** A "?" button that opens a small panel listing every level; closes on Escape, outside click or a second press. */
export function LevelHelp({ label, items }: { label: string; items: readonly string[] }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  const id = useId()
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <span className="sp-help" ref={box}>
      <button type="button" className="sp-help__btn" aria-expanded={open} aria-controls={id} aria-label={label} onClick={() => setOpen((o) => !o)}>
        <CircleHelp size={18} aria-hidden="true" />
      </button>
      {open && (
        <ul id={id} className="sp-help__panel">
          {items.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      )}
    </span>
  )
}
