import { Check, X } from 'lucide-react'
import type { MatchRound, RoundResult } from '../../../api'
import { useT } from '../../../i18n/i18nContext'
import { pairedLeft, pickLeft, pickRight, type MatchSelection } from '../../vocabulary/gameMachine'

const TILE_NAMES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'] as const

/**
 * A word-match board: pick a word, then its meaning. The pairs are sent by the Check button of the bottom bar (the page owns
 * the selection, see gameMachine.ts). Every tile has the same size.
 */
export function GameMatch({ round, result, sel, canPick, onChange }: {
  round: MatchRound
  result: RoundResult | null
  sel: MatchSelection
  canPick: boolean
  onChange: (sel: MatchSelection) => void
}) {
  const { t } = useT()
  const done = sel.pairs.filter((p) => p !== null).length
  const correctPairs = result && 'pairs' in result.correct_answer ? result.correct_answer.pairs : null

  return (
    <div className="gp-choice" role="group" aria-labelledby="gp-match-dir">
      <div className="gp-choice__head">
        <p id="gp-match-dir" className="gp-choice__prompt gp-choice__prompt--sm">{t('vocabulary.games.play.matchPrompt')}</p>
        <p className="gp-choice__direction">{t('vocabulary.games.play.matchHelp')}</p>
      </div>
      <div className="gp-match">
        <div>
          <h3 className="gp-match__title" id="gp-match-left">{t('vocabulary.games.play.words')}</h3>
          <ul className="gp-match__tiles" aria-labelledby="gp-match-left">
            {round.left.map((term, i) => {
              const right = sel.pairs[i]
              return (
                <li key={i}>
                  <button
                    type="button"
                    className="gp-tile"
                    aria-pressed={sel.left === i}
                    data-paired={right !== null ? 'true' : undefined}
                    data-pair={right !== null ? i % 5 : undefined}
                    data-state={correctPairs && right !== null ? (right === correctPairs[i] ? 'correct' : 'wrong') : undefined}
                    aria-disabled={!canPick || undefined}
                    onClick={() => canPick && onChange(pickLeft(sel, i))}
                  >
                    <span className="gp-tile__tag" aria-hidden="true">{TILE_NAMES[i]}</span>
                    <span className="gp-tile__text">{term}</span>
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
          <h3 className="gp-match__title" id="gp-match-right">{t('vocabulary.games.play.meanings')}</h3>
          <ul className="gp-match__tiles" aria-labelledby="gp-match-right">
            {round.right.map((meaning, j) => {
              const owner = pairedLeft(sel, j)
              return (
                <li key={j}>
                  <button
                    type="button"
                    className="gp-tile"
                    data-paired={owner !== -1 ? 'true' : undefined}
                    data-pair={owner !== -1 ? owner % 5 : undefined}
                    aria-disabled={!canPick || undefined}
                    onClick={() => canPick && onChange(pickRight(sel, j))}
                  >
                    <span className="gp-tile__tag" aria-hidden="true">{j + 1}</span>
                    <span className="gp-tile__text">{meaning}</span>
                    {owner !== -1 && (
                      <span className="gp-tile__pair">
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
      <p className="gp-choice__hint" role="status">{t('vocabulary.games.play.paired', { n: done, total: round.left.length })}</p>
      {!result && done > 0 && canPick && (
        <button type="button" className="gp-link" onClick={() => onChange({ pairs: sel.pairs.map(() => null), left: null })}>
          {t('vocabulary.games.play.clear')}
        </button>
      )}
      {result && correctPairs && (
        <ul className="gp-answers">
          {round.left.map((term, i) => {
            const ok = sel.pairs[i] === correctPairs[i]
            return (
              <li key={i}>
                {ok ? <Check size={16} aria-hidden="true" /> : <X size={16} aria-hidden="true" />} <strong>{term}</strong> = {round.right[correctPairs[i]]}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
