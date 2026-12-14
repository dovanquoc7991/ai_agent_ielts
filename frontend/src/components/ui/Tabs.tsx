import { useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { cx } from './cx'
import './account.css'

export interface TabDef {
  id: string
  label: string
  count?: number
  /** Decorative icon before the label. */
  icon?: ReactNode
}

export interface TabsProps {
  tabs: TabDef[]
  value: string
  onChange: (id: string) => void
  ariaLabel: string
  idPrefix?: string
  selectedTabRef?: RefObject<HTMLButtonElement | null>
}

export const tabId = (prefix: string, id: string) => `${prefix}-tab-${id}`
export const panelId = (prefix: string, id: string) => `${prefix}-panel-${id}`

/** Horizontal tabs with roving tabindex; arrows, Home and End move and activate. */
export function Tabs({ tabs, value, onChange, ariaLabel, idPrefix = 'tabs', selectedTabRef }: TabsProps) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})

  const move = (index: number) => {
    const next = tabs[(index + tabs.length) % tabs.length]
    onChange(next.id)
    refs.current[next.id]?.focus()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      move(index + 1)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      move(index - 1)
    } else if (e.key === 'Home') {
      e.preventDefault()
      move(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      move(tabs.length - 1)
    }
  }

  return (
    <div role="tablist" aria-label={ariaLabel} className="tabs">
      {tabs.map((t, i) => {
        const selected = t.id === value
        return (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[t.id] = el
              if (selected && selectedTabRef) selectedTabRef.current = el
            }}
            type="button"
            role="tab"
            id={tabId(idPrefix, t.id)}
            aria-selected={selected}
            // Only the selected panel is rendered.
            aria-controls={selected ? panelId(idPrefix, t.id) : undefined}
            tabIndex={selected ? 0 : -1}
            className={cx('tabs__tab', selected && 'is-active')}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {t.icon && (
              <span className="tabs__icon" aria-hidden="true">
                {t.icon}
              </span>
            )}
            {t.label}
            {t.count !== undefined && ` (${t.count})`}
          </button>
        )
      })}
    </div>
  )
}

export function TabPanel({ idPrefix = 'tabs', id, children }: { idPrefix?: string; id: string; children: ReactNode }) {
  return (
    <div role="tabpanel" id={panelId(idPrefix, id)} aria-labelledby={tabId(idPrefix, id)} tabIndex={0} className="tabpanel">
      {children}
    </div>
  )
}
