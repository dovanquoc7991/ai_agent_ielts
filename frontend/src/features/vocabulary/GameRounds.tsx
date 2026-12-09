import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Check, X } from 'lucide-react'
import type { ChoiceRound, GameDifficulty, MatchRound, RoundResult, TypeRound } from '../../api'
import { Button } from '../../components/ui/Button'
import { TextField } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import { matchComplete, pairedLeft, pickLeft, pickRight, startMatch } from './gameMachine'
import './vocabulary.css'

/** What every renderer gets: the round, its server result once graded, and whether answering is allowed now. */
interface RendererProps<R> {
  round: R
  result: RoundResult | null
  /** False while an answer is being sent or after the session ended. */
  canAnswer: boolean
  onAnswer: (response: number | string | number[]) => void
}

const TILE_NAMES = ['A', 'B', 'C', 'D', 'E', 'F'] as const

/* ---------- CHOICE (multiple choice and cloze) ---------- */

export function ChoiceRenderer({ round, result, canAnswer, onAnswer }: RendererProps<ChoiceRound>) {
  const { t } = useT()
  const [picked, setPicked] = useState<number | null>(null)
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const answerIndex = result && 'index' in result.correct_answer ? result.correct_answer.index : null

  const choose = (i: number) => {
    if (!canAnswer || i < 0 || i >= round.options.length) return
    setPicked(i)
    onAnswer(i)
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
    <div className="game-round" role="group" tabIndex={-1} data-round-focus="" aria-labelledby="game-dir" onKeyDown={onKeyDown}>
      <p id="game-dir" className="game-round__direction">{t(`vocabulary.games.play.direction.${round.direction}`)}</p>
      <p className="game-round__prompt">
        {round.prompt}
        {round.pos && <span className="game-round__pos"> ({round.pos})</span>}
      </p>
      <ol className="game-options" aria-label={t('vocabulary.games.play.options')}>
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
                className="game-option"
                data-state={isAnswer ? 'correct' : isWrongPick ? 'wrong' : undefined}
                aria-disabled={!canAnswer || undefined}
                onClick={() => choose(i)}
              >
                <span className="game-option__key" aria-hidden="true">
                  {i + 1}
                </span>
                <span className="game-option__text">{text}</span>
                {isAnswer && <Check size={18} aria-hidden="true" />}
                {isWrongPick && <X size={18} aria-hidden="true" />}
                {isAnswer && <span className="game-option__tag">{t('vocabulary.games.play.correctAnswer')}</span>}
                {isWrongPick && <span className="game-option__tag">{t('vocabulary.games.play.yourAnswer')}</span>}
              </button>
            </li>
          )
        })}
      </ol>
      <p className="vocab-card__note">{t('vocabulary.games.play.shortcuts')}</p>
    </div>
  )
}

/* ---------- TYPE ---------- */

export function TypeRenderer({ round, result, canAnswer, onAnswer, difficulty }: RendererProps<TypeRound> & { difficulty: GameDifficulty }) {
  const { t } = useT()
  const [value, setValue] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const text = value.trim()
    if (canAnswer && text) onAnswer(text)
  }
  return (
    <form
      className="game-round game-round--type"
      onSubmit={submit}
      noValidate
      data-state={result ? (result.correct ? 'correct' : 'wrong') : undefined}
    >
      <p className="game-round__direction">{t('vocabulary.games.play.typePrompt')}</p>
      <p className="game-round__prompt">
        {round.prompt}
        {round.pos && <span className="game-round__pos"> ({round.pos})</span>}
      </p>
      {round.hint && difficulty === 'EASY' && (
        <p className="vocab-card__note">{t('vocabulary.games.play.typeHint', { letter: round.hint.first_letter, length: round.hint.length })}</p>
      )}
      <TextField
        data-round-focus=""
        label={t('vocabulary.games.play.typeLabel')}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        readOnly={!canAnswer}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        maxLength={120}
      />
      {!result && (
        <div className="vocab-card__actions vocab-dock">
          <Button type="submit" size="lg" variant="accent" disabled={!canAnswer || value.trim() === ''}>
            {t('vocabulary.games.play.typeCheck')}
          </Button>
        </div>
      )}
      {result && value.trim() && <p className="vocab-card__note">{t('vocabulary.games.play.typeYours', { input: value.trim() })}</p>}
    </form>
  )
}

/* ---------- MATCH ---------- */

export function MatchRenderer({ round, result, canAnswer, onAnswer }: RendererProps<MatchRound>) {
  const { t } = useT()
  const size = round.left.length
  const [sel, setSel] = useState(() => startMatch(size))
  const locked = !canAnswer
  const done = sel.pairs.filter((p) => p !== null).length
  const correctPairs = result && 'pairs' in result.correct_answer ? result.correct_answer.pairs : null

  return (
    <div className="game-round" role="group" tabIndex={-1} data-round-focus="" aria-labelledby="game-dir">
      <p id="game-dir" className="game-round__direction">{t('vocabulary.games.play.matchPrompt')}</p>
      <p className="vocab-card__note">{t('vocabulary.games.play.matchHelp')}</p>
      <div className="game-match">
        <div>
          <h3 className="game-match__title" id="game-match-left">
            {t('vocabulary.games.play.words')}
          </h3>
          <ul className="game-match__tiles" aria-labelledby="game-match-left">
            {round.left.map((term, i) => {
              const right = sel.pairs[i]
              return (
                <li key={i}>
                  <button
                    type="button"
                    className="game-tile"
                    aria-pressed={sel.left === i}
                    data-selected={sel.left === i ? 'true' : undefined}
                    data-paired={right !== null ? 'true' : undefined}
                    data-pair={right !== null ? i : undefined}
                    data-state={correctPairs && right !== null ? (right === correctPairs[i] ? 'correct' : 'wrong') : undefined}
                    disabled={locked}
                    onClick={() => setSel((m) => pickLeft(m, i))}
                  >
                    <span className="game-tile__tag" aria-hidden="true">
                      {TILE_NAMES[i]}
                    </span>
                    <span className="game-tile__text" title={term}>
                      {term}
                    </span>
                    <span className="visually-hidden">
                      {TILE_NAMES[i]}
                      {sel.left === i ? `, ${t('vocabulary.games.play.selected')}` : ''}
                      {right !== null ? `, ${t('vocabulary.games.play.pairedWith', { tile: String(right + 1) })}` : ''}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
        <div>
          <h3 className="game-match__title" id="game-match-right">
            {t('vocabulary.games.play.meanings')}
          </h3>
          <ul className="game-match__tiles" aria-labelledby="game-match-right">
            {round.right.map((meaning, j) => {
              const owner = pairedLeft(sel, j)
              return (
                <li key={j}>
                  <button
                    type="button"
                    className="game-tile"
                    data-paired={owner !== -1 ? 'true' : undefined}
                    data-pair={owner !== -1 ? owner : undefined}
                    disabled={locked}
                    onClick={() => setSel((m) => pickRight(m, j))}
                  >
                    <span className="game-tile__tag">{j + 1}</span>
                    <span className="game-tile__text" title={meaning}>
                      {meaning}
                    </span>
                    {owner !== -1 && (
                      <span className="game-tile__pair">
                        <span aria-hidden="true">{TILE_NAMES[owner]}</span>
                        <span className="visually-hidden">{t('vocabulary.games.play.pairedWith', { tile: TILE_NAMES[owner] })}</span>
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      </div>
      <p className="vocab-card__note" role="status">
        {t('vocabulary.games.play.paired', { n: done, total: size })}
      </p>
      {!result && (
        <div className="vocab-card__actions vocab-dock">
          <Button size="lg" variant="accent" disabled={locked || !matchComplete(sel)} onClick={() => matchComplete(sel) && onAnswer(sel.pairs)}>
            {t('vocabulary.games.play.check')}
          </Button>
          <Button size="lg" variant="secondary" disabled={locked || done === 0} onClick={() => setSel(startMatch(size))}>
            {t('vocabulary.games.play.clear')}
          </Button>
        </div>
      )}
      {result && correctPairs && (
        <div>
          <h3 className="game-match__title">{t('vocabulary.games.play.matchAnswers')}</h3>
          <ul className="game-match__answers">
            {round.left.map((term, i) => {
              const ok = sel.pairs[i] === correctPairs[i]
              return (
                <li key={i}>
                  {ok ? <Check size={16} aria-hidden="true" /> : <X size={16} aria-hidden="true" />}{' '}
                  <strong>{term}</strong> = {round.right[correctPairs[i]]}{' '}
                  <span className="vocab-card__note">({t(ok ? 'vocabulary.games.play.matchCorrectMark' : 'vocabulary.games.play.matchWrongMark')})</span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
