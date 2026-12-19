import { Fragment } from 'react'
import type { StudentQuestion } from '../../../api'
import { cx } from '../../../components/ui/cx'
import { useT } from '../../../i18n/i18nContext'
import { rec, str } from '../../exams/json'
import { AttemptImage } from './AttemptImage'
import { ChipBoard } from './ChipBoard'
import { MatchTable } from './MatchTable'
import { optionsOf } from './options'
import type { AnswerProps } from './types'

/** Position of a gap on the image, in percent, when the question carries one (not provided by the API yet). */
function overlayAt(q: StudentQuestion): { x: number; y: number } | null {
  const p = rec(q.payload)
  const x = typeof p.x === 'number' ? p.x : NaN
  const y = typeof p.y === 'number' ? p.y : NaN
  return x >= 0 && x <= 100 && y >= 0 && y <= 100 ? { x, y } : null
}

/**
 * Matching, plan/map/diagram labelling and word-bank completion without a template: a gap per question and the
 * options as chips. Sentence endings are long, so each stem sits over a full-width gap and the chips follow below;
 * the other types put a short gap beside each stem and the chips in a column to the right. On an image the gaps go
 * over it when every question has a position, else the markers are listed beside it.
 */
export function MatchAnswer(props: AnswerProps) {
  return rec(props.group.payload).display === 'TABLE' ? <MatchTable {...props} /> : <MatchBoard {...props} />
}

function MatchBoard({ group, answers, readOnly, onChange, currentId }: AnswerProps) {
  const { t } = useT()
  const p = rec(group.payload)
  const options = optionsOf(p.options ?? p.word_bank)
  const imageId = str(p.image_asset_id)
  const stacked = group.question_type === 'MATCHING_SENTENCE_ENDINGS'
  const itemsHeading = str(p.items_heading)
  const optionsHeading = str(p.options_heading)
  const overlay = imageId !== '' && group.questions.every((q) => overlayAt(q) !== null)

  return (
    <ChipBoard
      group={group}
      options={options}
      reusable={p.options_reusable !== false}
      answers={answers}
      readOnly={readOnly}
      onChange={onChange}
      currentId={currentId}
      showLetter={group.question_type !== 'MATCHING_HEADINGS' && options.length > 0 && options.every((o) => o.label.length === 1 && o.text !== o.label)}
      className={cx(stacked && 'xp-match--stacked', group.question_type === 'MATCHING_HEADINGS' && 'xp-match--headings')}
    >
      {({ gap, bank, hosted }) => {
        // Reading: a heading whose slot sits above its paragraph in the passage is not listed here again.
        const rows = group.questions.filter((q) => !hosted(q))
        return (
        <div className={cx('xp-match__body', imageId && 'xp-match__body--image')}>
          {(imageId !== '' || rows.length > 0) && (
          <div className="xp-match__col xp-match__left">
            {itemsHeading !== '' && !imageId && <h3 className="xp-match__heading">{itemsHeading}</h3>}
            {imageId && (
              <AttemptImage mediaId={imageId} alt={group.title}>
                {overlay &&
                  group.questions.map((q) => {
                    const at = overlayAt(q)
                    return at && <Fragment key={q.id}>{gap(q, { left: `${at.x}%`, top: `${at.y}%` })}</Fragment>
                  })}
              </AttemptImage>
            )}
            {!overlay && (
              <ul className="xp-match__rows">
                {rows.map((q) => {
                  const qp = rec(q.payload)
                  const label = str(qp.prompt) || str(qp.marker) || t('exam.player.questionN', { n: q.number ?? q.position })
                  return (
                    <li key={q.id} className="xp-match__row">
                      <span className="xp-match__prompt">{label}</span>
                      {gap(q)}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
          )}
          <div className="xp-match__col">
            {optionsHeading !== '' && <h3 className="xp-match__heading">{optionsHeading}</h3>}
            {bank}
          </div>
        </div>
        )
      }}
    </ChipBoard>
  )
}
