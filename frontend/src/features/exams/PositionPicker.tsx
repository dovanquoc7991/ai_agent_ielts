import type { MouseEvent } from 'react'
import { RadioGroup } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import { AuthorizedMedia } from './AuthorizedMedia'
import { isPosition, type QuestionDraft } from './groupDraft'

interface Props {
  imageAssetId: string
  questions: QuestionDraft[]
  /** Index of the question a click on the image places. */
  selected: number
  onSelect: (index: number) => void
  onPlace: (index: number, x: string, y: string) => void
  disabled: boolean
}

/** Percent of the box, one decimal digit, kept inside 0..100. */
const percent = (offset: number, size: number) => String(Math.min(100, Math.max(0, Math.round((offset / size) * 1000) / 10)))

/**
 * Places the gap boxes of a diagram or map group on its picture. The picture is the authorised admin copy; the
 * questions that already have a position show as numbered pins, and a click sets the position of the selected
 * question. The X and Y fields of each question stay the keyboard path, so nothing needs the pointer, and when the
 * picture does not load the pins and the click area are simply absent.
 */
export function PositionPicker({ imageAssetId, questions, selected, onSelect, onPlace, disabled }: Props) {
  const { t } = useT()
  const place = (e: MouseEvent<HTMLDivElement>) => {
    if (disabled || questions[selected] === undefined) return
    const box = e.currentTarget.getBoundingClientRect()
    if (box.width <= 0 || box.height <= 0) return
    onPlace(selected, percent(e.clientX - box.left, box.width), percent(e.clientY - box.top, box.height))
  }
  return (
    <fieldset className="adm-fieldset" disabled={disabled}>
      <legend>{t('bank.editor.positions')}</legend>
      <p className="adm-note">{t('bank.editor.positionsHint')}</p>
      <RadioGroup
        legend={t('bank.editor.positionFor')}
        name="grp-pin-question"
        variant="pills"
        value={String(selected)}
        options={questions.map((_, i) => ({ value: String(i), label: t('bank.editor.question', { n: i + 1 }) }))}
        onChange={(v) => onSelect(Number(v))}
      />
      <AuthorizedMedia id={imageAssetId} kind="IMAGE" alt={t('bank.editor.positionImageAlt')}>
        <div className="ex-pins" onClick={place}>
          {questions.map((q, i) =>
            isPosition(q.x) && isPosition(q.y) ? (
              <button
                key={q.uid}
                type="button"
                className="ex-pin"
                style={{ left: `${Number(q.x)}%`, top: `${Number(q.y)}%` }}
                aria-pressed={i === selected}
                aria-label={t('bank.editor.pin', { n: i + 1, x: q.x, y: q.y })}
                onClick={(e) => {
                  e.stopPropagation()
                  onSelect(i)
                }}
              >
                {i + 1}
              </button>
            ) : null,
          )}
        </div>
      </AuthorizedMedia>
    </fieldset>
  )
}
