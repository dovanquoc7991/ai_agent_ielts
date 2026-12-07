import { useRef, useState } from 'react'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { useT } from '../../i18n/i18nContext'
import type { MessageKey } from '../../i18n/types'
import './exams.css'
import { thumbnailProblem } from './thumbnail'

interface Props {
  /** The image to show: the saved thumbnail URL, or an object URL of a picked file. */
  previewUrl: string | null
  /** A valid file was picked (type and size checked). */
  onPick: (file: File) => void
  onRemove: () => void
  busy?: boolean
  disabled?: boolean
  /** A server-side error to show (the picker shows its own type/size errors). */
  error?: string | null
}

/** Cover image of an exam set: preview, choose (PNG/JPG up to 2 MB) and remove. Saving is up to the page. */
export function ThumbnailPicker({ previewUrl, onPick, onRemove, busy = false, disabled = false, error }: Props) {
  const { t } = useT()
  const input = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState<MessageKey | null>(null)

  const pick = (file: File | undefined) => {
    setProblem(null)
    // Clear so picking the same file again fires a new change event.
    if (input.current) input.current.value = ''
    if (!file) return
    const found = thumbnailProblem(file)
    if (found) {
      setProblem(found)
      return
    }
    onPick(file)
  }

  const message = problem ? t(problem) : error
  return (
    <fieldset className="adm-fieldset">
      <legend>{t('exams.set.thumbnail')}</legend>
      {previewUrl ? (
        <div className="adm-logo ex-thumb">
          <img src={previewUrl} alt={t('exams.set.thumbnailPreview')} />
        </div>
      ) : (
        <p className="adm-note">{t('exams.set.thumbnailNone')}</p>
      )}
      <p className="adm-note" id="set-thumbnail-hint">
        {t('exams.set.thumbnailHint')}
      </p>
      {message && (
        <Alert tone="error" role="alert">
          {message}
        </Alert>
      )}
      <div className="adm-actions">
        <input
          ref={input}
          id="set-thumbnail"
          type="file"
          accept="image/png,image/jpeg"
          className="visually-hidden"
          // The Choose button is the control; the input stays out of the tab order.
          tabIndex={-1}
          aria-label={t('exams.set.thumbnailChoose')}
          aria-describedby="set-thumbnail-hint"
          onChange={(e) => pick(e.target.files?.[0])}
        />
        <Button variant="secondary" loading={busy} disabled={disabled} onClick={() => input.current?.click()}>
          {t('exams.set.thumbnailChoose')}
        </Button>
        {previewUrl && (
          <Button variant="ghost" disabled={busy || disabled} onClick={onRemove}>
            {t('exams.set.thumbnailRemove')}
          </Button>
        )}
        <span className="visually-hidden" role="status" aria-live="polite">
          {busy ? t('exams.set.thumbnailUploading') : ''}
        </span>
      </div>
    </fieldset>
  )
}
