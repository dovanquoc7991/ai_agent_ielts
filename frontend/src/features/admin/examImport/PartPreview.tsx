import { useCallback, useMemo, useState } from 'react'
import type { DraftPart } from '../../../api'
import { Checkbox } from '../../../components/ui/fields'
import { useT } from '../../../i18n/i18nContext'
import { headingSlotId, headingSlots } from '../../exam-player/logic/paragraphs'
import { QuestionPanel } from '../../exam-player/QuestionPanel'
import { SafeHtml } from '../../exams/SafeHtml'
import '../../exam-player/exam-player.css'
import { toPreviewPart } from './draftView'

interface Props {
  part: DraftPart
  /** The passage as currently edited. */
  passage: string
  templates: Record<string, string>
  answers: Record<string, string>
}

const noop = () => {}

/**
 * Read-only student view of one imported part, built client-side from the draft and the admin's current edits with the
 * real player components. Answers are hidden unless the admin asks to see them. Nothing is saved or sent.
 */
export function PartPreview({ part, passage, templates, answers }: Props) {
  const { t } = useT()
  const [showAnswers, setShowAnswers] = useState(false)
  const preview = useMemo(() => toPreviewPart(part, { passage, templates, answers }), [part, passage, templates, answers])
  const withPassage = passage.trim() !== ''
  // Both panes are always on screen here, so each heading question gets its drop zone above its paragraph, as in the player.
  const slots = useMemo(() => headingSlots(preview.view), [preview])
  const lead = useCallback((letter: string) => (slots.has(letter) ? <div id={headingSlotId(slots.get(letter) ?? '')} className="xp-headslot" /> : null), [slots])
  return (
    <div className="stack">
      <p className="adm-note">{t('examImport.review.previewNote')}</p>
      <Checkbox label={t('examImport.review.showAnswers')} checked={showAnswers} onChange={(e) => setShowAnswers(e.target.checked)} />
      <div className="xp-layout ei-preview" role="group" aria-label={t('examImport.review.previewTitle', { n: part.part_number })}>
        {withPassage && (
          <section className="xp-pane ei-preview__pane" aria-label={t('examImport.review.previewPassage')}>
            <div lang="en" className="xp-reading">
              <SafeHtml html={passage} className="xp-passage xp-reading__body" paragraphLead={slots.size > 0 ? lead : undefined} />
            </div>
          </section>
        )}
        <QuestionPanel
          reading
          part={preview.view}
          answers={showAnswers ? preview.answers : {}}
          readOnly
          onChange={noop}
          onCommit={noop}
          currentId={null}
          focusSeq={0}
        />
      </div>
    </div>
  )
}
