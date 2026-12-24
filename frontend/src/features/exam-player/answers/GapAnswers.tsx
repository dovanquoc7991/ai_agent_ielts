import { useId } from 'react'
import { cx } from '../../../components/ui/cx'
import { TextField } from '../../../components/ui/fields'
import { useT } from '../../../i18n/i18nContext'
import { rec, str } from '../../exams/json'
import { AttemptImage } from './AttemptImage'
import { QuestionHead } from './ChoiceAnswers'
import { ChipBoard } from './ChipBoard'
import { MatchAnswer } from './MatchAnswers'
import { optionsOf } from './options'
import { TemplateView } from './TemplateView'
import { questionDomId, valueOf, type AnswerProps } from './types'

/** A sentence prompt with a blank: a run of 3+ underscores (made into [[position]]) or an explicit [[n]]. */
const UNDERSCORES = /_{3,}/
const PLACEHOLDER = /\[\[\d+\]\]/

/** The API accepts at most 500 characters per answer (422 above that). */
const MAX_ANSWER_LENGTH = 500

/**
 * Completion families (form, note, table, flow-chart, summary, sentence, short answer, diagram labels by typing):
 * inline gap inputs inside the authored template (the bold question number is the placeholder), or one text field per
 * question when there is no template. With a word bank the gaps take chips instead (see ChipBoard). The player never
 * checks wording; the server grades.
 */
export function GapAnswer(props: AnswerProps) {
  const { group, answers, readOnly, onChange, onCommit, currentId } = props
  const { t } = useT()
  const hintId = useId()
  const p = rec(group.payload)
  const template = str(p.template)
  const bank = optionsOf(p.word_bank)
  const maxWords = Number(p.max_words) || 0
  const imageId = str(p.image_asset_id)
  const byPosition = new Map(group.questions.map((q) => [q.position, q]))

  const commit = (id: string, raw: string) => {
    const trimmed = raw.trim()
    if (trimmed !== raw) onChange(id, trimmed)
    onCommit()
  }

  // A word bank without a template is a list of stems with gaps, laid out like matching.
  if (bank.length > 0 && !template) return <MatchAnswer {...props} />

  const input = (position: number) => {
    const q = byPosition.get(position)
    if (!q) return null
    const number = q.number ?? q.position
    return (
      <input
        id={questionDomId(q.id)}
        type="text"
        className={cx('xp-gap', q.id === currentId && 'is-current')}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        placeholder={String(number)}
        aria-label={t('exam.player.questionN', { n: number })}
        aria-describedby={maxWords > 0 ? hintId : undefined}
        value={valueOf(answers, q)}
        readOnly={readOnly}
        maxLength={MAX_ANSWER_LENGTH}
        onChange={(e) => onChange(q.id, e.target.value)}
        onBlur={(e) => commit(q.id, e.target.value)}
      />
    )
  }

  return (
    <div className="xp-questions">
      {imageId && <AttemptImage mediaId={imageId} alt={group.title} />}
      {maxWords > 0 && (
        <p id={hintId} className="visually-hidden">
          {t('exam.player.maxWords', { n: maxWords })}
        </p>
      )}
      {template && bank.length > 0 ? (
        <ChipBoard group={group} options={bank} reusable={p.options_reusable === true} answers={answers} readOnly={readOnly} onChange={onChange} currentId={currentId} className="xp-match--bank">
          {({ gap, bank: chips }) => (
            <>
              <TemplateView template={template} gap={(position) => { const q = byPosition.get(position); return q ? gap(q) : null }} />
              {chips}
            </>
          )}
        </ChipBoard>
      ) : template ? (
        <TemplateView template={template} gap={input} />
      ) : (
        group.questions.map((q) => {
          const qp = rec(q.payload)
          const prompt = str(qp.prompt)
          if (UNDERSCORES.test(prompt) || PLACEHOLDER.test(prompt)) {
            const sentence = PLACEHOLDER.test(prompt) ? prompt : prompt.replace(UNDERSCORES, '[[' + q.position + ']]')
            return <TemplateView key={q.id} template={sentence} gap={(position) => (position === q.position ? input(position) : null)} />
          }
          const label = prompt || str(qp.marker) || t('exam.player.questionN', { n: q.number ?? q.position })
          return (
            <div key={q.id} className="xp-question xp-question--inline">
              <QuestionHead q={q} current={q.id === currentId} />
              <TextField
                label={label}
                fieldClassName="xp-textfield"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                value={valueOf(answers, q)}
                readOnly={readOnly}
                maxLength={MAX_ANSWER_LENGTH}
                onChange={(e) => onChange(q.id, e.target.value)}
                onBlur={(e) => commit(q.id, e.target.value)}
              />
            </div>
          )
        })
      )}
    </div>
  )
}
