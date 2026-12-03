import { useState } from 'react'
import { uploadAdminMedia, type MediaKind } from '../../api'
import { Button } from '../../components/ui/Button'
import { Select, TextField } from '../../components/ui/fields'
import { Modal } from '../../components/ui/Modal'
import { useT } from '../../i18n/i18nContext'
import { fieldErrors, useAdminMutation } from '../admin/useAdminMutation'
import { FormAlert } from '../admin/ui'
import { MEDIA_KIND_KEY, enumOptions } from './labels'
import { useErrorText } from './bankErrors'
import { OriginFields } from './shared'

/** Size hint only: the server reads EXAM_MEDIA_MAX_*_KB and is authoritative. */
const HINT_MB: Record<MediaKind, number> = { AUDIO: 20, IMAGE: 5, DIAGRAM: 5 }
const ACCEPT: Record<MediaKind, string> = {
  AUDIO: '.mp3,.m4a,audio/mpeg,audio/mp4',
  IMAGE: '.png,.jpg,.jpeg,image/png,image/jpeg',
  DIAGRAM: '.png,.jpg,.jpeg,image/png,image/jpeg',
}

export function MediaUploadDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null
  return <UploadForm onClose={onClose} />
}

function UploadForm({ onClose }: { onClose: () => void }) {
  const { t } = useT()
  const errorText = useErrorText()
  const [kind, setKind] = useState<MediaKind>('AUDIO')
  const [file, setFile] = useState<File | null>(null)
  const [source, setSource] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [altEn, setAltEn] = useState('')
  const [altVi, setAltVi] = useState('')
  const [duration, setDuration] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)

  const upload = useAdminMutation(
    () =>
      uploadAdminMedia({
        kind,
        file: file as File,
        source: source.trim() || undefined,
        confirm_original: confirmed,
        alt_text: kind === 'AUDIO' ? undefined : { en: altEn.trim(), vi: altVi.trim() },
        duration_ms: kind === 'AUDIO' && /^\d+$/.test(duration.trim()) ? Number(duration.trim()) : undefined,
      }),
    {
      success: t('bank.media.uploaded'),
      onSuccess: onClose,
      onError: (err) => {
        setErrors(fieldErrors(err))
        setFormError(errorText(err))
      },
    },
  )

  const tooBig = file !== null && file.size > HINT_MB[kind] * 1024 * 1024
  const submit = () => {
    setFormError(null)
    setErrors({})
    if (!file) {
      setErrors({ file: t('bank.media.fileRequired') })
      document.getElementById('media-file')?.focus()
      return
    }
    upload.mutate()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t('bank.media.uploadTitle')}
      size="md"
      dismissible={!upload.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={upload.isPending}>
            {t('common.cancel')}
          </Button>
          <Button onClick={submit} loading={upload.isPending} disabled={upload.throttle.locked}>
            {t('bank.media.upload')}
          </Button>
        </>
      }
    >
      <div className="stack">
        <FormAlert message={formError} />
        <Select
          id="media-kind"
          label={t('bank.col.kind')}
          required
          placeholder={t('bank.editor.choose')}
          options={enumOptions(['AUDIO', 'IMAGE', 'DIAGRAM'] as const, MEDIA_KIND_KEY, t)}
          value={kind}
          error={errors.kind}
          onChange={(e) => {
            setKind(e.target.value as MediaKind)
            setFile(null)
          }}
        />
        <TextField
          key={kind}
          id="media-file"
          type="file"
          label={t('bank.media.file')}
          required
          accept={ACCEPT[kind]}
          hint={t(kind === 'AUDIO' ? 'bank.media.audioHint' : 'bank.media.imageHint', { mb: HINT_MB[kind] })}
          error={errors.file ?? (tooBig ? t('bank.media.maybeTooBig', { mb: HINT_MB[kind] }) : undefined)}
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        {kind === 'AUDIO' ? (
          <TextField
            id="media-duration"
            label={t('bank.media.duration')}
            hint={t('bank.media.durationHint')}
            inputMode="numeric"
            value={duration}
            error={errors.duration_ms}
            onChange={(e) => setDuration(e.target.value)}
          />
        ) : (
          <>
            <TextField
              id="media-alt-en"
              label={t('bank.media.altEn')}
              maxLength={255}
              value={altEn}
              error={errors['alt_text.en']}
              onChange={(e) => setAltEn(e.target.value)}
            />
            <TextField
              id="media-alt-vi"
              label={t('bank.media.altVi')}
              maxLength={255}
              value={altVi}
              error={errors['alt_text.vi']}
              onChange={(e) => setAltVi(e.target.value)}
            />
          </>
        )}
        <OriginFields
          idPrefix="media"
          source={source}
          confirmed={confirmed}
          onSource={setSource}
          onConfirmed={setConfirmed}
          sourceError={errors.source}
          confirmError={errors.confirm_original}
        />
      </div>
    </Modal>
  )
}
