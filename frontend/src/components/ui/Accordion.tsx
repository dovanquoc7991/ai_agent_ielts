import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { cx } from './cx'
import './accordion.css'

export interface AccordionItem {
  id: string
  title: string
  content: ReactNode
}

export interface AccordionProps {
  items: AccordionItem[]
  allowMultiple?: boolean
  /** Heading level of each item title. */
  headingLevel?: 2 | 3 | 4
  className?: string
}

/** WAI-ARIA accordion: heading + button per item, Up/Down/Home/End between headers. */
export function Accordion({ items, allowMultiple = false, headingLevel = 3, className }: AccordionProps) {
  const base = useId()
  const [open, setOpen] = useState<string[]>([])
  const buttons = useRef<Array<HTMLButtonElement | null>>([])
  const Heading = `h${headingLevel}` as 'h3'

  const toggle = (id: string) =>
    setOpen((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : allowMultiple ? [...cur, id] : [id]))

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = items.length - 1
    let next = -1
    if (e.key === 'ArrowDown') next = index === last ? 0 : index + 1
    else if (e.key === 'ArrowUp') next = index === 0 ? last : index - 1
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = last
    if (next >= 0) {
      e.preventDefault()
      buttons.current[next]?.focus()
    }
  }

  return (
    <div className={cx('acc', className)}>
      {items.map((item, i) => {
        const isOpen = open.includes(item.id)
        const btnId = `${base}-b-${item.id}`
        const panelId = `${base}-p-${item.id}`
        return (
          <div key={item.id} className={cx('acc__item', isOpen && 'is-open')}>
            <Heading className="acc__heading">
              <button
                ref={(el) => {
                  buttons.current[i] = el
                }}
                id={btnId}
                type="button"
                className="acc__trigger"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => toggle(item.id)}
                onKeyDown={(e) => onKeyDown(e, i)}
              >
                <span>{item.title}</span>
                <ChevronDown className="acc__chevron" size={20} aria-hidden="true" />
              </button>
            </Heading>
            <div className="acc__panel" data-open={isOpen}>
              <div
                id={panelId}
                role="region"
                aria-labelledby={btnId}
                aria-hidden={!isOpen}
                inert={!isOpen}
                className="acc__content"
              >
                <div className="acc__inner">{item.content}</div>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
