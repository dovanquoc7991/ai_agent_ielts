import { useRef, type KeyboardEvent } from 'react'
import { Check, X } from 'lucide-react'
import type { ChoiceRound, RoundResult } from '../../../api'
import { useT } from '../../../i18n/i18nContext'
import { TermSpeaker } from '../flashcards/TermSpeaker'

/**
 * A multiple-choice or fill-the-gap round. Choosing only marks an option; the answer is sent by the Check button of the
 * bottom bar (the page owns `picked`). Every option has the same size.
 */
export function GameChoice({ round, result, picked, canPick, onPick, onSpeak }: {
  round: ChoiceRound
  result: RoundResult | null
  picked: number | null
  canPick: boolean
  onPick: (index: number) => void
  /** Reads a word aloud (only the word of a word-to-meaning round is offered to read). */
  onSpeak: (word: string) => void
}) {
  const { t } = useT()
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const answerIndex = result && 'index' in result.correct_answer ? result.correct_answer.index : null
  const choose = (i: number) => {
    if (canPick && i >= 0 && i < round.options.length) onPick(i)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (/^[1-4]$/.test(e.key)) {
      e.preventDefault()
      choose(Number(e.key) - 1)
      return
    }
    const at = refs.current.findIndex((b) => b === document.activeElement)
    const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0
    if (step !== 0) {
      e.preventDefault()
      const n = round.options.length
      refs.current[(at + step + n) % n]?.focus()
    }
  }

  return (
    <div className="gp-choice" role="group" aria-labelledby="gp-dir" onKeyDown={onKeyDown}>
      <div className="gp-choice__head">
        <div className="gp-choice__word">
          {round.direction === 'WORD_TO_MEANING' && <TermSpeaker word={round.prompt} onSpeak={onSpeak} />}
          <p className="gp-choice__prompt">{round.prompt}</p>
        </div>
        {round.pos && round.direction !== 'CLOZE' && <p className="gp-choice__pos">{round.pos}</p>}
        <p id="gp-dir" className="gp-choice__direction">{t(`vocabulary.games.play.direction.${round.direction}`)}</p>
      </div>
      <ol className="gp-options" aria-label={t('vocabulary.games.play.options')}>
        {round.options.map((text, i) => {
          const isAnswer = answerIndex === i
          const isWrongPick = !!result && !result.correct && picked === i
          return (
            <li key={i}>
              <button
                ref={(el) => {
                  refs.current[i] = el
                }}
                type="button"
                className="gp-opt"
                aria-pressed={picked === i}
                data-state={isAnswer ? 'correct' : isWrongPick ? 'wrong' : undefined}
                aria-disabled={!canPick || undefined}
                onClick={() => choose(i)}
              >
                <span className="gp-opt__key" aria-hidden="true">{i + 1}</span>
                <span className="gp-opt__text">{text}</span>
                {isAnswer && <Check size={18} aria-hidden="true" />}
                {isWrongPick && <X size={18} aria-hidden="true" />}
                {isAnswer && <span className="visually-hidden">{t('vocabulary.games.play.correctAnswer')}</span>}
                {isWrongPick && <span className="visually-hidden">{t('vocabulary.games.play.yourAnswer')}</span>}
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
