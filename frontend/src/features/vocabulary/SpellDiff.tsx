import { Check, Minus, Plus, X } from 'lucide-react'
import type { SpellDiffOp } from '../../api'
import { useT } from '../../i18n/i18nContext'
import { diffCells, visibleChar, type DiffCell } from './spellLogic'
import './vocabulary.css'

const ICON = { match: Check, wrong: X, missing: Minus, extra: Plus } as const

/**
 * Per-character alignment of the answer (top row) and what the learner typed (bottom row). Each cell carries an icon
 * and a visually hidden sentence, so the result never depends on colour alone.
 */
export function DiffView({ diff }: { diff: readonly SpellDiffOp[] }) {
  const { t } = useT()
  const cells = diffCells(diff)
  if (cells.length === 0) return null
  const say = (c: DiffCell): string => {
    const e = c.expected === ' ' ? t('vocabulary.spelling.diff.space') : (c.expected ?? '')
    const a = c.actual === ' ' ? t('vocabulary.spelling.diff.space') : (c.actual ?? '')
    if (c.state === 'match') return t('vocabulary.spelling.diff.match', { char: e })
    if (c.state === 'wrong') return t('vocabulary.spelling.diff.wrong', { expected: e, actual: a })
    if (c.state === 'missing') return t('vocabulary.spelling.diff.missing', { expected: e })
    return t('vocabulary.spelling.diff.extra', { actual: a })
  }
  return (
    <ol className="spell-diff" aria-label={t('vocabulary.spelling.diff.label')}>
      {cells.map((c, i) => {
        const Icon = ICON[c.state]
        return (
          <li key={i} className="spell-diff__cell" data-state={c.state}>
            <span className="visually-hidden">{say(c)}</span>
            <span className="spell-diff__char spell-diff__char--expected" aria-hidden="true">
              {visibleChar(c.expected) || ' '}
            </span>
            <Icon size={14} aria-hidden="true" className="spell-diff__icon" />
            <span className="spell-diff__char spell-diff__char--actual" aria-hidden="true">
              {visibleChar(c.actual) || ' '}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
