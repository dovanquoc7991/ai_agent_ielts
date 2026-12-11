import { useEffect, useRef, type FormEvent } from 'react'
import type { GameDifficulty, RoundResult, TypeRound } from '../../../api'
import { useT } from '../../../i18n/i18nContext'

/**
 * A type-the-word round: the meaning on top, the box below. The answer is sent by the Check button of the bottom bar (or
 * Enter); the page owns the typed text.
 */
export function GameType({ round, result, difficulty, value, canType, onChange, onSubmit }: {
  round: TypeRound
  result: RoundResult | null
  difficulty: GameDifficulty
  value: string
  canType: boolean
  onChange: (value: string) => void
  onSubmit: () => void
}) {
  const { t } = useT()
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    input.current?.focus()
  }, [])
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (canType && value.trim()) onSubmit()
  }
  return (
    <form className="gp-choice" onSubmit={submit} noValidate>
      <div className="gp-choice__head">
        <p className="gp-choice__prompt">{round.prompt}</p>
        {round.pos && <p className="gp-choice__pos">{round.pos}</p>}
        <p className="gp-choice__direction">{t('vocabulary.games.play.typePrompt')}</p>
      </div>
      <input
        ref={input}
        className={`fc-input gp-input${result ? (result.correct ? ' is-ok' : ' is-bad') : ''}`}
        aria-label={t('vocabulary.games.play.typeLabel')}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        readOnly={!canType}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="done"
        maxLength={120}
      />
      {round.hint && difficulty === 'EASY' && !result && (
        <p className="gp-choice__hint">{t('vocabulary.games.play.typeHint', { letter: round.hint.first_letter, length: round.hint.length })}</p>
      )}
    </form>
  )
}
