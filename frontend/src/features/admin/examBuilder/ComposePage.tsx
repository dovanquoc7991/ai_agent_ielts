import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useSearchParams } from 'react-router'
import {
  composeAdminExamSet,
  isApiError,
  listAdminExamParts,
  uploadAdminMedia,
  type ComposeBody,
  type ExamModule,
  type ExamPart,
} from '../../../api'
import { Alert } from '../../../components/ui/Alert'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Checkbox, RadioGroup, Select, TextField } from '../../../components/ui/fields'
import { Skeleton } from '../../../components/ui/Skeleton'
import { useT } from '../../../i18n/i18nContext'
import { AuthorizedMedia } from '../../exams/AuthorizedMedia'
import { MODULES } from '../../exams/families'
import { MODULE_KEY, enumOptions } from '../../exams/labels'
import { MediaSelect } from '../../exams/MediaSelect'
import { LoadError } from '../../exams/shared'
import { adminKeys } from '../keys'
import { AdminPageHeader, AdminSeo, FormAlert } from '../ui'
import { apiReason, useAdminMutation } from '../useAdminMutation'
import { COMPOSE_REASON_KEY, PART_NUMBERS, notComposableKey } from './builderLogic'

/**
 * Compose a FULL Reading (parts 1-3) or Listening (parts 1-4) test from existing published part tests.
 * Nothing is copied: the new DRAFT set references the parts' passages and groups (`POST /admin/exam-sets/compose`).
 */

type Skill = 'READING' | 'LISTENING'

function PartPicker({ skill, n, value, onChange }: { skill: Skill; n: number; value: string; onChange: (id: string) => void }) {
  const { t } = useT()
  const query = useQuery({
    queryKey: adminKeys.list('exam-parts', { skill, part_number: n }),
    queryFn: ({ signal }) => listAdminExamParts({ skill, part_number: n, per_page: 50 }, signal),
  })
  const legend = t('examBuilder.compose.pickPart', { n })
  if (query.isPending) return <Skeleton variant="stat" />
  if (query.isError) return <LoadError error={query.error} onRetry={() => void query.refetch()} />
  const parts: ExamPart[] = query.data.data
  if (parts.length === 0) {
    return (
      <div className="stack">
        <h3 className="ex-h">{legend}</h3>
        <p className="adm-note">{t('examBuilder.compose.noParts', { n })}</p>
        <Link to={`/admin/exam-sets/new-part?skill=${skill}`}>{t('examBuilder.compose.createPartLink')}</Link>
      </div>
    )
  }
  return (
    <RadioGroup
      id={`cp-part-${n}`}
      name={`cp-part-${n}`}
      legend={legend}
      required
      value={value}
      onChange={onChange}
      options={parts.map((p) => ({
        value: p.exam_set_id,
        disabled: !p.composable,
        label: [
          p.title,
          t('examBuilder.compose.partMeta', { groups: p.groups_count, version: p.version ?? 0 }),
          p.composable ? null : t('examBuilder.compose.unavailable', { reason: t(notComposableKey(p)) }),
        ]
          .filter(Boolean)
          .join(' - '),
      }))}
    />
  )
}

export default function ComposePage() {
  const { t } = useT()
  const navigate = useNavigate()
  const [search] = useSearchParams()
  const [skill, setSkill] = useState<Skill>(search.get('skill') === 'LISTENING' ? 'LISTENING' : 'READING')
  const [title, setTitle] = useState('')
  const [module, setModule] = useState<ExamModule | ''>('')
  const [picked, setPicked] = useState<Record<number, string>>({})
  const [audioMode, setAudioMode] = useState<'PARTS' | 'FULL'>('PARTS')
  const [audioId, setAudioId] = useState('')
  const [audioFile, setAudioFile] = useState<File | null>(null)
  const [confirmOriginal, setConfirmOriginal] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [blocked, setBlocked] = useState<{ title?: string; status?: string }[]>([])

  const numbers = PART_NUMBERS[skill]
  const listening = skill === 'LISTENING'
  const fullAudio = listening && audioMode === 'FULL'
  const missingParts = numbers.filter((n) => !picked[n])
  const errors = {
    title: submitted && title.trim().length < 3 ? t('examBuilder.compose.errors.titleRequired') : undefined,
    parts: submitted && missingParts.length > 0 ? t('examBuilder.compose.errors.partsRequired', { parts: missingParts.join(', ') }) : undefined,
    audio: submitted && fullAudio && audioId === '' ? t('examBuilder.compose.errors.audioRequired') : undefined,
  }

  const upload = useAdminMutation(async (file: File) => uploadAdminMedia({ kind: 'AUDIO', file, confirm_original: true }), {
    success: t('examBuilder.part.audioUploaded'),
    onSuccess: (media) => setAudioId(media.id),
  })

  const compose = useAdminMutation(
    () => {
      const body: ComposeBody = {
        title: title.trim(),
        skill,
        parts: numbers.map((n) => ({ part_number: n, exam_set_id: picked[n] })),
      }
      if (module) body.module = module
      if (listening) body.audio = fullAudio ? { mode: 'FULL', asset_id: audioId } : { mode: 'PARTS' }
      return composeAdminExamSet(body)
    },
    {
      success: t('examBuilder.compose.created'),
      onSuccess: (set) => navigate(`/admin/exam-sets/${set.id}`),
      onError: (error) => {
        setBlocked([])
        const reason = apiReason(error)
        if (reason && COMPOSE_REASON_KEY[reason]) setFormError(t(COMPOSE_REASON_KEY[reason]))
        else if (isApiError(error) && (error.status === 409 || error.status === 422)) setFormError(error.message)
        if (reason === 'part_not_composable' && isApiError(error)) {
          const parts = (error.data as { parts?: { title?: string; status?: string }[] } | undefined)?.parts
          setBlocked(Array.isArray(parts) ? parts : [])
        }
      },
    },
  )

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    setFormError(null)
    setBlocked([])
    if (title.trim().length < 3 || missingParts.length > 0 || (fullAudio && audioId === '')) return
    compose.mutate()
  }

  const pageTitle = t('examBuilder.compose.title')
  return (
    <form onSubmit={submit} noValidate className="stack">
      <AdminSeo title={pageTitle} />
      <AdminPageHeader
        title={pageTitle}
        description={t('examBuilder.compose.description')}
        breadcrumb={[{ label: t('examImport.breadcrumbExams'), to: '/admin/exam-sets' }, { label: pageTitle }]}
      />
      <FormAlert message={formError} />
      {blocked.length > 0 && (
        <Alert tone="warning" title={t('examBuilder.compose.blockedTitle')}>
          <ul>
            {blocked.map((p, i) => (
              <li key={i}>
                {p.title ?? ''} {p.status ? `(${p.status})` : ''}
              </li>
            ))}
          </ul>
        </Alert>
      )}

      <Card as="section" padding="lg">
        <fieldset className="adm-fieldset">
          <legend>{t('examBuilder.part.details')}</legend>
          <RadioGroup
            id="cp-skill"
            name="cp-skill"
            legend={t('bank.col.skill')}
            variant="pills"
            required
            value={skill}
            options={[
              { value: 'READING', label: t('bank.enums.skill.READING') },
              { value: 'LISTENING', label: t('bank.enums.skill.LISTENING') },
            ]}
            onChange={(v) => {
              setSkill(v === 'LISTENING' ? 'LISTENING' : 'READING')
              setPicked({})
              setAudioMode('PARTS')
            }}
          />
          <TextField id="cp-title" label={t('examBuilder.compose.setTitle')} required maxLength={190} value={title} error={errors.title} onChange={(e) => setTitle(e.target.value)} />
          <Select
            id="cp-module"
            label={t('bank.col.module')}
            hint={t('examBuilder.compose.moduleHint')}
            options={[{ value: '', label: t('examBuilder.compose.moduleAuto') }, ...enumOptions(MODULES, MODULE_KEY, t)]}
            value={module}
            onChange={(e) => setModule(e.target.value as ExamModule | '')}
          />
        </fieldset>
      </Card>

      <section aria-labelledby="cp-parts-h" className="stack">
        <h2 className="ex-h" id="cp-parts-h">
          {t('examBuilder.compose.partsHeading')}
        </h2>
        <p className="adm-note">{t('examBuilder.compose.partsHint')}</p>
        {errors.parts && (
          <p className="field__error" role="alert">
            {errors.parts}
          </p>
        )}
        {numbers.map((n) => (
          <Card key={`${skill}-${n}`} as="section" padding="md">
            <PartPicker skill={skill} n={n} value={picked[n] ?? ''} onChange={(id) => setPicked({ ...picked, [n]: id })} />
          </Card>
        ))}
      </section>

      {listening && (
        <Card as="section" padding="lg">
          <div className="stack">
            <RadioGroup
              id="cp-audio-mode"
              name="cp-audio-mode"
              legend={t('examBuilder.compose.audioHeading')}
              value={audioMode}
              onChange={(v) => setAudioMode(v === 'FULL' ? 'FULL' : 'PARTS')}
              options={[
                { value: 'PARTS', label: t('examBuilder.compose.audioParts') },
                { value: 'FULL', label: t('examBuilder.compose.audioFull') },
              ]}
            />
            {audioMode === 'PARTS' ? (
              <Alert tone="info" role="none" title={t('examBuilder.compose.limitsTitle')}>
                {t('examBuilder.compose.limitsText')}
              </Alert>
            ) : (
              <div className="stack">
                <p className="adm-note">{t('examBuilder.compose.audioFullHint')}</p>
                <MediaSelect id="cp-audio" label={t('bank.passage.audio')} kinds={['AUDIO']} value={audioId} error={errors.audio} onChange={setAudioId} />
                <Checkbox id="cp-confirm-original" label={t('examBuilder.part.confirmOriginal')} checked={confirmOriginal} onChange={(e) => setConfirmOriginal(e.target.checked)} />
                <TextField
                  id="cp-audio-file"
                  type="file"
                  label={t('examBuilder.part.audioFile')}
                  accept=".mp3,.m4a,audio/mpeg,audio/mp4"
                  disabled={!confirmOriginal}
                  hint={confirmOriginal ? undefined : t('examBuilder.part.audioConfirmFirst')}
                  onChange={(e) => setAudioFile(e.target.files?.[0] ?? null)}
                />
                <div className="adm-actions">
                  <Button variant="secondary" disabled={!confirmOriginal || !audioFile || upload.throttle.locked} loading={upload.isPending} onClick={() => audioFile && upload.mutate(audioFile)}>
                    {t('examBuilder.part.audioUpload')}
                  </Button>
                </div>
                {audioId !== '' && <AuthorizedMedia id={audioId} kind="AUDIO" alt={t('bank.passage.audio')} />}
              </div>
            )}
          </div>
        </Card>
      )}

      <div className="adm-sticky-bar">
        <Button type="submit" loading={compose.isPending} disabled={compose.throttle.locked}>
          {t('examBuilder.compose.create')}
        </Button>
        <Button variant="secondary" to="/admin/exam-sets">
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  )
}
