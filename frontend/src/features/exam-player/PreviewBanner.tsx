import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Checkbox, Select } from '../../components/ui/fields'
import { useT } from '../../i18n/i18nContext'
import type { ExamMode } from '../../api'
import { MODE_KEY, enumOptions } from '../exams/labels'
import type { QuestionKey } from './previewAdapter'
import type { ExamSession } from './useExamSession'

interface Props {
  session: ExamSession
  exitTo: string
  mode: ExamMode
  modes: ExamMode[]
  onMode: (mode: ExamMode) => void
  showKeys: boolean
  onShowKeys: (on: boolean) => void
  /** Keys of the preview loaded with `include_keys=1`; null until they arrive. */
  keys: Map<string, QuestionKey> | null
  keysFailed: boolean
}

/**
 * The strip above the questions of the admin "preview as student": says nothing is saved, offers the way out and the
 * separate "Show answers" switch. The keys are listed for the current part only, apart from the question area, so the
 * candidate view stays exactly what a student gets.
 */
export function PreviewBanner({ session, exitTo, mode, modes, onMode, showKeys, onShowKeys, keys, keysFailed }: Props) {
  const { t } = useT()
  const part = session.current?.partIndex ?? 0
  const inPart = session.model.questions.filter((q) => q.partIndex === part)
  return (
    <section className="xp-preview" aria-label={t('exams.studentPreview.region')}>
      <div className="xp-preview__bar">
        <Badge tone="warning">{t('exams.studentPreview.badge')}</Badge>
        <p className="xp-preview__text">{t('exams.studentPreview.text')}</p>
        <Select
          label={t('exams.preview.mode')}
          options={enumOptions(modes, MODE_KEY, t)}
          value={mode}
          onChange={(e) => onMode(e.target.value as ExamMode)}
        />
        <Checkbox label={t('exams.studentPreview.showAnswers')} checked={showKeys} onChange={(e) => onShowKeys(e.target.checked)} />
        <Button variant="secondary" size="sm" to={exitTo}>
          {t('exams.studentPreview.exit')}
        </Button>
      </div>
      {showKeys &&
        (keysFailed ? (
          <Alert tone="error">{t('exams.studentPreview.keysFailed')}</Alert>
        ) : keys === null ? (
          <p className="adm-note" role="status">
            {t('exams.studentPreview.keysLoading')}
          </p>
        ) : (
          <div className="xp-preview__keys">
            <p className="xp-preview__keysTitle">{t('exams.studentPreview.keysTitle')}</p>
            <ul lang="en">
              {inPart.map((q) => {
                const key = keys.get(q.id)
                return (
                  <li key={q.id}>
                    <strong>{q.number}.</strong> {key && key.answers.length > 0 ? key.answers.join(' | ') : t('exams.preview.noKey')}
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
    </section>
  )
}
