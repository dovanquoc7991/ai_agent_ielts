import { useState, type DragEvent } from 'react'
import { useT } from '../../../i18n/i18nContext'

interface Props {
  /** The words to arrange, already shuffled; `placed` holds indexes into it, in the order the learner put them. */
  chips: string[]
  placed: number[]
  /** After checking: how the placed words are shown. */
  result: 'ok' | 'bad' | null
  onChange: (placed: number[]) => void
}

/** The words of a meaning as chips: drag them into the line (or activate them) in the right order. */
export function ArrangeAnswer({ chips, placed, result, onChange }: Props) {
  const { t } = useT()
  const [over, setOver] = useState(false)
  const locked = result !== null
  const rest = chips.map((_, i) => i).filter((i) => !placed.includes(i))

  const add = (i: number) => {
    if (!locked && !placed.includes(i)) onChange([...placed, i])
  }
  const remove = (i: number) => {
    if (!locked) onChange(placed.filter((p) => p !== i))
  }
  const drag = (e: DragEvent, i: number) => e.dataTransfer.setData('text/plain', String(i))
  const dropped = (e: DragEvent, put: (i: number) => void) => {
    e.preventDefault()
    setOver(false)
    const i = Number(e.dataTransfer.getData('text/plain'))
    if (Number.isInteger(i) && i >= 0 && i < chips.length) put(i)
  }

  return (
    <div className="fc-arrange">
      <div className="fc-arrange__pool" onDragOver={(e) => e.preventDefault()} onDrop={(e) => dropped(e, remove)}>
        {rest.map((i) => (
          <button key={i} type="button" className="fc-chip" draggable={!locked} disabled={locked} onDragStart={(e) => drag(e, i)} onClick={() => add(i)}>
            {chips[i]}
          </button>
        ))}
      </div>
      <div
        className={`fc-arrange__line${over ? ' is-over' : ''}`}
        aria-label={t('deckPractice.arrangeLine')}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => dropped(e, add)}
      >
        {placed.length === 0 && <span className="fc-arrange__empty">{t('deckPractice.arrangeDrop')}</span>}
        {placed.map((i) => (
          <button key={i} type="button" className={`fc-chip${result ? ` is-${result}` : ''}`} draggable={!locked} disabled={locked} onDragStart={(e) => drag(e, i)} onClick={() => remove(i)}>
            {chips[i]}
          </button>
        ))}
      </div>
    </div>
  )
}
