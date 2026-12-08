import type { StudentQuestion } from '../../../api'
import { cx } from '../../../components/ui/cx'
import { useT } from '../../../i18n/i18nContext'
import { rec, str } from '../../exams/json'
import { optionsOf, optionText, TRI_STATE_OPTIONS } from './options'
import { questionDomId, valueOf, type AnswerProps } from './types'

/** The question number in a small box (blue border while it is the current question); it is also the focus target of the navigator. */
export function QuestionHead({ q, current = false }: { q: StudentQuestion; current?: boolean }) {
  const { t } = useT()
  return (
    <h3 id={questionDomId(q.id)} tabIndex={-1} className={cx('xp-qhead', current && 'is-current')}>
      <span className="visually-hidden">{t('exam.player.questionN', { n: q.number ?? q.position })}</span>
      <span className="xp-qnum" aria-hidden="true">
        {q.number ?? q.position}
      </span>
    </h3>
  )
}

/** One question, one radio group: the number and the stem on one line (the number is boxed while it is current), the options below. */
export function SingleChoiceAnswer({ group, answers, readOnly, onChange, currentId }: AnswerProps) {
  return (
    <div className="xp-questions">
      {group.questions.map((q) => {
        const p = rec(q.payload)
        const stemId = `xp-stem-${q.id}`
        const picked = valueOf(answers, q)
        return (
          <div key={q.id} className="xp-choice">
            <div className="xp-choice__stem">
              <QuestionHead q={q} current={q.id === currentId} />
              <p id={stemId} className="xp-choice__text">
                {str(p.prompt)}
              </p>
            </div>
            <div role="group" aria-labelledby={stemId} className="xp-choice__opts">
              {optionsOf(p.options).map((o) => (
                <label key={o.label} className="xp-choice__opt">
                  <input
                    type="radio"
                    name={`xp-${q.id}`}
                    value={o.label}
                    aria-label={optionText(o)}
                    checked={picked === o.label}
                    disabled={readOnly}
                    onChange={() => onChange(q.id, o.label)}
                  />
                  <span aria-hidden="true">{o.text}</span>
                </label>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

/**
 * True/False/Not Given and Yes/No/Not Given: the statement, then three native radios in one row (the same choice
 * styling as single choice). The stored value is TRUE/FALSE/NOT_GIVEN or YES/NO/NOT_GIVEN, never the words shown.
 */
export function TriStateAnswer({ group, answers, readOnly, onChange, currentId }: AnswerProps) {
  const options = TRI_STATE_OPTIONS[group.question_type === 'YES_NO_NOT_GIVEN' ? 'YES_NO_NOT_GIVEN' : 'TRUE_FALSE_NOT_GIVEN']
  return (
    <div className="xp-questions">
      {group.questions.map((q) => {
        const stemId = `xp-stem-${q.id}`
        const picked = valueOf(answers, q)
        return (
          <div key={q.id} className="xp-choice">
            <div className="xp-choice__stem">
              <QuestionHead q={q} current={q.id === currentId} />
              <p id={stemId} className="xp-choice__text">
                {str(rec(q.payload).statement)}
              </p>
            </div>
            <div role="group" aria-labelledby={stemId} className="xp-choice__opts xp-choice__opts--tall">
              {options.map((o) => (
                <label key={o.label} className="xp-choice__opt">
                  <input
                    type="radio"
                    name={`xp-${q.id}`}
                    value={o.label}
                    aria-label={o.text}
                    checked={picked === o.label}
                    disabled={readOnly}
                    onChange={() => onChange(q.id, o.label)}
                  />
                  <span aria-hidden="true">{o.text}</span>
                </label>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

/**
 * "Choose TWO": the options live on the group and each question is one slot; the numbers are one merged label
 * ("3-4"). A ticked option fills the first empty slot; unticking clears its slot. Once `select_count` are ticked the
 * rest are disabled (with a hint). Every question keeps its own focus target for the navigator.
 */
export function MultiChoiceAnswer({ group, answers, readOnly, onChange, currentId }: AnswerProps) {
  const { t } = useT()
  const p = rec(group.payload)
  const options = optionsOf(p.options)
  const limit = Number(p.select_count) || group.questions.length
  const chosen = new Map<string, string>() // option label -> question id
  for (const q of group.questions) {
    const v = valueOf(answers, q)
    if (v) chosen.set(v, q.id)
  }
  const full = chosen.size >= limit
  const toggle = (label: string) => {
    const owner = chosen.get(label)
    if (owner) {
      onChange(owner, '')
      return
    }
    const slot = group.questions.find((q) => valueOf(answers, q) === '')
    if (slot) onChange(slot.id, label)
  }
  const [first, ...rest] = group.questions
  const numbers = group.questions.map((q) => q.number ?? q.position)
  const from = Math.min(...numbers)
  const to = Math.max(...numbers)
  const current = group.questions.some((q) => q.id === currentId)
  const stemId = `xp-stem-${group.id}`
  return (
    <div className="xp-choice">
      <div className="xp-choice__stem">
        {first && (
          <h3 id={questionDomId(first.id)} tabIndex={-1} className={cx('xp-qhead', current && 'is-current')}>
            <span className="visually-hidden">{from === to ? t('exam.player.questionN', { n: from }) : t('exam.player.questionsRange', { from, to })}</span>
            <span className="xp-qnum" aria-hidden="true">
              {from === to ? from : `${from}–${to}`}
            </span>
          </h3>
        )}
        {rest.map((q) => (
          <span key={q.id} id={questionDomId(q.id)} tabIndex={-1} className="visually-hidden" />
        ))}
        <p id={stemId} className="xp-choice__text">
          {str(p.prompt)}
        </p>
        <span className="visually-hidden">{t('exam.player.chooseN', { n: limit })}</span>
      </div>
      <div role="group" aria-labelledby={stemId} className="xp-choice__opts">
        {options.map((o) => (
          <label key={o.label} className="xp-choice__opt">
            <input
              type="checkbox"
              aria-label={optionText(o)}
              checked={chosen.has(o.label)}
              disabled={readOnly || (full && !chosen.has(o.label))}
              onChange={() => toggle(o.label)}
            />
            <span aria-hidden="true">{o.text}</span>
          </label>
        ))}
      </div>
    </div>
  )
}
