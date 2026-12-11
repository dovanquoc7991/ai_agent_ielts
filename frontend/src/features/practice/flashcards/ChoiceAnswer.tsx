import { useEffect } from 'react'
import { useT } from '../../../i18n/i18nContext'

interface Props {
  options: string[]
  /** The right meaning; highlighted green once the answer is checked. */
  correct: string
  picked: string | null
  checked: boolean
  onPick: (option: string) => void
}

/** Four meanings to choose from (keys 1 to 4). After checking, the right one is green and a wrong pick is red. */
export function ChoiceAnswer({ options, correct, picked, checked, onPick }: Props) {
  const { t } = useT()
  useEffect(() => {
    if (checked) return
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const option = options[Number(e.key) - 1]
      if (option !== undefined) onPick(option)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [checked, options, onPick])

  return (
    <div className="fc-choice">
      <div className="fc-choice__list" role="group" aria-label={t('deckPractice.title.choose')}>
        {options.map((option, i) => {
          const tone = checked ? (option === correct ? ' is-right' : option === picked ? ' is-wrong' : '') : option === picked ? ' is-picked' : ''
          return (
            <button key={option} type="button" className={`fc-choice__opt${tone}`} disabled={checked} aria-pressed={option === picked} onClick={() => onPick(option)}>
              <kbd aria-hidden="true">{i + 1}</kbd>
              {option}
            </button>
          )
        })}
      </div>
    </div>
  )
}
