import { useState } from 'react'
import { cx } from '../../../components/ui/cx'
import { useT } from '../../../i18n/i18nContext'
import { rec, str } from '../../exams/json'
import { optionsOf, optionText } from './options'
import { questionDomId, valueOf, type AnswerProps } from './types'

/**
 * Matching shown as the paper prints it (payload.display === 'TABLE'): the list of options (letter and name) in a
 * bordered table, then one row per statement with a radio per option. Each row's radios share a name, so the browser
 * gives the radio-group behaviour (Tab into the row, arrow keys between the options). The answer values are the option
 * labels, exactly as in the chip board, so scoring is unchanged.
 */
export function MatchTable({ group, answers, readOnly, onChange, currentId }: AnswerProps) {
  const { t } = useT()
  const [notice, setNotice] = useState('')
  const p = rec(group.payload)
  const options = optionsOf(p.options)
  const optionsHeading = str(p.options_heading)
  const itemsHeading = str(p.items_heading)

  return (
    <div className="xp-mtable">
      <table className="xp-mtable__list">
        {optionsHeading !== '' && <caption className="xp-mtable__caption">{optionsHeading}</caption>}
        <tbody>
          {options.map((o) => (
            <tr key={o.label}>
              <th scope="row">{o.label}</th>
              <td>{o.text}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="xp-mtable__scroll">
        <table className="xp-mtable__grid">
          <caption className="visually-hidden">{itemsHeading !== '' ? itemsHeading : group.title}</caption>
          <thead>
            <tr>
              <th scope="col" className="xp-mtable__stmt">
                <span className="visually-hidden">{t('exam.match.tableStatement')}</span>
              </th>
              {options.map((o) => (
                <th key={o.label} scope="col" className="xp-mtable__col">
                  {o.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {group.questions.map((q) => {
              const n = q.number ?? q.position
              const picked = valueOf(answers, q)
              return (
                <tr key={q.id} className={cx(q.id === currentId && 'is-current')}>
                  <th scope="row" className="xp-mtable__stmt">
                    <span id={questionDomId(q.id)} tabIndex={-1} className="xp-mtable__num">
                      {n}
                    </span>{' '}
                    <span className="xp-mtable__text">{str(rec(q.payload).prompt)}</span>
                  </th>
                  {options.map((o) => (
                    <td key={o.label} className="xp-mtable__cell">
                      <input
                        type="radio"
                        name={`xp-${q.id}`}
                        value={o.label}
                        aria-label={t('exam.match.tableOption', { n, answer: optionText(o) })}
                        checked={picked === o.label}
                        disabled={readOnly}
                        onChange={() => {
                          onChange(q.id, o.label)
                          setNotice(t('exam.match.tableSelected', { n, answer: optionText(o) }))
                        }}
                      />
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p role="status" className="visually-hidden">
        {notice}
      </p>
    </div>
  )
}
