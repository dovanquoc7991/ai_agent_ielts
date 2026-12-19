import { AlertTriangle } from 'lucide-react'
import type { DraftGroup } from '../../../api'
import { TemplatePreview } from '../../exams/SafeHtml'
import { useT } from '../../../i18n/i18nContext'
import type { GroupView } from './draftView'

/** Lettered options as rectangular boxes, the way the paper prints a word box. */
export function OptionBoxes({ options, label }: { options: { label: string; text: string }[]; label: string }) {
  return (
    <ul className="ei-bank" lang="en" aria-label={label}>
      {options.map((o) => (
        <li key={o.label} className="ei-bank__box">
          <strong>{o.label}</strong> {o.text}
        </li>
      ))}
    </ul>
  )
}

interface Props {
  group: DraftGroup
  view: GroupView
  /** Key prefix of the answer edits and DOM ids: `part.group`. */
  idPrefix: string
  onAnswer: (key: string, value: string) => void
}

/**
 * Per-question review of one group: number, the question content (statement, prompt, sentence around the gap, choices),
 * and the editable answer. Missing text or answers are flagged with an icon and words, never by colour alone.
 */
export function GroupReview({ group, view, idPrefix, onAnswer }: Props) {
  const { t } = useT()
  const multi = group.question_type === 'MULTIPLE_CHOICE_MULTI'
  const sharedLabel = view.sharedKind === null ? '' : t(`examImport.review.shared.${view.sharedKind}`)
  return (
    <div className="stack">
      <p className="adm-note" role="status">
        {t('examImport.review.counts', { questions: view.rows.length, answers: view.answered })}
      </p>
      {view.prompt && (
        <p lang="en" className="adm-plain">
          {view.prompt}
        </p>
      )}
      {view.sharedKind === 'wordBank' && <OptionBoxes options={view.shared} label={sharedLabel} />}
      {view.sharedHeading !== '' && view.sharedKind !== null && (
        <p lang="en" className="adm-plain">
          <strong>{view.sharedHeading}</strong>
        </p>
      )}
      {view.sharedKind !== null && view.sharedKind !== 'wordBank' && (
        <ul className="ei-opts" lang="en" aria-label={sharedLabel}>
          {view.shared.map((o) => (
            <li key={o.label}>
              <strong>{o.label}</strong> {o.text}
            </li>
          ))}
        </ul>
      )}
      <div className="ei-table-wrap">
        <table className="ei-table">
          <caption className="visually-hidden">{t('examImport.review.tableCaption', { title: group.title })}</caption>
          <thead>
            <tr>
              <th scope="col">{t('examImport.review.colNo')}</th>
              <th scope="col">{t('examImport.review.colQuestion')}</th>
              <th scope="col">{t('examImport.review.colAnswer')}</th>
            </tr>
          </thead>
          <tbody>
            {view.rows.map((r) => {
              const key = `${idPrefix}.${r.index}`
              return (
                <tr key={r.index}>
                  <th scope="row">{r.number}</th>
                  <td lang="en">
                    {r.text !== '' ? r.text : multi ? <span lang={undefined}>{t('examImport.review.multiSlot')}</span> : null}
                    {r.textMissing && (
                      <span className="ei-flag" lang={undefined}>
                        <AlertTriangle size={14} aria-hidden="true" /> {t('examImport.review.textMissing')}
                      </span>
                    )}
                    {r.options.length > 0 && (
                      <ul className="ei-opts">
                        {r.options.map((o) => (
                          <li key={o.label}>
                            <strong>{o.label}</strong> {o.text}
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td>
                    <input
                      id={`ei-answer-${key}`}
                      type="text"
                      className="field__input"
                      aria-label={t('examImport.review.answerFor', { n: r.index + 1, title: group.title })}
                      placeholder={t('examImport.review.emptyAnswer')}
                      value={r.answer}
                      onChange={(e) => onAnswer(key, e.target.value)}
                    />
                    {r.answerMissing && (
                      <span className="ei-flag">
                        <AlertTriangle size={14} aria-hidden="true" /> {t('examImport.review.answerMissing')}
                      </span>
                    )}
                    {r.answerOption !== '' && (
                      <span className="adm-note" lang="en">
                        {r.answerOption}
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {view.template !== null && (
        <details>
          <summary>{t('examImport.review.templateView')}</summary>
          <div lang="en">
            <TemplatePreview template={view.template} />
          </div>
        </details>
      )}
    </div>
  )
}
